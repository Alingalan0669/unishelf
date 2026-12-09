/**
 * routes/books.js
 * ---------------------------------------------------------------------------
 * REST resource: /api/books
 *
 * GET    /api/books       -> list + optional search (public)
 * GET    /api/books/:id   -> one book (public)
 * POST   /api/books       -> add a book (instructor only)       201
 * PUT    /api/books/:id   -> update a book (instructor only)    200
 * DELETE /api/books/:id   -> delete a book (instructor only)    200
 */

const express = require('express');
const db = require('../db');
const { requireAuth, requireInstructor } = require('../middleware/auth');
const { sendError, toPositiveInt } = require('../utils');

const router = express.Router();

// Reusable SELECT so every endpoint returns the same camelCase field names.
const BOOK_FIELDS = `
  b.id,
  b.isbn,
  b.title,
  b.author,
  b.category,
  b.total_copies     AS totalCopies,
  b.available_copies AS availableCopies,
  b.created_at       AS createdAt
`;

function findBook(id) {
  return db.prepare(`SELECT ${BOOK_FIELDS} FROM books b WHERE b.id = ?`).get(id);
}

/**
 * Reads and validates the body for POST/PUT.
 * Returns { errors, values }. We collect every error so the client can show
 * all problems at once instead of one at a time.
 */
function readBookInput(body) {
  const errors = [];
  const values = {
    isbn: typeof body.isbn === 'string' ? body.isbn.trim() : '',
    title: typeof body.title === 'string' ? body.title.trim() : '',
    author: typeof body.author === 'string' ? body.author.trim() : '',
    category:
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim()
        : 'General',
    totalCopies: Number(body.totalCopies)
  };

  if (!values.isbn) errors.push('isbn is required.');
  if (values.isbn.length > 32) errors.push('isbn must be 32 characters or fewer.');
  if (!values.title) errors.push('title is required.');
  if (values.title.length > 200) errors.push('title must be 200 characters or fewer.');
  if (!values.author) errors.push('author is required.');
  if (values.author.length > 150) errors.push('author must be 150 characters or fewer.');
  if (values.category.length > 60) errors.push('category must be 60 characters or fewer.');
  if (!Number.isInteger(values.totalCopies) || values.totalCopies < 1 || values.totalCopies > 999) {
    errors.push('totalCopies must be a whole number between 1 and 999.');
  }

  return { errors, values };
}

// ---------------------------------------------------------------------------
// GET /api/books?search=clean&category=Software%20Engineering&available=true
// ---------------------------------------------------------------------------
router.get('/', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const available = typeof req.query.available === 'string' ? req.query.available : '';

  if (search.length > 100) {
    return sendError(res, 400, 'The search query must be 100 characters or fewer.');
  }
  if (available && available !== 'true' && available !== 'false') {
    return sendError(res, 400, 'available must be either "true" or "false".');
  }

  const conditions = [];
  const params = [];

  if (search) {
    conditions.push('(b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ?)');
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern);
  }
  if (category) {
    conditions.push('b.category = ? COLLATE NOCASE');
    params.push(category);
  }
  if (available === 'true') {
    conditions.push('b.available_copies > 0');
  }
  if (available === 'false') {
    conditions.push('b.available_copies = 0');
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const books = db.prepare(`
    SELECT ${BOOK_FIELDS}
    FROM books b
    ${where}
    ORDER BY b.title COLLATE NOCASE ASC
  `).all(...params);

  return res.status(200).json({
    success: true,
    data: books,
    meta: { count: books.length, search: search || null }
  });
});

// ---------------------------------------------------------------------------
// GET /api/books/:id
// ---------------------------------------------------------------------------
router.get('/:id', (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Book id must be a positive integer.');

  const book = findBook(id);
  if (!book) return sendError(res, 404, `Book ${id} was not found.`);

  return res.status(200).json({ success: true, data: book });
});

