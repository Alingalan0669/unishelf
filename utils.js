/**
 * utils.js
 * ---------------------------------------------------------------------------
 * Two tiny helpers shared by the route files.
 */

/**
 * Sends a consistent JSON error response.
 *
 * Example:
 *   { "success": false, "error": { "status": 400, "message": "..." } }
 */
function sendError(res, status, message, details) {
  const error = { status, message };
  if (details && details.length > 0) error.details = details;
  return res.status(status).json({ success: false, error });
}

/**
 * Converts a route parameter (always a string) into a positive integer.
 * Returns null when the value is not a valid id, so the caller can send 400.
 */
function toPositiveInt(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

module.exports = { sendError, toPositiveInt };
