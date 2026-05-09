const express = require('express');
const router = express.Router();
const pool = require('../config/postgres');
const authenticate = require('../middleware/auth');
const roleCheck = require('../middleware/roleCheck');
const collusionDetector = require('../services/collusionDetector');

// GET /api/exams — list exams
router.get('/', authenticate, async (req, res) => {
  try {
    let query, params;

    if (req.user.role === 'instructor') {
      query = `SELECT e.*, c.name as course_name, c.code as course_code,
               (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) as question_count,
               (SELECT COUNT(*) FROM submissions s WHERE s.exam_id = e.id) as submission_count
               FROM exams e JOIN courses c ON e.course_id = c.id
               WHERE c.instructor_id = $1 ORDER BY e.created_at DESC`;
      params = [req.user.id];
    } else {
      query = `SELECT e.*, c.name as course_name, c.code as course_code,
               (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) as question_count,
               EXISTS(SELECT 1 FROM submissions s WHERE s.student_id = $1 AND s.exam_id = e.id AND s.status != 'in_progress') as is_submitted
               FROM exams e JOIN courses c ON e.course_id = c.id
               JOIN enrollments en ON en.course_id = c.id AND en.student_id = $1
               ORDER BY e.created_at DESC`;
      params = [req.user.id];
    }

    const result = await pool.query(query, params);
    res.json({ exams: result.rows });
  } catch (err) {
    console.error('Get exams error:', err);
    res.status(500).json({ error: 'Failed to fetch exams.' });
  }
});

// GET /api/exams/:id — get exam details
router.get('/:id', authenticate, async (req, res) => {
  try {
    const examResult = await pool.query(
      `SELECT e.*, c.name as course_name, c.code as course_code
       FROM exams e JOIN courses c ON e.course_id = c.id WHERE e.id = $1`,
      [req.params.id]
    );

    if (examResult.rows.length === 0) {
      return res.status(404).json({ error: 'Exam not found.' });
    }

    const exam = examResult.rows[0];

    // Get questions (hide correct answers for students during active exams)
    let questionsQuery;
    if (req.user.role === 'instructor') {
      questionsQuery = `SELECT * FROM questions WHERE exam_id = $1 ORDER BY question_order`;
    } else {
      questionsQuery = `SELECT id, exam_id, question_text, option_a, option_b, option_c, option_d, marks, question_order
                        FROM questions WHERE exam_id = $1 ORDER BY question_order`;
    }

    const questionsResult = await pool.query(questionsQuery, [req.params.id]);
    exam.questions = questionsResult.rows;

    // Get submission status for student
    if (req.user.role === 'student') {
      const subResult = await pool.query(
        'SELECT * FROM submissions WHERE student_id = $1 AND exam_id = $2',
        [req.user.id, req.params.id]
      );
      exam.submission = subResult.rows[0] || null;
    }

    res.json({ exam });
  } catch (err) {
    console.error('Get exam error:', err);
    res.status(500).json({ error: 'Failed to fetch exam.' });
  }
});

// POST /api/exams — create exam (instructor only)
router.post('/', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const { title, description, courseId, durationMinutes, totalMarks, maxTabSwitches, requireWebcam, requireFullscreen } = req.body;

    if (!title || !courseId) {
      return res.status(400).json({ error: 'Title and course ID are required.' });
    }

    // Verify instructor owns the course
    const course = await pool.query(
      'SELECT * FROM courses WHERE id = $1 AND instructor_id = $2',
      [courseId, req.user.id]
    );
    if (course.rows.length === 0) {
      return res.status(403).json({ error: 'You do not own this course.' });
    }

    const result = await pool.query(
      `INSERT INTO exams (title, description, course_id, duration_minutes, total_marks, max_tab_switches, require_webcam, require_fullscreen)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [title, description || '', courseId, durationMinutes || 60, totalMarks || 100, maxTabSwitches || 3, requireWebcam !== false, requireFullscreen !== false]
    );

    const exam = result.rows[0];

    // Create exam node in Neo4j
    await collusionDetector.createExam(exam.id, exam.title, courseId);

    res.status(201).json({ message: 'Exam created', exam });
  } catch (err) {
    console.error('Create exam error:', err);
    res.status(500).json({ error: 'Failed to create exam.' });
  }
});

// PUT /api/exams/:id/toggle — toggle exam active status
router.put('/:id/toggle', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE exams SET is_active = NOT is_active,
       start_time = CASE WHEN NOT is_active THEN CURRENT_TIMESTAMP ELSE start_time END,
       end_time = CASE WHEN is_active THEN CURRENT_TIMESTAMP ELSE NULL END
       WHERE id = $1 RETURNING *`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Exam not found.' });
    }

    res.json({ exam: result.rows[0] });
  } catch (err) {
    console.error('Toggle exam error:', err);
    res.status(500).json({ error: 'Failed to toggle exam.' });
  }
});

// POST /api/exams/:id/questions — add questions to exam
router.post('/:id/questions', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const { questions } = req.body;
    const examId = req.params.id;

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ error: 'Questions array is required.' });
    }

    const insertedQuestions = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const result = await pool.query(
        `INSERT INTO questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, question_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [examId, q.questionText, q.optionA, q.optionB, q.optionC, q.optionD, q.correctOption, q.marks || 1, i + 1]
      );
      insertedQuestions.push(result.rows[0]);
    }

    // Update total marks
    const totalMarks = insertedQuestions.reduce((sum, q) => sum + q.marks, 0);
    await pool.query('UPDATE exams SET total_marks = $1 WHERE id = $2', [totalMarks, examId]);

    res.status(201).json({ message: `${insertedQuestions.length} questions added`, questions: insertedQuestions });
  } catch (err) {
    console.error('Add questions error:', err);
    res.status(500).json({ error: 'Failed to add questions.' });
  }
});

// DELETE /api/exams/:id/questions — clear all questions
router.delete('/:id/questions', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    await pool.query('DELETE FROM questions WHERE exam_id = $1', [req.params.id]);
    res.json({ message: 'All questions deleted' });
  } catch (err) {
    console.error('Delete questions error:', err);
    res.status(500).json({ error: 'Failed to delete questions.' });
  }
});

module.exports = router;
