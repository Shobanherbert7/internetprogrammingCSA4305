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
      role TEXT NOT NULL DEFAULT 'passenger',
      phone TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS trains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_number TEXT NOT NULL UNIQUE,
      train_name TEXT NOT NULL,
      zone TEXT NOT NULL,
      origin_station TEXT NOT NULL,
      destination_station TEXT NOT NULL,
      via_details TEXT NOT NULL,
      journey_date TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      seats_1a INTEGER NOT NULL DEFAULT 8,
      seats_2a INTEGER NOT NULL DEFAULT 16,
      seats_3a INTEGER NOT NULL DEFAULT 24,
      seats_sl INTEGER NOT NULL DEFAULT 40,
      seats_cc INTEGER NOT NULL DEFAULT 20
    );

    CREATE TABLE IF NOT EXISTS fare_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      zone TEXT NOT NULL,
      class_type TEXT NOT NULL,
      journey_date TEXT NOT NULL,
      base_fare REAL NOT NULL,
      UNIQUE(zone, class_type, journey_date)
    );

    CREATE TABLE IF NOT EXISTS refund_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_name TEXT NOT NULL,
      min_hours_before INTEGER NOT NULL,
      refund_percentage REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pnr_no TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      train_id INTEGER NOT NULL REFERENCES trains(id) ON DELETE CASCADE,
      journey_date TEXT NOT NULL,
      origin_station TEXT NOT NULL,
      destination_station TEXT NOT NULL,
      class_type TEXT NOT NULL,
      passengers_json TEXT NOT NULL,
      seat_numbers_json TEXT NOT NULL,
      pnr_status TEXT NOT NULL DEFAULT 'Confirmed',
      ticket_fare REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      payment_txn_id TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Completed',
      cancel_requested INTEGER NOT NULL DEFAULT 0,
      refund_percentage REAL NOT NULL DEFAULT 0,
      refundable_amount REAL NOT NULL DEFAULT 0,
      refund_status TEXT NOT NULL DEFAULT 'None',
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
    const insU = db.prepare('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)');
    insU.run('Railway Admin', 'admin@irctc-lab.in', hashPassword('Admin@123'), 'admin', '139');
    insU.run('Suresh Babu', 'suresh@example.com', hashPassword('User@123'), 'passenger', '9840123456');

    const d1 = addDaysIso(4);
    const d2 = addDaysIso(5);
    const insT = db.prepare(
      `INSERT INTO trains (train_number, train_name, zone, origin_station, destination_station, via_details, journey_date, departure_time, arrival_time, seats_1a, seats_2a, seats_3a, seats_sl, seats_cc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insT.run('12639', 'Brindavan Superfast Express', 'SR (Southern)', 'Chennai Central (MAS)', 'Bengaluru City (SBC)', 'Arakkonam (08:40) -> Katpadi (09:35) -> Jolarpettai (10:55) -> Krishnarajapuram (12:40)', d1, '07:50', '13:30', 4, 12, 24, 48, 30);
    insT.run('12637', 'Pandian Superfast Express', 'SR (Southern)', 'Chennai Egmore (MS)', 'Madurai Jn (MDU)', 'Tambaram (21:50) -> Villupuram (23:45) -> Tiruchirappalli (02:15) -> Dindigul (03:45)', d1, '21:20', '05:10', 6, 18, 32, 60, 0);
    insT.run('12007', 'Shatabdi Express', 'SWR (South Western)', 'Chennai Central (MAS)', 'Mysuru Jn (MYS)', 'Katpadi (19:00) -> Bengaluru City (21:15) -> Mandya (22:45)', d2, '17:30', '23:30', 0, 0, 0, 0, 40);

    const insF = db.prepare('INSERT INTO fare_rules (zone, class_type, journey_date, base_fare) VALUES (?, ?, ?, ?)');
    const classDefaults = { '1A': 2400, '2A': 1450, '3A': 980, 'SL': 420, 'CC': 790 };
    for (const z of ['SR (Southern)', 'SWR (South Western)']) {
      for (const dt of [d1, d2]) {
        for (const [cls, fare] of Object.entries(classDefaults)) {
          const zoneAdj = z.startsWith('SWR') ? 100 : 0;
          insF.run(z, cls, dt, fare + zoneAdj);
        }
      }
    }

    const insR = db.prepare('INSERT INTO refund_rules (rule_name, min_hours_before, refund_percentage) VALUES (?, ?, ?)');
    insR.run('More than 48 hours before departure', 48, 90);
    insR.run('12 to 48 hours before departure', 12, 75);
    insR.run('4 to 12 hours before departure', 4, 50);
    insR.run('Less than 4 hours before departure', 0, 0);

    // Seed PNRs across Confirmed, RAC, Waiting List
    const insRes = db.prepare(
      `INSERT INTO reservations (pnr_no, user_id, train_id, journey_date, origin_station, destination_station, class_type, passengers_json, seat_numbers_json, pnr_status, ticket_fare, payment_mode, payment_txn_id, payment_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insRes.run('PNR4012891', 2, 1, d1, 'Chennai Central (MAS)', 'Bengaluru City (SBC)', '3A',
      JSON.stringify([{ name: 'Suresh Babu', age: 29, gender: 'M', berth: 'Lower' }]),
      JSON.stringify(['B1-22']), 'Confirmed', 980, 'Online (UPI)', 'RAILTXN101', 'Completed');
    insRes.run('PNR4012892', 2, 2, d1, 'Chennai Egmore (MS)', 'Madurai Jn (MDU)', 'SL',
      JSON.stringify([{ name: 'Suresh Babu', age: 29, gender: 'M', berth: 'Side Lower' }]),
      JSON.stringify(['RAC-7']), 'RAC', 420, 'Offline (Counter)', 'CHALLAN-992', 'Completed');
  }

  return db;
}

