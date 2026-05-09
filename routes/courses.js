const express = require('express');
const router = express.Router();
const pool = require('../config/postgres');
const authenticate = require('../middleware/auth');
const roleCheck = require('../middleware/roleCheck');
const collusionDetector = require('../services/collusionDetector');

// GET /api/courses — list courses (filtered by role)
router.get('/', authenticate, async (req, res) => {
  try {
    let query, params;

    if (req.user.role === 'instructor') {
      query = `SELECT c.*, u.name as instructor_name,
               (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) as student_count,
               (SELECT COUNT(*) FROM exams ex WHERE ex.course_id = c.id) as exam_count
               FROM courses c LEFT JOIN users u ON c.instructor_id = u.id
               WHERE c.instructor_id = $1 ORDER BY c.created_at DESC`;
      params = [req.user.id];
    } else {
      query = `SELECT c.*, u.name as instructor_name,
               (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) as student_count,
               EXISTS(SELECT 1 FROM enrollments e WHERE e.student_id = $1 AND e.course_id = c.id) as is_enrolled
               FROM courses c LEFT JOIN users u ON c.instructor_id = u.id
               ORDER BY c.created_at DESC`;
      params = [req.user.id];
    }

    const result = await pool.query(query, params);
    res.json({ courses: result.rows });
  } catch (err) {
    console.error('Get courses error:', err);
    res.status(500).json({ error: 'Failed to fetch courses.' });
  }
});

// POST /api/courses — create course (instructor only)
router.post('/', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const { name, code, description } = req.body;

    if (!name || !code) {
      return res.status(400).json({ error: 'Course name and code are required.' });
    }

    const result = await pool.query(
      'INSERT INTO courses (name, code, description, instructor_id) VALUES ($1, $2, $3, $4) RETURNING *',
      [name, code, description || '', req.user.id]
    );

    const course = result.rows[0];

    // Create course node in Neo4j
    await collusionDetector.createCourse(course.id, course.name, course.code, req.user.id);

    res.status(201).json({ message: 'Course created', course });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Course code already exists.' });
    }
    console.error('Create course error:', err);
    res.status(500).json({ error: 'Failed to create course.' });
  }
});

// POST /api/courses/:id/enroll — student enrolls in course
router.post('/:id/enroll', authenticate, roleCheck('student'), async (req, res) => {
  try {
    const courseId = req.params.id;

    // Check course exists
    const course = await pool.query('SELECT * FROM courses WHERE id = $1', [courseId]);
    if (course.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    // Enroll in PostgreSQL
    await pool.query(
      'INSERT INTO enrollments (student_id, course_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, courseId]
    );

    // Create enrollment relationship in Neo4j
    await collusionDetector.enrollStudent(req.user.id, courseId);

    res.json({ message: 'Enrolled successfully' });
  } catch (err) {
    console.error('Enroll error:', err);
    res.status(500).json({ error: 'Failed to enroll.' });
  }
});

// POST /api/courses/:id/unenroll
router.post('/:id/unenroll', authenticate, roleCheck('student'), async (req, res) => {
  try {
    await pool.query(
      'DELETE FROM enrollments WHERE student_id = $1 AND course_id = $2',
      [req.user.id, req.params.id]
    );
    res.json({ message: 'Unenrolled successfully' });
  } catch (err) {
    console.error('Unenroll error:', err);
    res.status(500).json({ error: 'Failed to unenroll.' });
  }
});

// GET /api/courses/:id/students — get enrolled students
router.get('/:id/students', authenticate, roleCheck('instructor'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.avatar_color, e.enrolled_at
       FROM enrollments e JOIN users u ON e.student_id = u.id
       WHERE e.course_id = $1 ORDER BY u.name`,
      [req.params.id]
    );
    res.json({ students: result.rows });
  } catch (err) {
    console.error('Get students error:', err);
    res.status(500).json({ error: 'Failed to fetch students.' });
  }
});

module.exports = router;
