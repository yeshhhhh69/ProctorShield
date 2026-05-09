// ===== Instructor Pages =====
function renderInstructorPage(app) {
  const links = [
    { page: 'dashboard', icon: '📊', label: 'Dashboard' },
    { page: 'courses', icon: '📚', label: 'Courses' },
    { page: 'exams', icon: '📝', label: 'Exams' },
    { page: 'monitor', icon: '👁️', label: 'Monitor' },
    { page: 'analytics', icon: '🔍', label: 'Analytics' },
  ];
  const pages = { dashboard: instrDashboard, courses: instrCourses, exams: instrExams, monitor: instrMonitor, analytics: instrAnalytics, 'exam-detail': instrExamDetail, reports: instrReports };
  const pageFn = pages[currentPage] || instrDashboard;
  app.innerHTML = getNavbar(links) + `<div class="container"><div id="pageContent"><div class="spinner"></div></div></div>`;
  pageFn();
}

async function instrDashboard() {
  try {
    const { stats } = await api('/api/analytics/dashboard');
    document.getElementById('pageContent').innerHTML = `
      <div class="page-header"><h1 class="page-title">Instructor Dashboard</h1><p class="page-subtitle">Welcome back, ${currentUser.name}</p></div>
      <div class="stats-grid mb-3">
        <div class="stat-card"><div class="stat-value">${stats.totalCourses}</div><div class="stat-label">Courses</div></div>
        <div class="stat-card"><div class="stat-value">${stats.totalExams}</div><div class="stat-label">Exams</div></div>
        <div class="stat-card"><div class="stat-value">${stats.totalStudents}</div><div class="stat-label">Students</div></div>
        <div class="stat-card"><div class="stat-value">${stats.totalSubmissions}</div><div class="stat-label">Submissions</div></div>
        <div class="stat-card"><div class="stat-value">${stats.flaggedSubmissions}</div><div class="stat-label">⚠️ Flagged</div></div>
      </div>
      <div class="dashboard-grid">
        <div class="card" onclick="navigate('courses')" style="cursor:pointer"><div class="card-title">📚 Manage Courses</div><div class="card-subtitle">Create and manage your courses</div></div>
        <div class="card" onclick="navigate('exams')" style="cursor:pointer"><div class="card-title">📝 Manage Exams</div><div class="card-subtitle">Create exams and add questions</div></div>
        <div class="card" onclick="navigate('monitor')" style="cursor:pointer"><div class="card-title">👁️ Live Monitor</div><div class="card-subtitle">Watch active exam sessions</div></div>
        <div class="card" onclick="navigate('analytics')" style="cursor:pointer"><div class="card-title">🔍 Analytics</div><div class="card-subtitle">View collusion detection & graph</div></div>
      </div>`;
  } catch (err) { document.getElementById('pageContent').innerHTML = `<p>Error: ${err.message}</p>`; }
}

