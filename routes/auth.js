const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const router = express.Router();
const pool = require('../config/postgres');
const redis = require('../config/redis');
const collusionDetector = require('../services/collusionDetector');

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    // Check if user exists
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Generate random avatar color
    const colors = ['#6C63FF', '#FF6584', '#43E97B', '#F7971E', '#00C9FF', '#FC5C7D', '#6A82FB'];
    const avatarColor = colors[Math.floor(Math.random() * colors.length)];

    // Insert user
    const userRole = role === 'instructor' ? 'instructor' : 'student';
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, role, avatar_color',
      [name, email, passwordHash, userRole, avatarColor]
    );

    const user = result.rows[0];

    // Create node in Neo4j
    if (userRole === 'student') {
      await collusionDetector.upsertStudent(user.id, user.name, user.email);
    } else {
      await collusionDetector.upsertInstructor(user.id, user.name, user.email);
    }

    // Generate JWT
    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Store session in Redis (24h TTL)
    await redis.setex(`session:${user.id}`, 86400, JSON.stringify({
      userId: user.id,
      role: user.role,
      loginAt: Date.now(),
    }));

    res.status(201).json({
      message: 'Registration successful',
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, avatarColor: user.avatar_color },
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    // Find user
    const result = await pool.query(
      'SELECT id, name, email, password_hash, role, avatar_color FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];

    // Verify password
    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Generate JWT
    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Store session in Redis
    await redis.setex(`session:${user.id}`, 86400, JSON.stringify({
      userId: user.id,
      role: user.role,
      loginAt: Date.now(),
    }));

    res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, avatarColor: user.avatar_color },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      await redis.del(`session:${decoded.id}`);
    }
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    res.json({ message: 'Logged out' });
  }
});

// GET /api/auth/me
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'No token' });

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const session = await redis.get(`session:${decoded.id}`);
    if (!session) return res.status(401).json({ error: 'Session expired' });

    res.json({ user: decoded });
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
});

module.exports = router;
