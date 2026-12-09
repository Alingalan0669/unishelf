/**
 * server.js
 * ---------------------------------------------------------------------------
 * Entry point for the University Library REST API.
 *
 * Run with:  npm start
 * Then open: http://localhost:3000
 *
 * Everything is plain Express:
 *   - serve the single-page demo from /public
 *   - expose JSON resources under /api
 *   - serve the endpoint reference at /docs
 */

const path = require('node:path');
const express = require('express');

const authRoutes = require('./routes/auth');
const bookRoutes = require('./routes/books');
const studentRoutes = require('./routes/students');
const borrowingRoutes = require('./routes/borrowings');
const { sendError } = require('./utils');

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');

// Parse JSON request bodies (and limit their size).
app.use(express.json({ limit: '100kb' }));

// A tiny request log so the terminal shows the REST calls while demoing.
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    console.log(`[api] ${req.method} ${req.originalUrl}`);
  }
  next();
});

// Static files: index.html, docs.html, styles.css, app.js.
app.use(express.static(path.join(__dirname, 'public')));

// A simple endpoint the frontend can use to show "API online".
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'University Library REST API',
      time: new Date().toISOString()
    }
  });
});

// API resources.
app.use('/api/auth', authRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/borrowings', borrowingRoutes);

// Human-readable API documentation page.
app.get('/docs', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'docs.html'));
});

// Download the ready-made Postman collection.
app.get('/postman_collection.json', (req, res) => {
  res.download(path.join(__dirname, 'postman_collection.json'));
});

// Unknown API route -> 404 in the same JSON error format.
app.use('/api', (req, res) => {
  return sendError(res, 404, `Route ${req.method} ${req.originalUrl} was not found.`);
});

// Any other unknown URL.
app.use((req, res) => {
  return sendError(res, 404, `Page ${req.originalUrl} was not found.`);
});

/**
 * Global error handler.
 * - Malformed JSON bodies become 400 validation errors.
 * - Anything unexpected becomes a 500 without leaking internals.
 */
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return sendError(res, 400, 'Request body contains invalid JSON.');
  }

  console.error('[server] Unexpected error:', err);
  return sendError(res, 500, 'Internal server error.');
});

app.listen(PORT, () => {
  console.log('');
  console.log('  University Library REST API');
  console.log(`  Demo:  http://localhost:${PORT}`);
  console.log(`  Docs:  http://localhost:${PORT}/docs`);
  console.log('');
  console.log('  Demo accounts');
  console.log('    Student    2024-00123 / student123');
  console.log('    Instructor INST-001   / instructor123');
  console.log('');
});
