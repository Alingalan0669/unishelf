# System Flow — University Library REST API

These diagrams match the code in this project. Render them on GitHub, in VS Code
(with a Mermaid preview extension), or at <https://mermaid.live>.

---

## 1. System architecture

The browser is only a client. It talks to the Express API with plain `fetch()`,
and Express is the only part that touches SQLite. Postman can call the same API
without the browser.

```mermaid
flowchart LR
    subgraph Client["Browser — single-page demo"]
        UI["index.html + styles.css"]
        JS["app.js<br/>fetch() + JWT"]
        Panel["Live request/response panel"]
    end

    subgraph Server["Node.js + Express — localhost:3000"]
        Static["Static files<br/>/ and /docs"]
        Routes["API routes"]
        Auth["JWT middleware<br/>requireAuth / requireInstructor"]
        Validate["Input validation<br/>+ error responses"]
    end

    DB[("SQLite<br/>library.db")]
    Postman["Postman collection"]

    UI --> JS
    JS -->|"HTTP request + JSON"| Routes
    Routes --> Auth
    Auth --> Validate
    Validate --> DB
    DB -->|"rows"| Routes
    Routes -->|"HTTP response + JSON"| JS
    JS -.->|"shows every exchange"| Panel
    Static --> UI
    Postman -->|"same HTTP API"| Routes
```

**Resources**

| URL | Meaning |
|---|---|
| `/api/books` | The library catalog |
| `/api/students` | Library members (students + instructors) |
| `/api/borrowings` | Borrow / return records linking a student to a book |

---

## 2. Request–response sequence: search → borrow → return

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant UI as Browser UI
    participant API as Express API
    participant DB as SQLite

    Note over Student,DB: 1. Search for a book (public GET)
    Student->>UI: Types "clean" and clicks Search
    UI->>API: GET /api/books?search=clean
    API->>DB: SELECT * FROM books WHERE title LIKE '%clean%'
    DB-->>API: matching rows
    API-->>UI: 200 OK<br/>{ success: true, data: [ ... ] }
    UI-->>Student: Table updates + raw response shown in panel

    Note over Student,DB: 2. Log in (JWT)
    Student->>UI: Clicks "Maria Santos"
    UI->>API: POST /api/auth/login<br/>{ identifier, password }
    API->>DB: SELECT student by number or email
    DB-->>API: student row
    API-->>UI: 200 OK<br/>{ token, user }
    UI->>UI: Store JWT and send it as<br/>Authorization: Bearer token

    Note over Student,DB: 3. Borrow a book (protected POST)
    Student->>UI: Clicks Borrow on a book
    UI->>API: POST /api/borrowings<br/>Authorization: Bearer JWT<br/>{ bookId: 3 }
    API->>API: Verify JWT signature + expiry
    alt Token missing or invalid
        API-->>UI: 401 Unauthorized
    else Token valid
        API->>DB: Check available_copies
        alt No copies available
            API-->>UI: 400 Bad Request
        else Copy available
            API->>DB: BEGIN<br/>available_copies - 1<br/>INSERT borrowing<br/>COMMIT
            DB-->>API: new borrowing row
            API-->>UI: 201 Created<br/>Location: /api/borrowings/3<br/>{ success, message, data }
        end
    end
    UI-->>Student: Toast + updated table + panel

    Note over Student,DB: 4. Return the book (protected PATCH)
    Student->>UI: Clicks Return
    UI->>API: PATCH /api/borrowings/3/return<br/>Authorization: Bearer JWT
    API->>DB: BEGIN<br/>status = returned<br/>returned_at = now<br/>available_copies + 1<br/>COMMIT
    DB-->>API: updated record
    API-->>UI: 200 OK<br/>{ success, data }
    UI-->>Student: Record marked returned
```

---

## 3. How every request is processed

This is the pipeline implemented in `server.js`, `middleware/auth.js`, and the
route files. It explains where each status code can come from.

```mermaid
flowchart TD
    A["Client sends HTTP request<br/>method + URL + headers + body"] --> B{"Route exists?"}
    B -->|"No"| E404["404 Not Found<br/>JSON error"]
    B -->|"Yes"| C{"Protected route?"}
    C -->|"No"| G{"Body / id / query valid?"}
    C -->|"Yes"| D{"Bearer JWT valid?"}
    D -->|"No"| E401["401 Unauthorized<br/>JSON error"]
    D -->|"Yes"| F{"Role allowed?"}
    F -->|"No"| E403["403 Forbidden<br/>JSON error"]
    F -->|"Yes"| G
    G -->|"No"| E400["400 Bad Request<br/>error.details[]"]
    G -->|"Yes"| H["Run SQLite query<br/>or transaction"]
    H --> I{"Unexpected error?"}
    I -->|"Yes"| E500["500 Internal Server Error<br/>JSON error"]
    I -->|"No"| J["200 OK or 201 Created<br/>JSON success"]
```

---

## 4. Book copy state

A book's availability is changed only inside the borrowing transaction, so the
catalog and the borrowing records stay consistent.

```mermaid
stateDiagram-v2
    [*] --> Available: POST /api/books<br/>availableCopies = totalCopies
    Available --> Available: PATCH .../return<br/>availableCopies + 1
    Available --> Borrowed: POST /api/borrowings<br/>availableCopies − 1
    Borrowed --> Available: PATCH /api/borrowings/:id/return<br/>availableCopies + 1
    Borrowed --> Borrowed: Another copy is borrowed<br/>(while copies remain)
    note right of Available
        A request is rejected with 400
        when availableCopies is 0.
    end note
```
