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

    CREATE TABLE IF NOT EXISTS flights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      flight_code TEXT NOT NULL UNIQUE,
      airline TEXT NOT NULL,
      gds_source TEXT NOT NULL DEFAULT 'Amadeus GDS',
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      flight_date TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      duration TEXT NOT NULL,
      economy_fare REAL NOT NULL,
      business_fare REAL NOT NULL,
      first_fare REAL NOT NULL,
      total_seats INTEGER NOT NULL DEFAULT 24
    );

    CREATE TABLE IF NOT EXISTS flight_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_ref TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      flight_id INTEGER NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
      cabin_class TEXT NOT NULL,
      seat_number TEXT NOT NULL,
      passenger_name TEXT NOT NULL,
      passenger_email TEXT NOT NULL,
      passenger_phone TEXT NOT NULL,
      passport_or_id TEXT NOT NULL,
      total_fare REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_txn_id TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Paid',
      status TEXT NOT NULL DEFAULT 'Confirmed',
      booked_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      airline TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comments TEXT NOT NULL,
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
    const insU = db.prepare('INSERT INTO users (name, email, password_hash, role, phone, security_hint) VALUES (?, ?, ?, ?, ?, ?)');
    insU.run('Airline GDS Admin', 'admin@skyway.aero', hashPassword('Admin@123'), 'admin', '1800-102-9900', 'skyway');
    insU.run('Ananya Iyer', 'ananya@example.com', hashPassword('User@123'), 'user', '9840998877', 'bengaluru');

    const d1 = addDaysIso(3);
    const d2 = addDaysIso(4);
    const insF = db.prepare(
      `INSERT INTO flights (flight_code, airline, gds_source, origin, destination, flight_date, departure_time, arrival_time, duration, economy_fare, business_fare, first_fare, total_seats)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insF.run('AI-540', 'Air India', 'Amadeus GDS', 'Chennai (MAA)', 'New Delhi (DEL)', d1, '06:45', '09:35', '2h 50m', 5600, 14200, 24000, 24);
    insF.run('6E-214', 'IndiGo', 'Galileo GDS', 'Chennai (MAA)', 'Mumbai (BOM)', d1, '11:20', '13:15', '1h 55m', 4300, 10800, 18500, 24);
    insF.run('UK-834', 'Vistara', 'Sabre GDS', 'Bengaluru (BLR)', 'New Delhi (DEL)', d2, '18:10', '20:55', '2h 45m', 6100, 15900, 26500, 24);
    insF.run('EK-545', 'Emirates', 'Amadeus GDS', 'Chennai (MAA)', 'Dubai (DXB)', d2, '09:50', '12:35', '4h 15m', 19800, 48500, 82000, 24);

    db.prepare(
      `INSERT INTO flight_bookings (booking_ref, user_id, flight_id, cabin_class, seat_number, passenger_name, passenger_email, passenger_phone, passport_or_id, total_fare, payment_method, payment_txn_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed')`
    ).run('FLT80241', 2, 1, 'Economy', '4A', 'Ananya Iyer', 'ananya@example.com', '9840998877', 'IND-P908211', 5600, 'Credit Card', 'AIRTXN7001');

    db.prepare('INSERT INTO feedback (user_id, name, airline, rating, comments) VALUES (?, ?, ?, ?, ?)')
      .run(2, 'Ananya Iyer', 'Air India', 5, 'Smooth e-ticket issuance and comfortable Economy legroom on AI-540.');
  }

  return db;
}

function getBookedSeatsForFlight(db, flightId) {
  return db.prepare("SELECT seat_number FROM flight_bookings WHERE flight_id = ? AND status = 'Confirmed'")
    .all(flightId)
    .map((r) => r.seat_number);
}

