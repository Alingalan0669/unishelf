/**
 * routes/borrowings.js
 * ---------------------------------------------------------------------------
 * REST resource: /api/borrowings
 *
 * A borrowing record links one student to one book. Creating a record means
 * "borrow", and patching its return endpoint means "return".
 *
 * GET   /api/borrowings              -> history (instructor: all, student: own)
 * GET   /api/borrowings/:id          -> one record (instructor or owner)
 * POST  /api/borrowings              -> borrow a book           201
 * PATCH /api/borrowings/:id/return   -> return a book           200
 */

const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { sendError, toPositiveInt } = require('../utils');

const router = express.Router();

const BORROWING_FIELDS = `
  br.id,
  br.book_id         AS bookId,
  b.title            AS bookTitle,
  b.isbn             AS bookIsbn,
  br.student_id      AS studentId,
  s.name             AS studentName,
  s.student_number   AS studentNumber,
  br.borrowed_at     AS borrowedAt,
  br.due_at          AS dueAt,
  br.returned_at     AS returnedAt,
  br.status
`;

function findBorrowing(id) {
  return db.prepare(`
    SELECT ${BORROWING_FIELDS}
    FROM borrowings br
    JOIN books b    ON b.id = br.book_id
    JOIN students s ON s.id = br.student_id
    WHERE br.id = ?
  `).get(id);
}

// ---------------------------------------------------------------------------
// GET /api/borrowings?status=borrowed&studentId=1
// ---------------------------------------------------------------------------
router.get('/', requireAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const studentIdQuery = req.query.studentId;
  const conditions = [];
  const params = [];

  if (status && status !== 'borrowed' && status !== 'returned') {
    return sendError(res, 400, 'status must be either "borrowed" or "returned".');
  }
  if (status) {
    conditions.push('br.status = ?');
    params.push(status);
  }

  if (req.user.role === 'instructor') {
    // Instructors may optionally narrow the list to one student.
    if (studentIdQuery !== undefined) {
      const studentId = toPositiveInt(studentIdQuery);
      if (!studentId) return sendError(res, 400, 'studentId must be a positive integer.');
      conditions.push('br.student_id = ?');
      params.push(studentId);
    }
  } else {
    // Security rule: students are forced to their own records.
    if (studentIdQuery !== undefined && Number(studentIdQuery) !== req.user.sub) {
      return sendError(res, 403, 'Students can only view their own borrowing records.');
    }
    conditions.push('br.student_id = ?');
    params.push(req.user.sub);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const records = db.prepare(`
    SELECT ${BORROWING_FIELDS}
    FROM borrowings br
    JOIN books b    ON b.id = br.book_id
    JOIN students s ON s.id = br.student_id
    ${where}
    ORDER BY br.borrowed_at DESC
  `).all(...params);

  return res.status(200).json({
    success: true,
    data: records,
    meta: { count: records.length, status: status || 'all' }
  });
});

// ---------------------------------------------------------------------------
// GET /api/borrowings/:id
// ---------------------------------------------------------------------------
router.get('/:id', requireAuth, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Borrowing id must be a positive integer.');

  const record = findBorrowing(id);
  if (!record) return sendError(res, 404, `Borrowing ${id} was not found.`);

  if (req.user.role !== 'instructor' && record.studentId !== req.user.sub) {
    return sendError(res, 403, 'Students can only view their own borrowing records.');
  }

  return res.status(200).json({ success: true, data: record });
});

