(function () {
  const KEY = 'exp1_lib';
  const { api, esc, toast, openModal, closeModal, getUser, setSession } = window.LabUI;
  let currentTab = 'catalog';
  let booksCache = [];
  let materialsCache = [];

  function getTabs(user) {
    const tabs = [
      { id: 'catalog', label: 'Book Catalog' },
      { id: 'materials', label: 'Study Materials' },
      { id: 'contact', label: 'Contact Library' },
    ];
    if (user && user.role === 'student') {
      tabs.push({ id: 'history', label: 'My Borrow History & Fines' });
      tabs.push({ id: 'profile', label: 'My Profile' });
    }
    if (user && user.role === 'admin') {
      tabs.push({ id: 'admin', label: 'Librarian Admin' });
    }
    if (!user) {
      tabs.push({ id: 'auth', label: 'Login / Register' });
    }
    return tabs;
  }

  function renderHeader() {
    const user = getUser(KEY);
    const tabs = getTabs(user);
    if (!tabs.some((t) => t.id === currentTab)) currentTab = 'catalog';

    document.getElementById('nav-tabs').innerHTML = tabs
      .map((t) => `<button class="nav-btn ${currentTab === t.id ? 'active' : ''}" data-tab="${t.id}">${esc(t.label)}</button>`)
      .join('');

    document.querySelectorAll('#nav-tabs .nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentTab = btn.dataset.tab;
        render();
      });
    });

    const pill = document.getElementById('user-pill');
    if (user) {
      pill.innerHTML = `
        <span class="badge badge-primary">${esc(user.role.toUpperCase())}</span>
        <strong>${esc(user.name)}</strong>
        <button class="btn btn-sm" id="logout-btn">Logout</button>
      `;
      document.getElementById('logout-btn').addEventListener('click', () => {
        setSession(KEY, '', null);
        currentTab = 'catalog';
        toast('Logged out');
        render();
      });
    } else {
      pill.innerHTML = `<button class="btn btn-primary btn-sm" id="go-login-btn">Login / Register</button>`;
      document.getElementById('go-login-btn').addEventListener('click', () => {
        currentTab = 'auth';
        render();
      });
    }
  }

  async function renderCatalog(root) {
    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Search Library Books</h2>
          <span class="muted" id="books-count">Loading...</span>
        </div>
        <form id="book-search-form" class="form-grid">
          <div class="field">
            <label>Keyword (Title, Author, ISBN)</label>
            <input type="text" id="book-q" placeholder="Search books..." />
          </div>
          <div class="field">
            <label>Category</label>
            <select id="book-cat">
              <option value="">All Categories</option>
              <option>Programming</option>
              <option>Algorithms</option>
              <option>Software Engineering</option>
              <option>Databases</option>
              <option>Networking</option>
              <option>Web Development</option>
            </select>
          </div>
          <div class="field" style="justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">Search Books</button>
          </div>
        </form>
      </div>
      <div id="books-grid" class="grid grid-3"></div>
    `;

    async function loadBooks() {
      const q = document.getElementById('book-q').value.trim();
      const cat = document.getElementById('book-cat').value;
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (cat) params.set('category', cat);
      booksCache = await api(KEY, 'api/books?' + params.toString());
      document.getElementById('books-count').textContent = `${booksCache.length} book(s) found`;
      const grid = document.getElementById('books-grid');
      if (!booksCache.length) {
        grid.innerHTML = '<div class="card muted">No matching books found.</div>';
        return;
      }
      grid.innerHTML = booksCache.map((b) => `
        <div class="card">
          <div class="actions-row" style="justify-content:space-between; margin-bottom:0.4rem;">
            <span class="badge badge-primary">${esc(b.category)}</span>
            <span class="badge ${b.available_copies > 0 ? 'badge-success' : 'badge-danger'}">
              ${b.available_copies} / ${b.total_copies} Available
            </span>
          </div>
          <h3 style="margin:0.25rem 0;">${esc(b.title)}</h3>
          <div class="muted">${esc(b.author)}</div>
          <div class="muted" style="font-size:0.8rem; margin:0.4rem 0;">ISBN: ${esc(b.isbn)} &bull; Shelf: ${esc(b.shelf_location)}</div>
          <button class="btn btn-sm btn-primary view-book-btn" data-id="${b.id}">Book Details</button>
        </div>
      `).join('');

      grid.querySelectorAll('.view-book-btn').forEach((btn) => {
        btn.addEventListener('click', () => showBookDetails(Number(btn.dataset.id)));
      });
    }

    document.getElementById('book-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      loadBooks().catch((err) => toast(err.message, 'error'));
    });

    await loadBooks();
  }

  async function showBookDetails(id) {
    const b = await api(KEY, `api/books/${id}`);
    openModal(b.title, `
      <p><strong>Author:</strong> ${esc(b.author)}</p>
      <p><strong>ISBN:</strong> ${esc(b.isbn)}</p>
      <p><strong>Category:</strong> ${esc(b.category)} &nbsp;|&nbsp; <strong>Publisher:</strong> ${esc(b.publisher)} (${esc(b.publication_year)})</p>
      <p><strong>Shelf Location:</strong> ${esc(b.shelf_location)}</p>
      <p><strong>Availability:</strong> ${b.available_copies} of ${b.total_copies} copies available</p>
      <p>${esc(b.description || 'No description provided.')}</p>
      <p class="muted">Students can request book issue at the circulation desk or via Librarian Admin.</p>
    `);
  }

  async function renderMaterials(root) {
    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Search Study Materials (Year &amp; Semester Wise)</h2>
        </div>
        <form id="mat-search-form" class="form-grid">
          <div class="field">
            <label>Year</label>
            <select id="mat-year">
              <option value="">All Years</option>
              <option value="1">1st Year</option>
              <option value="2">2nd Year</option>
              <option value="3">3rd Year</option>
              <option value="4">4th Year</option>
            </select>
          </div>
          <div class="field">
            <label>Semester</label>
            <select id="mat-sem">
              <option value="">All Semesters</option>
              ${[1,2,3,4,5,6,7,8].map((s) => `<option value="${s}">Semester ${s}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Subject / Title</label>
            <input type="text" id="mat-q" placeholder="e.g. CSA4305, DBMS..." />
          </div>
          <div class="field" style="justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">Filter Materials</button>
          </div>
        </form>
      </div>
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Subject</th><th>Year / Sem</th><th>Type</th><th>Actions</th></tr></thead>
          <tbody id="mat-tbody"></tbody>
        </table>
      </div>
    `;

    async function loadMaterials() {
      const p = new URLSearchParams();
      const y = document.getElementById('mat-year').value;
      const s = document.getElementById('mat-sem').value;
      const q = document.getElementById('mat-q').value.trim();
      if (y) p.set('year', y);
      if (s) p.set('semester', s);
      if (q) p.set('q', q);
      materialsCache = await api(KEY, 'api/materials?' + p.toString());
      const tb = document.getElementById('mat-tbody');
      if (!materialsCache.length) {
        tb.innerHTML = '<tr><td colspan="5" class="muted">No materials matched your filter.</td></tr>';
        return;
      }
      tb.innerHTML = materialsCache.map((m) => `
        <tr>
          <td><strong>${esc(m.title)}</strong><div class="muted" style="font-size:0.78rem;">${esc(m.file_name)}</div></td>
          <td>${esc(m.subject)}</td>
          <td>Year ${m.year} &bull; Sem ${m.semester}</td>
          <td><span class="badge badge-primary">${esc(m.category)}</span></td>
          <td class="actions-row">
            <button class="btn btn-sm view-mat-btn" data-id="${m.id}">View</button>
            <a class="btn btn-sm btn-primary" href="api/materials/${m.id}/download">Download</a>
          </td>
        </tr>
      `).join('');

      tb.querySelectorAll('.view-mat-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = materialsCache.find((x) => x.id === Number(btn.dataset.id));
          openModal(m.title, `
            <p class="muted">${esc(m.subject)} &bull; Year ${m.year}, Semester ${m.semester} (${esc(m.category)})</p>
            <pre style="white-space:pre-wrap; background:#f8fafc; padding:0.9rem; border-radius:8px; border:1px solid #e2e8f0;">${esc(m.content)}</pre>
            <a class="btn btn-primary" href="api/materials/${m.id}/download">Download ${esc(m.file_name)}</a>
          `);
        });
      });
    }

    document.getElementById('mat-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      loadMaterials().catch((err) => toast(err.message, 'error'));
    });

    await loadMaterials();
  }

  async function renderStudentHistoryAndFines(root) {
    const [borrows, fines] = await Promise.all([api(KEY, 'api/borrows'), api(KEY, 'api/fines')]);
    const unpaidTotal = fines.filter((f) => f.status === 'unpaid').reduce((s, f) => s + Number(f.amount), 0);

    root.innerHTML = `
      <div class="grid grid-3" style="margin-bottom:1rem;">
        <div class="stat-card"><div class="stat-label">Total Borrows</div><div class="stat-value">${borrows.length}</div></div>
        <div class="stat-card"><div class="stat-label">Currently Issued</div><div class="stat-value">${borrows.filter((b) => b.status === 'issued').length}</div></div>
        <div class="stat-card"><div class="stat-label">Pending Fines</div><div class="stat-value" style="color:${unpaidTotal > 0 ? 'var(--danger)' : 'var(--success)'}">Rs. ${unpaidTotal}</div></div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">My Borrow History</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Book</th><th>Issue Date</th><th>Exp Date</th><th>Return Date</th><th>Status</th><th>Est. Fine</th></tr></thead>
            <tbody>
              ${borrows.length ? borrows.map((b) => `
                <tr>
                  <td><strong>${esc(b.book_title)}</strong><div class="muted">${esc(b.isbn)}</div></td>
                  <td>${esc(b.issue_date)}</td>
                  <td>${esc(b.exp_date)}</td>
                  <td>${esc(b.return_date || '—')}</td>
                  <td><span class="badge ${b.status === 'returned' ? 'badge-success' : b.overdue_days > 0 ? 'badge-danger' : 'badge-warning'}">
                    ${b.status === 'returned' ? 'Returned' : b.overdue_days > 0 ? `Overdue (${b.overdue_days}d)` : 'Issued'}
                  </span></td>
                  <td>Rs. ${b.status === 'returned' ? b.fine_amount : b.estimated_fine}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" class="muted">No borrow history yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Check Fine</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Reason</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${fines.length ? fines.map((f) => `
                <tr>
                  <td>${esc(f.reason)}</td>
                  <td><strong>Rs. ${f.amount}</strong></td>
                  <td><span class="badge ${f.status === 'paid' ? 'badge-success' : 'badge-danger'}">${esc(f.status.toUpperCase())}</span></td>
                  <td>${f.status === 'unpaid' ? `<button class="btn btn-sm btn-success pay-fine-btn" data-id="${f.id}">Pay Fine</button>` : `Paid ${esc(f.paid_at || '')}`}</td>
                </tr>
              `).join('') : '<tr><td colspan="4" class="muted">No fines recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    root.querySelectorAll('.pay-fine-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/fines/${btn.dataset.id}/pay`, { method: 'POST' });
          toast('Fine paid successfully!', 'success');
          render();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  async function renderProfile(root) {
    const p = await api(KEY, 'api/profile');
    root.innerHTML = `
      <div class="card" style="max-width:640px;">
        <div class="card-header"><h2 class="card-title">My Student Profile</h2></div>
        <form id="profile-form" class="form-grid">
          <div class="field"><label>Full Name</label><input name="name" value="${esc(p.name)}" required /></div>
          <div class="field"><label>Email</label><input value="${esc(p.email)}" disabled /></div>
          <div class="field"><label>Roll Number</label><input name="roll_no" value="${esc(p.roll_no)}" /></div>
          <div class="field"><label>Department</label><input name="department" value="${esc(p.department)}" /></div>
          <div class="field"><label>Year</label><input type="number" min="1" max="4" name="year" value="${p.year}" /></div>
          <div class="field"><label>Semester</label><input type="number" min="1" max="8" name="semester" value="${p.semester}" /></div>
          <div class="field"><label>Phone</label><input name="phone" value="${esc(p.phone)}" /></div>
          <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Update Profile</button></div>
        </form>
      </div>
    `;
    document.getElementById('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try {
        const updated = await api(KEY, 'api/profile', { method: 'PUT', body: JSON.stringify(fd) });
        setSession(KEY, window.LabUI.getToken(KEY), updated);
        toast('Profile updated', 'success');
        renderHeader();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  async function renderAdmin(root) {
    const [stats, books, borrows, fines, users, materials, contacts] = await Promise.all([
      api(KEY, 'api/stats'),
      api(KEY, 'api/books'),
      api(KEY, 'api/borrows'),
      api(KEY, 'api/fines'),
      api(KEY, 'api/users'),
      api(KEY, 'api/materials'),
      api(KEY, 'api/contacts'),
    ]);
    const students = users.filter((u) => u.role === 'student');

    root.innerHTML = `
      <div class="grid grid-4" style="margin-bottom:1rem;">
        <div class="stat-card"><div class="stat-label">Book Titles / Copies</div><div class="stat-value">${stats.books.count} / ${stats.books.copies}</div></div>
        <div class="stat-card"><div class="stat-label">Issued Books</div><div class="stat-value">${stats.activeBorrows}</div></div>
        <div class="stat-card"><div class="stat-label">Unpaid Fines</div><div class="stat-value">Rs. ${stats.unpaidFines}</div></div>
        <div class="stat-card"><div class="stat-label">Students / Materials</div><div class="stat-value">${stats.students} / ${stats.materials}</div></div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Add Book</h3></div>
          <form id="add-book-form" class="form-grid">
            <div class="field"><label>ISBN</label><input name="isbn" required placeholder="978-..." /></div>
            <div class="field"><label>Title</label><input name="title" required /></div>
            <div class="field"><label>Author</label><input name="author" required /></div>
            <div class="field"><label>Category</label><input name="category" required value="Programming" /></div>
            <div class="field"><label>Total Copies</label><input type="number" min="1" name="total_copies" value="3" /></div>
            <div class="field"><label>Shelf</label><input name="shelf_location" value="CS-105" /></div>
            <div class="field" style="grid-column:1/-1;"><label>Description</label><textarea name="description" rows="2"></textarea></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Add Book</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Issue Book for Student</h3></div>
          <form id="issue-book-form" class="form-grid">
            <div class="field"><label>Student</label>
              <select name="user_id" required>
                ${students.map((s) => `<option value="${s.id}">${esc(s.name)} (${esc(s.roll_no || s.email)})</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Book</label>
              <select name="book_id" required>
                ${books.filter((b) => b.available_copies > 0).map((b) => `<option value="${b.id}">${esc(b.title)} (${b.available_copies} avail)</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Issue Date</label><input type="date" name="issue_date" value="${new Date().toISOString().slice(0, 10)}" required /></div>
            <div class="field"><label>Expected Return (Exp Date)</label><input type="date" name="exp_date" value="${new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}" required /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-success" type="submit">Issue Book</button></div>
          </form>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Inventory (Update / Delete Books)</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>ISBN</th><th>Avail / Total</th><th>Shelf</th><th>Actions</th></tr></thead>
            <tbody>
              ${books.map((b) => `
                <tr>
                  <td><strong>${esc(b.title)}</strong><div class="muted">${esc(b.author)}</div></td>
                  <td>${esc(b.isbn)}</td>
                  <td>${b.available_copies} / ${b.total_copies}</td>
                  <td>${esc(b.shelf_location)}</td>
                  <td class="actions-row">
                    <button class="btn btn-sm edit-book-btn" data-id="${b.id}">Update</button>
                    <button class="btn btn-sm btn-danger del-book-btn" data-id="${b.id}">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Return Book Status</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Book</th><th>Issue &rarr; Exp Date</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${borrows.map((br) => `
                <tr>
                  <td>${esc(br.student_name)}</td>
                  <td>${esc(br.book_title)}</td>
                  <td>${esc(br.issue_date)} &rarr; ${esc(br.exp_date)}</td>
                  <td><span class="badge ${br.status === 'returned' ? 'badge-success' : 'badge-warning'}">${esc(br.status)}</span></td>
                  <td>${br.status === 'issued' ? `<button class="btn btn-sm btn-primary return-btn" data-id="${br.id}">Mark Returned</button>` : `Returned ${esc(br.return_date)}`}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Make Fine / Manage Fines</h3></div>
          <form id="make-fine-form" class="form-grid" style="margin-bottom:0.85rem;">
            <div class="field"><label>Student</label>
              <select name="user_id" required>
                ${students.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Amount (Rs.)</label><input type="number" min="1" name="amount" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Reason</label><input name="reason" required placeholder="e.g. Damaged book cover / late return" /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-warning" type="submit">Make Fine</button></div>
          </form>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Student</th><th>Reason</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                ${fines.map((f) => `
                  <tr>
                    <td>${esc(f.student_name)}</td>
                    <td>${esc(f.reason)}</td>
                    <td>Rs. ${f.amount}</td>
                    <td>${f.status === 'unpaid' ? `<button class="btn btn-sm btn-success admin-pay-fine" data-id="${f.id}">Mark Paid</button>` : '<span class="badge badge-success">Paid</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Update / Add Study Material (Year &amp; Semester Wise)</h3></div>
          <form id="add-mat-form" class="form-grid" style="margin-bottom:0.85rem;">
            <div class="field"><label>Title</label><input name="title" required /></div>
            <div class="field"><label>Subject</label><input name="subject" required /></div>
            <div class="field"><label>Year</label><select name="year"><option>1</option><option>2</option><option selected>3</option><option>4</option></select></div>
            <div class="field"><label>Semester</label><select name="semester">${[1,2,3,4,5,6,7,8].map((s) => `<option ${s===5?'selected':''}>${s}</option>`).join('')}</select></div>
            <div class="field"><label>Type</label><select name="category"><option>Notes</option><option>Lab Manual</option><option>Question Bank</option><option>Syllabus</option></select></div>
            <div class="field"><label>File Name</label><input name="file_name" placeholder="notes.txt" /></div>
            <div class="field" style="grid-column:1/-1;"><label>Material Content</label><textarea name="content" rows="2" required></textarea></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Add Material</button></div>
          </form>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Title</th><th>Yr/Sem</th><th>Action</th></tr></thead>
              <tbody>
                ${materials.map((m) => `
                  <tr>
                    <td>${esc(m.title)}</td>
                    <td>Y${m.year}/S${m.semester}</td>
                    <td><button class="btn btn-sm edit-mat-btn" data-id="${m.id}">Update</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Contact Inquiries</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>From</th><th>Subject</th><th>Message</th><th>Date</th></tr></thead>
            <tbody>
              ${contacts.length ? contacts.map((c) => `
                <tr><td>${esc(c.name)} (${esc(c.email)})</td><td>${esc(c.subject)}</td><td>${esc(c.message)}</td><td>${esc(c.created_at)}</td></tr>
              `).join('') : '<tr><td colspan="4" class="muted">No inquiries yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('add-book-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/books', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Book added!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('issue-book-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/borrows/issue', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Book issued to student!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('make-fine-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/fines', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Fine created!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('add-mat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/materials', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Material added!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelectorAll('.del-book-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/books/${btn.dataset.id}`, { method: 'DELETE' });
          toast('Book deleted', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    root.querySelectorAll('.edit-book-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = books.find((x) => x.id === Number(btn.dataset.id));
        openModal('Update Book', `
          <form id="edit-book-modal" class="form-grid">
            <div class="field"><label>Title</label><input name="title" value="${esc(b.title)}" required /></div>
            <div class="field"><label>Author</label><input name="author" value="${esc(b.author)}" required /></div>
            <div class="field"><label>Category</label><input name="category" value="${esc(b.category)}" required /></div>
            <div class="field"><label>Total Copies</label><input type="number" name="total_copies" value="${b.total_copies}" required /></div>
            <div class="field"><label>Shelf</label><input name="shelf_location" value="${esc(b.shelf_location)}" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Save Changes</button></div>
          </form>
        `);
        document.getElementById('edit-book-modal').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api(KEY, `api/books/${b.id}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            closeModal();
            toast('Book updated!', 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });

    root.querySelectorAll('.edit-mat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = materials.find((x) => x.id === Number(btn.dataset.id));
        openModal('Update Study Material', `
          <form id="edit-mat-modal" class="form-grid">
            <div class="field"><label>Title</label><input name="title" value="${esc(m.title)}" required /></div>
            <div class="field"><label>Subject</label><input name="subject" value="${esc(m.subject)}" required /></div>
            <div class="field"><label>Year</label><input type="number" min="1" max="4" name="year" value="${m.year}" required /></div>
            <div class="field"><label>Semester</label><input type="number" min="1" max="8" name="semester" value="${m.semester}" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Content</label><textarea name="content" rows="4" required>${esc(m.content)}</textarea></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Update Material</button></div>
          </form>
        `);
        document.getElementById('edit-mat-modal').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api(KEY, `api/materials/${m.id}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            closeModal();
            toast('Material updated!', 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });

    root.querySelectorAll('.return-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/borrows/${btn.dataset.id}/return`, { method: 'POST', body: JSON.stringify({}) });
          toast('Book marked as returned!', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    root.querySelectorAll('.admin-pay-fine').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/fines/${btn.dataset.id}/pay`, { method: 'POST' });
          toast('Fine marked paid', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function renderContact(root) {
    root.innerHTML = `
      <div class="card" style="max-width:680px;">
        <div class="card-header"><h2 class="card-title">Contact Library Helpdesk</h2></div>
        <form id="contact-form" class="form-grid">
          <div class="field"><label>Your Name</label><input name="name" required /></div>
          <div class="field"><label>Email</label><input type="email" name="email" required /></div>
          <div class="field" style="grid-column:1/-1;"><label>Subject</label><input name="subject" required /></div>
          <div class="field" style="grid-column:1/-1;"><label>Message</label><textarea name="message" rows="4" required></textarea></div>
          <div class="field" style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Send Message</button></div>
        </form>
      </div>
    `;
    document.getElementById('contact-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/contact', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        e.target.reset();
        toast('Inquiry sent to library staff!', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  function renderAuth(root) {
    root.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">User / Librarian Login</h2></div>
          <form id="login-form" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" id="login-email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" id="login-pw" required /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Login</button></div>
          </form>
          <div style="margin-top:0.9rem; padding-top:0.8rem; border-top:1px solid var(--border);">
            <div class="muted" style="margin-bottom:0.45rem;">Quick Demo Accounts:</div>
            <div class="actions-row">
              <button class="btn btn-sm" id="demo-student">Student (arjun@college.edu)</button>
              <button class="btn btn-sm" id="demo-admin">Librarian Admin (librarian@college.edu)</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Student Registration</h2></div>
          <form id="reg-form" class="form-grid">
            <div class="field"><label>Full Name</label><input name="name" required /></div>
            <div class="field"><label>Email</label><input type="email" name="email" required /></div>
            <div class="field"><label>Password</label><input type="password" name="password" required /></div>
            <div class="field"><label>Roll Number</label><input name="roll_no" placeholder="CSA2399" /></div>
            <div class="field"><label>Department</label><input name="department" value="Computer Science" /></div>
            <div class="field"><label>Year</label><input type="number" min="1" max="4" name="year" value="3" /></div>
            <div class="field"><label>Semester</label><input type="number" min="1" max="8" name="semester" value="5" /></div>
            <div class="field"><label>Phone</label><input name="phone" /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-success" type="submit">Create Student Account</button></div>
          </form>
        </div>
      </div>
    `;

    document.getElementById('demo-student').addEventListener('click', () => {
      document.getElementById('login-email').value = 'arjun@college.edu';
      document.getElementById('login-pw').value = 'Student@123';
    });
    document.getElementById('demo-admin').addEventListener('click', () => {
      document.getElementById('login-email').value = 'librarian@college.edu';
      document.getElementById('login-pw').value = 'Admin@123';
    });

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        toast(`Welcome, ${res.user.name}!`, 'success');
        currentTab = res.user.role === 'admin' ? 'admin' : 'history';
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        toast('Account registered!', 'success');
        currentTab = 'catalog';
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function render() {
    renderHeader();
    const root = document.getElementById('view-root');
    try {
      if (currentTab === 'catalog') await renderCatalog(root);
      else if (currentTab === 'materials') await renderMaterials(root);
      else if (currentTab === 'history') await renderStudentHistoryAndFines(root);
      else if (currentTab === 'profile') await renderProfile(root);
      else if (currentTab === 'admin') await renderAdmin(root);
      else if (currentTab === 'contact') renderContact(root);
      else if (currentTab === 'auth') renderAuth(root);
    } catch (err) {
      root.innerHTML = `<div class="card">Error: ${esc(err.message)}</div>`;
    }
  }

  render();
})();
