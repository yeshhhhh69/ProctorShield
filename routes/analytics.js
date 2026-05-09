const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/auth');
const roleCheck = require('../middleware/roleCheck');
const collusionDetector = require('../services/collusionDetector');
const pool = require('../config/postgres');

// GET /api/analytics/graph — full relationship graph
router.get('/graph', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const graph = await collusionDetector.getRelationshipGraph();
    res.json(graph);
  } catch (err) {
    console.error('Graph error:', err);
    res.status(500).json({ error: 'Failed to fetch graph.' });
  }
});

// GET /api/analytics/collusion/:examId — detect collusion
router.get('/collusion/:examId', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const results = await collusionDetector.detectCollusion(req.params.examId);
    res.json({ collusionCases: results });
  } catch (err) {
    console.error('Collusion detection error:', err);
    res.status(500).json({ error: 'Failed to run collusion detection.' });
  }
});

// GET /api/analytics/flagged — all flagged students
router.get('/flagged', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const flagged = await collusionDetector.getFlaggedStudents();
    res.json({ flaggedPairs: flagged });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch flagged students.' });
  }
});

// GET /api/analytics/student/:id — student network
router.get('/student/:id', authenticate, async (req, res) => {
  try {
    const network = await collusionDetector.getStudentNetwork(req.params.id);
    res.json({ network });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch student network.' });
  }
});

// GET /api/analytics/dashboard — dashboard stats
router.get('/dashboard', authenticate, async (req, res) => {
  try {
    let stats = {};
    if (req.user.role === 'instructor') {
      const courses = await pool.query('SELECT COUNT(*) FROM courses WHERE instructor_id = $1', [req.user.id]);
      const exams = await pool.query(
        'SELECT COUNT(*) FROM exams e JOIN courses c ON e.course_id = c.id WHERE c.instructor_id = $1',
        [req.user.id]
      );
      const students = await pool.query(
        'SELECT COUNT(DISTINCT en.student_id) FROM enrollments en JOIN courses c ON en.course_id = c.id WHERE c.instructor_id = $1',
        [req.user.id]
      );
      const submissions = await pool.query(
        'SELECT COUNT(*) FROM submissions s JOIN exams e ON s.exam_id = e.id JOIN courses c ON e.course_id = c.id WHERE c.instructor_id = $1',
        [req.user.id]
      );
      const flagged = await pool.query(
        "SELECT COUNT(*) FROM submissions s JOIN exams e ON s.exam_id = e.id JOIN courses c ON e.course_id = c.id WHERE c.instructor_id = $1 AND s.status = 'flagged'",
        [req.user.id]
      );
      stats = {
        totalCourses: parseInt(courses.rows[0].count),
        totalExams: parseInt(exams.rows[0].count),
        totalStudents: parseInt(students.rows[0].count),
        totalSubmissions: parseInt(submissions.rows[0].count),
        flaggedSubmissions: parseInt(flagged.rows[0].count),
      };
    } else {
      const enrolled = await pool.query('SELECT COUNT(*) FROM enrollments WHERE student_id = $1', [req.user.id]);
      const exams = await pool.query(
        'SELECT COUNT(*) FROM submissions WHERE student_id = $1', [req.user.id]
      );
      const avgScore = await pool.query(
        "SELECT COALESCE(AVG(CASE WHEN total_marks > 0 THEN (score::float / total_marks) * 100 ELSE 0 END), 0) as avg FROM submissions WHERE student_id = $1 AND status != 'in_progress'",
        [req.user.id]
      );
      stats = {
        enrolledCourses: parseInt(enrolled.rows[0].count),
        examsTaken: parseInt(exams.rows[0].count),
        avgScore: parseFloat(parseFloat(avgScore.rows[0].avg).toFixed(1)),
      };
    }
    res.json({ stats });
  } catch (err) {
    console.error('Dashboard stats error:', err);
    res.status(500).json({ error: 'Failed to fetch stats.' });
  }
});

module.exports = router;
