const nano = require('nano');

const couchdbUrl = process.env.COUCHDB_URL || 'http://admin:admin@localhost:5984';
const couch = nano(couchdbUrl);

const dbLogs = couch.db.use(process.env.COUCHDB_DB_LOGS || 'proctoring_logs');
const dbReports = couch.db.use(process.env.COUCHDB_DB_REPORTS || 'exam_reports');

// Initialize CouchDB databases (create if not exist)
async function initCouchDB() {
  const dbNames = [
    process.env.COUCHDB_DB_LOGS || 'proctoring_logs',
    process.env.COUCHDB_DB_REPORTS || 'exam_reports',
  ];

  for (const dbName of dbNames) {
    try {
      await couch.db.create(dbName);
      console.log(`✅ CouchDB database '${dbName}' created`);
    } catch (err) {
      if (err.statusCode === 412) {
        // Database already exists
        console.log(`✅ CouchDB database '${dbName}' already exists`);
      } else {
        console.error(`❌ CouchDB error creating '${dbName}':`, err.message);
      }
    }
  }

  // Create design documents for views
  try {
    const logsDb = couch.db.use(process.env.COUCHDB_DB_LOGS || 'proctoring_logs');
    await logsDb.insert({
      _id: '_design/violations',
      views: {
        by_session: {
          map: 'function(doc) { if (doc.sessionId) { emit(doc.sessionId, doc); } }',
        },
        by_student: {
          map: 'function(doc) { if (doc.studentId) { emit(doc.studentId, doc); } }',
        },
        by_exam: {
          map: 'function(doc) { if (doc.examId) { emit(doc.examId, doc); } }',
        },
        by_type: {
          map: 'function(doc) { if (doc.type) { emit(doc.type, 1); } }',
          reduce: '_count',
        },
      },
    });
    console.log('✅ CouchDB design documents created');
  } catch (err) {
    if (err.statusCode === 409) {
      console.log('✅ CouchDB design documents already exist');
    } else {
      console.error('❌ CouchDB design doc error:', err.message);
    }
  }

  try {
    const reportsDb = couch.db.use(process.env.COUCHDB_DB_REPORTS || 'exam_reports');
    await reportsDb.insert({
      _id: '_design/reports',
      views: {
        by_student: {
          map: 'function(doc) { if (doc.studentId) { emit(doc.studentId, doc); } }',
        },
        by_exam: {
          map: 'function(doc) { if (doc.examId) { emit(doc.examId, doc); } }',
        },
        by_status: {
          map: 'function(doc) { if (doc.status) { emit(doc.status, 1); } }',
          reduce: '_count',
        },
      },
    });
  } catch (err) {
    if (err.statusCode !== 409) {
      console.error('❌ CouchDB reports design doc error:', err.message);
    }
  }
}

module.exports = { couch, dbLogs, dbReports, initCouchDB };
