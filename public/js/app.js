// ===== ProctorShield — Core App Module =====
const API = '';
let currentUser = null;
let currentPage = 'landing';

// --- API Helper ---
async function api(path, opts = {}) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...opts, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// --- Toast Notifications ---
function toast(msg, type = 'success') {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

// --- Navigation ---
function navigate(page, data) {
  currentPage = page;
  window._pageData = data;
  render();
}

function render() {
  const app = document.getElementById('app');
  if (!currentUser) {
    const tmpl = document.getElementById(`tmpl-${currentPage}`);
    if (tmpl) { app.innerHTML = ''; app.appendChild(tmpl.content.cloneNode(true)); }
    else navigate('landing');
    return;
  }
  // Authenticated pages
  if (currentUser.role === 'instructor') renderInstructorPage(app);
  else renderStudentPage(app);
}

// --- Auth Handlers ---
async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('loginBtn');
  btn.textContent = 'Signing in...'; btn.disabled = true;
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: document.getElementById('loginEmail').value, password: document.getElementById('loginPassword').value })
    });
    localStorage.setItem('token', data.token);
    currentUser = data.user;
    toast('Welcome back, ' + currentUser.name + '!');
    navigate('dashboard');
  } catch (err) { toast(err.message, 'error'); btn.textContent = 'Sign In'; btn.disabled = false; }
}

async function handleRegister(e) {
  e.preventDefault();
  const btn = document.getElementById('regBtn');
  btn.textContent = 'Creating...'; btn.disabled = true;
  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('regName').value,
        email: document.getElementById('regEmail').value,
        password: document.getElementById('regPassword').value,
        role: document.getElementById('regRole').value
      })
    });
    localStorage.setItem('token', data.token);
    currentUser = data.user;
    toast('Account created! Welcome, ' + currentUser.name);
    navigate('dashboard');
  } catch (err) { toast(err.message, 'error'); btn.textContent = 'Create Account'; btn.disabled = false; }
}

function logout() {
  api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  localStorage.removeItem('token');
  currentUser = null;
  navigate('landing');
  toast('Logged out');
}

// --- Navbar ---
function getNavbar(links) {
  return `<nav class="navbar"><div class="navbar-inner">
    <div class="navbar-brand"><div class="shield-icon">🛡️</div> ProctorShield</div>
    <div class="navbar-links">
      ${links.map(l => `<a href="#" onclick="navigate('${l.page}')" class="${currentPage === l.page ? 'active' : ''}">${l.icon} ${l.label}</a>`).join('')}
      <div class="user-badge">
        <div class="user-avatar" style="background:${currentUser?.avatarColor || '#6C63FF'}">${(currentUser?.name || '?')[0]}</div>
        <span class="text-sm">${currentUser?.name || ''}</span>
      </div>
      <button onclick="logout()">🚪 Logout</button>
    </div>
  </div></nav>`;
}

// --- Init ---
async function init() {
  const token = localStorage.getItem('token');
  if (token) {
    try {
      const data = await api('/api/auth/me');
      currentUser = data.user;
      currentPage = 'dashboard';
    } catch { localStorage.removeItem('token'); }
  }
  render();
}

init();
