const express = require('express');
const path = require('node:path');
const { openDatabase, asyncHandler } = require('../shared/db');
const { hashPassword, verifyPassword, signToken, requireAuth } = require('../shared/auth');

function daysBetween(startIso, endIso) {
  const msPerDay = 86400000;
  const a = new Date(startIso + 'T00:00:00Z');
  const b = new Date(endIso + 'T00:00:00Z');
  return Math.floor((b - a) / msPerDay);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function initDb(dbPath) {
  const db = openDatabase(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      roll_no TEXT DEFAULT '',
      department TEXT DEFAULT 'CSE',
      year INTEGER DEFAULT 1,
      semester INTEGER DEFAULT 1,
      phone TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      isbn TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      category TEXT NOT NULL,
      publisher TEXT DEFAULT '',
      publication_year INTEGER DEFAULT 2023,
      total_copies INTEGER NOT NULL DEFAULT 1,
      available_copies INTEGER NOT NULL DEFAULT 1,
      shelf_location TEXT DEFAULT 'A-101',
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS borrows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      issue_date TEXT NOT NULL,
      exp_date TEXT NOT NULL,
      return_date TEXT,
      status TEXT NOT NULL DEFAULT 'issued',
      fine_amount REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS fines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      borrow_id INTEGER REFERENCES borrows(id) ON DELETE SET NULL,
      amount REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unpaid',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      year INTEGER NOT NULL,
      semester INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'Notes',
      content TEXT NOT NULL,
      file_name TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    const insUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, roll_no, department, year, semester, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insUser.run('Dr. Meera Nair (Librarian)', 'librarian@college.edu', hashPassword('Admin@123'), 'admin', 'LIB-01', 'Central Library', 0, 0, '9876543200');
    insUser.run('Arjun Kumar', 'arjun@college.edu', hashPassword('Student@123'), 'student', 'CSA2301', 'Computer Science', 3, 5, '9876543210');
    insUser.run('Priya Sharma', 'priya@college.edu', hashPassword('Student@123'), 'student', 'CSA2302', 'Computer Science', 2, 4, '9876543211');

    const insBook = db.prepare(
      'INSERT INTO books (isbn, title, author, category, publisher, publication_year, total_copies, available_copies, shelf_location, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const seedBooks = [
      ['978-0131103627', 'The C Programming Language', 'Brian W. Kernighan & Dennis Ritchie', 'Programming', 'Prentice Hall', 1988, 6, 5, 'CS-101', 'Classic reference manual on C programming, pointers, memory, and standard libraries.'],
      ['978-0262033848', 'Introduction to Algorithms', 'Thomas H. Cormen et al.', 'Algorithms', 'MIT Press', 2022, 5, 4, 'CS-104', 'Comprehensive textbook covering data structures, graph algorithms, DP, and NP-completeness.'],
      ['978-0134685991', 'Effective Java', 'Joshua Bloch', 'Software Engineering', 'Addison-Wesley', 2018, 4, 4, 'CS-202', 'Best practices for Java platform design patterns, concurrency, and generics.'],
      ['978-1491950296', 'Designing Data-Intensive Applications', 'Martin Kleppmann', 'Databases', 'O Reilly', 2017, 4, 3, 'DB-301', 'Deep dive into distributed systems, replication, partitioning, and stream processing.'],
      ['978-0132126953', 'Computer Networking: A Top-Down Approach', 'James F. Kurose & Keith W. Ross', 'Networking', 'Pearson', 2021, 5, 5, 'NW-110', 'Application-to-physical layer networking concepts, HTTP, TCP/IP, and security.'],
      ['978-1492078005', 'Learning Web Design & Internet Programming', 'Jennifer Niederst Robbins', 'Web Development', 'O Reilly', 2020, 7, 7, 'WEB-05', 'HTML5, CSS3, responsive layout, JavaScript DOM, and RESTful web architecture.'],
    ];
    for (const b of seedBooks) insBook.run(...b);

    const today = todayIso();
    const insBorrow = db.prepare(
      'INSERT INTO borrows (book_id, user_id, issue_date, exp_date, return_date, status, fine_amount, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    // Overdue book for Arjun
    insBorrow.run(1, 2, addDaysIso(today, -20), addDaysIso(today, -6), null, 'issued', 30, 'Semester reference copy');
    // Active non-overdue book for Arjun
    insBorrow.run(2, 2, addDaysIso(today, -3), addDaysIso(today, 11), null, 'issued', 0, 'Lab assignment prep');
    // Returned book for Priya
    insBorrow.run(4, 3, addDaysIso(today, -18), addDaysIso(today, -4), addDaysIso(today, -5), 'returned', 0, 'Returned on time');

    db.prepare(
      'INSERT INTO fines (user_id, borrow_id, amount, reason, status) VALUES (?, ?, ?, ?, ?)'
    ).run(2, 1, 30, 'Overdue return fee (6 days @ Rs.5/day) for The C Programming Language', 'unpaid');

    const insMat = db.prepare(
      'INSERT INTO materials (title, subject, year, semester, category, content, file_name) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const seedMats = [
      ['HTML5, CSS3 & Responsive Web Design Notes', 'CSA4305 Internet Programming', 3, 5, 'Notes',
       'UNIT 1: HTML5 Semantic Elements, Forms, Canvas\nUNIT 2: CSS Flexbox, Grid, Media Queries\nUNIT 3: JavaScript DOM, Fetch API & JSON\nUNIT 4: Node.js, Express REST APIs & SQLite.',
       'CSA4305_Unit1_to_4_Notes.txt'],
      ['Internet Programming Lab Manual (Experiments 1-5)', 'CSA4305 Internet Programming', 3, 5, 'Lab Manual',
       'Exp 1: Library Management System\nExp 2: Online Hotel Room Booking\nExp 3: Online Bus Ticket Booking\nExp 4: Online Train Reservation\nExp 5: Online Flight Reservation.',
       'CSA4305_Lab_Manual.txt'],
      ['Data Structures & Algorithms Question Bank', 'CS2201 Data Structures', 2, 3, 'Question Bank',
       'Part A (2 Marks): Stack, Queue, AVL Rotations, Hashing.\nPart B (16 Marks): Dijkstra, Kruskal, QuickSort analysis.',
       'CS2201_Question_Bank.txt'],
      ['Database Management Systems Syllabus & ER Guide', 'CS2204 DBMS', 2, 4, 'Syllabus',
       '1. Relational Model & SQL\n2. Normalization (1NF-BCNF)\n3. Transactions & ACID\n4. Indexing & B+ Trees.',
       'CS2204_DBMS_Syllabus.txt'],
      ['Engineering Mathematics I Formula Sheet', 'MA1101 Mathematics I', 1, 1, 'Notes',
       'Matrices, Eigenvalues, Differential Calculus, Taylor Series, Multiple Integrals.',
       'MA1101_Formulas.txt'],
      ['Cloud Computing & Microservices Notes', 'CS4102 Cloud Computing', 4, 7, 'Notes',
       'Virtualization, Containers, Kubernetes, Serverless Architecture, API Gateways.',
       'CS4102_Cloud_Notes.txt'],
    ];
    for (const m of seedMats) insMat.run(...m);
  }

  return db;
}

function createApp(dbPath = path.join(__dirname, 'data.db')) {
  const db = initDb(dbPath);
  const app = express();
  app.use(express.json());
  app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));
  app.use(express.static(path.join(__dirname, 'public')));

  // Health
  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'library' }));

  // Auth: Register (Student)
  app.post('/api/auth/register', asyncHandler((req, res) => {
    const { name, email, password, roll_no = '', department = 'CSE', year = 1, semester = 1, phone = '' } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const result = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, roll_no, department, year, semester, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(name.trim(), email.trim().toLowerCase(), hashPassword(password), 'student', roll_no.trim(), department.trim(), Number(year) || 1, Number(semester) || 1, phone.trim());
    const user = db.prepare('SELECT id, name, email, role, roll_no, department, year, semester, phone FROM users WHERE id = ?').get(result.lastInsertRowid);
    const token = signToken({ id: user.id, role: user.role, email: user.email, name: user.name });
    res.status(201).json({ token, user });
  }));

  // Auth: Login (Admin or Student)
  app.post('/api/auth/login', asyncHandler((req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const user = {
      id: row.id, name: row.name, email: row.email, role: row.role,
      roll_no: row.roll_no, department: row.department, year: row.year, semester: row.semester, phone: row.phone,
    };
    const token = signToken({ id: user.id, role: user.role, email: user.email, name: user.name });
    res.json({ token, user });
  }));

  // Profile
  app.get('/api/profile', requireAuth(), asyncHandler((req, res) => {
    const user = db.prepare('SELECT id, name, email, role, roll_no, department, year, semester, phone, created_at FROM users WHERE id = ?').get(req.user.id);
    res.json(user);
  }));

  app.put('/api/profile', requireAuth(), asyncHandler((req, res) => {
    const { name, roll_no, department, year, semester, phone } = req.body;
    db.prepare(
      'UPDATE users SET name = COALESCE(?, name), roll_no = COALESCE(?, roll_no), department = COALESCE(?, department), year = COALESCE(?, year), semester = COALESCE(?, semester), phone = COALESCE(?, phone) WHERE id = ?'
    ).run(name || null, roll_no ?? null, department ?? null, year ? Number(year) : null, semester ? Number(semester) : null, phone ?? null, req.user.id);
    const updated = db.prepare('SELECT id, name, email, role, roll_no, department, year, semester, phone FROM users WHERE id = ?').get(req.user.id);
    res.json(updated);
  }));

  // Books catalog & search
  app.get('/api/books', asyncHandler((req, res) => {
    const q = (req.query.q || '').trim().toLowerCase();
    const category = (req.query.category || '').trim();
    let sql = 'SELECT * FROM books WHERE 1=1';
    const params = [];
    if (q) {
      sql += ' AND (LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(isbn) LIKE ? OR LOWER(category) LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }
    sql += ' ORDER BY id DESC';
    res.json(db.prepare(sql).all(...params));
  }));

  app.get('/api/books/:id', asyncHandler((req, res) => {
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(Number(req.params.id));
    if (!book) return res.status(404).json({ error: 'Book not found.' });
    res.json(book);
  }));

  app.post('/api/books', requireAuth(['admin']), asyncHandler((req, res) => {
    const { isbn, title, author, category, publisher = '', publication_year = 2024, total_copies = 1, shelf_location = 'A-101', description = '' } = req.body;
    if (!isbn || !title || !author || !category) {
      return res.status(400).json({ error: 'ISBN, title, author, and category are required.' });
    }
    const copies = Math.max(1, Number(total_copies) || 1);
    const result = db.prepare(
      'INSERT INTO books (isbn, title, author, category, publisher, publication_year, total_copies, available_copies, shelf_location, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(isbn.trim(), title.trim(), author.trim(), category.trim(), publisher.trim(), Number(publication_year) || 2024, copies, copies, shelf_location.trim(), description.trim());
    res.status(201).json(db.prepare('SELECT * FROM books WHERE id = ?').get(result.lastInsertRowid));
  }));

  app.put('/api/books/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Book not found.' });
    const { isbn, title, author, category, publisher, publication_year, total_copies, available_copies, shelf_location, description } = req.body;
    const newTotal = total_copies !== undefined ? Math.max(1, Number(total_copies)) : existing.total_copies;
    const delta = newTotal - existing.total_copies;
    const newAvail = available_copies !== undefined
      ? Math.max(0, Math.min(newTotal, Number(available_copies)))
      : Math.max(0, Math.min(newTotal, existing.available_copies + delta));
    db.prepare(
      `UPDATE books SET isbn = ?, title = ?, author = ?, category = ?, publisher = ?, publication_year = ?,
       total_copies = ?, available_copies = ?, shelf_location = ?, description = ? WHERE id = ?`
    ).run(
      isbn ?? existing.isbn,
      title ?? existing.title,
      author ?? existing.author,
      category ?? existing.category,
      publisher ?? existing.publisher,
      publication_year ? Number(publication_year) : existing.publication_year,
      newTotal,
      newAvail,
      shelf_location ?? existing.shelf_location,
      description ?? existing.description,
      id
    );
    res.json(db.prepare('SELECT * FROM books WHERE id = ?').get(id));
  }));

  app.delete('/api/books/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const activeBorrow = db.prepare("SELECT id FROM borrows WHERE book_id = ? AND status = 'issued'").get(id);
    if (activeBorrow) {
      return res.status(400).json({ error: 'Cannot delete a book that currently has active issued copies.' });
    }
    const info = db.prepare('DELETE FROM books WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({ error: 'Book not found.' });
    res.json({ deleted: true });
  }));

  // Students list for Admin
  app.get('/api/users', requireAuth(['admin']), asyncHandler((_req, res) => {
    res.json(db.prepare("SELECT id, name, email, role, roll_no, department, year, semester, phone, created_at FROM users ORDER BY id DESC").all());
  }));

  // Borrows: Issue Book, Return Book, Borrow History
  app.get('/api/borrows', requireAuth(), asyncHandler((req, res) => {
    const baseSql = `
      SELECT br.*, b.title AS book_title, b.isbn, b.author, u.name AS student_name, u.email AS student_email, u.roll_no
      FROM borrows br
      JOIN books b ON b.id = br.book_id
      JOIN users u ON u.id = br.user_id
    `;
    const rows = req.user.role === 'admin'
      ? db.prepare(baseSql + ' ORDER BY br.id DESC').all()
      : db.prepare(baseSql + ' WHERE br.user_id = ? ORDER BY br.id DESC').all(req.user.id);
    const today = todayIso();
    const enriched = rows.map((r) => {
      const overdueDays = r.status === 'issued' ? Math.max(0, daysBetween(r.exp_date, today)) : 0;
      return { ...r, overdue_days: overdueDays, estimated_fine: overdueDays * 5 };
    });
    res.json(enriched);
  }));

  app.post('/api/borrows/issue', requireAuth(['admin']), asyncHandler((req, res) => {
    const { book_id, user_id, issue_date = todayIso(), exp_date = addDaysIso(todayIso(), 14), notes = '' } = req.body;
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(Number(book_id));
    if (!book) return res.status(404).json({ error: 'Book not found.' });
    if (book.available_copies < 1) return res.status(400).json({ error: 'No available copies left for this book.' });
    const student = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(user_id));
    if (!student) return res.status(404).json({ error: 'Student account not found.' });

    const result = db.prepare(
      'INSERT INTO borrows (book_id, user_id, issue_date, exp_date, status, notes) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(book.id, student.id, issue_date, exp_date, 'issued', notes);
    db.prepare('UPDATE books SET available_copies = available_copies - 1 WHERE id = ?').run(book.id);
    res.status(201).json(db.prepare('SELECT * FROM borrows WHERE id = ?').get(result.lastInsertRowid));
  }));

  app.post('/api/borrows/:id/return', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const borrow = db.prepare('SELECT * FROM borrows WHERE id = ?').get(id);
    if (!borrow) return res.status(404).json({ error: 'Borrow record not found.' });
    if (borrow.status === 'returned') return res.status(400).json({ error: 'Book already returned.' });

    const returnDate = req.body.return_date || todayIso();
    const lateDays = Math.max(0, daysBetween(borrow.exp_date, returnDate));
    const fineAmount = req.body.fine_amount !== undefined ? Number(req.body.fine_amount) : lateDays * 5;

    db.prepare("UPDATE borrows SET return_date = ?, status = 'returned', fine_amount = ? WHERE id = ?")
      .run(returnDate, fineAmount, id);
    db.prepare('UPDATE books SET available_copies = MIN(total_copies, available_copies + 1) WHERE id = ?')
      .run(borrow.book_id);

    if (fineAmount > 0) {
      const existingFine = db.prepare('SELECT id FROM fines WHERE borrow_id = ?').get(id);
      if (!existingFine) {
        db.prepare('INSERT INTO fines (user_id, borrow_id, amount, reason, status) VALUES (?, ?, ?, ?, ?)')
          .run(borrow.user_id, id, fineAmount, `Late return fine (${lateDays} days overdue)`, 'unpaid');
      }
    }
    res.json(db.prepare('SELECT * FROM borrows WHERE id = ?').get(id));
  }));

  // Fines: Make Fine, Check Fine, Pay Fine
  app.get('/api/fines', requireAuth(), asyncHandler((req, res) => {
    const baseSql = `
      SELECT f.*, u.name AS student_name, u.email AS student_email, u.roll_no
      FROM fines f
      JOIN users u ON u.id = f.user_id
    `;
    const rows = req.user.role === 'admin'
      ? db.prepare(baseSql + ' ORDER BY f.id DESC').all()
      : db.prepare(baseSql + ' WHERE f.user_id = ? ORDER BY f.id DESC').all(req.user.id);
    res.json(rows);
  }));

  app.post('/api/fines', requireAuth(['admin']), asyncHandler((req, res) => {
    const { user_id, borrow_id = null, amount, reason } = req.body;
    if (!user_id || !amount || !reason) {
      return res.status(400).json({ error: 'Student, fine amount, and reason are required.' });
    }
    const result = db.prepare(
      'INSERT INTO fines (user_id, borrow_id, amount, reason, status) VALUES (?, ?, ?, ?, ?)'
    ).run(Number(user_id), borrow_id ? Number(borrow_id) : null, Number(amount), reason.trim(), 'unpaid');
    res.status(201).json(db.prepare('SELECT * FROM fines WHERE id = ?').get(result.lastInsertRowid));
  }));

  app.post('/api/fines/:id/pay', requireAuth(), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const fine = db.prepare('SELECT * FROM fines WHERE id = ?').get(id);
    if (!fine) return res.status(404).json({ error: 'Fine record not found.' });
    if (req.user.role !== 'admin' && fine.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Cannot pay another user fine.' });
    }
    db.prepare("UPDATE fines SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(id);
    res.json(db.prepare('SELECT * FROM fines WHERE id = ?').get(id));
  }));

  // Study Materials (Year & Semester wise)
  app.get('/api/materials', asyncHandler((req, res) => {
    const year = req.query.year ? Number(req.query.year) : null;
    const semester = req.query.semester ? Number(req.query.semester) : null;
    const q = (req.query.q || '').trim().toLowerCase();
    let sql = 'SELECT * FROM materials WHERE 1=1';
    const params = [];
    if (year) { sql += ' AND year = ?'; params.push(year); }
    if (semester) { sql += ' AND semester = ?'; params.push(semester); }
    if (q) {
      sql += ' AND (LOWER(title) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(category) LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY year ASC, semester ASC, id DESC';
    res.json(db.prepare(sql).all(...params));
  }));

  app.post('/api/materials', requireAuth(['admin']), asyncHandler((req, res) => {
    const { title, subject, year, semester, category = 'Notes', content, file_name } = req.body;
    if (!title || !subject || !year || !semester || !content) {
      return res.status(400).json({ error: 'Title, subject, year, semester, and content are required.' });
    }
    const safeName = (file_name || `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.txt`).trim();
    const result = db.prepare(
      'INSERT INTO materials (title, subject, year, semester, category, content, file_name) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(title.trim(), subject.trim(), Number(year), Number(semester), category.trim(), content, safeName);
    res.status(201).json(db.prepare('SELECT * FROM materials WHERE id = ?').get(result.lastInsertRowid));
  }));

  app.put('/api/materials/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM materials WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Material not found.' });
    const { title, subject, year, semester, category, content, file_name } = req.body;
    db.prepare(
      `UPDATE materials SET title = ?, subject = ?, year = ?, semester = ?, category = ?, content = ?, file_name = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(
      title ?? existing.title,
      subject ?? existing.subject,
      year ? Number(year) : existing.year,
      semester ? Number(semester) : existing.semester,
      category ?? existing.category,
      content ?? existing.content,
      file_name ?? existing.file_name,
      id
    );
    res.json(db.prepare('SELECT * FROM materials WHERE id = ?').get(id));
  }));

  app.get('/api/materials/:id/download', asyncHandler((req, res) => {
    const mat = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
    if (!mat) return res.status(404).json({ error: 'Material not found.' });
    const body = `${mat.title}\nSubject: ${mat.subject}\nYear ${mat.year} | Semester ${mat.semester} | ${mat.category}\n${'='.repeat(60)}\n\n${mat.content}\n`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${mat.file_name}"`);
    res.send(body);
  }));

  // Contact form
  app.post('/api/contact', asyncHandler((req, res) => {
    const { name, email, subject, message } = req.body;
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: 'All contact form fields are required.' });
    }
    const result = db.prepare(
      'INSERT INTO contacts (name, email, subject, message) VALUES (?, ?, ?, ?)'
    ).run(name.trim(), email.trim(), subject.trim(), message.trim());
    res.status(201).json(db.prepare('SELECT * FROM contacts WHERE id = ?').get(result.lastInsertRowid));
  }));

  app.get('/api/contacts', requireAuth(['admin']), asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM contacts ORDER BY id DESC').all());
  }));

  // Summary metrics for admin dashboard
  app.get('/api/stats', requireAuth(['admin']), asyncHandler((_req, res) => {
    const books = db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(total_copies),0) AS copies, COALESCE(SUM(available_copies),0) AS available FROM books').get();
    const activeBorrows = db.prepare("SELECT COUNT(*) AS count FROM borrows WHERE status = 'issued'").get().count;
    const unpaidFines = db.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM fines WHERE status = 'unpaid'").get().total;
    const students = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'student'").get().count;
    const materials = db.prepare('SELECT COUNT(*) AS count FROM materials').get().count;
    res.json({ books, activeBorrows, unpaidFines, students, materials });
  }));

  return app;
}

module.exports = { createApp };
