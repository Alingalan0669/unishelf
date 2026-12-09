# UniShelf — University Library REST API

**Laboratory 4 · Topic 3: REST API (Representational State Transfer)**

A university library system where **students browse available books, search for a title, borrow a book, and return it**. Instructors act as library managers: they add, update, and delete books and members.

The project is intentionally small and beginner-friendly:

- **Backend:** Node.js + Express (REST API, JSON responses)
- **Frontend:** plain HTML, CSS, and JavaScript (one page, served by Express)
- **Database:** SQLite through `better-sqlite3`, with seed data
- **Auth:** JWT (JSON Web Token) with `student` and `instructor` roles
- **No paid services or API keys**

---

## 1. Quick start

Requirements: **Node.js 20 or newer** (tested on Node 24) and npm.

```bash
npm install
npm start
```

Then open:

| URL | What it is |
|---|---|
| <http://localhost:3000> | The demo UI |
| <http://localhost:3000/docs> | Endpoint reference (all 17 endpoints) |
| <http://localhost:3000/postman_collection.json> | Download the Postman collection |
| <http://localhost:3000/api/health> | API health check |

The SQLite database (`library.db`) and all seed data are created automatically on the first run.

### Reset the demo data

Stop the server, delete the database file, then start again:

```powershell
Remove-Item library.db, library.db-wal, library.db-shm -ErrorAction SilentlyContinue
npm start
```

---

## 2. Demo accounts

| Role | Student number | Email | Password |
|---|---|---|---|
| Student | `2024-00123` | `maria.santos@university.edu` | `student123` |
| Student | `2024-00456` | `juan.delacruz@university.edu` | `student123` |
| Instructor | `INST-001` | `ana.reyes@university.edu` | `instructor123` |

The login form accepts **either** the student number or the email address.

Seeded books include *Clean Code*, *Introduction to Algorithms*, *The Pragmatic Programmer*, *Database System Concepts*, and more. Maria already has *Clean Code* on loan; Juan has one returned record. This gives the borrowing history something to show immediately.

---

## 3. Project structure

```text
Integ2/
├── server.js                 # Express app: middleware, routes, error handler
├── db.js                     # SQLite schema + seed data
├── utils.js                  # sendError() + id parsing helpers
├── middleware/
│   └── auth.js               # JWT signing, requireAuth, requireInstructor
├── routes/
│   ├── auth.js               # POST /api/auth/login, GET /api/auth/me
│   ├── books.js              # CRUD for /api/books
│   ├── students.js           # CRUD for /api/students
│   └── borrowings.js         # Borrow + return + history
├── public/
│   ├── index.html            # Single-page demo UI
│   ├── app.js                # fetch() calls, rendering, live inspector
│   ├── styles.css            # UI styles
│   ├── docs.html             # /docs endpoint reference
│   ├── docs.css
│   └── favicon.svg
├── postman_collection.json   # 31 requests in 7 folders, with tests
├── diagram.md                # Mermaid architecture + sequence diagrams
├── README.md
└── package.json
```

---

## 4. API summary

All responses are JSON. Protected routes require:

```http
Authorization: Bearer <token>
```

### Authentication & system

| Method | Endpoint | Access | Success | Possible errors |
|---|---|---|---|---|
| `POST` | `/api/auth/login` | Public | `200` | `400`, `401` |
| `GET` | `/api/auth/me` | Bearer JWT | `200` | `401` |
| `GET` | `/api/health` | Public | `200` | — |

### Books

| Method | Endpoint | Access | Success | Possible errors |
|---|---|---|---|---|
| `GET` | `/api/books` | Public | `200` | `400` |
| `GET` | `/api/books/:id` | Public | `200` | `400`, `404` |
| `POST` | `/api/books` | Instructor | `201` | `400`, `401`, `403` |
| `PUT` | `/api/books/:id` | Instructor | `200` | `400`, `401`, `403`, `404` |
| `DELETE` | `/api/books/:id` | Instructor | `200` | `400`, `401`, `403`, `404` |

`GET /api/books` supports `?search=`, `?category=`, and `?available=true|false`.

### Students

