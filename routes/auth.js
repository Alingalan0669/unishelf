/**
 * routes/auth.js
 * ---------------------------------------------------------------------------
 * Authentication endpoints.
 *
 * POST /api/auth/login -> returns a JWT + the public user profile
 * GET  /api/auth/me    -> returns the profile of the token's owner
 */

const express = require('express');
const db = require('../db');
const { signToken, requireAuth } = require('../middleware/auth');
const { sendError } = require('../utils');

const router = express.Router();

// Never send the password column to the client.
function publicUser(row) {
  return {
    id: row.id,
    studentNumber: row.student_number,
    name: row.name,
    email: row.email,
    role: row.role
  };
}

// ---------------------------------------------------------------------------
// POST /api/auth/login
// Body: { "identifier": "2024-00123", "password": "student123" }
// ---------------------------------------------------------------------------
router.post('/login', (req, res) => {
  const body = req.body || {};
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  const errors = [];
  if (!identifier) errors.push('identifier is required (student number or email).');
  if (!password) errors.push('password is required.');
  if (errors.length > 0) return sendError(res, 400, 'Validation failed.', errors);

  // A user can log in with either their student number or email address.
  const user = db.prepare(`
    SELECT * FROM students
    WHERE student_number = ? OR email = ?
  `).get(identifier, identifier);

  // Use one generic message so attackers cannot tell which part was wrong.
  if (!user || user.password !== password) {
    return sendError(res, 401, 'Invalid student number/email or password.');
  }

  const token = signToken(user);

  return res.status(200).json({
    success: true,
    message: 'Login successful.',
    data: {
      token,
      tokenType: 'Bearer',
      expiresIn: '2h',
      user: publicUser(user)
    }
  });
});

// ---------------------------------------------------------------------------
// GET /api/auth/me  (protected)
// ---------------------------------------------------------------------------
router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM students WHERE id = ?').get(req.user.sub);

  if (!user) {
    return sendError(res, 401, 'This account no longer exists.');
  }

  return res.status(200).json({ success: true, data: publicUser(user) });
});

module.exports = router;
