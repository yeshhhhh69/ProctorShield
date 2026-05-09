const express = require('express');
const router = express.Router();
const pool = require('../config/postgres');
const authenticate = require('../middleware/auth');
const roleCheck = require('../middleware/roleCheck');
const examSession = require('../services/examSession');
const proctoringLog = require('../services/proctoringLog');
const collusionDetector = require('../services/collusionDetector');

// POST /api/submissions/start
router.post('/start', authenticate, roleCheck('student'), async (req, res) => {
  try {
    const { examId } = req.body;
    const examResult = await pool.query('SELECT * FROM exams WHERE id = $1 AND is_active = true', [examId]);
    if (examResult.rows.length === 0) return res.status(404).json({ error: 'Exam not found or not active.' });
    const exam = examResult.rows[0];

    // Check already submitted
    const existing = await pool.query(
      "SELECT * FROM submissions WHERE student_id = $1 AND exam_id = $2 AND status != 'in_progress'", [req.user.id, examId]);
    if (existing.rows.length > 0) return res.status(400).json({ error: 'Already submitted.' });

    // Check for active session (resume)
    const active = await examSession.getActiveSession(req.user.id);
    if (active && active.examId.toString() === examId.toString()) {
      return res.json({ message: 'Resuming', session: active,
        timeRemaining: await examSession.getTimeRemaining(active.sessionId),
        answers: await examSession.getAnswers(active.sessionId) });
    }

    // Create submission in PostgreSQL
    await pool.query(
      'INSERT INTO submissions (student_id, exam_id, total_marks, status) VALUES ($1,$2,$3,$4) ON CONFLICT (student_id, exam_id) DO UPDATE SET status=$4, started_at=CURRENT_TIMESTAMP',
      [req.user.id, examId, exam.total_marks, 'in_progress']);

    const session = await examSession.startSession(req.user.id, examId, exam.duration_minutes);
    res.json({ message: 'Exam started', session, timeRemaining: exam.duration_minutes * 60 * 1000 });
  } catch (err) { console.error('Start exam error:', err); res.status(500).json({ error: 'Failed to start exam.' }); }
});

// POST /api/submissions/save
router.post('/save', authenticate, roleCheck('student'), async (req, res) => {
  try {
    const { sessionId, answers } = req.body;
    const session = await examSession.getSession(sessionId);
    if (!session || session.studentId.toString() !== req.user.id.toString())
      return res.status(403).json({ error: 'Invalid session.' });
    await examSession.saveAnswers(sessionId, answers);
    res.json({ message: 'Saved' });
  } catch (err) { res.status(500).json({ error: 'Save failed.' }); }
});

// POST /api/submissions/submit
router.post('/submit', authenticate, roleCheck('student'), async (req, res) => {
  try {
    const { sessionId, answers } = req.body;
    const session = await examSession.getSession(sessionId);
    if (!session) return res.status(404).json({ error: 'Session expired.' });

    const examId = session.examId, studentId = req.user.id;
    const questions = await pool.query('SELECT id, correct_option, marks FROM questions WHERE exam_id = $1', [examId]);

    let score = 0;
    const totalMarks = questions.rows.reduce((s, q) => s + q.marks, 0);
    const finalAnswers = answers || await examSession.getAnswers(sessionId);
    questions.rows.forEach(q => {
      if (finalAnswers[q.id] && finalAnswers[q.id].toUpperCase() === q.correct_option) score += q.marks;
    });

    const violations = await examSession.getViolations(sessionId);
    const status = violations.total > 5 ? 'flagged' : 'submitted';

    await pool.query(
      'UPDATE submissions SET answers=$1, score=$2, total_marks=$3, status=$4, violation_count=$5, submitted_at=CURRENT_TIMESTAMP WHERE student_id=$6 AND exam_id=$7',
      [JSON.stringify(finalAnswers), score, totalMarks, status, violations.total, studentId, examId]);

    // CouchDB report
    const violationLogs = await proctoringLog.getSessionViolations(sessionId);
    const examInfo = await pool.query('SELECT title FROM exams WHERE id = $1', [examId]);
    await proctoringLog.generateReport({
      studentId: studentId.toString(), studentName: req.user.name,
      examId: examId.toString(), examTitle: examInfo.rows[0]?.title || '',
      sessionId, score, totalMarks, violations: violationLogs, violationSummary: violations,
      status: violations.total === 0 ? 'clean' : violations.total <= 3 ? 'warning' : 'flagged',
      startedAt: new Date(session.startTime).toISOString(), submittedAt: new Date().toISOString(),
      duration: Date.now() - session.startTime,
    });

    // Neo4j record
    await collusionDetector.recordExamAttempt(studentId, examId, score, violations.total, finalAnswers);
    await examSession.endSession(sessionId, studentId);

    res.json({ message: 'Submitted!', score, totalMarks,
      percentage: totalMarks > 0 ? ((score / totalMarks) * 100).toFixed(1) : 0, violations, status });
  } catch (err) { console.error('Submit error:', err); res.status(500).json({ error: 'Submit failed.' }); }
});

// GET /api/submissions
router.get('/', authenticate, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'student') {
      query = `SELECT s.*, e.title as exam_title, c.name as course_name FROM submissions s
               JOIN exams e ON s.exam_id = e.id JOIN courses c ON e.course_id = c.id
               WHERE s.student_id = $1 ORDER BY s.submitted_at DESC NULLS LAST`;
      params = [req.user.id];
    } else {
      const examId = req.query.examId;
      if (examId) {
        query = `SELECT s.*, u.name as student_name, e.title as exam_title FROM submissions s
                 JOIN users u ON s.student_id = u.id JOIN exams e ON s.exam_id = e.id
                 WHERE s.exam_id = $1 ORDER BY s.score DESC`;
        params = [examId];
      } else {
        query = `SELECT s.*, u.name as student_name, e.title as exam_title, c.name as course_name FROM submissions s
                 JOIN users u ON s.student_id = u.id JOIN exams e ON s.exam_id = e.id
                 JOIN courses c ON e.course_id = c.id WHERE c.instructor_id = $1 ORDER BY s.submitted_at DESC NULLS LAST`;
        params = [req.user.id];
      }
    }
    const result = await pool.query(query, params);
    res.json({ submissions: result.rows });
  } catch (err) { console.error('Get submissions error:', err); res.status(500).json({ error: 'Failed.' }); }
});

module.exports = router;
