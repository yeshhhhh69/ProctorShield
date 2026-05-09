const { driver } = require('../config/neo4j');

class CollusionDetectorService {
  // Create or update a student node
  async upsertStudent(userId, name, email) {
    const session = driver.session();
    try {
      await session.run(
        `MERGE (s:Student {userId: $userId})
         SET s.name = $name, s.email = $email, s.updatedAt = datetime()`,
        { userId: userId.toString(), name, email }
      );
    } finally {
      await session.close();
    }
  }

  // Create or update an instructor node
  async upsertInstructor(userId, name, email) {
    const session = driver.session();
    try {
      await session.run(
        `MERGE (i:Instructor {userId: $userId})
         SET i.name = $name, i.email = $email, i.updatedAt = datetime()`,
        { userId: userId.toString(), name, email }
      );
    } finally {
      await session.close();
    }
  }

  // Create a course node and link to instructor
  async createCourse(courseId, name, code, instructorId) {
    const session = driver.session();
    try {
      await session.run(
        `MERGE (c:Course {courseId: $courseId})
         SET c.name = $name, c.code = $code
         WITH c
         MATCH (i:Instructor {userId: $instructorId})
         MERGE (i)-[:TEACHES]->(c)`,
        { courseId: courseId.toString(), name, code, instructorId: instructorId.toString() }
      );
    } finally {
      await session.close();
    }
  }

  // Enroll student in course
  async enrollStudent(studentId, courseId) {
    const session = driver.session();
    try {
      await session.run(
        `MATCH (s:Student {userId: $studentId})
         MATCH (c:Course {courseId: $courseId})
         MERGE (s)-[:ENROLLED_IN]->(c)`,
        { studentId: studentId.toString(), courseId: courseId.toString() }
      );
    } finally {
      await session.close();
    }
  }

  // Create exam node and link to course
  async createExam(examId, title, courseId) {
    const session = driver.session();
    try {
      await session.run(
        `MERGE (e:Exam {examId: $examId})
         SET e.title = $title
         WITH e
         MATCH (c:Course {courseId: $courseId})
         MERGE (c)-[:HAS_EXAM]->(e)`,
        { examId: examId.toString(), title, courseId: courseId.toString() }
      );
    } finally {
      await session.close();
    }
  }

  // Record that a student took an exam with violation data
  async recordExamAttempt(studentId, examId, score, violations, answers) {
    const session = driver.session();
    try {
      await session.run(
        `MATCH (s:Student {userId: $studentId})
         MATCH (e:Exam {examId: $examId})
         MERGE (s)-[t:TOOK_EXAM]->(e)
         SET t.score = $score,
             t.violations = $violations,
             t.answersHash = $answersHash,
             t.takenAt = datetime()`,
        {
          studentId: studentId.toString(),
          examId: examId.toString(),
          score,
          violations,
          answersHash: JSON.stringify(answers),
        }
      );
    } finally {
      await session.close();
    }
  }

  // Flag suspicious pair of students
  async flagSuspiciousPair(studentId1, studentId2, examId, similarity, reason) {
    const session = driver.session();
    try {
      await session.run(
        `MATCH (s1:Student {userId: $studentId1})
         MATCH (s2:Student {userId: $studentId2})
         MERGE (s1)-[r:SUSPECTED_COLLUSION]-(s2)
         SET r.examId = $examId,
             r.similarity = $similarity,
             r.reason = $reason,
             r.detectedAt = datetime()`,
        {
          studentId1: studentId1.toString(),
          studentId2: studentId2.toString(),
          examId: examId.toString(),
          similarity,
          reason,
        }
      );
    } finally {
      await session.close();
    }
  }

