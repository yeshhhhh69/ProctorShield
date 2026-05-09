const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/auth');
const examSession = require('../services/examSession');
const proctoringLog = require('../services/proctoringLog');

// POST /api/proctor/violation — log a violation event
router.post('/violation', authenticate, async (req, res) => {
  try {
    const { sessionId, violationType, details } = req.body;
    const session = await examSession.getSession(sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found.' });

    // Increment in Redis (real-time)
    const counts = await examSession.incrementViolation(sessionId, violationType);

    // Log in CouchDB (permanent)
    await proctoringLog.logViolation({
      sessionId, studentId: session.studentId.toString(),
      examId: session.examId.toString(), violationType, details,
    });

    res.json({ message: 'Violation logged', violations: counts });
  } catch (err) {
    console.error('Log violation error:', err);
    res.status(500).json({ error: 'Failed to log violation.' });
  }
});

// GET /api/proctor/violations/:sessionId
router.get('/violations/:sessionId', authenticate, async (req, res) => {
  try {
    const violations = await examSession.getViolations(req.params.sessionId);
    const logs = await proctoringLog.getSessionViolations(req.params.sessionId);
    res.json({ violations, logs });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch violations.' });
  }
});

// GET /api/proctor/report/:studentId/:examId
router.get('/report/:studentId/:examId', authenticate, async (req, res) => {
  try {
    const report = await proctoringLog.getReport(req.params.studentId, req.params.examId);
    if (!report) return res.status(404).json({ error: 'Report not found.' });
    res.json({ report });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch report.' });
  }
});

// GET /api/proctor/reports/:examId
router.get('/reports/:examId', authenticate, async (req, res) => {
  try {
    const reports = await proctoringLog.getExamReports(req.params.examId);
    res.json({ reports });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch reports.' });
  }
});

// GET /api/proctor/active — get all active sessions (instructor monitoring)
router.get('/active', authenticate, async (req, res) => {
  try {
    const sessions = await examSession.getAllActiveSessions();
    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch active sessions.' });
  }
});

// GET /api/proctor/session/:sessionId/time
router.get('/session/:sessionId/time', authenticate, async (req, res) => {
  try {
    const remaining = await examSession.getTimeRemaining(req.params.sessionId);
    res.json({ timeRemaining: remaining });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch time.' });
  }
});

module.exports = router;
