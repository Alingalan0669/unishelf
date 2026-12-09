/**
 * app.js
 * ---------------------------------------------------------------------------
 * Frontend logic for the REST API demo.
 *
 * There is no framework here on purpose:
 *   - api() wraps fetch, sends the JWT, and logs the request/response
 *   - render functions build the book / borrowing / student views
 *   - the inspector panel shows the raw HTTP exchange for the video
 */

(() => {
  'use strict';

  // -------------------------------------------------------------------------
  // State + tiny DOM helpers
  // -------------------------------------------------------------------------
  const state = {
    token: null,
    user: null,
    activeTab: 'books',
    books: [],
    search: '',
    borrowingStatus: '',
    editingBookId: null
  };

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  const els = {
    apiStatus: $('#apiStatus'),
    apiStatusText: $('#apiStatusText'),

    loginForm: $('#loginForm'),
    loginIdentifier: $('#loginIdentifier'),
    loginPassword: $('#loginPassword'),
    loggedOutView: $('#loggedOutView'),
    loggedInView: $('#loggedInView'),
    authBadge: $('#authBadge'),
    accountAvatar: $('#accountAvatar'),
    accountName: $('#accountName'),
    accountRole: $('#accountRole'),
    accountMeta: $('#accountMeta'),
    tokenPreview: $('#tokenPreview'),
    copyTokenBtn: $('#copyTokenBtn'),
    logoutBtn: $('#logoutBtn'),

    booksBody: $('#booksBody'),
    booksMeta: $('#booksMeta'),
    booksEmpty: $('#booksEmpty'),
    booksTabCount: $('#booksTabCount'),
    booksRoleHint: $('#booksRoleHint'),
    searchForm: $('#searchForm'),
    searchInput: $('#searchInput'),
    showAllBooks: $('#showAllBooks'),
    addBookBtn: $('#addBookBtn'),

    borrowingsBody: $('#borrowingsBody'),
    borrowingsMeta: $('#borrowingsMeta'),
    borrowingsEmpty: $('#borrowingsEmpty'),
    borrowingsRoleHint: $('#borrowingsRoleHint'),
    borrowingFilters: $('#borrowingFilters'),

    studentsContent: $('#studentsContent'),
    studentsEndpoint: $('#studentsEndpoint'),
    addStudentBtn: $('#addStudentBtn'),

    inspectorEmpty: $('#inspectorEmpty'),
    inspectorBody: $('#inspectorBody'),
    clearInspector: $('#clearInspector'),
    reqMethod: $('#reqMethod'),
    reqUrl: $('#reqUrl'),
    reqHeaders: $('#reqHeaders'),
    reqBody: $('#reqBody'),
    resStatus: $('#resStatus'),
    resTime: $('#resTime'),
    resHeaders: $('#resHeaders'),
    resBody: $('#resBody'),

    bookDialog: $('#bookDialog'),
    bookForm: $('#bookForm'),
    bookDialogTitle: $('#bookDialogTitle'),
    bookDialogHint: $('#bookDialogHint'),
    bookSubmitBtn: $('#bookSubmitBtn'),

    studentDialog: $('#studentDialog'),
    studentForm: $('#studentForm'),

    toastContainer: $('#toastContainer')
  };

  const isInstructor = () => state.user?.role === 'instructor';
  const initials = (name = '') => {
    const cleaned = name.replace(/^(Prof\.?|Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, '');
    return cleaned
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || '–';
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[character]));
  }

  function formatDate(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    window.setTimeout(() => toast.remove(), 5000);
  }

  // -------------------------------------------------------------------------
  // API wrapper: sends the request and updates the inspector
  // -------------------------------------------------------------------------
  // `options.silent` performs background refreshes without replacing the
  // inspector, so a borrow/return/update response stays visible for the demo.
  async function api(method, path, body, options = {}) {
    const silent = options.silent === true;
    const headers = { Accept: 'application/json' };
    let requestBody;

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }

    const request = {
      method,
      url: window.location.origin + path,
      headers,
      body: body === undefined ? '' : JSON.stringify(body, null, 2)
    };

    const startedAt = performance.now();

    try {
      const response = await fetch(path, { method, headers, body: requestBody });
      const responseText = await response.text();

      let parsed = null;
      try {
        parsed = responseText ? JSON.parse(responseText) : null;
      } catch {
        parsed = null; // non-JSON response, keep the raw text for the panel
      }

      const responseHeaders = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });

      if (!silent) {
        showInspector({
          request,
          response: {
            status: response.status,
            statusText: response.statusText,
            headers: responseHeaders,
            body: responseText,
            time: Math.round(performance.now() - startedAt)
          }
        });
      }

      // A protected call failed because the token is missing/expired.
      if (response.status === 401 && state.token && !path.includes('/auth/login')) {
        clearSession();
      }

      return { ok: response.ok, status: response.status, data: parsed };
    } catch (error) {
      if (!silent) {
        showInspector({
          request,
          response: {
            status: 'ERR',
            statusText: 'Network error',
            headers: {},
            body: String(error),
            time: Math.round(performance.now() - startedAt)
          }
        });
      }
      showToast('Network error: could not reach the API.', 'error');
      return { ok: false, status: 0, data: null };
    }
  }

  function apiErrorText(result) {
    const error = result?.data?.error;
    if (!error) return 'Request failed.';
    const details = Array.isArray(error.details) ? ` ${error.details.join(' ')}` : '';
    return `${error.message}${details}`;
  }

  function showApiError(result) {
    showToast(apiErrorText(result), 'error');
  }

  // -------------------------------------------------------------------------
  // Inspector rendering
  // -------------------------------------------------------------------------
  function statusClass(status) {
    if (typeof status !== 'number') return 'status-error';
    if (status >= 200 && status < 300) return 'status-2xx';
    if (status >= 400 && status < 500) return 'status-4xx';
    return 'status-5xx';
  }

  function kvMarkup(dictionary) {
    const entries = Object.entries(dictionary || {});
    if (entries.length === 0) {
      return '<div class="kv-empty">No headers sent</div>';
    }
    return entries
      .map(([key, value]) => `
        <div class="kv-row">
          <span class="kv-key">${escapeHtml(key)}</span>
          <span class="kv-val">${escapeHtml(value)}</span>
        </div>
      `)
      .join('');
  }

  function syntaxHighlightJson(raw) {
    // Escape HTML first, then wrap JSON tokens in coloured spans.
    const escaped = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    return escaped.replace(
      /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (match) => {
        let className = 'json-number';
        if (match.startsWith('"')) {
          className = match.trimEnd().endsWith(':') ? 'json-key' : 'json-string';
        } else if (match === 'true' || match === 'false') {
          className = 'json-boolean';
        } else if (match === 'null') {
          className = 'json-null';
        }
        return `<span class="${className}">${match}</span>`;
      }
    );
  }

  function prettyForPanel(responseBody) {
    if (!responseBody) return '';
    try {
      return JSON.stringify(JSON.parse(responseBody), null, 2);
    } catch {
      return responseBody;
    }
  }

  function showInspector({ request, response }) {
    els.inspectorEmpty.classList.add('hidden');
    els.inspectorBody.classList.remove('hidden');

    els.reqMethod.textContent = request.method;
    els.reqMethod.className = `method-badge method-${request.method.toLowerCase()}`;
    els.reqUrl.textContent = request.url;
    els.reqHeaders.innerHTML = kvMarkup(request.headers);

    if (request.body) {
      els.reqBody.textContent = request.body;
      els.reqBody.classList.remove('is-empty');
    } else {
      els.reqBody.textContent = '—';
      els.reqBody.classList.add('is-empty');
    }

    const statusLabel = `${response.status} ${response.statusText || ''}`.trim();
    els.resStatus.textContent = statusLabel;
    els.resStatus.className = `status-badge ${statusClass(response.status)}`;
    els.resTime.textContent = typeof response.time === 'number' ? `${response.time} ms` : '—';
    els.resHeaders.innerHTML = kvMarkup(response.headers);

    const prettyBody = prettyForPanel(response.body);
    if (prettyBody) {
      els.resBody.innerHTML = syntaxHighlightJson(prettyBody);
      els.resBody.classList.remove('is-empty');
    } else {
      els.resBody.textContent = '—';
      els.resBody.classList.add('is-empty');
    }
  }

  // -------------------------------------------------------------------------
  // Session + authentication UI
  // -------------------------------------------------------------------------
  function saveSession(token, user) {
    state.token = token;
    state.user = user;
    try {
      sessionStorage.setItem('library.token', token);
      sessionStorage.setItem('library.user', JSON.stringify(user));
    } catch {
      /* sessionStorage can be disabled; the demo still works in memory */
    }
  }

  function clearSession() {
    state.token = null;
    state.user = null;
    try {
      sessionStorage.removeItem('library.token');
      sessionStorage.removeItem('library.user');
    } catch {
      /* ignore */
    }
    applyAuthUI();
  }

  function restoreSession() {
    try {
      const token = sessionStorage.getItem('library.token');
      const user = JSON.parse(sessionStorage.getItem('library.user') || 'null');
      if (token && user && user.id) {
        state.token = token;
        state.user = user;
      }
    } catch {
      /* ignore malformed storage */
    }
  }

  function applyAuthUI() {
    const signedIn = Boolean(state.user);

    els.loggedOutView.classList.toggle('hidden', signedIn);
    els.loggedInView.classList.toggle('hidden', !signedIn);
    els.authBadge.classList.remove('is-student', 'is-instructor');

    if (!signedIn) {
      els.authBadge.textContent = 'Not signed in';
      els.booksRoleHint.textContent = 'Public view — sign in to borrow';
      els.borrowingsRoleHint.textContent = '';
    } else {
      els.authBadge.textContent = state.user.role === 'instructor' ? 'Signed in · instructor' : 'Signed in · student';
      els.authBadge.classList.add(state.user.role === 'instructor' ? 'is-instructor' : 'is-student');

      els.accountAvatar.textContent = initials(state.user.name);
      els.accountAvatar.className = `avatar ${state.user.role === 'instructor' ? 'avatar-instructor' : 'avatar-student'}`;
      els.accountName.textContent = state.user.name;
      els.accountRole.textContent = state.user.role;
      els.accountRole.className = `role-tag ${state.user.role}`;
      els.accountMeta.textContent = `${state.user.studentNumber} · ${state.user.email}`;
      els.tokenPreview.textContent = `${state.token.slice(0, 26)}…${state.token.slice(-10)}`;
      els.tokenPreview.title = state.token;

      els.booksRoleHint.textContent = isInstructor()
        ? 'Instructor — can add, edit, and delete books'
        : 'Student — can borrow and return books';
    }

    // Instructor-only controls (Add book, member management).
    $$('.instructor-only').forEach((element) => {
      element.classList.toggle('hidden', !isInstructor());
    });
    els.addStudentBtn.classList.toggle('hidden', !isInstructor());
  }

  async function loginWith(identifier, password) {
    const result = await api('POST', '/api/auth/login', { identifier, password });

    if (!result.ok) {
      showApiError(result);
      return;
    }

    saveSession(result.data.data.token, result.data.data.user);
    applyAuthUI();
    showToast(result.data.message || 'Signed in.', 'success');
    loadActiveTab({ silent: true });
  }

  // -------------------------------------------------------------------------
  // Books
  // -------------------------------------------------------------------------
  async function loadBooks(search = state.search, options = {}) {
    const query = search ? `/api/books?search=${encodeURIComponent(search)}` : '/api/books';
    const result = await api('GET', query, undefined, options);

    if (!result.ok) {
      state.books = [];
      els.booksBody.innerHTML = '';
      els.booksMeta.textContent = apiErrorText(result);
      els.booksEmpty.classList.remove('hidden');
      els.booksEmpty.textContent = 'Could not load books.';
      return;
    }

    state.books = result.data.data;
    renderBooks();
  }

  function renderBooks() {
    const books = state.books;
    els.booksTabCount.textContent = books.length;

    if (state.search) {
      els.booksMeta.textContent = `${books.length} result${books.length === 1 ? '' : 's'} for “${state.search}”`;
      els.booksEmpty.textContent = `No books matched “${state.search}”.`;
    } else {
      els.booksMeta.textContent = `${books.length} book${books.length === 1 ? '' : 's'} in the catalog`;
      els.booksEmpty.textContent = 'No books in the catalog yet.';
    }

    els.booksEmpty.classList.toggle('hidden', books.length > 0);

    els.booksBody.innerHTML = books.map((book) => {
      const available = book.availableCopies;
      const total = book.totalCopies;
      const availabilityClass = available === 0 ? 'avail-none' : available < total ? 'avail-partial' : 'avail-full';
      const availabilityText = available === 0 ? 'Out of stock' : `${available} of ${total} available`;

      const actions = isInstructor()
        ? `
          <button type="button" class="btn btn-ghost" data-action="edit" data-id="${book.id}">Edit</button>
          <button type="button" class="btn btn-danger" data-action="delete" data-id="${book.id}">Delete</button>
        `
        : `
          <button type="button" class="btn ${available === 0 ? 'btn-ghost' : 'btn-primary'}"
            data-action="borrow" data-id="${book.id}" ${available === 0 ? 'disabled' : ''}>
            Borrow
          </button>
        `;

      return `
        <tr>
          <td>
            <span class="book-title">${escapeHtml(book.title)}</span>
            <span class="book-author">${escapeHtml(book.author)}</span>
          </td>
          <td><span class="isbn">${escapeHtml(book.isbn)}</span></td>
          <td><span class="cat">${escapeHtml(book.category)}</span></td>
          <td><span class="avail ${availabilityClass}">${availabilityText}</span></td>
          <td><span class="row-actions">${actions}</span></td>
        </tr>
      `;
    }).join('');
  }

  function openBookDialog(book = null) {
    state.editingBookId = book ? book.id : null;
    els.bookForm.reset();

    if (book) {
      els.bookDialogTitle.textContent = 'Edit book';
      els.bookDialogHint.textContent = `PUT /api/books/${book.id} · instructor only`;
      els.bookSubmitBtn.textContent = 'Update book';
      els.bookForm.elements.title.value = book.title;
      els.bookForm.elements.author.value = book.author;
      els.bookForm.elements.category.value = book.category;
      els.bookForm.elements.isbn.value = book.isbn;
      els.bookForm.elements.totalCopies.value = book.totalCopies;
    } else {
      els.bookDialogTitle.textContent = 'Add book';
      els.bookDialogHint.textContent = 'POST /api/books · instructor only';
      els.bookSubmitBtn.textContent = 'Create book';
      els.bookForm.elements.totalCopies.value = 1;
    }

    els.bookDialog.showModal();
  }

  async function borrowBook(book) {
    if (!state.token) {
      showToast('Borrowing requires a login. Watch the 401 response in the panel.', 'info');
    }

    const result = await api('POST', '/api/borrowings', { bookId: book.id });

    if (!result.ok) {
      showApiError(result);
      return;
    }

    showToast(result.data.message || `Borrowed "${book.title}".`, 'success');
    await loadBooks(state.search, { silent: true });
    if (state.activeTab === 'borrowings') loadBorrowings({ silent: true });
  }

  async function deleteBook(book) {
    const confirmed = window.confirm(
      `Delete "${book.title}"?\n\nThis sends DELETE /api/books/${book.id}. Returned borrowing history for this book will also be removed.`
    );
    if (!confirmed) return;

    const result = await api('DELETE', `/api/books/${book.id}`);

    if (!result.ok) {
      showApiError(result);
      return;
    }

    showToast(result.data.message || 'Book deleted.', 'success');
    await loadBooks(state.search, { silent: true });
  }

  // -------------------------------------------------------------------------
  // Borrowing records
  // -------------------------------------------------------------------------
  async function loadBorrowings(options = {}) {
    if (!state.token) {
      els.borrowingsBody.innerHTML = '';
      els.borrowingsEmpty.classList.remove('hidden');
      els.borrowingsEmpty.textContent = 'Sign in to view borrowing records. Without a token the API returns 401 Unauthorized.';
      els.borrowingsMeta.textContent = 'Login required.';
      els.borrowingsRoleHint.textContent = '';
      return;
    }

    const query = state.borrowingStatus ? `/api/borrowings?status=${state.borrowingStatus}` : '/api/borrowings';
    const result = await api('GET', query, undefined, options);

    if (!result.ok) {
      els.borrowingsBody.innerHTML = '';
      els.borrowingsEmpty.classList.remove('hidden');
      els.borrowingsEmpty.textContent = apiErrorText(result);
      els.borrowingsMeta.textContent = 'Could not load borrowing records.';
      return;
    }

    renderBorrowings(result.data.data);
  }

  function renderBorrowings(records) {
    const filterLabel = state.borrowingStatus === 'borrowed'
      ? 'active loans'
      : state.borrowingStatus === 'returned'
        ? 'returned loans'
        : 'all records';

    els.borrowingsMeta.textContent = `${records.length} ${filterLabel}`;
    els.borrowingsRoleHint.textContent = isInstructor() ? 'Viewing all members' : 'Only your records';
    els.borrowingsEmpty.classList.toggle('hidden', records.length > 0);
    els.borrowingsEmpty.textContent = 'No borrowing records match this filter.';

    els.borrowingsBody.innerHTML = records.map((record) => {
      const isActive = record.status === 'borrowed';
      const overdue = isActive && new Date(record.dueAt) < new Date();

      const actions = isActive
        ? `<button type="button" class="btn btn-ghost" data-action="return" data-id="${record.id}">Return</button>`
        : '<span class="muted small">Returned</span>';

      return `
        <tr>
          <td>
            <span class="book-title">${escapeHtml(record.bookTitle)}</span>
            <span class="book-author">${escapeHtml(record.bookIsbn)}</span>
          </td>
          <td>
            <span class="book-title">${escapeHtml(record.studentName)}</span>
            <span class="book-author">${escapeHtml(record.studentNumber)}</span>
          </td>
          <td><span class="date">${formatDate(record.borrowedAt)}</span></td>
          <td>
            <span class="date ${overdue ? 'overdue' : ''}">
              ${formatDate(record.dueAt)}${overdue ? ' · overdue' : ''}
            </span>
          </td>
          <td><span class="status-pill ${record.status}">${record.status}</span></td>
          <td><span class="row-actions">${actions}</span></td>
        </tr>
      `;
    }).join('');
  }

  async function returnBorrowing(recordId) {
    const result = await api('PATCH', `/api/borrowings/${recordId}/return`);

    if (!result.ok) {
      showApiError(result);
      return;
    }

    showToast(result.data.message || 'Book returned.', 'success');
    loadBorrowings({ silent: true });
    loadBooks(state.search, { silent: true });
  }

  // -------------------------------------------------------------------------
  // Students
  // -------------------------------------------------------------------------
  async function loadStudents(options = {}) {
    if (!state.token) {
      els.studentsEndpoint.textContent = 'GET /api/students';
      els.studentsContent.innerHTML = '<div class="empty">Sign in to view student information. Student endpoints require a JWT.</div>';
      els.addStudentBtn.classList.add('hidden');
      return;
    }

    if (isInstructor()) {
      els.studentsEndpoint.textContent = 'GET /api/students';
      els.addStudentBtn.classList.remove('hidden');
      const result = await api('GET', '/api/students', undefined, options);

      if (!result.ok) {
        els.studentsContent.innerHTML = `<div class="empty">${escapeHtml(apiErrorText(result))}</div>`;
        return;
      }

      renderStudents(result.data.data);
      return;
    }

    // A student can only read their own profile.
    els.studentsEndpoint.textContent = `GET /api/students/${state.user.id}`;
    els.addStudentBtn.classList.add('hidden');
    const result = await api('GET', `/api/students/${state.user.id}`, undefined, options);

    if (!result.ok) {
      els.studentsContent.innerHTML = `<div class="empty">${escapeHtml(apiErrorText(result))}</div>`;
      return;
    }

    renderStudentProfile(result.data.data);
  }

  function renderStudents(students) {
    els.studentsContent.innerHTML = `
      <div class="table-meta"><span>${students.length} member${students.length === 1 ? '' : 's'}</span></div>
      <div class="student-grid">
        ${students.map((student) => {
          const canDelete = student.id !== state.user.id;
          return `
            <div class="member-card">
              <span class="avatar avatar-${student.role}">${escapeHtml(initials(student.name))}</span>
              <div class="member-info">
                <strong>${escapeHtml(student.name)}</strong>
                <small>${escapeHtml(student.studentNumber)} · ${escapeHtml(student.email)}</small>
              </div>
              <span class="role-tag ${student.role}">${student.role}</span>
              ${canDelete ? `
                <button type="button" class="btn btn-danger btn-sm" data-action="delete-student"
                  data-id="${student.id}" data-name="${escapeHtml(student.name)}">Delete</button>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderStudentProfile(student) {
    els.studentsContent.innerHTML = `
      <div class="profile-card">
        <span class="avatar avatar-student">${escapeHtml(initials(student.name))}</span>
        <div class="profile-details">
          <div class="account-name">
            <h4>${escapeHtml(student.name)}</h4>
            <span class="role-tag student">student</span>
          </div>
          <p>${escapeHtml(student.email)}</p>
          <div class="profile-meta">
            <span>${escapeHtml(student.studentNumber)}</span>
            <span>id ${student.id}</span>
          </div>
          <p class="hint">Students can read only their own profile. Requesting another student's id returns 403 Forbidden.</p>
        </div>
      </div>
    `;
  }

  async function deleteStudent(studentId, studentName) {
    const confirmed = window.confirm(
      `Delete ${studentName}?\n\nThis sends DELETE /api/students/${studentId}. Returned borrowing history for this member will also be removed.`
    );
    if (!confirmed) return;

    const result = await api('DELETE', `/api/students/${studentId}`);

    if (!result.ok) {
      showApiError(result);
      return;
    }

    showToast(result.data.message || 'Student deleted.', 'success');
    loadStudents({ silent: true });
  }

  // -------------------------------------------------------------------------
  // Tabs
  // -------------------------------------------------------------------------
  function loadActiveTab(options = {}) {
    if (state.activeTab === 'books') {
      loadBooks(state.search, options);
    } else if (state.activeTab === 'borrowings') {
      loadBorrowings(options);
    } else {
      loadStudents(options);
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;

    $$('.tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.tab === tabName);
    });
    $$('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
    });

    loadActiveTab();
  }

  // -------------------------------------------------------------------------
  // Event wiring
  // -------------------------------------------------------------------------
  function wireEvents() {
    // Login form
    els.loginForm.addEventListener('submit', (event) => {
      event.preventDefault();
      loginWith(els.loginIdentifier.value.trim(), els.loginPassword.value);
    });

    // Quick demo account buttons
    $$('.quick-login').forEach((button) => {
      button.addEventListener('click', () => {
        els.loginIdentifier.value = button.dataset.identifier;
        els.loginPassword.value = button.dataset.password;
        loginWith(button.dataset.identifier, button.dataset.password);
      });
    });

    els.logoutBtn.addEventListener('click', () => {
      clearSession();
      showToast('Signed out. Token removed from this tab.', 'info');
      loadActiveTab();
    });

    els.copyTokenBtn.addEventListener('click', async () => {
      if (!state.token) return;
      try {
        await navigator.clipboard.writeText(state.token);
        showToast('Full JWT copied to the clipboard.', 'success');
      } catch {
        showToast('Could not access the clipboard. Select the token manually.', 'error');
      }
    });

    // Search
    els.searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      state.search = els.searchInput.value.trim();
      loadBooks(state.search);
    });
    els.showAllBooks.addEventListener('click', () => {
      state.search = '';
      els.searchInput.value = '';
      loadBooks('');
    });

    // Tabs
    $$('.tab').forEach((tab) => {
      tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // Book actions (event delegation)
    els.booksBody.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;

      const book = state.books.find((item) => item.id === Number(button.dataset.id));
      if (!book) return;

      if (button.dataset.action === 'borrow') borrowBook(book);
      if (button.dataset.action === 'edit') openBookDialog(book);
      if (button.dataset.action === 'delete') deleteBook(book);
    });

    els.addBookBtn.addEventListener('click', () => openBookDialog());

    // Book form
    els.bookForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const formData = new FormData(els.bookForm);
      const payload = {
        title: String(formData.get('title') || '').trim(),
        author: String(formData.get('author') || '').trim(),
        category: String(formData.get('category') || '').trim(),
        isbn: String(formData.get('isbn') || '').trim(),
        totalCopies: Number(formData.get('totalCopies'))
      };

      els.bookSubmitBtn.disabled = true;
      const result = state.editingBookId
        ? await api('PUT', `/api/books/${state.editingBookId}`, payload)
        : await api('POST', '/api/books', payload);
      els.bookSubmitBtn.disabled = false;

      if (!result.ok) {
        showApiError(result);
        return;
      }

      showToast(result.data.message || 'Book saved.', 'success');
      els.bookDialog.close();
      loadBooks(state.search, { silent: true });
    });

    // Borrowing filters
    els.borrowingFilters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-status]');
      if (!button) return;

      state.borrowingStatus = button.dataset.status;
      $$('#borrowingFilters button').forEach((filterButton) => {
        filterButton.classList.toggle('is-active', filterButton === button);
      });
      loadBorrowings();
    });

    // Return action
    els.borrowingsBody.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action="return"]');
      if (!button) return;
      returnBorrowing(Number(button.dataset.id));
    });

    // Students actions
    els.studentsContent.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action="delete-student"]');
      if (!button) return;
      deleteStudent(Number(button.dataset.id), button.dataset.name);
    });

    els.addStudentBtn.addEventListener('click', () => {
      els.studentForm.reset();
      els.studentDialog.showModal();
    });

    // Student form
    els.studentForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const formData = new FormData(els.studentForm);
      const payload = {
        studentNumber: String(formData.get('studentNumber') || '').trim(),
        name: String(formData.get('name') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        role: String(formData.get('role') || 'student'),
        password: String(formData.get('password') || '')
      };

      const result = await api('POST', '/api/students', payload);

      if (!result.ok) {
        showApiError(result);
        return;
      }

      showToast(result.data.message || 'Student created.', 'success');
      els.studentDialog.close();
      loadStudents({ silent: true });
    });

    // Dialog close buttons
    $$('[data-close-dialog]').forEach((button) => {
      button.addEventListener('click', () => {
        const dialog = document.getElementById(button.dataset.closeDialog);
        if (dialog) dialog.close();
      });
    });

    // Clicking the dimmed backdrop closes a dialog.
    [els.bookDialog, els.studentDialog].forEach((dialog) => {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
    });

    // Inspector clear
    els.clearInspector.addEventListener('click', () => {
      els.inspectorBody.classList.add('hidden');
      els.inspectorEmpty.classList.remove('hidden');
    });
  }

  async function checkApiHealth() {
    try {
      const response = await fetch('/api/health');
      if (!response.ok) throw new Error('offline');

      els.apiStatus.classList.add('is-online');
      els.apiStatusText.textContent = 'API online';
    } catch {
      els.apiStatus.classList.add('is-offline');
      els.apiStatusText.textContent = 'API offline';
    }
  }

  // -------------------------------------------------------------------------
  // Start
  // -------------------------------------------------------------------------
  restoreSession();
  applyAuthUI();
  wireEvents();
  checkApiHealth();
  loadBooks('');
})();