// ---------------------------------------------------------------------------
// POST /api/books  (instructor only)
// Body: { isbn, title, author, category?, totalCopies }
// ---------------------------------------------------------------------------
router.post('/', requireAuth, requireInstructor, (req, res) => {
  const { errors, values } = readBookInput(req.body || {});

  if (errors.length > 0) {
    return sendError(res, 400, 'Validation failed.', errors);
  }

  const duplicate = db.prepare('SELECT id FROM books WHERE isbn = ?').get(values.isbn);
  if (duplicate) {
    return sendError(res, 400, 'Validation failed.', [
      `isbn "${values.isbn}" is already used by book ${duplicate.id}.`
    ]);
  }

  const info = db.prepare(`
    INSERT INTO books (isbn, title, author, category, total_copies, available_copies, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    values.isbn,
    values.title,
    values.author,
    values.category,
    values.totalCopies,
    values.totalCopies, // all copies start available
    new Date().toISOString()
  );

  // 201 Created + a Location header pointing at the new resource.
  return res
    .status(201)
    .location(`/api/books/${info.lastInsertRowid}`)
    .json({
      success: true,
      message: 'Book created.',
      data: findBook(info.lastInsertRowid)
    });
});

// ---------------------------------------------------------------------------
// PUT /api/books/:id  (instructor only) - replaces the editable fields
// Body: { isbn, title, author, category?, totalCopies }
// ---------------------------------------------------------------------------
router.put('/:id', requireAuth, requireInstructor, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Book id must be a positive integer.');

  const existing = findBook(id);
  if (!existing) return sendError(res, 404, `Book ${id} was not found.`);

  const { errors, values } = readBookInput(req.body || {});

  const duplicate = db.prepare('SELECT id FROM books WHERE isbn = ? AND id != ?').get(values.isbn, id);
  if (duplicate) {
    errors.push(`isbn "${values.isbn}" is already used by book ${duplicate.id}.`);
  }

  // Copies that are currently out on loan must stay accounted for.
  const copiesOnLoan = existing.totalCopies - existing.availableCopies;
  if (Number.isInteger(values.totalCopies) && values.totalCopies < copiesOnLoan) {
    errors.push(
      `totalCopies cannot be lower than the ${copiesOnLoan} copy/copies currently on loan.`
    );
  }

  if (errors.length > 0) {
    return sendError(res, 400, 'Validation failed.', errors);
  }

  db.prepare(`
    UPDATE books
    SET isbn = ?, title = ?, author = ?, category = ?,
        total_copies = ?, available_copies = ?
    WHERE id = ?
  `).run(
    values.isbn,
    values.title,
    values.author,
    values.category,
    values.totalCopies,
    values.totalCopies - copiesOnLoan,
    id
  );

  return res.status(200).json({
    success: true,
    message: 'Book updated.',
    data: findBook(id)
  });
});

// ---------------------------------------------------------------------------
// DELETE /api/books/:id  (instructor only)
// ---------------------------------------------------------------------------
router.delete('/:id', requireAuth, requireInstructor, (req, res) => {
  const id = toPositiveInt(req.params.id);
  if (!id) return sendError(res, 400, 'Book id must be a positive integer.');

  const existing = findBook(id);
  if (!existing) return sendError(res, 404, `Book ${id} was not found.`);

  const activeLoans = db.prepare(`
    SELECT COUNT(*) AS count FROM borrowings WHERE book_id = ? AND status = 'borrowed'
  `).get(id).count;

  if (activeLoans > 0) {
    return sendError(res, 400, 'Cannot delete a book that is currently borrowed. Return it first.');
  }

  // Remove old (returned) history first so the foreign key is not violated.
  const removeBook = db.transaction(() => {
    db.prepare('DELETE FROM borrowings WHERE book_id = ?').run(id);
    db.prepare('DELETE FROM books WHERE id = ?').run(id);
  });
  removeBook();

  return res.status(200).json({
    success: true,
    message: `Book ${id} deleted.`,
    data: { id }
  });
});

module.exports = router;
