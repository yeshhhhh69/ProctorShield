const redis = require('../config/redis');
const { v4: uuidv4 } = require('uuid');

class ExamSessionService {
  // Start a new exam session
  async startSession(studentId, examId, durationMinutes) {
    const sessionId = uuidv4();
    const sessionData = {
      sessionId,
      studentId,
      examId,
      startTime: Date.now(),
      durationMs: durationMinutes * 60 * 1000,
      status: 'active',
    };

    // Store session in Redis with TTL = exam duration + 5min buffer
    const ttl = (durationMinutes + 5) * 60;
    await redis.setex(
      `exam:session:${sessionId}`,
      ttl,
      JSON.stringify(sessionData)
    );

    // Track active session for this student
    await redis.setex(
      `exam:active:${studentId}`,
      ttl,
      sessionId
    );

    // Initialize violation counters
    await redis.hset(`violations:${sessionId}`, {
      tabSwitches: '0',
      fullscreenExits: '0',
      faceAbsent: '0',
      total: '0',
    });
    await redis.expire(`violations:${sessionId}`, ttl);

    return sessionData;
  }

  // Get session info
  async getSession(sessionId) {
    const data = await redis.get(`exam:session:${sessionId}`);
    return data ? JSON.parse(data) : null;
  }

  // Get active session for a student
  async getActiveSession(studentId) {
    const sessionId = await redis.get(`exam:active:${studentId}`);
    if (!sessionId) return null;
    return this.getSession(sessionId);
  }

  // Get time remaining
  async getTimeRemaining(sessionId) {
    const session = await this.getSession(sessionId);
    if (!session) return 0;
    const elapsed = Date.now() - session.startTime;
    const remaining = session.durationMs - elapsed;
    return Math.max(0, remaining);
  }

  // Increment violation counter
  async incrementViolation(sessionId, type) {
    await redis.hincrby(`violations:${sessionId}`, type, 1);
    await redis.hincrby(`violations:${sessionId}`, 'total', 1);
    return this.getViolations(sessionId);
  }

  // Get violation counts
  async getViolations(sessionId) {
    const violations = await redis.hgetall(`violations:${sessionId}`);
    return {
      tabSwitches: parseInt(violations.tabSwitches || '0'),
      fullscreenExits: parseInt(violations.fullscreenExits || '0'),
      faceAbsent: parseInt(violations.faceAbsent || '0'),
      total: parseInt(violations.total || '0'),
    };
  }

  // Auto-save answers to Redis
  async saveAnswers(sessionId, answers) {
    await redis.set(
      `exam:answers:${sessionId}`,
      JSON.stringify(answers)
    );
  }

  // Get cached answers
  async getAnswers(sessionId) {
    const data = await redis.get(`exam:answers:${sessionId}`);
    return data ? JSON.parse(data) : {};
  }

  // End session
  async endSession(sessionId, studentId) {
    const session = await this.getSession(sessionId);
    if (session) {
      session.status = 'completed';
      session.endTime = Date.now();
      await redis.set(
        `exam:session:${sessionId}`,
        JSON.stringify(session)
      );
    }
    await redis.del(`exam:active:${studentId}`);
    return session;
  }

  // Get all active sessions (for instructor monitoring)
  async getAllActiveSessions() {
    const keys = await redis.keys('exam:session:*');
    const sessions = [];
    for (const key of keys) {
      const data = await redis.get(key);
      if (data) {
        const session = JSON.parse(data);
        if (session.status === 'active') {
          session.violations = await this.getViolations(session.sessionId);
          session.timeRemaining = await this.getTimeRemaining(session.sessionId);
          sessions.push(session);
        }
      }
    }
    return sessions;
  }
}

module.exports = new ExamSessionService();
