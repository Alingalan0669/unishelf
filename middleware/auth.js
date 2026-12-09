/**
 * middleware/auth.js
 * ---------------------------------------------------------------------------
 * JWT (JSON Web Token) helpers.
 *
 * Flow:
 *   1. POST /api/auth/login checks the account and returns a signed token.
 *   2. The browser/Postman sends it on every protected request:
 *        Authorization: Bearer <token>
 *   3. requireAuth verifies the token and puts its payload on req.user.
 *
 * This is what makes the API "stateless": the server does not remember who is
 * logged in between requests. The token itself carries the identity and role.
 */

const jwt = require('jsonwebtoken');
const { sendError } = require('../utils');

// In a real deployment this secret comes from an environment variable.
// The fallback keeps the classroom demo zero-config.
const JWT_SECRET = process.env.JWT_SECRET || 'lab4-library-demo-secret-change-me';

/**
 * Creates a token that expires in 2 hours.
 * Keep the payload small: id, role, name, and student number.
 */
function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
      studentNumber: user.student_number
    },
    JWT_SECRET,
    { expiresIn: '2h' }
  );
}

/**
 * Rejects requests with a missing, malformed, expired, or invalid token.
 * Responds with 401 Unauthorized.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return sendError(
      res,
      401,
      'Missing or malformed Authorization header. Use: Authorization: Bearer <token>'
    );
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch (error) {
    return sendError(res, 401, 'Invalid or expired token. Please sign in again.');
  }
}

/**
 * Use AFTER requireAuth. Rejects students with 403 Forbidden.
 */
function requireInstructor(req, res, next) {
  if (!req.user || req.user.role !== 'instructor') {
    return sendError(res, 403, 'Instructor access required for this operation.');
  }
  return next();
}

module.exports = { signToken, requireAuth, requireInstructor, JWT_SECRET };