| Method | Endpoint | Access | Success | Possible errors |
|---|---|---|---|---|
| `GET` | `/api/students` | Instructor | `200` | `401`, `403` |
| `GET` | `/api/students/:id` | Owner or instructor | `200` | `400`, `401`, `403`, `404` |
| `POST` | `/api/students` | Instructor | `201` | `400`, `401`, `403` |
| `PUT` | `/api/students/:id` | Instructor | `200` | `400`, `401`, `403`, `404` |
| `DELETE` | `/api/students/:id` | Instructor | `200` | `400`, `401`, `403`, `404` |

### Borrowing records

| Method | Endpoint | Access | Success | Possible errors |
|---|---|---|---|---|
| `GET` | `/api/borrowings` | Bearer JWT (students see only their own) | `200` | `400`, `401`, `403` |
| `GET` | `/api/borrowings/:id` | Owner or instructor | `200` | `400`, `401`, `403`, `404` |
| `POST` | `/api/borrowings` | Bearer JWT | `201` | `400`, `401`, `403`, `404` |
| `PATCH` | `/api/borrowings/:id/return` | Owner or instructor | `200` | `400`, `401`, `403`, `404` |

`GET /api/borrowings` supports `?status=borrowed|returned` and `?studentId=` (instructors only).

The complete parameter list, headers, and request/response samples are on **`/docs`**.

---

## 5. Response format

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
    "createdAt": "2026-12-09T02:20:00.000Z"
  }
}
```

List endpoints also include `meta`, for example `{ "count": 8 }`.

### Error

```json
{
  "success": false,
  "error": {
    "status": 400,
    "message": "Validation failed.",
    "details": [
      "title is required.",
      "totalCopies must be a whole number between 1 and 999."
    ]
  }
}
```

### Status codes used

| Code | Used for |
|---|---|
| `200 OK` | Successful read, update, return, or delete |
| `201 Created` | New book, student, or borrowing record (with a `Location` header) |
| `400 Bad Request` | Validation errors, invalid JSON, no copies available, already returned, delete blocked by active loans |
| `401 Unauthorized` | Missing / malformed / invalid / expired token, or wrong login |
| `403 Forbidden` | Valid token but wrong role, or a student accessing another student's data |
| `404 Not Found` | Book, student, borrowing record, or route does not exist |
| `500 Internal Server Error` | Unexpected server/database error (handled globally; internals are not exposed) |

---

## 6. How the demo maps to the scenario

| Scenario requirement | Where it is implemented |
|---|---|
| View available books | `GET /api/books` · **Books** tab |
| Search for a specific title | `GET /api/books?search=...` · search bar |
| Borrow a book | `POST /api/borrowings` · **Borrow** button |
| Return a borrowed book | `PATCH /api/borrowings/:id/return` · **Return** button |
| Manage books | `POST` / `PUT` / `DELETE /api/books` · instructor view |
| Manage students | CRUD `/api/students` · **Students** tab |
| Manage borrowing records | `GET` / `POST` / `PATCH` `/api/borrowings` |
| RESTful API | Stateless JWT, resource URLs, HTTP verbs, JSON, status codes |
| Communication diagram | [`diagram.md`](diagram.md) |

---

## 7. Suggested demo script (for the video)

1. **Open the app** at `http://localhost:3000`. Point out the **Live request / response** panel on the right. Every action on the page sends a real HTTP request.
2. **Browse the catalog (public `GET`).** On load the UI calls `GET /api/books`. The panel shows:
   - request method, URL, and headers (`Accept: application/json`)
   - response `200 OK`, headers, and the JSON list
   - explain that this endpoint needs no token.
