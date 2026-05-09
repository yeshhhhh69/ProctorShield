// ===== Student Pages =====
function renderStudentPage(app) {
  // Clear monitoring interval if was on instructor page
  if (window._monitorInterval) { clearInterval(window._monitorInterval); window._monitorInterval = null; }
  
  const links = [
    { page: 'dashboard', icon: '📊', label: 'Dashboard' },
    { page: 'courses', icon: '📚', label: 'Courses' },
    { page: 'exams', icon: '📝', label: 'My Exams' },
    { page: 'results', icon: '📄', label: 'Results' },
  ];

  if (currentPage === 'take-exam') {
    // Exam page has no navbar (fullscreen)
    app.innerHTML = '<div id="pageContent"><div class="spinner"></div></div>';
    studentTakeExam();
    return;
  }

  const pages = { dashboard: studentDashboard, courses: studentCourses, exams: studentExams, results: studentResults };
  const pageFn = pages[currentPage] || studentDashboard;
  app.innerHTML = getNavbar(links) + '<div class="container"><div id="pageContent"><div class="spinner"></div></div></div>';
  pageFn();
}

async function studentDashboard() {
  try {
    const { stats } = await api('/api/analytics/dashboard');
    document.getElementById('pageContent').innerHTML = `
      <div class="page-header"><h1 class="page-title">Student Dashboard</h1><p class="page-subtitle">Welcome, ${currentUser.name}</p></div>
      <div class="stats-grid mb-3">
        <div class="stat-card"><div class="stat-value">${stats.enrolledCourses}</div><div class="stat-label">Enrolled Courses</div></div>
        <div class="stat-card"><div class="stat-value">${stats.examsTaken}</div><div class="stat-label">Exams Taken</div></div>
        <div class="stat-card"><div class="stat-value">${stats.avgScore}%</div><div class="stat-label">Average Score</div></div>
      </div>
      <div class="dashboard-grid">
        <div class="card" onclick="navigate('courses')" style="cursor:pointer"><div class="card-title">📚 Browse Courses</div><div class="card-subtitle">Enroll in available courses</div></div>
        <div class="card" onclick="navigate('exams')" style="cursor:pointer"><div class="card-title">📝 My Exams</div><div class="card-subtitle">View and take active exams</div></div>
      </div>`;
  } catch (err) { document.getElementById('pageContent').innerHTML = `<p>Error: ${err.message}</p>`; }
}