function getSeatCol(classType) {
  const map = { '1A': 'seats_1a', '2A': 'seats_2a', '3A': 'seats_3a', 'SL': 'seats_sl', 'CC': 'seats_cc' };
  return map[classType] || null;
}

function getClassAvailability(db, train, classType) {
  const col = getSeatCol(classType);
  if (!col) return 0;
  const total = train[col] || 0;
  const rows = db.prepare(
    "SELECT passengers_json FROM reservations WHERE train_id = ? AND class_type = ? AND pnr_status = 'Confirmed'"
  ).all(train.id, classType);
  let booked = 0;
  for (const r of rows) booked += JSON.parse(r.passengers_json).length;
  return Math.max(0, total - booked);
}

function getFareForTrain(db, train, classType, journeyDate) {
  const exact = db.prepare('SELECT base_fare FROM fare_rules WHERE zone = ? AND class_type = ? AND journey_date = ?')
    .get(train.zone, classType, journeyDate);
  if (exact) return exact.base_fare;
  const byZoneClass = db.prepare('SELECT base_fare FROM fare_rules WHERE zone = ? AND class_type = ? ORDER BY id DESC')
    .get(train.zone, classType);
  if (byZoneClass) return byZoneClass.base_fare;
  const fallback = { '1A': 2400, '2A': 1450, '3A': 980, 'SL': 420, 'CC': 790 };
  return fallback[classType] || 500;
}

