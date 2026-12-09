/**
 * routes/students.js
 * ---------------------------------------------------------------------------
 * REST resource: /api/students
 *
 * Instructors manage library members. A student may read only their own
 * profile. Passwords are never returned.
 *
 * GET    /api/students       -> list members (instructor)
 * GET    /api/students/:id   -> one member (instructor or that student)
 * POST   /api/students       -> add a member (instructor)      201
 * PUT    /api/students/:id   -> update a member (instructor)    200
 * DELETE /api/students/:id   -> delete a member (instructor)    200
 */

const express = require('express');
const db = require('../db');
const { requireAuth, requireInstructor } = require('../middleware/auth');
const { sendError, toPositiveInt } = require('../utils');

const router = express.Router();

const STUDENT_FIELDS = `
  id,
  student_number AS studentNumber,
  name,
  email,
  role
`;

function findStudent(id) {
  return db.prepare(`SELECT ${STUDENT_FIELDS} FROM students WHERE id = ?`).get(id);
}

/**
 * Validates a student body. `requirePassword` is true for POST; for PUT the
 * password is optional (leave it blank to keep the current one).
 */
function readStudentInput(body, requirePassword) {
  const errors = [];
  const values = {
    studentNumber: typeof body.studentNumber === 'string' ? body.studentNumber.trim() : '',
    name: typeof body.name === 'string' ? body.name.trim() : '',
    email: typeof body.email === 'string' ? body.email.trim() : '',
    role: body.role === 'student' || body.role === 'instructor' ? body.role : ''
  };
  const password = typeof body.password === 'string' ? body.password : '';

  if (!values.studentNumber) errors.push('studentNumber is required.');
  if (values.studentNumber.length > 30) errors.push('studentNumber must be 30 characters or fewer.');
  if (!values.name) errors.push('name is required.');
  if (values.name.length > 100) errors.push('name must be 100 characters or fewer.');
  if (!values.email) {
    errors.push('email is required.');
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.push('email must be a valid email address.');
  }
  if (!values.role) errors.push('role must be either "student" or "instructor".');
  if (requirePassword && password.length < 6) {
    errors.push('password must be at least 6 characters.');
  }
  if (!requirePassword && password && password.length < 6) {
    errors.push('password must be at least 6 characters when provided.');
  }

  return { errors, values, password };
}

// ---------------------------------------------------------------------------
// GET /api/students  (instructor only)
// ---------------------------------------------------------------------------
router.get('/', requireAuth, requireInstructor, (req, res) => {
  const students = db.prepare(`
    SELECT ${STUDENT_FIELDS} FROM students ORDER BY name COLLATE NOCASE ASC
  `).all();

  return res.status(200).json({
    success: true,
    data: students,
    meta: { count: students.length }
  });
});

// ---------------------------------------------------------------------------
// GET /api/students/:id  (instructor, or the student themselves)
// ---------------------------------------------------------------------------
router.get('/:id', requireAuth, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Student id must be a positive integer.');

  if (req.user.role !== 'instructor' && req.user.sub !== id) {
    return sendError(res, 403, 'Students can only view their own profile.');
  }

  const student = findStudent(id);
  if (!student) return sendError(res, 404, `Student ${id} was not found.`);

  return res.status(200).json({ success: true, data: student });
});

// ---------------------------------------------------------------------------
// POST /api/students  (instructor only)
// Body: { studentNumber, name, email, role, password }
// ---------------------------------------------------------------------------
router.post('/', requireAuth, requireInstructor, (req, res) => {
  const { errors, values, password } = readStudentInput(req.body || {}, true);

  if (errors.length > 0) return sendError(res, 400, 'Validation failed.', errors);

  const duplicateNumber = db.prepare('SELECT id FROM students WHERE student_number = ?').get(values.studentNumber);
  if (duplicateNumber) errors.push(`studentNumber "${values.studentNumber}" is already registered.`);

  const duplicateEmail = db.prepare('SELECT id FROM students WHERE email = ?').get(values.email);
  if (duplicateEmail) errors.push(`email "${values.email}" is already registered.`);

  if (errors.length > 0) return sendError(res, 400, 'Validation failed.', errors);

  const info = db.prepare(`
    INSERT INTO students (student_number, name, email, role, password)
    VALUES (?, ?, ?, ?, ?)
  `).run(values.studentNumber, values.name, values.email, values.role, password);

  return res
    .status(201)
    .location(`/api/students/${info.lastInsertRowid}`)
    .json({
      success: true,
      message: 'Student created.',
      data: findStudent(info.lastInsertRowid)
    });
});

// ---------------------------------------------------------------------------
// PUT /api/students/:id  (instructor only)
// Body: { studentNumber, name, email, role, password? }
// ---------------------------------------------------------------------------
router.put('/:id', requireAuth, requireInstructor, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Student id must be a positive integer.');

  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!existing) return sendError(res, 404, `Student ${id} was not found.`);

  const { errors, values, password } = readStudentInput(req.body || {}, false);

  const duplicateNumber = db.prepare('SELECT id FROM students WHERE student_number = ? AND id != ?').get(values.studentNumber, id);
  if (duplicateNumber) errors.push(`studentNumber "${values.studentNumber}" is already registered.`);

  const duplicateEmail = db.prepare('SELECT id FROM students WHERE email = ? AND id != ?').get(values.email, id);
  if (duplicateEmail) errors.push(`email "${values.email}" is already registered.`);

  if (errors.length > 0) return sendError(res, 400, 'Validation failed.', errors);

  db.prepare(`
    UPDATE students
    SET student_number = ?, name = ?, email = ?, role = ?, password = ?
    WHERE id = ?
  `).run(
    values.studentNumber,
    values.name,
    values.email,
    values.role,
    password || existing.password, // keep the old password if the field is blank
    id
  );

  return res.status(200).json({
    success: true,
    message: 'Student updated.',
    data: findStudent(id)
  });
});

// ---------------------------------------------------------------------------
// DELETE /api/students/:id  (instructor only)
// ---------------------------------------------------------------------------
router.delete('/:id', requireAuth, requireInstructor, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Student id must be a positive integer.');

  if (id === req.user.sub) {
    return sendError(res, 400, 'You cannot delete the account you are currently signed in with.');
  }

  const existing = findStudent(id);
  if (!existing) return sendError(res, 404, `Student ${id} was not found.`);

  const activeLoans = db.prepare(`
    SELECT COUNT(*) AS count FROM borrowings WHERE student_id = ? AND status = 'borrowed'
  `).get(id).count;

  if (activeLoans > 0) {
    return sendError(res, 400, 'Cannot delete a student with active borrowings. Return the books first.');
  }

  const removeStudent = db.transaction(() => {
    db.prepare('DELETE FROM borrowings WHERE student_id = ?').run(id);
    db.prepare('DELETE FROM students WHERE id = ?').run(id);
  });
  removeStudent();

  return res.status(200).json({
    success: true,
    message: `Student ${id} deleted.`,
    data: { id }
  });
});

module.exports = router;
