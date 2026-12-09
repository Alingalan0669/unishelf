# UniShelf - University Library CRUD API

**Laboratory 5: API Development**

A university library system where students browse books, search the catalog, borrow a copy, and return it. Instructors act as library managers: they create, read, update, and delete books, members, and borrowing records.

The project intentionally keeps the existing stack:

- **Backend:** Node.js + Express 4
- **Database:** SQLite through `better-sqlite3` (real file on disk)
- **Frontend:** plain HTML, CSS, and JavaScript served by Express
- **Auth:** JWT bearer tokens with `student` and `instructor` roles
- **No paid services or API keys**

Every resource has full CRUD:

| Resource | Collection route |
|---|---|
| Books | `/api/books` |
| Students / members | `/api/students` |
| Borrowing records | `/api/borrowings` |

---

## 1. Installation

Requirements: **Node.js 20 or newer** and npm.

```bash
npm install
```

The native SQLite driver (`better-sqlite3`) is installed by npm. If it needs rebuilding on your machine:

```bash
npm rebuild better-sqlite3
```

---

## 2. Run the project

```bash
npm start
```

For auto-restart during development:

```bash
npm run dev
```

Then open:

| URL | What it is |
|---|---|
| <http://localhost:3000> | Demo UI with a live request/response panel |
| <http://localhost:3000/docs> | Full API reference |
| <http://localhost:3000/api/health> | API health check |
| <http://localhost:3000/postman_collection.json> | Download the Postman collection |

On first run, `library.db` is created automatically with the schema and seed data.

### Change the port or database path

PowerShell:

```powershell
$env:PORT=4000; npm start
$env:DB_PATH="C:\temp\unishelf-test.db"; npm start
```

The demo UI uses relative URLs, so it keeps working on a different port.

### Reset the demo data

Stop the server, delete the database files, then start again:

```powershell
Remove-Item library.db, library.db-wal, library.db-shm -ErrorAction SilentlyContinue
npm start
```

---

## 3. Demo accounts

| Role | Student number | Email | Password |
|---|---|---|---|
| Student | `2024-00123` | `maria.santos@university.edu` | `student123` |
| Student | `2024-00456` | `juan.delacruz@university.edu` | `student123` |
| Instructor | `INST-001` | `ana.reyes@university.edu` | `instructor123` |

The login form accepts **either** the student number or the email address.

---

## 4. Project structure

```text
UnishelfL5/
├── server.js                     # Express app, static files, error middleware
├── package.json
├── utils.js                      # Error, pagination, and validation helpers
├── db/
│   └── index.js                  # SQLite connection, schema, seed data
├── controllers/
│   ├── authController.js         # Login and current-user logic
│   ├── booksController.js        # Book CRUD + pagination/search
│   ├── studentsController.js     # Student CRUD + pagination/search
│   └── borrowingsController.js   # Borrowing CRUD + copy availability
├── routes/
│   ├── auth.js                   # /api/auth
│   ├── books.js                  # /api/books
│   ├── students.js               # /api/students
│   └── borrowings.js             # /api/borrowings
├── middleware/
│   ├── auth.js                   # JWT verification and role checks
│   └── errorHandler.js           # JSON 404 and 500 responses
├── scripts/
│   └── export-db.js              # npm run export-db
├── database/
│   └── unishelf.sql              # Exported schema + seed/current data
├── public/
│   ├── index.html                # Demo UI
│   ├── app.js                    # fetch() calls + live inspector
│   ├── styles.css
│   ├── docs.html                 # /docs
│   ├── docs.css
│   └── favicon.svg
├── postman_collection.json       # 45 requests, including failing cases
└── README.md
```

### Database schema

```text
students
  id (PK), student_number (unique), name, email (unique), role, password

books
  id (PK), isbn (unique), title, author, category,
  total_copies, available_copies, created_at

borrowings
  id (PK),
  book_id    (FK -> books.id),
  student_id (FK -> students.id),
  borrowed_at, due_at, returned_at, status ('borrowed' | 'returned')
```