function createApp(dbPath = path.join(__dirname, 'data.db')) {
  const db = initDb(dbPath);
  const app = express();
  app.use(express.json());
  app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'flight' }));

  // Auth: Login, Admin Login, Register, Forgot Password
  app.post('/api/auth/register', asyncHandler((req, res) => {
    const { name, email, password, phone = '', security_hint = 'india' } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password are required.' });
    const clean = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(clean)) return res.status(409).json({ error: 'Email already registered.' });
    const r = db.prepare('INSERT INTO users (name, email, password_hash, role, phone, security_hint) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name.trim(), clean, hashPassword(password), 'user', phone.trim(), security_hint.trim().toLowerCase());
    const user = db.prepare('SELECT id, name, email, role, phone FROM users WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ token: signToken(user), user });
  }));

  app.post('/api/auth/login', asyncHandler((req, res) => {
    const { email, password, require_admin = false } = req.body;
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').trim().toLowerCase());
    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (require_admin && row.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator privileges required on this login page.' });
    }
    const user = { id: row.id, name: row.name, email: row.email, role: row.role, phone: row.phone };
    res.json({ token: signToken(user), user });
  }));

  app.post('/api/auth/forgot-password', asyncHandler((req, res) => {
    const { email, security_hint, new_password } = req.body;
    if (!email || !security_hint || !new_password) {
      return res.status(400).json({ error: 'Email, security hint, and new password are required.' });
    }
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (!row || row.security_hint.toLowerCase() !== security_hint.trim().toLowerCase()) {
      return res.status(400).json({ error: 'Email or security hint mismatch.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), row.id);
    res.json({ ok: true, message: 'Password reset successful!' });
  }));

  // Search flights
  app.get('/api/flights', asyncHandler((req, res) => {
    const origin = (req.query.origin || '').trim().toLowerCase();
    const dest = (req.query.destination || '').trim().toLowerCase();
    const date = (req.query.date || '').trim();
    let sql = 'SELECT * FROM flights WHERE 1=1';
    const params = [];
    if (origin) { sql += ' AND LOWER(origin) LIKE ?'; params.push(`%${origin}%`); }
    if (dest) { sql += ' AND LOWER(destination) LIKE ?'; params.push(`%${dest}%`); }
    if (date) { sql += ' AND flight_date = ?'; params.push(date); }
    sql += ' ORDER BY flight_date ASC, departure_time ASC';

    const flights = db.prepare(sql).all(...params).map((f) => {
      const bookedSeats = getBookedSeatsForFlight(db, f.id);
      return {
        ...f,
        booked_seats: bookedSeats,
        available_seats: Math.max(0, f.total_seats - bookedSeats.length),
      };
    });
    res.json(flights);
  }));

  // Admin: add / update flight schedules & seat inventory
  app.post('/api/flights', requireAuth(['admin']), asyncHandler((req, res) => {
    const b = req.body;
    if (!b.flight_code || !b.airline || !b.origin || !b.destination || !b.flight_date) {
      return res.status(400).json({ error: 'Flight code, airline, origin, destination, and date are required.' });
    }
    const r = db.prepare(
      `INSERT INTO flights (flight_code, airline, gds_source, origin, destination, flight_date, departure_time, arrival_time, duration, economy_fare, business_fare, first_fare, total_seats)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      b.flight_code.trim(), b.airline.trim(), b.gds_source || 'Amadeus GDS', b.origin.trim(), b.destination.trim(),
      b.flight_date, b.departure_time || '10:00', b.arrival_time || '12:30', b.duration || '2h 30m',
      Number(b.economy_fare || 5000), Number(b.business_fare || 13000), Number(b.first_fare || 22000), Number(b.total_seats || 24)
    );
    res.status(201).json(db.prepare('SELECT * FROM flights WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/flights/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const ex = db.prepare('SELECT * FROM flights WHERE id = ?').get(id);
    if (!ex) return res.status(404).json({ error: 'Flight not found.' });
    const b = req.body;
    db.prepare(
      `UPDATE flights SET airline=?, origin=?, destination=?, flight_date=?, departure_time=?, arrival_time=?, economy_fare=?, business_fare=?, first_fare=?, total_seats=? WHERE id=?`
    ).run(
      b.airline ?? ex.airline, b.origin ?? ex.origin, b.destination ?? ex.destination, b.flight_date ?? ex.flight_date,
      b.departure_time ?? ex.departure_time, b.arrival_time ?? ex.arrival_time,
      b.economy_fare !== undefined ? Number(b.economy_fare) : ex.economy_fare,
      b.business_fare !== undefined ? Number(b.business_fare) : ex.business_fare,
      b.first_fare !== undefined ? Number(b.first_fare) : ex.first_fare,
      b.total_seats !== undefined ? Number(b.total_seats) : ex.total_seats,
      id
    );
    res.json(db.prepare('SELECT * FROM flights WHERE id = ?').get(id));
  }));

  // Book Flight + Payment
  app.post('/api/bookings', requireAuth(), asyncHandler((req, res) => {
    const { flight_id, cabin_class = 'Economy', seat_number, passenger_name, passenger_email, passenger_phone, passport_or_id, payment_method = 'Credit Card' } = req.body;
    if (!flight_id || !seat_number || !passenger_name || !passenger_email || !passenger_phone || !passport_or_id) {
      return res.status(400).json({ error: 'Flight, seat selection, and all passenger details are required.' });
    }
    const flight = db.prepare('SELECT * FROM flights WHERE id = ?').get(Number(flight_id));
    if (!flight) return res.status(404).json({ error: 'Flight not found.' });

    const booked = getBookedSeatsForFlight(db, flight.id);
    if (booked.includes(seat_number)) {
      return res.status(409).json({ error: `Seat ${seat_number} is already booked.` });
    }

    const fareMap = { Economy: flight.economy_fare, Business: flight.business_fare, First: flight.first_fare };
    const fare = fareMap[cabin_class] || flight.economy_fare;
    const ref = generateCode('FLT', 5);
    const txnId = generateCode('AIRTXN', 5);

    const ins = db.prepare(
      `INSERT INTO flight_bookings (booking_ref, user_id, flight_id, cabin_class, seat_number, passenger_name, passenger_email, passenger_phone, passport_or_id, total_fare, payment_method, payment_txn_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed')`
    ).run(ref, req.user.id, flight.id, cabin_class, seat_number, passenger_name.trim(), passenger_email.trim(), passenger_phone.trim(), passport_or_id.trim(), fare, payment_method, txnId);

    db.prepare('INSERT INTO email_logs (to_email, subject, body) VALUES (?, ?, ?)').run(
      passenger_email.trim(),
      `E-Ticket & Itinerary ${ref} — ${flight.airline} ${flight.flight_code}`,
      `Passenger ${passenger_name} confirmed on ${flight.flight_code} (${flight.origin} -> ${flight.destination}) on ${flight.flight_date} at ${flight.departure_time}. Class: ${cabin_class}, Seat: ${seat_number}. Paid Rs. ${fare} (${txnId}).`
    );

    res.status(201).json(db.prepare('SELECT * FROM flight_bookings WHERE id = ?').get(ins.lastInsertRowid));
  }));

  // My Tickets
  app.get('/api/bookings', requireAuth(), asyncHandler((req, res) => {
    const sql = `
      SELECT bk.*, f.flight_code, f.airline, f.gds_source, f.origin, f.destination, f.flight_date, f.departure_time, f.arrival_time, f.duration
      FROM flight_bookings bk
      JOIN flights f ON f.id = bk.flight_id
    `;
    const rows = req.user.role === 'admin'
      ? db.prepare(sql + ' ORDER BY bk.id DESC').all()
      : db.prepare(sql + ' WHERE bk.user_id = ? ORDER BY bk.id DESC').all(req.user.id);
    res.json(rows);
  }));

  // View Booking Status by Reference
  app.get('/api/bookings/status/:ref', asyncHandler((req, res) => {
    const row = db.prepare(`
      SELECT bk.*, f.flight_code, f.airline, f.gds_source, f.origin, f.destination, f.flight_date, f.departure_time, f.arrival_time, f.duration
      FROM flight_bookings bk
      JOIN flights f ON f.id = bk.flight_id
      WHERE UPPER(bk.booking_ref) = UPPER(?)
    `).get(req.params.ref.trim());
    if (!row) return res.status(404).json({ error: 'Booking reference not found.' });
    res.json(row);
  }));

  // Cancel Ticket
  app.post('/api/bookings/cancel/:ref', requireAuth(), asyncHandler((req, res) => {
    const bk = db.prepare('SELECT * FROM flight_bookings WHERE UPPER(booking_ref) = UPPER(?)').get(req.params.ref.trim());
    if (!bk) return res.status(404).json({ error: 'Booking reference not found.' });
    if (req.user.role !== 'admin' && bk.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Cannot cancel another user ticket.' });
    }
    if (bk.status === 'Cancelled') return res.status(400).json({ error: 'Ticket already cancelled.' });
    db.prepare("UPDATE flight_bookings SET status = 'Cancelled' WHERE id = ?").run(bk.id);
    res.json(db.prepare('SELECT * FROM flight_bookings WHERE id = ?').get(bk.id));
  }));

  // Customer Feedback
  app.get('/api/feedback', asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM feedback ORDER BY id DESC').all());
  }));

  app.post('/api/feedback', asyncHandler((req, res) => {
    const { name, airline, rating, comments } = req.body;
    if (!name || !airline || !rating || !comments) {
      return res.status(400).json({ error: 'Name, airline, rating, and feedback comments are required.' });
    }
    const r = db.prepare('INSERT INTO feedback (name, airline, rating, comments) VALUES (?, ?, ?, ?)')
      .run(name.trim(), airline.trim(), Math.min(5, Math.max(1, Number(rating))), comments.trim());
    res.status(201).json(db.prepare('SELECT * FROM feedback WHERE id = ?').get(r.lastInsertRowid));
  }));

  // Admin: Users, Emails, Admin Report
  app.get('/api/users', requireAuth(['admin']), asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT id, name, email, role, phone, created_at FROM users ORDER BY id DESC').all());
  }));

  app.get('/api/emails', requireAuth(), asyncHandler((req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM email_logs ORDER BY id DESC').all()
      : db.prepare('SELECT * FROM email_logs WHERE to_email = ? ORDER BY id DESC').all(req.user.email);
    res.json(rows);
  }));

  app.get('/api/admin/reports', requireAuth(['admin']), asyncHandler((_req, res) => {
    const summary = db.prepare(`
      SELECT
        COUNT(*) AS total_bookings,
        SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled,
        COALESCE(SUM(CASE WHEN status = 'Confirmed' THEN total_fare ELSE 0 END), 0) AS revenue
      FROM flight_bookings
    `).get();
    const byFlight = db.prepare(`
      SELECT f.flight_code, f.airline, f.gds_source, f.origin, f.destination, f.flight_date, f.total_seats,
        COUNT(bk.id) AS total_tickets,
        SUM(CASE WHEN bk.status = 'Confirmed' THEN 1 ELSE 0 END) AS active_seats,
        COALESCE(SUM(CASE WHEN bk.status = 'Confirmed' THEN bk.total_fare ELSE 0 END), 0) AS revenue
      FROM flights f
      LEFT JOIN flight_bookings bk ON bk.flight_id = f.id
      GROUP BY f.id
    `).all();
    res.json({ summary, byFlight });
  }));

  return app;
}

module.exports = { createApp };