async function studentCourses() {
  const pc = document.getElementById('pageContent');
  try {
    const { courses } = await api('/api/courses');
    pc.innerHTML = `
      <div class="page-header"><h1 class="page-title">📚 Courses</h1><p class="page-subtitle">Browse and enroll in courses</p></div>
      <div class="features-grid">${courses.map(c => `<div class="card">
        <div class="card-header"><div class="card-title">${c.name}</div><span class="badge badge-primary">${c.code}</span></div>
        <p class="text-sm text-muted mb-1">By ${c.instructor_name || 'Unknown'}</p>
        <p class="text-sm text-muted mb-2">${c.description || ''}</p>
        <div class="flex gap-1 items-center">
          <span class="text-xs text-muted">👥 ${c.student_count} students</span>
          ${c.is_enrolled ? `<button class="btn btn-danger btn-sm" onclick="unenroll(${c.id})">Unenroll</button>` :
            `<button class="btn btn-success btn-sm" onclick="enroll(${c.id})">Enroll</button>`}
        </div>
      </div>`).join('')}</div>`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

async function enroll(courseId) {
  try {
    await api(`/api/courses/${courseId}/enroll`, { method: 'POST' });
    toast('Enrolled successfully!');
    studentCourses();
  } catch (err) { toast(err.message, 'error'); }
}

async function unenroll(courseId) {
  try {
    await api(`/api/courses/${courseId}/unenroll`, { method: 'POST' });
    toast('Unenrolled');
    studentCourses();
  } catch (err) { toast(err.message, 'error'); }
}

async function studentExams() {
  const pc = document.getElementById('pageContent');
  try {
    const { exams } = await api('/api/exams');
    pc.innerHTML = `
      <div class="page-header"><h1 class="page-title">📝 My Exams</h1><p class="page-subtitle">Available exams from enrolled courses</p></div>
      ${exams.length === 0 ? '<p class="text-muted">No exams available. Enroll in a course first.</p>' :
        `<div class="features-grid">${exams.map(e => `<div class="card">
          <div class="card-header"><div class="card-title">${e.title}</div>
            <span class="badge ${e.is_active ? 'badge-success' : 'badge-warning'}">${e.is_active ? 'Active' : 'Closed'}</span></div>
          <p class="text-sm text-muted mb-1">${e.course_name}</p>
          <div class="flex gap-2 text-xs text-muted mb-2"><span>⏱️ ${e.duration_minutes} min</span><span>❓ ${e.question_count} questions</span></div>
          ${e.is_submitted ? '<span class="badge badge-info">Submitted</span>' :
            e.is_active ? `<button class="btn btn-primary btn-sm" onclick="startExam(${e.id})">▶ Take Exam</button>` :
            '<span class="text-xs text-muted">Not available</span>'}
        </div>`).join('')}</div>`}`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

async function studentResults() {
  const pc = document.getElementById('pageContent');
  try {
    const { submissions } = await api('/api/submissions');
    pc.innerHTML = `
      <div class="page-header"><h1 class="page-title">📄 My Results</h1><p class="page-subtitle">Past exam submissions and proctoring reports</p></div>
      ${submissions.length === 0 ? '<p class="text-muted">No results yet.</p>' :
        `<div class="table-wrapper card"><table><thead><tr><th>Exam</th><th>Course</th><th>Score</th><th>Violations</th><th>Status</th><th>Date</th></tr></thead><tbody>${submissions.map(s =>
          `<tr><td>${s.exam_title}</td><td>${s.course_name || '-'}</td>
            <td>${s.score}/${s.total_marks} (${s.total_marks > 0 ? ((s.score/s.total_marks)*100).toFixed(0) : 0}%)</td>
            <td>${s.violation_count}</td>
            <td><span class="badge ${s.status==='flagged'?'badge-danger':s.status==='submitted'?'badge-success':'badge-warning'}">${s.status}</span></td>
            <td class="text-sm text-muted">${s.submitted_at ? new Date(s.submitted_at).toLocaleString() : 'In progress'}</td></tr>`
        ).join('')}</tbody></table></div>`}`;
  } catch (err) { pc.innerHTML = `<p>Error: ${err.message}</p>`; }
}

// ===== Exam Taking with Proctoring =====
let examState = { sessionId: null, examId: null, answers: {}, questions: [], violations: { tabSwitches: 0, fullscreenExits: 0, faceAbsent: 0 }, timeRemaining: 0, timer: null, autoSaveTimer: null };

async function startExam(examId) {
  try {
    const data = await api('/api/submissions/start', { method: 'POST', body: JSON.stringify({ examId }) });
    const { exam } = await api(`/api/exams/${examId}`);
    examState.sessionId = data.session.sessionId;
    examState.examId = examId;
    examState.questions = exam.questions;
    examState.answers = data.answers || {};
    examState.timeRemaining = data.timeRemaining;
    navigate('take-exam');
  } catch (err) { toast(err.message, 'error'); }
}

function studentTakeExam() {
  const pc = document.getElementById('pageContent');
  renderExamUI(pc);
  startProctoring();
  startTimerCountdown();
  startAutoSave();
}

function renderExamUI(pc) {
  const q = examState.questions;
  pc.innerHTML = `
    <div class="exam-header">
      <div><strong>Proctored Exam</strong><span class="text-sm text-muted ml-2">${q.length} questions</span></div>
      <div class="exam-timer" id="examTimer">${formatTime(examState.timeRemaining)}</div>
      <div class="violation-counter" id="violationCounter">
        ⚠️ Violations: <strong id="violationCount">${examState.violations.tabSwitches + examState.violations.fullscreenExits + examState.violations.faceAbsent}</strong>
      </div>
      <button class="btn btn-primary btn-sm" onclick="submitExam()">Submit Exam</button>
    </div>
    <div style="padding:20px 0">${q.map((question, i) => `
      <div class="question-card">
        <div class="question-number">Question ${i + 1} of ${q.length} • ${question.marks} mark(s)</div>
        <div class="question-text">${question.question_text}</div>
        <div class="options-list">
          ${['A', 'B', 'C', 'D'].map(opt => `
            <label class="option-item ${examState.answers[question.id] === opt ? 'selected' : ''}" onclick="selectAnswer(${question.id},'${opt}',this)">
              <input type="radio" name="q${question.id}" value="${opt}" ${examState.answers[question.id] === opt ? 'checked' : ''}>
              <div class="option-letter">${opt}</div>
              <span>${question['option_' + opt.toLowerCase()]}</span>
            </label>`).join('')}
        </div>
      </div>`).join('')}
    </div>
    <div style="text-align:center;padding:20px">
      <button class="btn btn-primary btn-lg" onclick="submitExam()">📤 Submit Exam</button>
    </div>
    <div class="webcam-container" id="webcamContainer">
      <video id="webcamVideo" autoplay muted playsinline></video>
      <div class="webcam-status active" id="webcamStatus">● LIVE</div>
    </div>`;
}

function selectAnswer(qId, opt, el) {
  examState.answers[qId] = opt;
  // Update UI
  el.parentElement.querySelectorAll('.option-item').forEach(o => o.classList.remove('selected'));
  el.classList.add('selected');
}

function formatTime(ms) {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function startTimerCountdown() {
  examState.timer = setInterval(() => {
    examState.timeRemaining -= 1000;
    const el = document.getElementById('examTimer');
    if (el) {
      el.textContent = formatTime(examState.timeRemaining);
      if (examState.timeRemaining < 60000) el.className = 'exam-timer danger';
      else if (examState.timeRemaining < 300000) el.className = 'exam-timer warning';
    }
    if (examState.timeRemaining <= 0) { clearInterval(examState.timer); submitExam(); }
  }, 1000);
}

function startAutoSave() {
  examState.autoSaveTimer = setInterval(() => {
    api('/api/submissions/save', { method: 'POST', body: JSON.stringify({
      sessionId: examState.sessionId, answers: examState.answers
    })}).catch(() => {});
  }, 10000);
}

function startProctoring() {
  // Tab switch detection
  document.addEventListener('visibilitychange', handleVisibility);
  // Fullscreen detection
  document.addEventListener('fullscreenchange', handleFullscreen);
  // Start webcam
  startWebcam();
  // Try to enter fullscreen
  document.documentElement.requestFullscreen?.().catch(() => {});
}

function handleVisibility() {
  if (document.hidden && examState.sessionId) {
    examState.violations.tabSwitches++;
    updateViolationUI();
    api('/api/proctor/violation', { method: 'POST', body: JSON.stringify({
      sessionId: examState.sessionId, violationType: 'tabSwitches', details: { timestamp: Date.now() }
    })}).catch(() => {});
    showViolationWarning('Tab switch detected! Please stay on the exam page.');
  }
}

function handleFullscreen() {
  if (!document.fullscreenElement && examState.sessionId) {
    examState.violations.fullscreenExits++;
    updateViolationUI();
    api('/api/proctor/violation', { method: 'POST', body: JSON.stringify({
      sessionId: examState.sessionId, violationType: 'fullscreenExits', details: { timestamp: Date.now() }
    })}).catch(() => {});
  }
}

async function startWebcam() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    const video = document.getElementById('webcamVideo');
    if (video) { video.srcObject = stream; window._webcamStream = stream; }
    // Simple face detection check every 5 seconds
    window._faceCheckInterval = setInterval(() => {
      // Basic presence check - if webcam is covered or no face, video will be very dark
      const video = document.getElementById('webcamVideo');
      if (!video) return;
      const canvas = document.createElement('canvas');
      canvas.width = 50; canvas.height = 50;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, 50, 50);
      const imgData = ctx.getImageData(0, 0, 50, 50).data;
      let brightness = 0;
      for (let i = 0; i < imgData.length; i += 4) {
        brightness += (imgData[i] + imgData[i + 1] + imgData[i + 2]) / 3;
      }
      brightness /= (imgData.length / 4);
      if (brightness < 15) { // Very dark = face possibly absent
        const status = document.getElementById('webcamStatus');
        if (status) { status.className = 'webcam-status warning'; status.textContent = '⚠ NO FACE'; }
      } else {
        const status = document.getElementById('webcamStatus');
        if (status) { status.className = 'webcam-status active'; status.textContent = '● LIVE'; }
      }
    }, 5000);
  } catch (err) {
    console.warn('Webcam not available:', err.message);
    const container = document.getElementById('webcamContainer');
    if (container) container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#64748b;font-size:12px;padding:10px">📷 Webcam unavailable</div>';
  }
}

function updateViolationUI() {
  const el = document.getElementById('violationCount');
  if (el) el.textContent = examState.violations.tabSwitches + examState.violations.fullscreenExits + examState.violations.faceAbsent;
}

function showViolationWarning(msg) {
  const overlay = document.createElement('div');
  overlay.className = 'proctor-warning';
  overlay.innerHTML = `<div class="proctor-warning-card"><h2 style="color:var(--danger);margin-bottom:12px">⚠️ Violation Detected</h2><p>${msg}</p><button class="btn btn-primary mt-2" onclick="this.closest('.proctor-warning').remove()">I Understand</button></div>`;
  document.body.appendChild(overlay);
  setTimeout(() => overlay.remove(), 5000);
}

async function submitExam() {
  if (!confirm('Are you sure you want to submit?')) return;
  clearInterval(examState.timer);
  clearInterval(examState.autoSaveTimer);
  clearInterval(window._faceCheckInterval);
  document.removeEventListener('visibilitychange', handleVisibility);
  document.removeEventListener('fullscreenchange', handleFullscreen);
  if (window._webcamStream) window._webcamStream.getTracks().forEach(t => t.stop());
  document.exitFullscreen?.().catch(() => {});

  try {
    const result = await api('/api/submissions/submit', { method: 'POST', body: JSON.stringify({
      sessionId: examState.sessionId, answers: examState.answers
    })});
    examState = { sessionId: null, examId: null, answers: {}, questions: [], violations: { tabSwitches: 0, fullscreenExits: 0, faceAbsent: 0 }, timeRemaining: 0, timer: null, autoSaveTimer: null };
    toast(`Exam submitted! Score: ${result.score}/${result.totalMarks} (${result.percentage}%)`);
    navigate('results');
  } catch (err) { toast(err.message, 'error'); }
}