Borrowing and returning happen inside SQLite transactions, so the borrowing row and the book's available-copy count cannot get out of sync.

---

## 5. API summary

Base URL: `http://localhost:3000`

Protected routes require:

```http
Authorization: Bearer <token>
```

### System and authentication

| Method | Endpoint | Access | Success | Purpose |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | `200` | Health check |
| `POST` | `/api/auth/login` | Public | `200` | Log in and receive a JWT |
| `GET` | `/api/auth/me` | Bearer JWT | `200` | Current user's profile |

### Books

| Method | Endpoint | Access | Success | Purpose |
|---|---|---|---|---|
| `GET` | `/api/books` | Public | `200` | List / search / paginate books |
| `GET` | `/api/books/:id` | Public | `200` | Get one book |
| `POST` | `/api/books` | Instructor | `201` | Create a book |
| `PUT` | `/api/books/:id` | Instructor | `200` | Update a book |
| `PATCH` | `/api/books/:id` | Instructor | `200` | Partial update |
| `DELETE` | `/api/books/:id` | Instructor | `204` | Delete a book |

### Students

| Method | Endpoint | Access | Success | Purpose |
|---|---|---|---|---|
| `GET` | `/api/students` | Instructor | `200` | List / search / paginate members |
| `GET` | `/api/students/:id` | Owner or instructor | `200` | Get one member |
| `POST` | `/api/students` | Instructor | `201` | Create a member |
| `PUT` | `/api/students/:id` | Instructor | `200` | Update a member |
| `PATCH` | `/api/students/:id` | Instructor | `200` | Partial update |
| `DELETE` | `/api/students/:id` | Instructor | `204` | Delete a member |

### Borrowing records

| Method | Endpoint | Access | Success | Purpose |
|---|---|---|---|---|
| `GET` | `/api/borrowings` | Owner or instructor | `200` | List / search / paginate records |
| `GET` | `/api/borrowings/:id` | Owner or instructor | `200` | Get one record |
| `POST` | `/api/borrowings` | Bearer JWT | `201` | Create a record (borrow) |
| `PUT` | `/api/borrowings/:id` | Owner or instructor | `200` | Update a record |
| `PATCH` | `/api/borrowings/:id` | Owner or instructor | `200` | Partial update |
| `PATCH` | `/api/borrowings/:id/return` | Owner or instructor | `200` | Convenience return |
| `DELETE` | `/api/borrowings/:id` | Owner or instructor | `204` | Delete a record |

### Pagination and search

All three collection endpoints accept:

```http
GET /api/books?page=1&limit=10&search=clean
GET /api/students?page=1&limit=10&search=maria
GET /api/borrowings?page=1&limit=10&search=clean&status=borrowed
```

- `page` defaults to `1`.
- `limit` defaults to `10` and is capped at `100`.
- `search` matches the most useful text fields for each resource.
- Responses include `meta.page`, `meta.limit`, `meta.total`, `meta.totalPages`, `meta.hasNextPage`, and `meta.hasPreviousPage`.

Books also support `?category=` and `?available=true|false`. Borrowings also support `?status=` and, for instructors, `?studentId=`.

---

## 6. Response format

### Success

```json
{
  "success": true,
  "message": "Book created.",
  "data": {
    "id": 9,
    "isbn": "978-1491950357",
    "title": "Designing Data-Intensive Applications",
    "author": "Martin Kleppmann",
    "category": "Databases",
    "totalCopies": 2,
    "availableCopies": 2,
    "createdAt": "2026-12-09T13:00:00.000Z"
  }
}
```

Successful deletes return **204 No Content** with an empty body.

### Error

Every error uses exactly this shape:

```json
{
  "error": "title is required. totalCopies must be a whole number between 1 and 999."
}
```

