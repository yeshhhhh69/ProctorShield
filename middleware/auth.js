const jwt = require('jsonwebtoken');
const redis = require('../config/redis');

// Verify JWT token and check Redis session
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Access denied. No token provided.' });
    }

    const token = authHeader.split(' ')[1];

    // Verify JWT
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Check if session exists in Redis
    const sessionKey = `session:${decoded.id}`;
    const session = await redis.get(sessionKey);

    if (!session) {
      return res.status(401).json({ error: 'Session expired. Please login again.' });
    }

    // Attach user info to request
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired. Please login again.' });
    }
    return res.status(401).json({ error: 'Invalid token.' });
  }
}

module.exports = authenticate;
