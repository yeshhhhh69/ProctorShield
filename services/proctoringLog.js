const { dbLogs, dbReports } = require('../config/couchdb');

class ProctoringLogService {
  // Log a proctoring violation event
  async logViolation(data) {
    const doc = {
      type: 'violation',
      sessionId: data.sessionId,
      studentId: data.studentId,
      examId: data.examId,
      violationType: data.violationType, // tabSwitch, fullscreenExit, faceAbsent
      details: data.details || {},
      timestamp: new Date().toISOString(),
      severity: this._getSeverity(data.violationType),
    };

    const result = await dbLogs.insert(doc);
    return { id: result.id, ...doc };
  }

  // Get all violations for a session
  async getSessionViolations(sessionId) {
    try {
      const result = await dbLogs.view('violations', 'by_session', {
        key: sessionId,
        include_docs: false,
      });
      return result.rows.map((row) => row.value);
    } catch (err) {
      // Fallback: query all docs if view not available
      const result = await dbLogs.find({
        selector: { sessionId: sessionId, type: 'violation' },
        sort: [{ timestamp: 'asc' }],
      });
      return result.docs;
    }
  }

  // Get all violations for a student
  async getStudentViolations(studentId) {
    try {
      const result = await dbLogs.view('violations', 'by_student', {
        key: studentId.toString(),
        include_docs: false,
      });
      return result.rows.map((row) => row.value);
    } catch (err) {
      const result = await dbLogs.find({
        selector: { studentId: studentId.toString(), type: 'violation' },
        sort: [{ timestamp: 'desc' }],
      });
      return result.docs;
    }
  }

  // Get all violations for an exam
  async getExamViolations(examId) {
    try {
      const result = await dbLogs.view('violations', 'by_exam', {
        key: examId.toString(),
        include_docs: false,
      });
      return result.rows.map((row) => row.value);
    } catch (err) {
      const result = await dbLogs.find({
        selector: { examId: examId.toString(), type: 'violation' },
        sort: [{ timestamp: 'desc' }],
      });
      return result.docs;
    }
  }

  // Generate and store a comprehensive exam report
  async generateReport(data) {
    const doc = {
      type: 'exam_report',
      studentId: data.studentId,
      studentName: data.studentName,
      examId: data.examId,
      examTitle: data.examTitle,
      sessionId: data.sessionId,
      score: data.score,
      totalMarks: data.totalMarks,
      percentage: data.totalMarks > 0 ? ((data.score / data.totalMarks) * 100).toFixed(1) : 0,
      violations: data.violations || [],
      violationSummary: data.violationSummary || {},
      status: data.status, // clean, warning, flagged
      integrityScore: this._calculateIntegrity(data.violationSummary),
      startedAt: data.startedAt,
      submittedAt: data.submittedAt,
      duration: data.duration,
      generatedAt: new Date().toISOString(),
    };

    const result = await dbReports.insert(doc);
    return { id: result.id, ...doc };
  }

  // Get report for a specific exam attempt
  async getReport(studentId, examId) {
    try {
      const result = await dbReports.find({
        selector: {
          studentId: studentId.toString(),
          examId: examId.toString(),
          type: 'exam_report',
        },
      });
      return result.docs[0] || null;
    } catch (err) {
      console.error('Error fetching report:', err.message);
      return null;
    }
  }

  // Get all reports for an exam
  async getExamReports(examId) {
    try {
      const result = await dbReports.find({
        selector: { examId: examId.toString(), type: 'exam_report' },
        sort: [{ generatedAt: 'desc' }],
      });
      return result.docs;
    } catch (err) {
      return [];
    }
  }

  _getSeverity(type) {
    const severityMap = {
      tabSwitch: 'medium',
      fullscreenExit: 'high',
      faceAbsent: 'high',
      copyPaste: 'high',
      rightClick: 'low',
    };
    return severityMap[type] || 'low';
  }

  _calculateIntegrity(violations) {
    if (!violations) return 100;
    const total =
      (violations.tabSwitches || 0) * 10 +
      (violations.fullscreenExits || 0) * 15 +
      (violations.faceAbsent || 0) * 20;
    return Math.max(0, 100 - total);
  }
}

module.exports = new ProctoringLogService();