| Code | Used for |
|---|---|
| `200 OK` | Successful read or update |
| `201 Created` | New book, student, or borrowing record |
| `204 No Content` | Successful delete |
| `400 Bad Request` | Validation errors, invalid id, invalid JSON, bad query parameter |
| `401 Unauthorized` | Missing / malformed / invalid / expired token, or wrong login |
| `403 Forbidden` | Valid token but wrong role, or student accessing another student's data |
| `404 Not Found` | Resource or route does not exist |
| `409 Conflict` | Duplicate unique value, no copies available, duplicate active loan, already returned, delete blocked by active loans |
| `500 Internal Server Error` | Unexpected server/database error |

---

## 7. How to test

### Option A - Demo UI

1. Run `npm start` and open <http://localhost:3000>.
2. Browse and search the catalog (public `GET`).
3. Sign in as **Maria Santos** and borrow/return a book.
4. Sign in as **Prof. Ana Reyes** to:
   - create, edit, and delete books;
   - create, edit, and delete members;
   - edit or delete borrowing records.
5. Watch the **Live request / response** panel after every action.

### Option B - Postman

1. Import `postman_collection.json`.
2. Confirm `baseUrl` is `http://localhost:3000`.
3. Run **00 - Health & Auth** first. The login tests save `studentToken` and `instructorToken`.
4. Run the folders in order:
   - `01 - Books CRUD`
   - `02 - Students CRUD`
   - `03 - Borrowings CRUD`
   - `04 - Failing Requests`
5. The failing folder intentionally verifies `400`, `401`, `403`, `404`, and `409` responses and the `{ "error": "..." }` shape.

### Option C - curl / PowerShell

```powershell
# Login
curl -X POST http://localhost:3000/api/auth/login `
  -H "Content-Type: application/json" `
  -d '{\"identifier\":\"2024-00123\",\"password\":\"student123\"}'

# Public list with pagination + search
curl "http://localhost:3000/api/books?page=1&limit=5&search=clean"
```

### Quick manual checks

```text
GET    /api/books                    -> 200
GET    /api/books/1                  -> 200
GET    /api/books/99999              -> 404
GET    /api/books/abc                -> 400
POST   /api/books (no token)         -> 401
POST   /api/books (student token)    -> 403
POST   /api/books (duplicate ISBN)   -> 409
DELETE /api/books/1 (active loan)    -> 409
GET    /api/borrowings (no token)    -> 401
```

---

## 8. Export the database

Generate `database/unishelf.sql` from the current SQLite database:

```bash
npm run export-db
```

The exported file contains:

- table and index definitions;
- `INSERT` statements for the current rows (seed data plus any demo changes).

You can import it into a new SQLite database with:

```bash
sqlite3 new-library.db < database/unishelf.sql
```

---

## 9. Authentication flow

1. `POST /api/auth/login` checks the student number/email and password.
2. The server signs a JWT with the user's id, role, name, and a 2-hour expiry.
3. Protected routes call `requireAuth`, which verifies `Authorization: Bearer <token>`.
4. `requireInstructor` additionally checks `role === 'instructor'`.
   - Missing or invalid token -> **401 Unauthorized**
   - Valid token but wrong role -> **403 Forbidden**

The server stores no sessions; every protected request must carry the token.

---

## 10. Notes and limitations

This is a classroom demo, not a production system:

- Passwords are stored as plain text in SQLite. Real systems should hash them with bcrypt or argon2.
- `JWT_SECRET` has a development fallback. Set the `JWT_SECRET` environment variable for real use.
- There is no rate limiting, HTTPS, or CORS configuration. The UI is same-origin and Postman is not affected by CORS.
- Loan duration defaults to 14 days, but `borrowedAt` and `dueAt` can be supplied explicitly.
- Deleting a book or student also removes its old *returned* borrowing history. Records with an **active** loan block deletion.
- Server-side validation is the source of truth. HTML `required` attributes are only a convenience.

### Troubleshooting

- **Port 3000 already in use:** `$env:PORT=4000; npm start` (PowerShell).
- **Need a clean database:** stop the server and delete `library.db` plus its `-wal` and `-shm` files.
- **`better-sqlite3` install problem:** use a current Node LTS release and run `npm rebuild better-sqlite3`.
- **Docs are stale:** restart the server and open <http://localhost:3000/docs>.
#   u n i s h e l f 5  
 