function createApp(dbPath = path.join(__dirname, 'data.db')) {
  const db = initDb(dbPath);
  const app = express();
  app.use(express.json());
  app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'train' }));

  // Auth
  app.post('/api/auth/register', asyncHandler((req, res) => {
    const { name, email, password, phone = '' } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password are required.' });
    const clean = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(clean)) return res.status(409).json({ error: 'Email already exists.' });
    const r = db.prepare('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)')
      .run(name.trim(), clean, hashPassword(password), 'passenger', phone.trim());
    const user = db.prepare('SELECT id, name, email, role, phone FROM users WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ token: signToken(user), user });
  }));

  app.post('/api/auth/login', asyncHandler((req, res) => {
    const { email, password } = req.body;
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').trim().toLowerCase());
    if (!row || !verifyPassword(password, row.password_hash)) return res.status(401).json({ error: 'Invalid credentials.' });
    const user = { id: row.id, name: row.name, email: row.email, role: row.role, phone: row.phone };
    res.json({ token: signToken(user), user });
  }));

  // Search Trains (Train-list, Seat-availability, via-details, fares by zone/class/date)
  app.get('/api/trains', asyncHandler((req, res) => {
    const origin = (req.query.origin || '').trim().toLowerCase();
    const dest = (req.query.destination || '').trim().toLowerCase();
    const date = (req.query.date || '').trim();
    const classFilter = (req.query.class_type || '').trim();

    let sql = 'SELECT * FROM trains WHERE 1=1';
    const params = [];
    if (origin) { sql += ' AND (LOWER(origin_station) LIKE ? OR LOWER(via_details) LIKE ?)'; params.push(`%${origin}%`, `%${origin}%`); }
    if (dest) { sql += ' AND (LOWER(destination_station) LIKE ? OR LOWER(via_details) LIKE ?)'; params.push(`%${dest}%`, `%${dest}%`); }
    if (date) { sql += ' AND journey_date = ?'; params.push(date); }
    sql += ' ORDER BY journey_date ASC, departure_time ASC';

    const trains = db.prepare(sql).all(...params).map((t) => {
      const classes = {};
      for (const cls of ['1A', '2A', '3A', 'SL', 'CC']) {
        const col = getSeatCol(cls);
        if (t[col] > 0) {
          classes[cls] = {
            total: t[col],
            available: getClassAvailability(db, t, cls),
            fare: getFareForTrain(db, t, cls, t.journey_date),
          };
        }
      }
      return { ...t, classes };
    }).filter((t) => !classFilter || Boolean(t.classes[classFilter]));

    res.json(trains);
  }));

  // Admin: add / update trains
  app.post('/api/trains', requireAuth(['admin']), asyncHandler((req, res) => {
    const b = req.body;
    if (!b.train_number || !b.train_name || !b.zone || !b.origin_station || !b.destination_station || !b.journey_date) {
      return res.status(400).json({ error: 'All train schedule fields are required.' });
    }
    const r = db.prepare(
      `INSERT INTO trains (train_number, train_name, zone, origin_station, destination_station, via_details, journey_date, departure_time, arrival_time, seats_1a, seats_2a, seats_3a, seats_sl, seats_cc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      b.train_number.trim(), b.train_name.trim(), b.zone.trim(), b.origin_station.trim(), b.destination_station.trim(),
      b.via_details || 'Direct', b.journey_date, b.departure_time || '08:00', b.arrival_time || '14:00',
      Number(b.seats_1a || 0), Number(b.seats_2a || 12), Number(b.seats_3a || 24), Number(b.seats_sl || 40), Number(b.seats_cc || 0)
    );
    res.status(201).json(db.prepare('SELECT * FROM trains WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/trains/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const ex = db.prepare('SELECT * FROM trains WHERE id = ?').get(id);
    if (!ex) return res.status(404).json({ error: 'Train not found.' });
    const b = req.body;
    db.prepare(
      `UPDATE trains SET train_name=?, zone=?, origin_station=?, destination_station=?, via_details=?, journey_date=?, departure_time=?, arrival_time=?, seats_1a=?, seats_2a=?, seats_3a=?, seats_sl=?, seats_cc=? WHERE id=?`
    ).run(
      b.train_name ?? ex.train_name, b.zone ?? ex.zone, b.origin_station ?? ex.origin_station, b.destination_station ?? ex.destination_station,
      b.via_details ?? ex.via_details, b.journey_date ?? ex.journey_date, b.departure_time ?? ex.departure_time, b.arrival_time ?? ex.arrival_time,
      b.seats_1a !== undefined ? Number(b.seats_1a) : ex.seats_1a,
      b.seats_2a !== undefined ? Number(b.seats_2a) : ex.seats_2a,
      b.seats_3a !== undefined ? Number(b.seats_3a) : ex.seats_3a,
      b.seats_sl !== undefined ? Number(b.seats_sl) : ex.seats_sl,
      b.seats_cc !== undefined ? Number(b.seats_cc) : ex.seats_cc,
      id
    );
    res.json(db.prepare('SELECT * FROM trains WHERE id = ?').get(id));
  }));

  // Fare Rules (Zone, Class, Date wise)
  app.get('/api/fares', asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM fare_rules ORDER BY journey_date ASC, zone ASC, class_type ASC').all());
  }));

  app.post('/api/fares', requireAuth(['admin']), asyncHandler((req, res) => {
    const { zone, class_type, journey_date, base_fare } = req.body;
    if (!zone || !class_type || !journey_date || !base_fare) {
      return res.status(400).json({ error: 'Zone, class, date, and fare are required.' });
    }
    db.prepare(
      `INSERT INTO fare_rules (zone, class_type, journey_date, base_fare) VALUES (?, ?, ?, ?)
       ON CONFLICT(zone, class_type, journey_date) DO UPDATE SET base_fare = excluded.base_fare`
    ).run(zone.trim(), class_type.trim(), journey_date, Number(base_fare));
    res.json({ ok: true });
  }));

  // Refund rules
  app.get('/api/refund-rules', asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM refund_rules ORDER BY min_hours_before DESC').all());
  }));

  // Book Train Ticket (Must be logged in!)
  app.post('/api/reservations', requireAuth(), asyncHandler((req, res) => {
    const { train_id, class_type, passengers, payment_mode = 'Online (UPI)', origin_station, destination_station, journey_date } = req.body;
    if (!train_id || !class_type || !Array.isArray(passengers) || passengers.length === 0) {
      return res.status(400).json({ error: 'Train, class type, and at least one passenger are required.' });
    }
    const train = db.prepare('SELECT * FROM trains WHERE id = ?').get(Number(train_id));
    if (!train) return res.status(404).json({ error: 'Train not found.' });

    const useDate = journey_date || train.journey_date;
    const avail = getClassAvailability(db, train, class_type);
    const unitFare = getFareForTrain(db, train, class_type, useDate);
    const totalFare = unitFare * passengers.length;

    let pnrStatus = 'Confirmed';
    const seatNumbers = [];
    if (avail >= passengers.length) {
      const startNum = (train[getSeatCol(class_type)] - avail) + 1;
      for (let i = 0; i < passengers.length; i++) {
        seatNumbers.push(`${class_type}-${startNum + i}`);
      }
    } else if (avail > 0 || passengers.length <= 2) {
      pnrStatus = 'RAC';
      passengers.forEach((_, i) => seatNumbers.push(`RAC-${i + 1}`));
    } else {
      pnrStatus = 'Waiting List';
      passengers.forEach((_, i) => seatNumbers.push(`WL-${i + 1}`));
    }

    const pnr = generateCode('PNR', 7);
    const txnId = payment_mode.toLowerCase().includes('offline') ? generateCode('OFF-', 6) : generateCode('ONL-', 7);

    const ins = db.prepare(
      `INSERT INTO reservations (pnr_no, user_id, train_id, journey_date, origin_station, destination_station, class_type, passengers_json, seat_numbers_json, pnr_status, ticket_fare, payment_mode, payment_txn_id, payment_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed')`
    ).run(
      pnr, req.user.id, train.id, useDate,
      origin_station || train.origin_station,
      destination_station || train.destination_station,
      class_type,
      JSON.stringify(passengers),
      JSON.stringify(seatNumbers),
      pnrStatus,
      totalFare,
      payment_mode,
      txnId
    );

    db.prepare('INSERT INTO email_logs (to_email, subject, body) VALUES (?, ?, ?)').run(
      req.user.email,
      `Train E-Ticket PNR ${pnr} (${pnrStatus})`,
      `Train ${train.train_number} ${train.train_name} on ${useDate} (${train.departure_time}). Class: ${class_type}, Seats: ${seatNumbers.join(', ')}. Fare: Rs. ${totalFare} via ${payment_mode} (${txnId}).`
    );

    res.status(201).json(db.prepare('SELECT * FROM reservations WHERE id = ?').get(ins.lastInsertRowid));
  }));

  // Check PNR Status (public lookup by PNR)
  app.get('/api/pnr/:pnr', asyncHandler((req, res) => {
    const row = db.prepare(`
      SELECT r.*, t.train_number, t.train_name, t.zone, t.via_details, t.departure_time, t.arrival_time, u.name AS booked_by
      FROM reservations r
      JOIN trains t ON t.id = r.train_id
      JOIN users u ON u.id = r.user_id
      WHERE UPPER(r.pnr_no) = UPPER(?)
    `).get(req.params.pnr.trim());
    if (!row) return res.status(404).json({ error: 'PNR number not found.' });
    res.json({ ...row, passengers: JSON.parse(row.passengers_json), seat_numbers: JSON.parse(row.seat_numbers_json) });
  }));

  // My Reservations / Admin All Reservations + Payments
  app.get('/api/reservations', requireAuth(), asyncHandler((req, res) => {
    const sql = `
      SELECT r.*, t.train_number, t.train_name, t.zone, t.via_details, t.departure_time, t.arrival_time, u.name AS user_name, u.email AS user_email
      FROM reservations r
      JOIN trains t ON t.id = r.train_id
      JOIN users u ON u.id = r.user_id
    `;
    const rows = req.user.role === 'admin'
      ? db.prepare(sql + ' ORDER BY r.id DESC').all()
      : db.prepare(sql + ' WHERE r.user_id = ? ORDER BY r.id DESC').all(req.user.id);
    res.json(rows.map((r) => ({ ...r, passengers: JSON.parse(r.passengers_json), seat_numbers: JSON.parse(r.seat_numbers_json) })));
  }));

  // Passenger Cancel Request by PNR
  app.post('/api/pnr/:pnr/cancel', requireAuth(), asyncHandler((req, res) => {
    const resv = db.prepare('SELECT r.*, t.departure_time FROM reservations r JOIN trains t ON t.id = r.train_id WHERE UPPER(r.pnr_no) = UPPER(?)')
      .get(req.params.pnr.trim());
    if (!resv) return res.status(404).json({ error: 'PNR not found.' });
    if (req.user.role !== 'admin' && resv.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only cancel your own PNR ticket.' });
    }
    if (resv.pnr_status === 'Cancelled') return res.status(400).json({ error: 'Ticket is already cancelled.' });

    // Compute hours before departure to determine applicable refund percentage
    const depDt = new Date(`${resv.journey_date}T${resv.departure_time}:00Z`);
    const hoursLeft = Math.max(0, (depDt.getTime() - Date.now()) / 3600000);
    const rules = db.prepare('SELECT * FROM refund_rules ORDER BY min_hours_before DESC').all();
    const matched = rules.find((rl) => hoursLeft >= rl.min_hours_before) || { refund_percentage: 0 };
    const refundAmt = Math.round((resv.ticket_fare * matched.refund_percentage) / 100);

    db.prepare(
      `UPDATE reservations SET cancel_requested = 1, pnr_status = 'Cancelled', refund_percentage = ?, refundable_amount = ?, refund_status = 'Pending Admin Approval' WHERE id = ?`
    ).run(matched.refund_percentage, refundAmt, resv.id);

    res.json(db.prepare('SELECT * FROM reservations WHERE id = ?').get(resv.id));
  }));

  // Admin: update PNR status or pass/approve refundable amount to passenger
  app.post('/api/admin/reservations/:id/refund', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const resv = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!resv) return res.status(404).json({ error: 'Reservation not found.' });
    const amount = req.body.refundable_amount !== undefined ? Number(req.body.refundable_amount) : resv.refundable_amount;
    db.prepare("UPDATE reservations SET refundable_amount = ?, refund_status = 'Refund Credited to Passenger' WHERE id = ?")
      .run(amount, id);
    res.json(db.prepare('SELECT * FROM reservations WHERE id = ?').get(id));
  }));

  app.put('/api/admin/reservations/:id/pnr-status', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const { pnr_status } = req.body;
    if (!['Confirmed', 'RAC', 'Waiting List', 'Cancelled'].includes(pnr_status)) {
      return res.status(400).json({ error: 'Invalid PNR status.' });
    }
    db.prepare('UPDATE reservations SET pnr_status = ? WHERE id = ?').run(pnr_status, id);
    res.json(db.prepare('SELECT * FROM reservations WHERE id = ?').get(id));
  }));

  app.get('/api/users', requireAuth(['admin']), asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT id, name, email, role, phone, created_at FROM users ORDER BY id DESC').all());
  }));

  app.get('/api/emails', requireAuth(), asyncHandler((req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM email_logs ORDER BY id DESC').all()
      : db.prepare('SELECT * FROM email_logs WHERE to_email = ? ORDER BY id DESC').all(req.user.email);
    res.json(rows);
  }));

  return app;
}

module.exports = { createApp };
