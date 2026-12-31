const express = require('express');
const path = require('node:path');
const { openDatabase, asyncHandler } = require('../shared/db');
const { hashPassword, verifyPassword, signToken, requireAuth, generateCode } = require('../shared/auth');

function daysUntil(targetIso) {
  const today = new Date().toISOString().slice(0, 10);
  const a = new Date(today + 'T00:00:00Z');
  const b = new Date(targetIso + 'T00:00:00Z');
  return Math.floor((b - a) / 86400000);
}

function nightsBetween(checkIn, checkOut) {
  const a = new Date(checkIn + 'T00:00:00Z');
  const b = new Date(checkOut + 'T00:00:00Z');
  return Math.floor((b - a) / 86400000);
}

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
      address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS room_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      destination TEXT NOT NULL DEFAULT 'Chennai Marina Grand',
      max_guests INTEGER NOT NULL DEFAULT 2,
      price_per_night REAL NOT NULL,
      total_quantity INTEGER NOT NULL,
      amenities TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_ref TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      room_type_id INTEGER NOT NULL REFERENCES room_types(id),
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      check_in TEXT NOT NULL,
      check_out TEXT NOT NULL,
      guests INTEGER NOT NULL,
      rooms_count INTEGER NOT NULL DEFAULT 1,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_txn_id TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'paid',
      status TEXT NOT NULL DEFAULT 'confirmed',
      special_requests TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_type_id INTEGER NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS static_pages (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
    const insUser = db.prepare('INSERT INTO users (name, email, password_hash, role, phone, address) VALUES (?, ?, ?, ?, ?, ?)');
    insUser.run('Hotel Administrator', 'admin@grandhotel.com', hashPassword('Admin@123'), 'admin', '044-2800-1000', 'Marina Beach Road, Chennai');
    insUser.run('Karthik Raja', 'karthik@example.com', hashPassword('User@123'), 'user', '9840011223', 'Anna Nagar, Chennai');

    const insRoom = db.prepare('INSERT INTO room_types (name, destination, max_guests, price_per_night, total_quantity, amenities, description) VALUES (?, ?, ?, ?, ?, ?, ?)');
    insRoom.run('Standard Single', 'Chennai Marina Grand', 1, 2200, 8, 'Free Wi-Fi, AC, Smart TV, Work Desk, Breakfast', 'Cozy single occupancy room designed for solo business and academic travelers.');
    insRoom.run('Deluxe Double', 'Chennai Marina Grand', 3, 3800, 6, 'King Bed, Sea Breeze Balcony, Wi-Fi, Mini Fridge, Breakfast', 'Spacious double room with panoramic city views and premium bedding.');
    insRoom.run('Executive Suite', 'Bengaluru Gardenia Wing', 4, 6200, 4, 'Separate Living Area, Bathtub, Lounge Access, High-Speed Wi-Fi, Airport Pickup', 'Refined suite with lounge privileges, ergonomic workspace, and luxury bath.');
    insRoom.run('Presidential Suite', 'Chennai Marina Grand', 6, 11500, 2, '2 Bedrooms, Private Dining, Butler Service, Ocean Terrace, Spa Access', 'Flagship penthouse suite offering bespoke hospitality and oceanfront terrace.');

    const insBooking = db.prepare(
      `INSERT INTO bookings (booking_ref, user_id, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out, guests, rooms_count, total_amount, payment_method, payment_txn_id, status, special_requests)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    // Future booking >= 3 days (modifiable/cancellable by user)
    insBooking.run('HTL-202601', 2, 2, 'Karthik Raja', 'karthik@example.com', '9840011223', addDaysIso(10), addDaysIso(12), 2, 1, 7600, 'UPI', 'TXN998811', 'confirmed', 'High floor preferred');
    // Near-term booking (1 day away -> user cannot modify/cancel due to 3-day rule)
    insBooking.run('HTL-202602', 2, 1, 'Karthik Raja', 'karthik@example.com', '9840011223', addDaysIso(1), addDaysIso(2), 1, 1, 2200, 'Card', 'TXN998812', 'confirmed', 'Early check-in');

    db.prepare('INSERT INTO reviews (room_type_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
      .run(2, 2, 5, 'Spotless rooms, responsive staff, and seamless online booking!');

    const insPage = db.prepare('INSERT INTO static_pages (slug, title, content) VALUES (?, ?, ?)');
    insPage.run('room_info', 'Room Types & Introduction', 'We offer four signature room categories: Standard Single, Deluxe Double, Executive Suite, and Presidential Suite. Every stay includes complimentary Wi-Fi, 24x7 concierge, and digital check-in.');
    insPage.run('about_us', 'About Grand Horizon Hotel', 'Established in 2012, Grand Horizon Hotel blends coastal hospitality with modern digital convenience for leisure and business guests.');
    insPage.run('contact_us', 'Contact Information', 'Reception Desk: +91-44-2800-1000 | Reservations: reservations@grandhotel.com | Address: 42 Marina Promenade, Chennai 600001.');
    insPage.run('customer_qa', 'Customer Service Q&A', 'Q: Can I modify or cancel my booking?\nA: Yes, bookings can be changed or cancelled at any time at least 3 days before the arrival date.\nQ: What are standard check-in/out times?\nA: Check-in 2:00 PM, Check-out 11:00 AM.');
    insPage.run('travel_guide', 'Local Travel & Shipping Guide', 'Airport Shuttle runs every 45 mins (25 mins to MAA Airport). Metro Station is 600m away. Parcel & luggage shipping desk operates 8 AM - 9 PM at Lobby Level.');
    insPage.run('privacy_policy', 'Privacy Policy', 'Guest profile, booking history, and payment transaction references are encrypted and used strictly for reservation fulfillment and regulatory compliance.');
  }

  return db;
}

function getAvailableCount(db, roomTypeId, checkIn, checkOut, excludeBookingId = null) {
  const room = db.prepare('SELECT total_quantity FROM room_types WHERE id = ?').get(roomTypeId);
  if (!room) return 0;
  let sql = `
    SELECT COALESCE(SUM(rooms_count), 0) AS booked
    FROM bookings
    WHERE room_type_id = ? AND status != 'cancelled'
      AND check_in < ? AND check_out > ?
  `;
  const params = [roomTypeId, checkOut, checkIn];
  if (excludeBookingId) {
    sql += ' AND id != ?';
    params.push(excludeBookingId);
  }
  const booked = db.prepare(sql).get(...params).booked;
  return Math.max(0, room.total_quantity - booked);
}

function createApp(dbPath = path.join(__dirname, 'data.db')) {
  const db = initDb(dbPath);
  const app = express();
  app.use(express.json());
  app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'hotel' }));

  // Auth
  app.post('/api/auth/register', asyncHandler((req, res) => {
    const { name, email, password, phone = '', address = '' } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password are required.' });
    const cleanEmail = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) {
      return res.status(409).json({ error: 'Email already registered.' });
    }
    const r = db.prepare('INSERT INTO users (name, email, password_hash, role, phone, address) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name.trim(), cleanEmail, hashPassword(password), 'user', phone.trim(), address.trim());
    const user = db.prepare('SELECT id, name, email, role, phone, address FROM users WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ token: signToken(user), user });
  }));

  app.post('/api/auth/login', asyncHandler((req, res) => {
    const { email, password } = req.body;
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').trim().toLowerCase());
    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    const user = { id: row.id, name: row.name, email: row.email, role: row.role, phone: row.phone, address: row.address };
    res.json({ token: signToken(user), user });
  }));

  app.get('/api/profile', requireAuth(), asyncHandler((req, res) => {
    res.json(db.prepare('SELECT id, name, email, role, phone, address, created_at FROM users WHERE id = ?').get(req.user.id));
  }));

  app.put('/api/profile', requireAuth(), asyncHandler((req, res) => {
    const { name, phone, address } = req.body;
    db.prepare('UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), address = COALESCE(?, address) WHERE id = ?')
      .run(name || null, phone ?? null, address ?? null, req.user.id);
    res.json(db.prepare('SELECT id, name, email, role, phone, address FROM users WHERE id = ?').get(req.user.id));
  }));

  // Room types + search + real-time date availability
  app.get('/api/rooms', asyncHandler((req, res) => {
    const checkIn = req.query.check_in || addDaysIso(5);
    const checkOut = req.query.check_out || addDaysIso(7);
    const guests = Number(req.query.guests || 1);
    const q = (req.query.q || '').trim().toLowerCase();

    const rooms = db.prepare('SELECT * FROM room_types ORDER BY price_per_night ASC').all();
    const filtered = rooms
      .filter((r) => r.max_guests >= guests)
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.destination.toLowerCase().includes(q) || r.amenities.toLowerCase().includes(q))
      .map((r) => {
        const available = getAvailableCount(db, r.id, checkIn, checkOut);
        const rev = db.prepare('SELECT COUNT(*) AS count, COALESCE(AVG(rating), 0) AS avg_rating FROM reviews WHERE room_type_id = ?').get(r.id);
        return {
          ...r,
          available_rooms: available,
          review_count: rev.count,
          avg_rating: Number(rev.avg_rating.toFixed(1)),
          reviews: db.prepare(`
            SELECT rv.*, u.name AS user_name FROM reviews rv
            JOIN users u ON u.id = rv.user_id WHERE rv.room_type_id = ? ORDER BY rv.id DESC
          `).all(r.id),
        };
      });
    res.json({ check_in: checkIn, check_out: checkOut, rooms: filtered });
  }));

  // Admin: update any of the 4 room types (quantity & price)
  app.put('/api/rooms/:id', requireAuth(['admin']), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const room = db.prepare('SELECT * FROM room_types WHERE id = ?').get(id);
    if (!room) return res.status(404).json({ error: 'Room type not found.' });
    const { price_per_night, total_quantity, amenities, description, max_guests, destination } = req.body;
    db.prepare(
      `UPDATE room_types SET price_per_night = ?, total_quantity = ?, amenities = ?, description = ?, max_guests = ?, destination = ? WHERE id = ?`
    ).run(
      price_per_night !== undefined ? Math.max(100, Number(price_per_night)) : room.price_per_night,
      total_quantity !== undefined ? Math.max(0, Number(total_quantity)) : room.total_quantity,
      amenities ?? room.amenities,
      description ?? room.description,
      max_guests !== undefined ? Math.max(1, Number(max_guests)) : room.max_guests,
      destination ?? room.destination,
      id
    );
    res.json(db.prepare('SELECT * FROM room_types WHERE id = ?').get(id));
  }));

  // Bookings
  app.get('/api/bookings', requireAuth(), asyncHandler((req, res) => {
    const baseSql = `
      SELECT b.*, rt.name AS room_name, rt.destination, rt.price_per_night, u.name AS account_name
      FROM bookings b
      JOIN room_types rt ON rt.id = b.room_type_id
      JOIN users u ON u.id = b.user_id
    `;
    const rows = req.user.role === 'admin'
      ? db.prepare(baseSql + ' ORDER BY b.id DESC').all()
      : db.prepare(baseSql + ' WHERE b.user_id = ? ORDER BY b.id DESC').all(req.user.id);
    res.json(rows.map((r) => ({ ...r, days_until_checkin: daysUntil(r.check_in) })));
  }));

  app.post('/api/bookings', requireAuth(), asyncHandler((req, res) => {
    const { room_type_id, guest_name, guest_email, guest_phone, check_in, check_out, guests = 1, rooms_count = 1, payment_method = 'Card', special_requests = '' } = req.body;
    if (!room_type_id || !guest_name || !guest_email || !guest_phone || !check_in || !check_out) {
      return res.status(400).json({ error: 'All booking and guest details are required.' });
    }
    const nights = nightsBetween(check_in, check_out);
    if (nights < 1) return res.status(400).json({ error: 'Check-out date must be after check-in date.' });

    const room = db.prepare('SELECT * FROM room_types WHERE id = ?').get(Number(room_type_id));
    if (!room) return res.status(404).json({ error: 'Room type not found.' });
    const count = Math.max(1, Number(rooms_count) || 1);
    const available = getAvailableCount(db, room.id, check_in, check_out);
    if (available < count) {
      return res.status(400).json({ error: `Only ${available} room(s) available for the selected dates.` });
    }

    const total = nights * count * room.price_per_night;
    const bookingRef = generateCode('HTL-', 6);
    const txnId = generateCode('PAY-', 8);

    const ins = db.prepare(
      `INSERT INTO bookings (booking_ref, user_id, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out, guests, rooms_count, total_amount, payment_method, payment_txn_id, status, special_requests)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
    ).run(bookingRef, req.user.id, room.id, guest_name.trim(), guest_email.trim(), guest_phone.trim(), check_in, check_out, Number(guests) || 1, count, total, payment_method, txnId, special_requests);

    db.prepare('INSERT INTO email_logs (to_email, subject, body) VALUES (?, ?, ?)').run(
      guest_email.trim(),
      `Hotel Booking Confirmation ${bookingRef}`,
      `Dear ${guest_name}, your ${room.name} (${count} room) from ${check_in} to ${check_out} is CONFIRMED. Paid Rs. ${total} via ${payment_method} (${txnId}).`
    );

    res.status(201).json(db.prepare('SELECT * FROM bookings WHERE id = ?').get(ins.lastInsertRowid));
  }));

  // Change booking (User: >= 3 days before arrival; Admin: anytime)
  app.put('/api/bookings/:id', requireAuth(), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (req.user.role !== 'admin' && booking.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    if (booking.status === 'cancelled') {
      return res.status(400).json({ error: 'Cancelled bookings cannot be modified.' });
    }
    if (req.user.role !== 'admin' && daysUntil(booking.check_in) < 3) {
      return res.status(400).json({ error: 'Users can only change a booking at least 3 days before the arrival date.' });
    }

    const newCheckIn = req.body.check_in || booking.check_in;
    const newCheckOut = req.body.check_out || booking.check_out;
    const newRoomTypeId = req.body.room_type_id ? Number(req.body.room_type_id) : booking.room_type_id;
    const newRoomsCount = req.body.rooms_count ? Math.max(1, Number(req.body.rooms_count)) : booking.rooms_count;
    const nights = nightsBetween(newCheckIn, newCheckOut);
    if (nights < 1) return res.status(400).json({ error: 'Check-out must be after check-in.' });

    const avail = getAvailableCount(db, newRoomTypeId, newCheckIn, newCheckOut, id);
    if (avail < newRoomsCount) return res.status(400).json({ error: `Only ${avail} room(s) available for updated dates.` });

    const room = db.prepare('SELECT * FROM room_types WHERE id = ?').get(newRoomTypeId);
    const total = nights * newRoomsCount * room.price_per_night;

    db.prepare(
      `UPDATE bookings SET room_type_id = ?, guest_name = ?, guest_phone = ?, check_in = ?, check_out = ?, guests = ?, rooms_count = ?, total_amount = ?, special_requests = ?, status = ? WHERE id = ?`
    ).run(
      newRoomTypeId,
      req.body.guest_name ?? booking.guest_name,
      req.body.guest_phone ?? booking.guest_phone,
      newCheckIn,
      newCheckOut,
      req.body.guests ? Number(req.body.guests) : booking.guests,
      newRoomsCount,
      total,
      req.body.special_requests ?? booking.special_requests,
      req.user.role === 'admin' && req.body.status ? req.body.status : booking.status,
      id
    );
    res.json(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));
  }));

  // Cancel booking (User: >= 3 days before arrival; Admin: anytime)
  app.post('/api/bookings/:id/cancel', requireAuth(), asyncHandler((req, res) => {
    const id = Number(req.params.id);
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    if (req.user.role !== 'admin' && booking.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    if (booking.status === 'cancelled') return res.status(400).json({ error: 'Booking already cancelled.' });
    if (req.user.role !== 'admin' && daysUntil(booking.check_in) < 3) {
      return res.status(400).json({ error: 'Users can only cancel a booking at least 3 days before the arrival date.' });
    }
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
    res.json(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));
  }));

  // Reviews
  app.post('/api/reviews', requireAuth(), asyncHandler((req, res) => {
    const { room_type_id, rating, comment } = req.body;
    if (!room_type_id || !rating || !comment) {
      return res.status(400).json({ error: 'Room type, rating, and comment are required.' });
    }
    const ins = db.prepare('INSERT INTO reviews (room_type_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
      .run(Number(room_type_id), req.user.id, Math.min(5, Math.max(1, Number(rating))), comment.trim());
    res.status(201).json(db.prepare('SELECT * FROM reviews WHERE id = ?').get(ins.lastInsertRowid));
  }));

  // Static CMS pages
  app.get('/api/pages', asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT * FROM static_pages ORDER BY slug').all());
  }));

  app.put('/api/pages/:slug', requireAuth(['admin']), asyncHandler((req, res) => {
    const { title, content } = req.body;
    const slug = req.params.slug;
    const existing = db.prepare('SELECT * FROM static_pages WHERE slug = ?').get(slug);
    if (!existing) return res.status(404).json({ error: 'Page not found.' });
    db.prepare("UPDATE static_pages SET title = ?, content = ?, updated_at = datetime('now') WHERE slug = ?")
      .run(title ?? existing.title, content ?? existing.content, slug);
    res.json(db.prepare('SELECT * FROM static_pages WHERE slug = ?').get(slug));
  }));

  // Admin: users & email confirmations
  app.get('/api/users', requireAuth(['admin']), asyncHandler((_req, res) => {
    res.json(db.prepare('SELECT id, name, email, role, phone, address, created_at FROM users ORDER BY id DESC').all());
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
