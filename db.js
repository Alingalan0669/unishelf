/**
 * db.js
 * ---------------------------------------------------------------------------
 * Creates the SQLite database (library.db) and inserts seed data on the first
 * run. We use better-sqlite3 because its syntax is synchronous and easy to
 * follow for beginners.
 *
 * Tables:
 *   students   -> library members (students and instructors)
 *   books      -> the library catalog
 *   borrowings -> every borrow/return event (also acts as a join table)
 *
 * NOTE: passwords are stored as plain text ONLY because this is a classroom
 * demo. A real system would hash them (for example, with bcrypt).
 */

const path = require('node:path');
const Database = require('better-sqlite3');

// You can point DB_PATH somewhere else, which is handy for testing.
const dbPath = process.env.DB_PATH || path.join(__dirname, 'library.db');
const db = new Database(dbPath);

// WAL keeps SQLite fast for a small web app. Foreign keys enforce relationships.
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---------------------------------------------------------------------------
// 1. Schema
// ---------------------------------------------------------------------------
db.exec(`
  CREATE TABLE IF NOT EXISTS students (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    student_number TEXT    NOT NULL UNIQUE,
    name           TEXT    NOT NULL,
    email          TEXT    NOT NULL UNIQUE,
    role           TEXT    NOT NULL CHECK (role IN ('student', 'instructor')),
    password       TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS books (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    isbn             TEXT    NOT NULL UNIQUE,
    title            TEXT    NOT NULL,
    author           TEXT    NOT NULL,
    category         TEXT    NOT NULL DEFAULT 'General',
    total_copies     INTEGER NOT NULL DEFAULT 1 CHECK (total_copies >= 0),
    available_copies INTEGER NOT NULL DEFAULT 1 CHECK (available_copies >= 0),
    created_at       TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS borrowings (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id     INTEGER NOT NULL REFERENCES books(id),
    student_id  INTEGER NOT NULL REFERENCES students(id),
    borrowed_at TEXT    NOT NULL,
    due_at      TEXT    NOT NULL,
    returned_at TEXT,
    status      TEXT    NOT NULL CHECK (status IN ('borrowed', 'returned'))
  );

  CREATE INDEX IF NOT EXISTS idx_borrowings_student ON borrowings(student_id);
  CREATE INDEX IF NOT EXISTS idx_borrowings_book    ON borrowings(book_id);
`);

// ---------------------------------------------------------------------------
// 2. Seed data (only when the database is empty)
// ---------------------------------------------------------------------------
const bookCount = db.prepare('SELECT COUNT(*) AS count FROM books').get().count;

if (bookCount === 0) {
  const seed = db.transaction(() => {
    const insertStudent = db.prepare(`
      INSERT INTO students (student_number, name, email, role, password)
      VALUES (?, ?, ?, ?, ?)
    `);

    const maria = insertStudent.run(
      '2024-00123', 'Maria Santos', 'maria.santos@university.edu', 'student', 'student123'
    ).lastInsertRowid;

    const juan = insertStudent.run(
      '2024-00456', 'Juan Dela Cruz', 'juan.delacruz@university.edu', 'student', 'student123'
    ).lastInsertRowid;

    insertStudent.run(
      'INST-001', 'Prof. Ana Reyes', 'ana.reyes@university.edu', 'instructor', 'instructor123'
    );

    const insertBook = db.prepare(`
      INSERT INTO books (isbn, title, author, category, total_copies, available_copies, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const createdAt = new Date().toISOString();

    const cleanCode = insertBook.run(
      '978-0132350884', 'Clean Code', 'Robert C. Martin', 'Software Engineering', 2, 1, createdAt
    ).lastInsertRowid;

    const pragmaticProgrammer = insertBook.run(
      '978-0135957059', 'The Pragmatic Programmer', 'David Thomas & Andrew Hunt', 'Software Engineering', 2, 2, createdAt
    ).lastInsertRowid;

    insertBook.run(
      '978-0262046305', 'Introduction to Algorithms', 'Thomas H. Cormen', 'Computer Science', 3, 3, createdAt
    );
    insertBook.run(
      '978-0078022159', 'Database System Concepts', 'Abraham Silberschatz', 'Databases', 1, 1, createdAt
    );
    insertBook.run(
      '978-0132126953', 'Computer Networks', 'Andrew S. Tanenbaum', 'Networking', 2, 2, createdAt
    );
    insertBook.run(
      '978-0134610993', 'Artificial Intelligence: A Modern Approach', 'Stuart Russell & Peter Norvig', 'Artificial Intelligence', 1, 1, createdAt
    );
    insertBook.run(
      '978-0201835953', 'The Mythical Man-Month', 'Frederick P. Brooks Jr.', 'Software Engineering', 1, 1, createdAt
    );
    insertBook.run(
      '978-1118008188', 'HTML and CSS: Design and Build Websites', 'Jon Duckett', 'Web Development', 3, 3, createdAt
    );

    // A few demo records so the borrowing history is not empty.
    const insertBorrowing = db.prepare(`
      INSERT INTO borrowings (book_id, student_id, borrowed_at, due_at, returned_at, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const daysFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    // Maria currently has Clean Code (this is why only 1 of 2 copies is available).
    insertBorrowing.run(cleanCode, maria, daysFromNow(-3), daysFromNow(11), null, 'borrowed');

    // Juan already borrowed and returned The Pragmatic Programmer.
    insertBorrowing.run(
      pragmaticProgrammer, juan, daysFromNow(-20), daysFromNow(-6), daysFromNow(-12), 'returned'
    );
  });

  seed();
  console.log('[db] Seeded library.db with 3 users, 8 books, and 2 borrowing records.');
}

module.exports = db;