  // Detect collusion — find students with similar answer patterns in an exam
  async detectCollusion(examId) {
    const session = driver.session();
    try {
      const result = await session.run(
        `MATCH (s1:Student)-[t1:TOOK_EXAM]->(e:Exam {examId: $examId})<-[t2:TOOK_EXAM]-(s2:Student)
         WHERE s1.userId < s2.userId AND t1.answersHash = t2.answersHash
         RETURN s1.name AS student1, s1.userId AS id1,
                s2.name AS student2, s2.userId AS id2,
                t1.score AS score1, t2.score AS score2,
                e.title AS examTitle`,
        { examId: examId.toString() }
      );
      return result.records.map((r) => ({
        student1: { id: r.get('id1'), name: r.get('student1') },
        student2: { id: r.get('id2'), name: r.get('student2') },
        score1: r.get('score1'),
        score2: r.get('score2'),
        examTitle: r.get('examTitle'),
        similarity: 100,
        reason: 'Identical answer patterns',
      }));
    } finally {
      await session.close();
    }
  }

  // Get all relationships for visualization
  async getRelationshipGraph() {
    const session = driver.session();
    try {
      const result = await session.run(
        `MATCH (n)-[r]->(m)
         RETURN labels(n) AS sourceLabels, n.name AS sourceName, n.userId AS sourceId, n.courseId AS sourceCourseId,
                type(r) AS relationship, properties(r) AS relProps,
                labels(m) AS targetLabels, m.name AS targetName, m.userId AS targetId, m.courseId AS targetCourseId, m.examId AS targetExamId
         LIMIT 200`
      );

      const nodes = new Map();
      const edges = [];

      result.records.forEach((r) => {
        const sourceId = r.get('sourceId') || r.get('sourceCourseId') || r.get('sourceName');
        const targetId = r.get('targetId') || r.get('targetCourseId') || r.get('targetExamId') || r.get('targetName');

        if (sourceId && !nodes.has(sourceId)) {
          nodes.set(sourceId, {
            id: sourceId,
            label: r.get('sourceName') || sourceId,
            type: r.get('sourceLabels')[0],
          });
        }

        if (targetId && !nodes.has(targetId)) {
          nodes.set(targetId, {
            id: targetId,
            label: r.get('targetName') || targetId,
            type: r.get('targetLabels')[0],
          });
        }

        if (sourceId && targetId) {
          edges.push({
            source: sourceId,
            target: targetId,
            relationship: r.get('relationship'),
            properties: r.get('relProps'),
          });
        }
      });

      return { nodes: Array.from(nodes.values()), edges };
    } finally {
      await session.close();
    }
  }

  // Get student's course network
  async getStudentNetwork(studentId) {
    const session = driver.session();
    try {
      const result = await session.run(
        `MATCH (s:Student {userId: $studentId})-[:ENROLLED_IN]->(c:Course)<-[:ENROLLED_IN]-(peer:Student)
         OPTIONAL MATCH (s)-[col:SUSPECTED_COLLUSION]-(peer)
         RETURN s.name AS studentName, peer.name AS peerName, peer.userId AS peerId,
                c.name AS courseName, c.courseId AS courseId,
                col IS NOT NULL AS isSuspicious
         ORDER BY c.name`,
        { studentId: studentId.toString() }
      );

      return result.records.map((r) => ({
        studentName: r.get('studentName'),
        peerName: r.get('peerName'),
        peerId: r.get('peerId'),
        courseName: r.get('courseName'),
        courseId: r.get('courseId'),
        isSuspicious: r.get('isSuspicious'),
      }));
    } finally {
      await session.close();
    }
  }

  // Get flagged students (collusion suspects)
  async getFlaggedStudents() {
    const session = driver.session();
    try {
      const result = await session.run(
        `MATCH (s1:Student)-[r:SUSPECTED_COLLUSION]-(s2:Student)
         WHERE s1.userId < s2.userId
         RETURN s1.name AS student1, s1.userId AS id1,
                s2.name AS student2, s2.userId AS id2,
                r.examId AS examId, r.similarity AS similarity, r.reason AS reason
         ORDER BY r.similarity DESC`
      );

      return result.records.map((r) => ({
        student1: { id: r.get('id1'), name: r.get('student1') },
        student2: { id: r.get('id2'), name: r.get('student2') },
        examId: r.get('examId'),
        similarity: r.get('similarity'),
        reason: r.get('reason'),
      }));
    } finally {
      await session.close();
    }
  }
}

module.exports = new CollusionDetectorService();