// ---------------------------------------------------------------------------
// POST /api/borrowings
// Body: { bookId, studentId? }
// - Students borrow for themselves (studentId is ignored / must match).
// - Instructors may borrow on behalf of a student by sending studentId.
// ---------------------------------------------------------------------------
router.post('/', requireAuth, (req, res) => {
  const body = req.body || {};
  const bookId = toPositiveInt(body.bookId);

  if (!bookId) {
    return sendError(res, 400, 'Validation failed.', ['bookId is required and must be a positive integer.']);
  }

  let studentId = req.user.sub;

  if (body.studentId !== undefined && body.studentId !== null) {
    const requestedStudentId = toPositiveInt(body.studentId);
    if (!requestedStudentId) {
      return sendError(res, 400, 'studentId must be a positive integer.');
    }
    if (req.user.role !== 'instructor' && requestedStudentId !== req.user.sub) {
      return sendError(res, 403, 'Students can only borrow books for themselves.');
    }
    studentId = requestedStudentId;
  }

  const student = db.prepare('SELECT id, name FROM students WHERE id = ?').get(studentId);
  if (!student) return sendError(res, 404, `Student ${studentId} was not found.`);

  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
  if (!book) return sendError(res, 404, `Book ${bookId} was not found.`);

  if (book.available_copies < 1) {
    return sendError(res, 400, `"${book.title}" has no available copies right now.`);
  }

  const alreadyBorrowed = db.prepare(`
    SELECT id FROM borrowings
    WHERE book_id = ? AND student_id = ? AND status = 'borrowed'
  `).get(bookId, studentId);

  if (alreadyBorrowed) {
    return sendError(
      res,
      400,
      'This student already has an active borrowing for this book.',
      [`Existing borrowing id: ${alreadyBorrowed.id}.`]
    );
  }

  const borrowedAt = new Date();
  const dueAt = new Date(borrowedAt.getTime() + 14 * 24 * 60 * 60 * 1000); // 14-day loan

  // A transaction makes both changes succeed or fail together.
  const borrow = db.transaction(() => {
    // The WHERE guard prevents two simultaneous requests from taking the last copy.
    const update = db.prepare(`
      UPDATE books SET available_copies = available_copies - 1
      WHERE id = ? AND available_copies > 0
    `).run(bookId);

    if (update.changes === 0) {
      const error = new Error('No copies available.');
      error.code = 'NO_COPIES';
      throw error;
    }

    return db.prepare(`
      INSERT INTO borrowings (book_id, student_id, borrowed_at, due_at, returned_at, status)
      VALUES (?, ?, ?, ?, NULL, 'borrowed')
    `).run(bookId, studentId, borrowedAt.toISOString(), dueAt.toISOString());
  });

  try {
    const info = borrow();

    return res
      .status(201)
      .location(`/api/borrowings/${info.lastInsertRowid}`)
      .json({
        success: true,
        message: `Borrowed "${book.title}". Due ${dueAt.toISOString().slice(0, 10)}.`,
        data: findBorrowing(info.lastInsertRowid)
      });
  } catch (error) {
    if (error.code === 'NO_COPIES') {
      return sendError(res, 400, `"${book.title}" has no available copies right now.`);
    }
    throw error; // Let the global error handler return 500.
  }
});

// ---------------------------------------------------------------------------
// PATCH /api/borrowings/:id/return
// ---------------------------------------------------------------------------
router.patch('/:id/return', requireAuth, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Borrowing id must be a positive integer.');

  const record = findBorrowing(id);
  if (!record) return sendError(res, 404, `Borrowing ${id} was not found.`);

  if (req.user.role !== 'instructor' && record.studentId !== req.user.sub) {
    return sendError(res, 403, 'Students can only return their own books.');
  }

  if (record.status === 'returned') {
    return sendError(res, 400, 'This book has already been returned.');
  }

  const returnedAt = new Date().toISOString();

  const giveBack = db.transaction(() => {
    db.prepare(`
      UPDATE borrowings
      SET status = 'returned', returned_at = ?
      WHERE id = ?
    `).run(returnedAt, id);

    db.prepare(`
      UPDATE books SET available_copies = available_copies + 1
      WHERE id = ?
    `).run(record.bookId);
  });
  giveBack();

  return res.status(200).json({
    success: true,
    message: 'Book returned successfully.',
    data: findBorrowing(id)
  });
});

module.exports = router;
