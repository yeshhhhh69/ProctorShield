const neo4j = require('neo4j-driver');

const driver = neo4j.driver(
  process.env.NEO4J_URI || 'bolt://localhost:7687',
  neo4j.auth.basic(
    process.env.NEO4J_USER || 'neo4j',
    process.env.NEO4J_PASSWORD || 'neo4jpassword'
  ),
  {
    maxConnectionPoolSize: 50,
    connectionAcquisitionTimeout: 2000,
    disableLosslessIntegers: true,
  }
);

// Initialize Neo4j constraints and indexes
async function initNeo4j() {
  const session = driver.session();
  try {
    // Create constraints
    await session.run(
      'CREATE CONSTRAINT IF NOT EXISTS FOR (s:Student) REQUIRE s.userId IS UNIQUE'
    );
    await session.run(
      'CREATE CONSTRAINT IF NOT EXISTS FOR (i:Instructor) REQUIRE i.userId IS UNIQUE'
    );
    await session.run(
      'CREATE CONSTRAINT IF NOT EXISTS FOR (c:Course) REQUIRE c.courseId IS UNIQUE'
    );
    await session.run(
      'CREATE CONSTRAINT IF NOT EXISTS FOR (e:Exam) REQUIRE e.examId IS UNIQUE'
    );

    // Create indexes
    await session.run(
      'CREATE INDEX IF NOT EXISTS FOR (s:Student) ON (s.name)'
    );
    await session.run(
      'CREATE INDEX IF NOT EXISTS FOR (c:Course) ON (c.name)'
    );

    console.log('✅ Neo4j constraints and indexes created');
  } catch (err) {
    console.error('❌ Neo4j init error:', err.message);
  } finally {
    await session.close();
  }
}

module.exports = { driver, initNeo4j };