3. **Search.** Type `clean` and click **Search**. The panel shows `GET /api/books?search=clean` and `200 OK`. Explain that query parameters filter the collection without a new URL scheme.
4. **Log in as a student.** Click **Maria Santos**. The panel shows `POST /api/auth/login` → `200 OK` with a JWT. Explain that the token now travels in `Authorization: Bearer ...` on protected calls.
5. **Borrow a book.** Click **Borrow** on *Introduction to Algorithms*. The panel shows `POST /api/borrowings` → `201 Created` (plus a `Location` header). The available-copy count drops from 3 to 2.
6. **Show the borrowing record.** Open the **Borrowing records** tab. The student sees only her own records; the new record has a 14-day due date.
7. **Return the book.** Click **Return**. The panel shows `PATCH /api/borrowings/.../return` → `200 OK`. Availability goes back up.
8. **Demonstrate `401`.** Click **Log out**, then click **Borrow**. The request has no token, so the API returns `401 Unauthorized`. (The UI explains this before sending.)
9. **Demonstrate `403`.** Log in as Maria, then use Postman → **Error demos → 403 — student tries to add a book**. A valid student token still cannot access an instructor-only route.
10. **Demonstrate instructor CRUD.** Log in as **Prof. Ana Reyes**, click **+ Add book** → `201 Created`; edit it → `200 OK`; delete it → `200 OK`. The panel shows the role-specific access.
11. **Demonstrate validation and `404`.**
    - Postman → **Error demos → 400 — missing required fields** shows `error.details`.
    - Open `http://localhost:3000/api/books/9999` in the browser for a JSON `404`.
    - Trying to delete a book that is on loan returns `400` (Clean Code is loaned to Maria).
12. **Explain `500`.** `server.js` has a global error handler that logs unexpected failures and returns a generic JSON `500`. No normal operation is supposed to trigger it.
13. **Show `/docs`** for the full reference and **`diagram.md`** for the request–response flow.

---

## 8. Postman

1. Import `postman_collection.json` from this folder (or download it from `/postman_collection.json`).
2. Confirm the collection variable `baseUrl` is `http://localhost:3000`.
3. Run **Auth & health → Login as student** and **Login as instructor** first. Their test scripts automatically save `studentToken` and `instructorToken`.
4. Explore the folders:
   - **Books — public**
   - **Books — instructor** (create → update → delete; ids are saved automatically)
   - **Borrowings — student** (borrow → return)
   - **Borrowings — instructor**
   - **Students — instructor** (create → update → delete)
   - **Error demos** (`400`, `401`, `403`, `404` on purpose)

Each request includes a test script that checks the expected status code, so you can also run folders with the Collection Runner.

---

## 9. How authentication works

1. `POST /api/auth/login` checks the student number/email and password.
2. The server signs a JWT with the user's id, role, name, and expiry (2 hours) using `JWT_SECRET`.
3. Protected routes call `requireAuth`, which verifies `Authorization: Bearer <token>`.
4. `requireInstructor` additionally checks `role === 'instructor'`.
   - No/invalid token → **401 Unauthorized**
   - Valid token, wrong role → **403 Forbidden**

Because the server does not store sessions, **every protected request must carry the token**. That is what makes the API stateless.

---

## 10. Data model

```text
students
  id, student_number (unique), name, email (unique), role, password

books
  id, isbn (unique), title, author, category, total_copies, available_copies, created_at

borrowings
  id, book_id → books.id, student_id → students.id,
  borrowed_at, due_at, returned_at, status ('borrowed' | 'returned')
```

Borrowing and returning happen inside SQLite transactions so the borrowing record and the book's availability cannot get out of sync.

---

## 11. Mermaid diagrams

Open [`diagram.md`](diagram.md) to view:

1. System architecture (browser ↔ Express ↔ SQLite)
2. Full request–response sequence for search, login, borrow, and return
3. Request processing pipeline and where each status code comes from
4. Book copy state diagram

---

## 12. Notes and limitations

This is a classroom demo, not a production system:

- Passwords are stored as **plain text** in SQLite. Real systems hash them (e.g. bcrypt/argon2).
- `JWT_SECRET` has a development fallback. Set the `JWT_SECRET` environment variable for real use.
- There is no pagination, rate limiting, HTTPS, or CORS configuration. The UI is same-origin, and Postman is not affected by CORS.
- Loan duration is fixed at 14 days.
- Deleting a book or student also removes its old *returned* borrowing history; records with an **active** loan block deletion.
- Server-side input validation is the source of truth. HTML `required` attributes are only a convenience.

### Troubleshooting

- **Port 3000 already in use:** run on another port with PowerShell:
  ```powershell
  $env:PORT=4000; npm start
  ```
  The frontend uses relative URLs, so it still works; update `baseUrl` in Postman if needed.
- **Need a clean database:** stop the server and delete `library.db` (see section 1).
- **`better-sqlite3` install problem:** use a current Node LTS release and run `npm rebuild better-sqlite3`.
#   u n i s h e l f  
 