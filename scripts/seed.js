require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../config/postgres');
const redis = require('../config/redis');
const { couch, initCouchDB } = require('../config/couchdb');
const { driver, initNeo4j } = require('../config/neo4j');
const collusionDetector = require('../services/collusionDetector');
const proctoringLog = require('../services/proctoringLog');

async function seed() {
  console.log('🌱 Seeding databases...\n');

  // --- PostgreSQL ---
  console.log('📦 Seeding PostgreSQL...');
  const salt = await bcrypt.genSalt(10);
  const hash = await bcrypt.hash('password123', salt);

  // Create instructor
  const inst = await pool.query(
    "INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES ('Dr. Sarah Chen', 'sarah@university.edu', $1, 'instructor', '#6C63FF') ON CONFLICT (email) DO UPDATE SET name = 'Dr. Sarah Chen' RETURNING id",
    [hash]
  );
  const instructorId = inst.rows[0].id;

  // Create students
  const students = [
    ['Alice Johnson', 'alice@student.edu', '#FF6584'],
    ['Bob Williams', 'bob@student.edu', '#43E97B'],
    ['Charlie Brown', 'charlie@student.edu', '#F7971E'],
    ['Diana Ross', 'diana@student.edu', '#00C9FF'],
    ['Eve Martinez', 'eve@student.edu', '#FC5C7D'],
  ];
  const studentIds = [];
  for (const [name, email, color] of students) {
    const r = await pool.query(
      "INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES ($1, $2, $3, 'student', $4) ON CONFLICT (email) DO UPDATE SET name = $1 RETURNING id",
      [name, email, hash, color]
    );
    studentIds.push(r.rows[0].id);
  }

  // Create courses
  const courses = [
    ['Database Systems', 'CS301', 'Advanced database concepts and design'],
    ['Data Structures', 'CS201', 'Fundamental data structures and algorithms'],
  ];
  const courseIds = [];
  for (const [name, code, desc] of courses) {
    const r = await pool.query(
      'INSERT INTO courses (name, code, description, instructor_id) VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO UPDATE SET name = $1 RETURNING id',
      [name, code, desc, instructorId]
    );
    courseIds.push(r.rows[0].id);
  }

  // Enroll all students in both courses
  for (const sid of studentIds) {
    for (const cid of courseIds) {
      await pool.query(
        'INSERT INTO enrollments (student_id, course_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [sid, cid]
      );
    }
  }

  // Create exams
  const exam1 = await pool.query(
    "INSERT INTO exams (title, description, course_id, duration_minutes, total_marks, max_tab_switches, is_active) VALUES ('Midterm: SQL & NoSQL', 'Covers relational and NoSQL database concepts', $1, 30, 5, 3, true) ON CONFLICT DO NOTHING RETURNING id",
    [courseIds[0]]
  );
  const exam2 = await pool.query(
    "INSERT INTO exams (title, description, course_id, duration_minutes, total_marks, max_tab_switches, is_active) VALUES ('Quiz: Trees & Graphs', 'Quick quiz on tree and graph data structures', $1, 15, 5, 2, true) ON CONFLICT DO NOTHING RETURNING id",
    [courseIds[1]]
  );

  const examId1 = exam1.rows[0]?.id;
  const examId2 = exam2.rows[0]?.id;

  // Add questions to exam 1
  if (examId1) {
    const q1 = [
      ['Which of the following is a NoSQL database?', 'MySQL', 'PostgreSQL', 'MongoDB', 'Oracle', 'C', 1],
      ['What does ACID stand for in database context?', 'Atomicity, Consistency, Isolation, Durability', 'Advanced Computing In Databases', 'Automated Concurrent Index Design', 'All Connections In Database', 'A', 1],
      ['Which query language is used by Neo4j?', 'SQL', 'Cypher', 'GraphQL', 'SPARQL', 'B', 1],
      ['Redis is primarily used as a:', 'Relational database', 'Document store', 'In-memory data store', 'Graph database', 'C', 1],
      ['CouchDB stores data in which format?', 'Tables', 'JSON documents', 'Key-value pairs', 'Graphs', 'B', 1],
    ];
    for (let i = 0; i < q1.length; i++) {
      const [text, a, b, c, d, correct, marks] = q1[i];
      await pool.query(
        'INSERT INTO questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, question_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [examId1, text, a, b, c, d, correct, marks, i + 1]
      );
    }
  }

  if (examId2) {
    const q2 = [
      ['What is the time complexity of binary search?', 'O(n)', 'O(log n)', 'O(n²)', 'O(1)', 'B', 1],
      ['Which traversal visits root first?', 'Inorder', 'Postorder', 'Preorder', 'Level-order', 'C', 1],
      ['A graph with no cycles is called:', 'Complete graph', 'Tree', 'Multigraph', 'Bipartite graph', 'B', 1],
      ['BFS uses which data structure?', 'Stack', 'Queue', 'Heap', 'Array', 'B', 1],
      ['What is the maximum edges in a simple undirected graph with n vertices?', 'n', 'n-1', 'n(n-1)/2', '2n', 'C', 1],
    ];
    for (let i = 0; i < q2.length; i++) {
      const [text, a, b, c, d, correct, marks] = q2[i];
      await pool.query(
        'INSERT INTO questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, question_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [examId2, text, a, b, c, d, correct, marks, i + 1]
      );
    }
  }

  console.log('  ✅ Users, courses, exams, questions seeded\n');

  // --- Neo4j ---
  console.log('📦 Seeding Neo4j...');
  await collusionDetector.upsertInstructor(instructorId.toString(), 'Dr. Sarah Chen', 'sarah@university.edu');
  for (let i = 0; i < students.length; i++) {
    await collusionDetector.upsertStudent(studentIds[i].toString(), students[i][0], students[i][1]);
  }
  for (let i = 0; i < courses.length; i++) {
    await collusionDetector.createCourse(courseIds[i].toString(), courses[i][0], courses[i][1], instructorId.toString());
  }
  for (const sid of studentIds) {
    for (const cid of courseIds) {
      await collusionDetector.enrollStudent(sid.toString(), cid.toString());
    }
  }
  if (examId1) await collusionDetector.createExam(examId1.toString(), 'Midterm: SQL & NoSQL', courseIds[0].toString());
  if (examId2) await collusionDetector.createExam(examId2.toString(), 'Quiz: Trees & Graphs', courseIds[1].toString());
  console.log('  ✅ Neo4j nodes and relationships created\n');

  // --- CouchDB ---
  console.log('📦 Seeding CouchDB...');
  await initCouchDB();
  console.log('  ✅ CouchDB databases ready\n');

  // --- Redis ---
  console.log('📦 Testing Redis...');
  await redis.set('proctorshield:test', 'alive');
  await redis.del('proctorshield:test');
  console.log('  ✅ Redis ready\n');

  console.log('═══════════════════════════════════════');
  console.log('🎉 All databases seeded successfully!');
  console.log('═══════════════════════════════════════');
  console.log('\n📧 Login credentials:');
  console.log('  Instructor: sarah@university.edu / password123');
  console.log('  Student:    alice@student.edu / password123');
  console.log('  Student:    bob@student.edu / password123\n');

  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
