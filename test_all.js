const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const { createApp: createExp1 } = require('./exp1-library-management/app');
const { createApp: createExp2 } = require('./exp2-hotel-booking/app');
const { createApp: createExp3 } = require('./exp3-bus-booking/app');
const { createApp: createExp4 } = require('./exp4-train-reservation/app');
const { createApp: createExp5 } = require('./exp5-flight-reservation/app');

function startTempServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function reqJson(baseUrl, urlPath, { method = 'GET', token = '', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(baseUrl + urlPath, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, data: json, headers: res.headers };
}

function addDays(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function runTests() {
  const servers = [];

  try {
    // 1. Test Exp 1: Library
    {
      const app1 = createExp1(':memory:');
      const { server, baseUrl } = await startTempServer(app1);
      servers.push(server);

      const booksRes = await reqJson(baseUrl, '/api/books?q=Algorithms');
      assert.equal(booksRes.status, 200);
      assert.ok(booksRes.data.length >= 1);

      const admLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'librarian@college.edu', password: 'Admin@123' } });
      assert.equal(admLogin.status, 200);
      const admToken = admLogin.data.token;

      const added = await reqJson(baseUrl, '/api/books', {
        method: 'POST', token: admToken,
        body: { isbn: '978-9999999991', title: 'Test Book', author: 'Author X', category: 'Testing', total_copies: 2 },
      });
      assert.equal(added.status, 201);

      const issued = await reqJson(baseUrl, '/api/borrows/issue', {
        method: 'POST', token: admToken,
        body: { book_id: added.data.id, user_id: 2, issue_date: addDays(-5), exp_date: addDays(-2) },
      });
      assert.equal(issued.status, 201);

      const ret = await reqJson(baseUrl, `/api/borrows/${issued.data.id}/return`, { method: 'POST', token: admToken, body: {} });
      assert.equal(ret.status, 200);
      assert.equal(ret.data.status, 'returned');
      assert.equal(ret.data.fine_amount, 10);

      const matDl = await fetch(baseUrl + '/api/materials/1/download');
      assert.equal(matDl.status, 200);
      assert.ok((await matDl.text()).includes('HTML5'));
      console.log('PASS Exp 1: Library catalog, issue/return, auto-fine, and material download');
    }

    // 2. Test Exp 2: Hotel
    {
      const app2 = createExp2(':memory:');
      const { server, baseUrl } = await startTempServer(app2);
      servers.push(server);

      const roomsRes = await reqJson(baseUrl, `/api/rooms?check_in=${addDays(15)}&check_out=${addDays(17)}&guests=2`);
      assert.equal(roomsRes.status, 200);
      assert.ok(roomsRes.data.rooms.length >= 3);

      const uLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'karthik@example.com', password: 'User@123' } });
      const uToken = uLogin.data.token;

      // Near-term booking (id=2, 1 day away) must fail 3-day cancel rule
      const failCancel = await reqJson(baseUrl, '/api/bookings/2/cancel', { method: 'POST', token: uToken });
      assert.equal(failCancel.status, 400);

      // Far booking (id=1, 10 days away) must succeed
      const okUpdate = await reqJson(baseUrl, '/api/bookings/1', { method: 'PUT', token: uToken, body: { special_requests: 'Updated request' } });
      assert.equal(okUpdate.status, 200);

      const admLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'admin@grandhotel.com', password: 'Admin@123' } });
      const pageEdit = await reqJson(baseUrl, '/api/pages/privacy_policy', {
        method: 'PUT', token: admLogin.data.token, body: { content: 'Updated privacy policy text.' },
      });
      assert.equal(pageEdit.status, 200);
      console.log('PASS Exp 2: Hotel availability, 3-day modification/cancel rule, and admin CMS');
    }

    // 3. Test Exp 3: Bus
    {
      const app3 = createExp3(':memory:');
      const { server, baseUrl } = await startTempServer(app3);
      servers.push(server);

      const buses = await reqJson(baseUrl, '/api/buses?origin=Chennai');
      assert.equal(buses.status, 200);
      assert.ok(buses.data.length >= 2);

      const uLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'divya@example.com', password: 'User@123' } });
      const bk = await reqJson(baseUrl, '/api/bookings', {
        method: 'POST', token: uLogin.data.token,
        body: { bus_id: 1, seats: ['S5', 'S6'], passenger_name: 'Divya', passenger_age: 24, passenger_phone: '9845012345', passenger_email: 'divya@example.com', payment_method: 'UPI' },
      });
      assert.equal(bk.status, 201);

      // Duplicate seat booking must return 409
      const dup = await reqJson(baseUrl, '/api/bookings', {
        method: 'POST', token: uLogin.data.token,
        body: { bus_id: 1, seats: ['S5'], passenger_name: 'Test', passenger_age: 20, passenger_phone: '999', passenger_email: 't@e.com' },
      });
      assert.equal(dup.status, 409);

      const forgot = await reqJson(baseUrl, '/api/auth/forgot-password', {
        method: 'POST', body: { email: 'divya@example.com', security_hint: 'madurai', new_password: 'User@999' },
      });
      assert.equal(forgot.status, 200);
      console.log('PASS Exp 3: Bus seat locking, booking, duplicate conflict guard, and forgot password');
    }

    // 4. Test Exp 4: Train
    {
      const app4 = createExp4(':memory:');
      const { server, baseUrl } = await startTempServer(app4);
      servers.push(server);

      const pnrCheck = await reqJson(baseUrl, '/api/pnr/PNR4012891');
      assert.equal(pnrCheck.status, 200);
      assert.equal(pnrCheck.data.pnr_status, 'Confirmed');

      const uLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'suresh@example.com', password: 'User@123' } });
      const resv = await reqJson(baseUrl, '/api/reservations', {
        method: 'POST', token: uLogin.data.token,
        body: { train_id: 1, class_type: '3A', payment_mode: 'Offline (Counter)', passengers: [{ name: 'Suresh', age: 29, gender: 'M', berth: 'Lower' }] },
      });
      assert.equal(resv.status, 201);

      const cancelReq = await reqJson(baseUrl, `/api/pnr/${resv.data.pnr_no}/cancel`, { method: 'POST', token: uLogin.data.token });
      assert.equal(cancelReq.status, 200);
      assert.equal(cancelReq.data.refund_status, 'Pending Admin Approval');

      const admLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'admin@irctc-lab.in', password: 'Admin@123' } });
      const passRef = await reqJson(baseUrl, `/api/admin/reservations/${resv.data.id}/refund`, {
        method: 'POST', token: admLogin.data.token, body: { refundable_amount: cancelReq.data.refundable_amount },
      });
      assert.equal(passRef.status, 200);
      assert.equal(passRef.data.refund_status, 'Refund Credited to Passenger');
      console.log('PASS Exp 4: Train PNR lookup, reservation, cancellation & admin refund approval');
    }

    // 5. Test Exp 5: Flight
    {
      const app5 = createExp5(':memory:');
      const { server, baseUrl } = await startTempServer(app5);
      servers.push(server);

      const fl = await reqJson(baseUrl, '/api/flights?destination=Delhi');
      assert.equal(fl.status, 200);
      assert.ok(fl.data.length >= 2);

      const uLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'ananya@example.com', password: 'User@123' } });
      const bk = await reqJson(baseUrl, '/api/bookings', {
        method: 'POST', token: uLogin.data.token,
        body: { flight_id: 1, cabin_class: 'Business', seat_number: '1A', passenger_name: 'Ananya', passenger_email: 'ananya@example.com', passenger_phone: '9840998877', passport_or_id: 'IND-P908211', payment_method: 'Credit Card' },
      });
      assert.equal(bk.status, 201);

      const st = await reqJson(baseUrl, `/api/bookings/status/${bk.data.booking_ref}`);
      assert.equal(st.status, 200);
      assert.equal(st.data.status, 'Confirmed');

      const fb = await reqJson(baseUrl, '/api/feedback', {
        method: 'POST', body: { name: 'Ananya', airline: 'Air India', rating: 5, comments: 'Great flight!' },
      });
      assert.equal(fb.status, 201);

      const admLogin = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { email: 'admin@skyway.aero', password: 'Admin@123', require_admin: true } });
      assert.equal(admLogin.status, 200);
      const rep = await reqJson(baseUrl, '/api/admin/reports', { token: admLogin.data.token });
      assert.equal(rep.status, 200);
      assert.ok(rep.data.summary.revenue > 0);
      console.log('PASS Exp 5: Flight GDS search, seat booking, status lookup, feedback & admin report');
    }

    // 6. Test Unified Hub Mounting
    {
      const hub = express();
      hub.use(express.static(path.join(__dirname, 'public')));
      hub.use('/exp1', createExp1(':memory:'));
      hub.use('/exp2', createExp2(':memory:'));
      hub.use('/exp3', createExp3(':memory:'));
      hub.use('/exp4', createExp4(':memory:'));
      hub.use('/exp5', createExp5(':memory:'));
      const { server, baseUrl } = await startTempServer(hub);
      servers.push(server);

      const rootHtml = await fetch(baseUrl + '/');
      assert.equal(rootHtml.status, 200);
      for (const idx of [1, 2, 3, 4, 5]) {
        const h = await reqJson(baseUrl, `/exp${idx}/api/health`);
        assert.equal(h.status, 200);
        assert.equal(h.data.ok, true);
      }
      console.log('PASS Unified Hub: Root portal & /exp1..5 health checks');
    }

    console.log('\nALL TESTS PASSED!');
  } finally {
    for (const s of servers) s.close();
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
