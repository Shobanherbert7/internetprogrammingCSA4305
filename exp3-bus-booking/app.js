const express = require('express');
const path = require('node:path');
const { openDatabase, asyncHandler } = require('../shared/db');
const { hashPassword, verifyPassword, signToken, requireAuth, generateCode } = require('../shared/auth');

function addDaysIso(days) {
  const d = new Date();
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
      role TEXT NOT NULL DEFAULT 'user',
      phone TEXT DEFAULT '',
      security_hint TEXT DEFAULT 'chennai',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bus_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS buses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bus_number TEXT NOT NULL UNIQUE,
      bus_name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES bus_categories(id),
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      tour_location TEXT DEFAULT '',
      travel_date TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      fare REAL NOT NULL,
      total_seats INTEGER NOT NULL DEFAULT 24,
      photo_url TEXT DEFAULT '',
      description TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS bus_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_ref TEXT NOT NULL UNIQUE,
      bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      seats_json TEXT NOT NULL,
      passenger_name TEXT NOT NULL,
      passenger_age INTEGER NOT NULL,
      passenger_phone TEXT NOT NULL,
      passenger_email TEXT NOT NULL,
      total_fare REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_txn_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      booked_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bus_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL DEFAULT 5,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      to_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      sent_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c === 0) {
    const insUser = db.prepare('INSERT INTO users (name, email, password_hash, role, phone, security_hint) VALUES (?, ?, ?, ?, ?, ?)');
    insUser.run('Bus Ops Admin', 'admin@expressbus.in', hashPassword('Admin@123'), 'admin', '9000000001', 'admin');
    insUser.run('Divya Krishnan', 'divya@example.com', hashPassword('User@123'), 'user', '9845012345', 'madurai');

    const insCat = db.prepare('INSERT INTO bus_categories (name, description) VALUES (?, ?)');
    insCat.run('Volvo Multi-Axle AC', 'Luxury Scandinavian air-conditioned coach with Wi-Fi and charging ports');
    insCat.run('Sleeper Coach', 'Full flat AC/Non-AC berth coach ideal for overnight interstate journeys');
    insCat.run('Semi-Sleeper Coach', 'Reclining pushback 2+2 seating for comfortable day & evening routes');
    insCat.run('Express Seater', 'High-frequency city-to-city express coach');

    const d1 = addDaysIso(2);
    const d2 = addDaysIso(3);
    const insBus = db.prepare(
      `INSERT INTO buses (bus_number, bus_name, category_id, origin, destination, tour_location, travel_date, departure_time, arrival_time, fare, total_seats, photo_url, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insBus.run('TN-01-VL-4501', 'Southern Star Volvo 9600', 1, 'Chennai', 'Bengaluru', 'Kanchipuram - Vellore - Hosur Highway', d1, '22:00', '05:30', 950, 24, '', 'Overnight luxury Volvo coach with USB-C charging, blankets, and live GPS.');
    insBus.run('TN-58-SL-8820', 'Kaveri Night Sleeper', 2, 'Chennai', 'Madurai', 'Trichy - Dindigul Express Corridor', d1, '21:15', '05:45', 1100, 20, '', 'Quiet sleeper berths with reading lamps and mineral water.');
    insBus.run('KA-01-SC-3310', 'Nilgiri Heritage Tour Coach', 3, 'Bengaluru', 'Mysuru', 'Mandya - Srirangapatna Tour Route', d2, '07:30', '11:00', 480, 28, '', 'Scenic morning tour coach stopping near Ranganathittu and Palace gate.');
    insBus.run('TN-37-EX-1190', 'Kongu Day Express', 4, 'Chennai', 'Coimbatore', 'Salem - Erode Highway', d2, '08:00', '16:15', 690, 32, '', 'Fast daytime express coach with spacious legroom.');

    db.prepare(
      `INSERT INTO bus_bookings (ticket_ref, bus_id, user_id, seats_json, passenger_name, passenger_age, passenger_phone, passenger_email, total_fare, payment_method, payment_txn_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('BUS-772101', 1, 2, JSON.stringify(['S1', 'S2']), 'Divya Krishnan', 24, '9845012345', 'divya@example.com', 1900, 'UPI', 'TXN552100', 'confirmed');

    db.prepare('INSERT INTO bus_comments (bus_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
      .run(1, 2, 5, 'Very punctual departure from Koyambedu and comfortable suspension.');

    const insNews = db.prepare('INSERT INTO news (title, body) VALUES (?, ?)');
    insNews.run('Festive Weekend Extra Volvo Services', 'Additional night Volvo coaches added on Chennai - Bengaluru and Chennai - Madurai routes.');
    insNews.run('Zero Convenience Fee on UPI Payments', 'Book seats using UPI and receive instant e-ticket confirmation with zero surcharge.');
  }

  return db;
}

function getBookedSeatsForBus(db, busId) {
  const rows = db.prepare("SELECT seats_json FROM bus_bookings WHERE bus_id = ? AND status = 'confirmed'").all(busId);
  const set = new Set();
  for (const r of rows) {
    for (const s of JSON.parse(r.seats_json)) set.add(s);
  }
  return Array.from(set);
}

function createApp(dbPath = path.join(__dirname, 'data.db')) {
  const db = initDb(dbPath);
  const app = express();
  app.use(express.json());
  app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'bus' }));

  // Auth: Register, Login, Change Password, Forgot Password
  app.post('/api/auth/register', asyncHandler((req, res) => {
    const { name, email, password, phone = '', security_hint = 'india' } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password are required.' });
    const clean = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(clean)) {
      return res.status(409).json({ error: 'Email already registered.' });
    }
    const r = db.prepare('INSERT INTO users (name, email, password_hash, role, phone, security_hint) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name.trim(), clean, hashPassword(password), 'user', phone.trim(), security_hint.trim().toLowerCase());
    const user = db.prepare('SELECT id, name, email, role, phone FROM users WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ token: signToken(user), user });
  }));

  app.post('/api/auth/login', asyncHandler((req, res) => {
    const { email, password } = req.body;
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').trim().toLowerCase());
    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const user = { id: row.id, name: row.name, email: row.email, role: row.role, phone: row.phone };
    res.json({ token: signToken(user), user });
  }));

  app.post('/api/auth/change-password', requireAuth(), asyncHandler((req, res) => {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) return res.status(400).json({ error: 'Current and new password are required.' });
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(current_password, row.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), req.user.id);
    res.json({ ok: true, message: 'Password updated successfully.' });
  }));

  app.post('/api/auth/forgot-password', asyncHandler((req, res) => {
    const { email, security_hint, new_password } = req.body;
    if (!email || !security_hint || !new_password) {
      return res.status(400).json({ error: 'Email, security hint, and new password are required.' });
    }
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (!row || row.security_hint.toLowerCase() !== security_hint.trim().toLowerCase()) {
      return res.status(400).json({ error: 'Email or security hint did not match.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), row.id);
    res.json({ ok: true, message: 'Password reset successfully. You may now log in.' });
  }));

  // Bus Categories
  app.get('/api/categories', asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM bus_categories ORDER BY id ASC').all());
  }));

  app.post('/api/categories', requireAuth(['admin']), asyncHandler((req, res) => {
    const { name, description = '' } = req.body;
    if (!name) return res.status(400).json({ error: 'Category name is required.' });
    const r = db.prepare('INSERT INTO bus_categories (name, description) VALUES (?, ?)').run(name.trim(), description.trim());
    res.status(201).json(db.prepare('SELECT * FROM bus_categories WHERE id = ?').get(r.lastInsertRowid));
  }));

  // Search buses & seat availability
  app.get('/api/buses', asyncHandler((req, res) => {
    const origin = (req.query.origin || '').trim().toLowerCase();
    const destination = (req.query.destination || '').trim().toLowerCase();
    const date = (req.query.date || '').trim();
    const timeAfter = (req.query.time || '').trim();
    const categoryId = req.query.category_id ? Number(req.query.category_id) : null;

    let sql = `
      SELECT b.*, c.name AS category_name
      FROM buses b
      JOIN bus_categories c ON c.id = b.category_id
      WHERE 1=1
    `;
    const params = [];
    if (origin) { sql += ' AND LOWER(b.origin) LIKE ?'; params.push(`%${origin}%`); }
    if (destination) { sql += ' AND LOWER(b.destination) LIKE ?'; params.push(`%${destination}%`); }
    if (date) { sql += ' AND b.travel_date = ?'; params.push(date); }
    if (timeAfter) { sql += ' AND b.departure_time >= ?'; params.push(timeAfter); }
    if (categoryId) { sql += ' AND b.category_id = ?'; params.push(categoryId); }
    sql += ' ORDER BY b.travel_date ASC, b.departure_time ASC';

    const buses = db.prepare(sql).all(...params).map((b) => {
      const bookedSeats = getBookedSeatsForBus(db, b.id);
      const comments = db.prepare(`
        SELECT bc.*, u.name AS user_name FROM bus_comments bc
        JOIN users u ON u.id = bc.user_id WHERE bc.bus_id = ? ORDER BY bc.id DESC
      `).all(b.id);
      return {
        ...b,
        booked_seats: bookedSeats,
        available_seats: Math.max(0, b.total_seats - bookedSeats.length),
        comments,
      };
    });
    res.json(buses);
  }));

  app.post('/api/buses', requireAuth(['admin']), asyncHandler((req, res) => {
    const { bus_number, bus_name, category_id, origin, destination, tour_location = '', travel_date, departure_time, arrival_time, fare, total_seats = 24, photo_url = '', description = '' } = req.body;
    if (!bus_number || !bus_name || !category_id || !origin || !destination || !travel_date || !departure_time || !arrival_time || !fare) {
      return res.status(400).json({ error: 'All mandatory bus schedule fields are required.' });
    }
    const r = db.prepare(
      `INSERT INTO buses (bus_number, bus_name, category_id, origin, destination, tour_location, travel_date, departure_time, arrival_time, fare, total_seats, photo_url, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(bus_number.trim(), bus_name.trim(), Number(category_id), origin.trim(), destination.trim(), tour_location.trim(), travel_date, departure_time, arrival_time, Number(fare), Number(total_seats), photo_url.trim(), description.trim());
    res.status(201).json(db.prepare('SELECT * FROM buses WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/buses/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const ex = db.prepare('SELECT * FROM buses WHERE id = ?').get(id);
    if (!ex) return res.status(404).json({ error: 'Bus not found.' });
    const b = req.body;
    db.prepare(
      `UPDATE buses SET bus_name=?, category_id=?, origin=?, destination=?, tour_location=?, travel_date=?, departure_time=?, arrival_time=?, fare=?, total_seats=?, photo_url=?, description=? WHERE id=?`
    ).run(
      b.bus_name ?? ex.bus_name,
      b.category_id ? Number(b.category_id) : ex.category_id,
      b.origin ?? ex.origin,
      b.destination ?? ex.destination,
      b.tour_location ?? ex.tour_location,
      b.travel_date ?? ex.travel_date,
      b.departure_time ?? ex.departure_time,
      b.arrival_time ?? ex.arrival_time,
      b.fare !== undefined ? Number(b.fare) : ex.fare,
      b.total_seats !== undefined ? Number(b.total_seats) : ex.total_seats,
      b.photo_url ?? ex.photo_url,
      b.description ?? ex.description,
      id
    );
    res.json(db.prepare('SELECT * FROM buses WHERE id = ?').get(id));
  }));

  // Bookings & Cancel
  app.get('/api/bookings', requireAuth(), asyncHandler((req, res) => {
    const sql = `
      SELECT bk.*, b.bus_name, b.bus_number, b.origin, b.destination, b.travel_date, b.departure_time, b.arrival_time, c.name AS category_name
      FROM bus_bookings bk
      JOIN buses b ON b.id = bk.bus_id
      JOIN bus_categories c ON c.id = b.category_id
    `;
    const rows = req.user.role === 'admin'
      ? db.prepare(sql + ' ORDER BY bk.id DESC').all()
      : db.prepare(sql + ' WHERE bk.user_id = ? ORDER BY bk.id DESC').all(req.user.id);
    res.json(rows.map((r) => ({ ...r, seats: JSON.parse(r.seats_json) })));
  }));

  app.post('/api/bookings', requireAuth(), asyncHandler((req, res) => {
    const { bus_id, seats, passenger_name, passenger_age, passenger_phone, passenger_email, payment_method = 'UPI' } = req.body;
    if (!bus_id || !Array.isArray(seats) || seats.length === 0 || !passenger_name || !passenger_phone || !passenger_email) {
      return res.status(400).json({ error: 'Select at least one seat and provide passenger details.' });
    }
    const bus = db.prepare('SELECT * FROM buses WHERE id = ?').get(Number(bus_id));
    if (!bus) return res.status(404).json({ error: 'Bus not found.' });

    const alreadyBooked = new Set(getBookedSeatsForBus(db, bus.id));
    for (const s of seats) {
      if (alreadyBooked.has(s)) {
        return res.status(409).json({ error: `Seat ${s} was just booked by another passenger.` });
      }
    }

    const totalFare = seats.length * bus.fare;
    const ref = generateCode('BUS-', 6);
    const txnId = generateCode('PAY-', 8);
    const ins = db.prepare(
      `INSERT INTO bus_bookings (ticket_ref, bus_id, user_id, seats_json, passenger_name, passenger_age, passenger_phone, passenger_email, total_fare, payment_method, payment_txn_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')`
    ).run(ref, bus.id, req.user.id, JSON.stringify(seats), passenger_name.trim(), Number(passenger_age) || 25, passenger_phone.trim(), passenger_email.trim(), totalFare, payment_method, txnId);

    db.prepare('INSERT INTO email_logs (to_email, subject, body) VALUES (?, ?, ?)').run(
      passenger_email.trim(),
      `Bus E-Ticket Confirmation ${ref}`,
      `Confirmed ${bus.bus_name} (${bus.origin} -> ${bus.destination}) on ${bus.travel_date} at ${bus.departure_time}. Seats: ${seats.join(', ')}. Paid Rs. ${totalFare} (${txnId}).`
    );

    res.status(201).json(db.prepare('SELECT * FROM bus_bookings WHERE id = ?').get(ins.lastInsertRowid));
  }));

  app.post('/api/bookings/:id/cancel', requireAuth(), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const bk = db.prepare('SELECT * FROM bus_bookings WHERE id = ?').get(id);
    if (!bk) return res.status(404).json({ error: 'Ticket not found.' });
    if (req.user.role !== 'admin' && bk.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    if (bk.status === 'cancelled') return res.status(400).json({ error: 'Ticket is already cancelled.' });
    db.prepare("UPDATE bus_bookings SET status = 'cancelled' WHERE id = ?").run(id);
    res.json(db.prepare('SELECT * FROM bus_bookings WHERE id = ?').get(id));
  }));

  // Comments
  app.post('/api/buses/:id/comments', requireAuth(), asyncHandler((req, res) => {
    const busId = Number(req.params.id);
    const { rating = 5, comment } = req.body;
    if (!comment) return res.status(400).json({ error: 'Comment text is required.' });
    const ins = db.prepare('INSERT INTO bus_comments (bus_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
      .run(busId, req.user.id, Math.min(5, Math.max(1, Number(rating))), comment.trim());
    res.status(201).json(db.prepare('SELECT * FROM bus_comments WHERE id = ?').get(ins.lastInsertRowid));
  }));

  app.delete('/api/comments/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    db.prepare('DELETE FROM bus_comments WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  }));

  // News
  app.get('/api/news', asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM news ORDER BY id DESC').all());
  }));

  app.post('/api/news', requireAuth(['admin']), asyncHandler((req, res) => {
    const { title, body } = req.body;
    if (!title || !body) return res.status(400).json({ error: 'Title and body are required.' });
    const r = db.prepare('INSERT INTO news (title, body) VALUES (?, ?)').run(title.trim(), body.trim());
    res.status(201).json(db.prepare('SELECT * FROM news WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.delete('/api/news/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    db.prepare('DELETE FROM news WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  }));

  // Admin: Users, Emails, Reports
  app.get('/api/users', requireAuth(['admin']), asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT id, name, email, role, phone, created_at FROM users ORDER BY id DESC').all());
  }));

  app.get('/api/emails', requireAuth(), asyncHandler((req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM email_logs ORDER BY id DESC').all()
      : db.prepare('SELECT * FROM email_logs WHERE to_email = ? ORDER BY id DESC').all(req.user.email);
    res.json(rows);
  }));

  app.get('/api/reports', requireAuth(['admin']), asyncHandler((_req, res) => {
    const summary = db.prepare(`
      SELECT
        COUNT(*) AS total_bookings,
        SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed_bookings,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_bookings,
        COALESCE(SUM(CASE WHEN status = 'confirmed' THEN total_fare ELSE 0 END), 0) AS total_revenue
      FROM bus_bookings
    `).get();
    const byBus = db.prepare(`
      SELECT b.bus_number, b.bus_name, c.name AS category_name, b.origin, b.destination, b.total_seats,
        COUNT(bk.id) AS bookings_count,
        COALESCE(SUM(CASE WHEN bk.status = 'confirmed' THEN bk.total_fare ELSE 0 END), 0) AS revenue
      FROM buses b
      JOIN bus_categories c ON c.id = b.category_id
      LEFT JOIN bus_bookings bk ON bk.bus_id = b.id
      GROUP BY b.id
    `).all();
    res.json({ summary, byBus });
  }));

  return app;
}

module.exports = { createApp };