async function instrCourses() {
  const pc = document.getElementById('pageContent');
  try {
    const { courses } = await api('/api/courses');
    pc.innerHTML = `
      <div class="page-header flex justify-between items-center"><div><h1 class="page-title">Courses</h1><p class="page-subtitle">Manage your courses</p></div>
        <button class="btn btn-primary" onclick="showCreateCourseModal()">+ New Course</button></div>
      <div class="features-grid">${courses.length === 0 ? '<p class="text-muted">No courses yet. Create your first course!</p>' :
        courses.map(c => `<div class="card">
          <div class="card-header"><div class="card-title">${c.name}</div><span class="badge badge-primary">${c.code}</span></div>
          <p class="text-sm text-muted mb-2">${c.description || 'No description'}</p>
          <div class="flex gap-2 text-xs text-muted"><span>👥 ${c.student_count} students</span><span>📝 ${c.exam_count} exams</span></div>
        </div>`).join('')}</div>
      <div class="modal-overlay" id="courseModal"><div class="modal" style="position:relative">
        <button class="modal-close" onclick="closeCourseModal()">&times;</button>
        <h2 class="modal-title">Create New Course</h2>
        <form onsubmit="createCourse(event)">
          <div class="form-group"><label class="form-label">Course Name</label><input class="form-input" id="courseName" required placeholder="Database Systems"></div>
          <div class="form-group"><label class="form-label">Course Code</label><input class="form-input" id="courseCode" required placeholder="CS301"></div>
          <div class="form-group"><label class="form-label">Description</label><textarea class="form-textarea" id="courseDesc" placeholder="Course description..."></textarea></div>
          <button type="submit" class="btn btn-primary w-full">Create Course</button>
        </form>
      </div></div>`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

function showCreateCourseModal() { document.getElementById('courseModal').classList.add('active'); }
function closeCourseModal() { document.getElementById('courseModal').classList.remove('active'); }

async function createCourse(e) {
  e.preventDefault();
  try {
    await api('/api/courses', { method: 'POST', body: JSON.stringify({
      name: document.getElementById('courseName').value,
      code: document.getElementById('courseCode').value,
      description: document.getElementById('courseDesc').value
    })});
    toast('Course created!');
    closeCourseModal();
    instrCourses();
  } catch (err) { toast(err.message, 'error'); }
}

async function instrExams() {
  const pc = document.getElementById('pageContent');
  try {
    const { exams } = await api('/api/exams');
    const { courses } = await api('/api/courses');
    pc.innerHTML = `
      <div class="page-header flex justify-between items-center"><div><h1 class="page-title">Exams</h1><p class="page-subtitle">Manage exams and questions</p></div>
        <button class="btn btn-primary" onclick="showCreateExamModal()">+ New Exam</button></div>
      ${exams.length === 0 ? '<p class="text-muted">No exams yet.</p>' : `<div class="features-grid">${exams.map(e => `<div class="card" style="cursor:pointer" onclick="navigate('exam-detail',{examId:${e.id}})">
        <div class="card-header"><div class="card-title">${e.title}</div>
          <span class="badge ${e.is_active ? 'badge-success' : 'badge-warning'}">${e.is_active ? 'Active' : 'Inactive'}</span></div>
        <p class="text-sm text-muted mb-1">${e.course_name} (${e.course_code})</p>
        <div class="flex gap-2 text-xs text-muted"><span>⏱️ ${e.duration_minutes}min</span><span>❓ ${e.question_count} Q</span><span>📄 ${e.submission_count} subs</span></div>
      </div>`).join('')}</div>`}
      <div class="modal-overlay" id="examModal"><div class="modal" style="position:relative">
        <button class="modal-close" onclick="closeExamModal()">&times;</button>
        <h2 class="modal-title">Create New Exam</h2>
        <form onsubmit="createExam(event)">
          <div class="form-group"><label class="form-label">Course</label>
            <select class="form-select" id="examCourse" required>${courses.map(c=>`<option value="${c.id}">${c.name} (${c.code})</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Exam Title</label><input class="form-input" id="examTitle" required placeholder="Midterm Exam"></div>
          <div class="form-group"><label class="form-label">Duration (minutes)</label><input type="number" class="form-input" id="examDuration" value="30" min="5" required></div>
          <div class="form-group"><label class="form-label">Max Tab Switches</label><input type="number" class="form-input" id="examMaxTab" value="3" min="1"></div>
          <button type="submit" class="btn btn-primary w-full">Create Exam</button>
        </form>
      </div></div>`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

function showCreateExamModal() { document.getElementById('examModal').classList.add('active'); }
function closeExamModal() { document.getElementById('examModal').classList.remove('active'); }

async function createExam(e) {
  e.preventDefault();
  try {
    await api('/api/exams', { method: 'POST', body: JSON.stringify({
      title: document.getElementById('examTitle').value,
      courseId: document.getElementById('examCourse').value,
      durationMinutes: parseInt(document.getElementById('examDuration').value),
      maxTabSwitches: parseInt(document.getElementById('examMaxTab').value)
    })});
    toast('Exam created!');
    closeExamModal();
    instrExams();
  } catch (err) { toast(err.message, 'error'); }
}

async function instrExamDetail() {
  const pc = document.getElementById('pageContent');
  const examId = window._pageData?.examId;
  if (!examId) return navigate('exams');
  try {
    const { exam } = await api(`/api/exams/${examId}`);
    pc.innerHTML = `
      <div class="page-header flex justify-between items-center">
        <div><h1 class="page-title">${exam.title}</h1><p class="page-subtitle">${exam.course_name} • ${exam.duration_minutes} minutes</p></div>
        <div class="flex gap-1">
          <button class="btn ${exam.is_active ? 'btn-danger' : 'btn-success'}" onclick="toggleExam(${exam.id})">${exam.is_active ? '⏹ Deactivate' : '▶ Activate'}</button>
          <button class="btn btn-secondary" onclick="navigate('reports',{examId:${exam.id}})">📊 Reports</button>
          <button class="btn btn-secondary" onclick="navigate('exams')">← Back</button>
        </div>
      </div>
      <div class="section">
        <div class="flex justify-between items-center mb-2"><h2 class="section-title">Questions (${exam.questions.length})</h2>
          <button class="btn btn-primary btn-sm" onclick="showAddQuestionModal(${exam.id})">+ Add Question</button></div>
        ${exam.questions.length === 0 ? '<p class="text-muted">No questions added yet.</p>' :
          exam.questions.map((q, i) => `<div class="question-card">
            <div class="question-number">Question ${i+1} • ${q.marks} mark(s)</div>
            <div class="question-text">${q.question_text}</div>
            <div class="options-list">
              ${['A','B','C','D'].map(opt => `<div class="option-item ${q.correct_option === opt ? 'selected' : ''}">
                <div class="option-letter">${opt}</div><span>${q['option_'+opt.toLowerCase()]}</span>
              </div>`).join('')}
            </div>
          </div>`).join('')}
      </div>
      <div class="modal-overlay" id="questionModal"><div class="modal" style="position:relative;max-height:90vh;overflow-y:auto">
        <button class="modal-close" onclick="closeQuestionModal()">&times;</button>
        <h2 class="modal-title">Add Question</h2>
        <form onsubmit="addQuestion(event,${exam.id})">
          <div class="form-group"><label class="form-label">Question Text</label><textarea class="form-textarea" id="qText" required></textarea></div>
          <div class="form-group"><label class="form-label">Option A</label><input class="form-input" id="qOptA" required></div>
          <div class="form-group"><label class="form-label">Option B</label><input class="form-input" id="qOptB" required></div>
          <div class="form-group"><label class="form-label">Option C</label><input class="form-input" id="qOptC" required></div>
          <div class="form-group"><label class="form-label">Option D</label><input class="form-input" id="qOptD" required></div>
          <div class="form-group"><label class="form-label">Correct Answer</label>
            <select class="form-select" id="qCorrect"><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option></select></div>
          <button type="submit" class="btn btn-primary w-full">Add Question</button>
        </form>
      </div></div>`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

function showAddQuestionModal() { document.getElementById('questionModal').classList.add('active'); }
function closeQuestionModal() { document.getElementById('questionModal').classList.remove('active'); }

async function addQuestion(e, examId) {
  e.preventDefault();
  try {
    await api(`/api/exams/${examId}/questions`, { method: 'POST', body: JSON.stringify({ questions: [{
      questionText: document.getElementById('qText').value,
      optionA: document.getElementById('qOptA').value, optionB: document.getElementById('qOptB').value,
      optionC: document.getElementById('qOptC').value, optionD: document.getElementById('qOptD').value,
      correctOption: document.getElementById('qCorrect').value, marks: 1
    }]})});
    toast('Question added!');
    closeQuestionModal();
    instrExamDetail();
  } catch (err) { toast(err.message, 'error'); }
}

async function toggleExam(examId) {
  try {
    const { exam } = await api(`/api/exams/${examId}/toggle`, { method: 'PUT' });
    toast(exam.is_active ? 'Exam activated!' : 'Exam deactivated!');
    instrExamDetail();
  } catch (err) { toast(err.message, 'error'); }
}

async function instrMonitor() {
  const pc = document.getElementById('pageContent');
  pc.innerHTML = `<div class="page-header"><h1 class="page-title">👁️ Live Monitoring</h1><p class="page-subtitle">Active exam sessions in real-time (via Redis)</p></div><div id="monitorContent"><div class="spinner"></div></div>`;
  async function refresh() {
    try {
      const { sessions } = await api('/api/proctor/active');
      document.getElementById('monitorContent').innerHTML = sessions.length === 0 ?
        '<div class="card text-center"><p class="text-muted">No active exam sessions right now.</p></div>' :
        `<div class="table-wrapper card"><table><thead><tr><th>Student</th><th>Exam</th><th>Time Left</th><th>Tab Switches</th><th>Fullscreen Exits</th><th>Face Absent</th><th>Status</th></tr></thead><tbody>${sessions.map(s => {
          const mins = Math.floor(s.timeRemaining / 60000);
          const secs = Math.floor((s.timeRemaining % 60000) / 1000);
          const v = s.violations;
          return `<tr><td>${s.studentId}</td><td>${s.examId}</td><td class="${mins < 5 ? 'danger' : ''}">${mins}:${String(secs).padStart(2,'0')}</td>
            <td>${v.tabSwitches}</td><td>${v.fullscreenExits}</td><td>${v.faceAbsent}</td>
            <td><span class="badge ${v.total > 5 ? 'badge-danger' : v.total > 2 ? 'badge-warning' : 'badge-success'}">${v.total > 5 ? 'Flagged' : v.total > 2 ? 'Warning' : 'Clean'}</span></td></tr>`;
        }).join('')}</tbody></table></div>`;
    } catch (err) { document.getElementById('monitorContent').innerHTML = `<p>Error: ${err.message}</p>`; }
  }
  refresh();
  window._monitorInterval = setInterval(refresh, 3000);
}

async function instrReports() {
  const pc = document.getElementById('pageContent');
  const examId = window._pageData?.examId;
  try {
    const { submissions } = examId ? await api(`/api/submissions?examId=${examId}`) : await api('/api/submissions');
    pc.innerHTML = `
      <div class="page-header flex justify-between items-center"><div><h1 class="page-title">📊 Proctoring Reports</h1><p class="page-subtitle">Exam submission reports (from CouchDB & PostgreSQL)</p></div>
        ${examId ? `<button class="btn btn-secondary" onclick="navigate('exam-detail',{examId:${examId}})">← Back to Exam</button>` : ''}</div>
      ${submissions.length === 0 ? '<p class="text-muted">No submissions yet.</p>' :
        `<div class="table-wrapper card"><table><thead><tr><th>Student</th><th>Exam</th><th>Score</th><th>Violations</th><th>Status</th><th>Submitted</th></tr></thead><tbody>${submissions.map(s => 
          `<tr><td>${s.student_name || 'You'}</td><td>${s.exam_title}</td>
            <td>${s.score}/${s.total_marks} (${s.total_marks > 0 ? ((s.score/s.total_marks)*100).toFixed(0) : 0}%)</td>
            <td>${s.violation_count}</td>
            <td><span class="badge ${s.status==='flagged'?'badge-danger':s.status==='submitted'?'badge-success':'badge-warning'}">${s.status}</span></td>
            <td class="text-sm text-muted">${s.submitted_at ? new Date(s.submitted_at).toLocaleString() : 'In progress'}</td></tr>`
        ).join('')}</tbody></table></div>`}`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

async function instrAnalytics() {
  const pc = document.getElementById('pageContent');
  pc.innerHTML = `
    <div class="page-header"><h1 class="page-title">🔍 Analytics & Collusion Detection</h1><p class="page-subtitle">Powered by Neo4j graph database</p></div>
    <div class="section"><h2 class="section-title">Relationship Graph</h2>
      <div class="graph-container" id="graphCanvas"><div class="spinner"></div></div></div>
    <div class="section"><h2 class="section-title">⚠️ Flagged Collusion Pairs</h2><div id="flaggedList"><div class="spinner"></div></div></div>`;
  
  try {
    const graph = await api('/api/analytics/graph');
    drawGraph(graph);
  } catch (err) { document.getElementById('graphCanvas').innerHTML = `<p class="text-muted" style="padding:20px">Could not load graph: ${err.message}</p>`; }
  
  try {
    const { flaggedPairs } = await api('/api/analytics/flagged');
    document.getElementById('flaggedList').innerHTML = flaggedPairs.length === 0 ?
      '<p class="text-muted">No collusion detected yet.</p>' :
      `<div class="table-wrapper card"><table><thead><tr><th>Student 1</th><th>Student 2</th><th>Exam</th><th>Similarity</th><th>Reason</th></tr></thead><tbody>${flaggedPairs.map(f =>
        `<tr><td>${f.student1.name}</td><td>${f.student2.name}</td><td>${f.examId}</td><td><span class="badge badge-danger">${f.similarity}%</span></td><td>${f.reason}</td></tr>`
      ).join('')}</tbody></table></div>`;
  } catch (err) { document.getElementById('flaggedList').innerHTML = `<p>Error: ${err.message}</p>`; }
}

// Simple canvas graph drawing
function drawGraph(data) {
  const container = document.getElementById('graphCanvas');
  const canvas = document.createElement('canvas');
  container.innerHTML = '';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  canvas.width = container.clientWidth;
  canvas.height = container.clientHeight;

  if (!data.nodes || data.nodes.length === 0) {
    ctx.fillStyle = '#64748b'; ctx.font = '16px Inter';
    ctx.fillText('No graph data available. Add courses and enroll students.', 40, canvas.height / 2);
    return;
  }

  const colors = { Student: '#6C63FF', Instructor: '#FF6584', Course: '#43E97B', Exam: '#F7971E' };
  const positions = new Map();
  const cx = canvas.width / 2, cy = canvas.height / 2;

  data.nodes.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / data.nodes.length;
    const r = Math.min(cx, cy) * 0.7;
    positions.set(n.id, { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), ...n });
  });

  // Draw edges
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 1;
  data.edges.forEach(e => {
    const s = positions.get(e.source), t = positions.get(e.target);
    if (s && t) { ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(t.x, t.y); ctx.stroke(); }
  });

  // Draw nodes
  data.nodes.forEach(n => {
    const p = positions.get(n.id);
    const color = colors[n.type] || '#6C63FF';
    ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.fillStyle = '#f1f5f9'; ctx.font = '11px Inter'; ctx.textAlign = 'center';
    ctx.fillText(n.label || n.id, p.x, p.y + 28);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '8px Inter';
    ctx.fillText(n.type, p.x, p.y + 40);
  });

  // Legend
  let ly = 20;
  Object.entries(colors).forEach(([label, color]) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(20, ly, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#94a3b8'; ctx.font = '11px Inter'; ctx.textAlign = 'left';
    ctx.fillText(label, 32, ly + 4); ly += 20;
  });
}
