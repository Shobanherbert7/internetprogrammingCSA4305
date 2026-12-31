(function () {
  const KEY = 'exp5_flight';
  const { api, esc, toast, openModal, closeModal, getUser, setSession } = window.LabUI;
  let currentTab = 'search';
  let pendingDraft = null;
  let printTicketTarget = null;

  function getTabs(user) {
    const tabs = [
      { id: 'search', label: 'Search Flight' },
      { id: 'status', label: 'Booking Status' },
      { id: 'cancel', label: 'Cancel Ticket' },
      { id: 'feedback', label: 'Customer Feedback' },
    ];
    if (pendingDraft) tabs.push({ id: 'book', label: 'Book & Payment' });
    if (user) {
      tabs.push({ id: 'myticket', label: 'My Tickets' });
      if (printTicketTarget) tabs.push({ id: 'print', label: 'Print Ticket' });
    }
    if (user && user.role === 'admin') {
      tabs.push({ id: 'admin', label: 'Admin & Reports' });
    }
    if (!user) {
      tabs.push({ id: 'auth', label: 'Login / Admin / Forgot' });
    }
    return tabs;
  }

  function renderHeader() {
    const user = getUser(KEY);
    const tabs = getTabs(user);
    if (!tabs.some((t) => t.id === currentTab)) currentTab = 'search';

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
        pendingDraft = null;
        printTicketTarget = null;
        currentTab = 'search';
        toast('Logged out');
        render();
      });
    } else {
      pill.innerHTML = `<button class="btn btn-primary btn-sm" id="go-login-btn">Login / Admin</button>`;
      document.getElementById('go-login-btn').addEventListener('click', () => {
        currentTab = 'auth';
        render();
      });
    }
  }

  async function renderSearch(root) {
    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">Search Flight Page (GDS Real-Time Inventory)</h2></div>
        <form id="fl-search-form" class="form-grid">
          <div class="field"><label>Origin</label><input id="fl-orig" placeholder="Chennai, Bengaluru..." /></div>
          <div class="field"><label>Destination</label><input id="fl-dest" placeholder="Delhi, Mumbai, Dubai..." /></div>
          <div class="field"><label>Departure Date</label><input type="date" id="fl-date" /></div>
          <div class="field"><label>Cabin Class</label>
            <select id="fl-class"><option>Economy</option><option>Business</option><option>First</option></select>
          </div>
          <div class="field" style="justify-content:flex-end;"><button type="submit" class="btn btn-primary">Search Flights</button></div>
        </form>
      </div>
      <div id="flights-list" class="grid grid-2"></div>
    `;

    async function loadFlights() {
      const p = new URLSearchParams();
      const o = document.getElementById('fl-orig').value.trim();
      const d = document.getElementById('fl-dest').value.trim();
      const dt = document.getElementById('fl-date').value;
      const cls = document.getElementById('fl-class').value;
      if (o) p.set('origin', o);
      if (d) p.set('destination', d);
      if (dt) p.set('date', dt);

      const flights = await api(KEY, 'api/flights?' + p.toString());
      const box = document.getElementById('flights-list');
      if (!flights.length) {
        box.innerHTML = '<div class="card muted">No flights found for this query.</div>';
        return;
      }

      box.innerHTML = flights.map((f) => {
        const fare = cls === 'First' ? f.first_fare : cls === 'Business' ? f.business_fare : f.economy_fare;
        return `
          <div class="card">
            <div class="actions-row" style="justify-content:space-between;">
              <span class="badge badge-primary">${esc(f.airline)} (${esc(f.flight_code)}) &bull; ${esc(f.gds_source)}</span>
              <span class="badge ${f.available_seats > 0 ? 'badge-success' : 'badge-danger'}">${f.available_seats}/${f.total_seats} Seats</span>
            </div>
            <h3 style="margin:0.5rem 0 0.25rem;">${esc(f.origin)} &rarr; ${esc(f.destination)}</h3>
            <div class="muted">${esc(f.flight_date)} &bull; ${esc(f.departure_time)} &rarr; ${esc(f.arrival_time)} (${esc(f.duration)})</div>
            <div class="actions-row" style="justify-content:space-between; margin-top:0.75rem;">
              <div><strong style="font-size:1.2rem; color:var(--primary);">Rs. ${fare}</strong> <span class="muted">(${esc(cls)})</span></div>
              <button class="btn btn-sm btn-primary select-flight-btn" data-id="${f.id}" ${f.available_seats < 1 ? 'disabled' : ''}>Book Ticket</button>
            </div>
          </div>
        `;
      }).join('');

      box.querySelectorAll('.select-flight-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const user = getUser(KEY);
          if (!user) {
            toast('Please login first to book a flight.', 'error');
            currentTab = 'auth';
            render();
            return;
          }
          const flight = flights.find((x) => x.id === Number(btn.dataset.id));
          pendingDraft = { flight, cabin_class: cls, step: 'details' };
          currentTab = 'book';
          render();
        });
      });
    }

    document.getElementById('fl-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      loadFlights().catch((err) => toast(err.message, 'error'));
    });

    await loadFlights();
  }

  function renderBookAndPayment(root) {
    if (!pendingDraft) { currentTab = 'search'; render(); return; }
    const user = getUser(KEY);
    const f = pendingDraft.flight;
    const fare = pendingDraft.cabin_class === 'First' ? f.first_fare : pendingDraft.cabin_class === 'Business' ? f.business_fare : f.economy_fare;

    if (pendingDraft.step === 'details') {
      const bookedSet = new Set(f.booked_seats);
      const seatLabels = [];
      for (let row = 1; row <= Math.ceil(f.total_seats / 4); row++) {
        for (const col of ['A', 'B', 'C', 'D']) {
          if (seatLabels.length < f.total_seats) seatLabels.push(`${row}${col}`);
        }
      }
      let chosenSeat = pendingDraft.seat_number || '';

      root.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Book Ticket Page — ${esc(f.airline)} ${esc(f.flight_code)}</h2>
            <span class="badge badge-primary">${esc(f.origin)} &rarr; ${esc(f.destination)}</span>
          </div>
          <p class="muted">${esc(f.flight_date)} &bull; ${esc(f.departure_time)} - ${esc(f.arrival_time)} &bull; Class: ${esc(pendingDraft.cabin_class)} (Rs. ${fare})</p>
          <div style="margin-bottom:1rem;">
            <label style="font-size:0.85rem; font-weight:600; display:block; margin-bottom:0.4rem;">Choose Seat:</label>
            <div class="seat-grid" id="fl-seat-grid">
              ${seatLabels.map((s) => `<button type="button" class="seat-btn ${bookedSet.has(s) ? 'booked' : ''} ${chosenSeat === s ? 'selected' : ''}" data-seat="${s}" ${bookedSet.has(s) ? 'disabled' : ''}>${s}</button>`).join('')}
            </div>
          </div>
          <form id="fl-passenger-form" class="form-grid">
            <div class="field"><label>Passenger Name</label><input name="passenger_name" value="${esc(user.name)}" required /></div>
            <div class="field"><label>Email</label><input type="email" name="passenger_email" value="${esc(user.email)}" required /></div>
            <div class="field"><label>Phone</label><input name="passenger_phone" value="${esc(user.phone || '9840998877')}" required /></div>
            <div class="field"><label>Passport / Govt ID</label><input name="passport_or_id" value="IND-P882104" required /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Proceed to Ticket Payment Page &rarr;</button></div>
          </form>
        </div>
      `;

      document.querySelectorAll('#fl-seat-grid .seat-btn:not(.booked)').forEach((sb) => {
        sb.addEventListener('click', () => {
          document.querySelectorAll('#fl-seat-grid .seat-btn').forEach((x) => x.classList.remove('selected'));
          sb.classList.add('selected');
          chosenSeat = sb.dataset.seat;
        });
      });

      document.getElementById('fl-passenger-form').addEventListener('submit', (e) => {
        e.preventDefault();
        if (!chosenSeat) { toast('Please select a seat.', 'error'); return; }
        const fd = Object.fromEntries(new FormData(e.target).entries());
        pendingDraft = { ...pendingDraft, ...fd, seat_number: chosenSeat, fare, step: 'payment' };
        render();
      });
    } else {
      root.innerHTML = `
        <div class="card" style="max-width:640px;">
          <div class="card-header"><h2 class="card-title">Ticket Payment Page</h2><span class="badge badge-success">Secure Gateway</span></div>
          <p><strong>Flight:</strong> ${esc(f.airline)} ${esc(f.flight_code)} (${esc(f.origin)} &rarr; ${esc(f.destination)})</p>
          <p><strong>Passenger:</strong> ${esc(pendingDraft.passenger_name)} &bull; <strong>Seat:</strong> ${esc(pendingDraft.seat_number)} (${esc(pendingDraft.cabin_class)})</p>
          <div style="font-size:1.3rem; font-weight:800; color:var(--primary); margin:0.65rem 0;">Total Fare: Rs. ${fare}</div>
          <form id="fl-pay-form" class="form-grid">
            <div class="field"><label>Payment Method</label><select name="payment_method"><option>Credit Card</option><option>Debit Card</option><option>UPI</option><option>NetBanking</option></select></div>
            <div class="field"><label>Card / UPI Number</label><input value="4242-XXXX-XXXX-4242" required /></div>
            <div class="field" style="grid-column:1/-1;" class="actions-row">
              <button type="button" class="btn" id="back-to-details">Back</button>
              <button type="submit" class="btn btn-success">Complete Payment &amp; Issue E-Ticket</button>
            </div>
          </form>
        </div>
      `;
      document.getElementById('back-to-details').addEventListener('click', () => {
        pendingDraft.step = 'details';
        render();
      });
      document.getElementById('fl-pay-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const pm = new FormData(e.target).get('payment_method');
        try {
          const bk = await api(KEY, 'api/bookings', {
            method: 'POST',
            body: JSON.stringify({
              flight_id: f.id,
              cabin_class: pendingDraft.cabin_class,
              seat_number: pendingDraft.seat_number,
              passenger_name: pendingDraft.passenger_name,
              passenger_email: pendingDraft.passenger_email,
              passenger_phone: pendingDraft.passenger_phone,
              passport_or_id: pendingDraft.passport_or_id,
              payment_method: pm,
            }),
          });
          pendingDraft = null;
          toast(`E-Ticket ${bk.booking_ref} confirmed! Confirmation email sent.`, 'success');
          currentTab = 'myticket';
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
  }

  async function renderMyTickets(root) {
    const [bookings, emails] = await Promise.all([api(KEY, 'api/bookings'), api(KEY, 'api/emails')]);
    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">My Ticket Page &amp; Travel Itineraries</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Booking Ref</th><th>Flight &amp; Route</th><th>Date &amp; Time</th><th>Class / Seat</th><th>Fare</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${bookings.length ? bookings.map((b) => `
                <tr>
                  <td><strong>${esc(b.booking_ref)}</strong></td>
                  <td>${esc(b.airline)} ${esc(b.flight_code)}<div class="muted">${esc(b.origin)} &rarr; ${esc(b.destination)}</div></td>
                  <td>${esc(b.flight_date)}<div class="muted">${esc(b.departure_time)} - ${esc(b.arrival_time)}</div></td>
                  <td>${esc(b.cabin_class)} / <strong>${esc(b.seat_number)}</strong></td>
                  <td>Rs. ${b.total_fare}<div class="muted">${esc(b.payment_txn_id)}</div></td>
                  <td><span class="badge ${b.status === 'Confirmed' ? 'badge-success' : 'badge-danger'}">${esc(b.status)}</span></td>
                  <td class="actions-row">
                    <button class="btn btn-sm btn-primary print-fl-btn" data-id="${b.id}">Print Ticket</button>
                    ${b.status === 'Confirmed' ? `<button class="btn btn-sm btn-danger cancel-fl-btn" data-ref="${esc(b.booking_ref)}">Cancel</button>` : ''}
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="7" class="muted">No flight tickets yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">E-Ticket Confirmation Emails</h3></div>
        ${emails.length ? emails.map((e) => `<div style="padding:0.5rem 0; border-bottom:1px solid var(--border);"><strong>${esc(e.subject)}</strong><div>${esc(e.body)}</div></div>`).join('') : '<p class="muted">No emails yet.</p>'}
      </div>
    `;

    root.querySelectorAll('.print-fl-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        printTicketTarget = bookings.find((x) => x.id === Number(btn.dataset.id));
        currentTab = 'print';
        render();
      });
    });

    root.querySelectorAll('.cancel-fl-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/bookings/cancel/${encodeURIComponent(btn.dataset.ref)}`, { method: 'POST' });
          toast('Flight ticket cancelled!', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function renderPrintTicket(root) {
    const b = printTicketTarget;
    if (!b) { currentTab = 'myticket'; render(); return; }
    root.innerHTML = `
      <div class="card">
        <div class="card-header no-print">
          <h2 class="card-title">Print Ticket Page — Boarding Pass &amp; E-Ticket</h2>
          <div class="actions-row">
            <button class="btn btn-primary" onclick="window.print()">Print E-Ticket</button>
            <button class="btn" id="back-myticket">Back to My Tickets</button>
          </div>
        </div>
        <div class="ticket-sheet">
          <div class="actions-row" style="justify-content:space-between;">
            <h2 style="margin:0;">${esc(b.airline)} — ELECTRONIC TICKET (${esc(b.flight_code)})</h2>
            <span class="badge ${b.status === 'Confirmed' ? 'badge-success' : 'badge-danger'}">${esc(b.status)}</span>
          </div>
          <hr style="border:none; border-top:1px solid var(--border); margin:0.75rem 0;" />
          <div class="grid grid-3">
            <div><div class="muted">Booking Reference</div><strong>${esc(b.booking_ref)}</strong></div>
            <div><div class="muted">Passenger</div><strong>${esc(b.passenger_name)} (${esc(b.passport_or_id)})</strong></div>
            <div><div class="muted">Seat &amp; Cabin</div><strong>${esc(b.seat_number)} &bull; ${esc(b.cabin_class)}</strong></div>
            <div><div class="muted">From &rarr; To</div><strong>${esc(b.origin)} &rarr; ${esc(b.destination)}</strong></div>
            <div><div class="muted">Departure</div><strong>${esc(b.flight_date)} at ${esc(b.departure_time)}</strong></div>
            <div><div class="muted">Arrival &amp; Duration</div><strong>${esc(b.arrival_time)} (${esc(b.duration)})</strong></div>
          </div>
          <p style="margin-top:0.85rem;"><strong>Payment:</strong> Rs. ${b.total_fare} via ${esc(b.payment_method)} (Transaction ID: ${esc(b.payment_txn_id)}) &bull; GDS: ${esc(b.gds_source)}</p>
        </div>
      </div>
    `;
    document.getElementById('back-myticket').addEventListener('click', () => {
      currentTab = 'myticket';
      render();
    });
  }

  function renderBookingStatus(root) {
    root.innerHTML = `
      <div class="card" style="max-width:680px;">
        <div class="card-header"><h2 class="card-title">View Booking Status Page</h2></div>
        <form id="fl-status-form" class="form-grid">
          <div class="field"><label>Booking Reference (try FLT80241)</label><input id="status-ref" required placeholder="FLT80241" /></div>
          <div class="field" style="justify-content:flex-end;"><button type="submit" class="btn btn-primary">Check Status</button></div>
        </form>
        <div id="status-out" style="margin-top:1rem;"></div>
      </div>
    `;
    document.getElementById('fl-status-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ref = document.getElementById('status-ref').value.trim();
      const out = document.getElementById('status-out');
      try {
        const b = await api(KEY, `api/bookings/status/${encodeURIComponent(ref)}`);
        out.innerHTML = `
          <div class="ticket-sheet">
            <strong>Ref: ${esc(b.booking_ref)}</strong> &bull; <span class="badge ${b.status === 'Confirmed' ? 'badge-success' : 'badge-danger'}">${esc(b.status)}</span>
            <div>${esc(b.airline)} ${esc(b.flight_code)}: ${esc(b.origin)} &rarr; ${esc(b.destination)}</div>
            <div class="muted">${esc(b.flight_date)} (${esc(b.departure_time)} - ${esc(b.arrival_time)}) &bull; Passenger: ${esc(b.passenger_name)} &bull; Seat ${esc(b.seat_number)} (${esc(b.cabin_class)})</div>
          </div>
        `;
      } catch (err) { out.innerHTML = `<span class="badge badge-danger">${esc(err.message)}</span>`; }
    });
  }

  function renderCancelPage(root) {
    root.innerHTML = `
      <div class="card" style="max-width:560px;">
        <div class="card-header"><h2 class="card-title">Cancel Ticket Page</h2></div>
        <form id="fl-cancel-form" class="form-grid">
          <div class="field" style="grid-column:1/-1;"><label>Booking Reference</label><input name="ref" placeholder="FLT80241" required /></div>
          <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-danger">Cancel Flight Ticket</button></div>
        </form>
      </div>
    `;
    document.getElementById('fl-cancel-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!getUser(KEY)) { toast('Please login first to cancel a ticket.', 'error'); currentTab = 'auth'; render(); return; }
      const ref = new FormData(e.target).get('ref').trim();
      try {
        await api(KEY, `api/bookings/cancel/${encodeURIComponent(ref)}`, { method: 'POST' });
        toast(`Ticket ${ref} cancelled!`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function renderFeedback(root) {
    const items = await api(KEY, 'api/feedback');
    const user = getUser(KEY);
    root.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Customer Feedback Page</h2></div>
          <form id="fb-form" class="form-grid">
            <div class="field"><label>Your Name</label><input name="name" value="${esc(user ? user.name : '')}" required /></div>
            <div class="field"><label>Airline</label><select name="airline"><option>Air India</option><option>IndiGo</option><option>Vistara</option><option>Emirates</option></select></div>
            <div class="field"><label>Rating (1-5)</label><select name="rating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
            <div class="field" style="grid-column:1/-1;"><label>Comments</label><textarea name="comments" rows="3" required></textarea></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Submit Feedback</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Recent Passenger Feedback</h3></div>
          ${items.map((f) => `
            <div style="padding:0.55rem 0; border-bottom:1px solid var(--border);">
              <strong>${esc(f.name)}</strong> on <strong>${esc(f.airline)}</strong> &bull; <span class="badge badge-warning">${f.rating}/5</span>
              <div>${esc(f.comments)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    document.getElementById('fb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/feedback', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Thank you for your feedback!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function renderAdmin(root) {
    const [flights, reports, users] = await Promise.all([
      api(KEY, 'api/flights'),
      api(KEY, 'api/admin/reports'),
      api(KEY, 'api/users'),
    ]);

    root.innerHTML = `
      <div class="grid grid-4" style="margin-bottom:1rem;">
        <div class="stat-card"><div class="stat-label">Total Bookings</div><div class="stat-value">${reports.summary.total_bookings}</div></div>
        <div class="stat-card"><div class="stat-label">Confirmed</div><div class="stat-value">${reports.summary.confirmed || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Cancelled</div><div class="stat-value">${reports.summary.cancelled || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Total Revenue</div><div class="stat-value">Rs. ${reports.summary.revenue}</div></div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Manage Flight Schedules &amp; Seat Inventory</h2></div>
        <form id="add-fl-form" class="form-grid" style="margin-bottom:1rem;">
          <div class="field"><label>Flight Code</label><input name="flight_code" placeholder="SG-401" required /></div>
          <div class="field"><label>Airline</label><input name="airline" placeholder="SpiceJet" required /></div>
          <div class="field"><label>GDS Source</label><select name="gds_source"><option>Amadeus GDS</option><option>Sabre GDS</option><option>Galileo GDS</option></select></div>
          <div class="field"><label>Origin</label><input name="origin" required /></div>
          <div class="field"><label>Destination</label><input name="destination" required /></div>
          <div class="field"><label>Date</label><input type="date" name="flight_date" value="${new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)}" required /></div>
          <div class="field"><label>Departure</label><input type="time" name="departure_time" value="14:00" /></div>
          <div class="field"><label>Arrival</label><input type="time" name="arrival_time" value="16:40" /></div>
          <div class="field"><label>Economy Fare</label><input type="number" name="economy_fare" value="4800" /></div>
          <div class="field"><label>Total Seats</label><input type="number" name="total_seats" value="24" /></div>
          <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Add Flight Schedule</button></div>
        </form>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Flight</th><th>GDS</th><th>Route</th><th>Date / Time</th><th>Economy Fare</th><th>Avail / Total</th></tr></thead>
            <tbody>
              ${flights.map((f) => `<tr><td>${esc(f.airline)} ${esc(f.flight_code)}</td><td>${esc(f.gds_source)}</td><td>${esc(f.origin)} &rarr; ${esc(f.destination)}</td><td>${esc(f.flight_date)} ${esc(f.departure_time)}</td><td>Rs. ${f.economy_fare}</td><td>${f.available_seats} / ${f.total_seats}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Admin Report Page (Airline Revenue &amp; Load Factor)</h2>
          <div class="actions-row">
            <button class="btn btn-sm btn-primary" id="export-fl-csv">Download CSV</button>
            <button class="btn btn-sm" onclick="window.print()">Print Report</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Flight</th><th>Airline</th><th>GDS</th><th>Route</th><th>Booked Seats</th><th>Revenue</th></tr></thead>
            <tbody>
              ${reports.byFlight.map((r) => `<tr><td>${esc(r.flight_code)}</td><td>${esc(r.airline)}</td><td>${esc(r.gds_source)}</td><td>${esc(r.origin)} &rarr; ${esc(r.destination)}</td><td>${r.active_seats || 0} / ${r.total_seats}</td><td>Rs. ${r.revenue}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Registered Accounts (${users.length})</h3></div>
        <div class="table-wrap">
          <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Phone</th></tr></thead>
            <tbody>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="badge">${esc(u.role)}</span></td><td>${esc(u.phone)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('add-fl-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/flights', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Flight added to GDS inventory!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('export-fl-csv').addEventListener('click', () => {
      const lines = ['Flight,Airline,GDS,Origin,Destination,BookedSeats,Revenue'];
      for (const r of reports.byFlight) {
        lines.push([r.flight_code, r.airline, r.gds_source, r.origin, r.destination, r.active_seats || 0, r.revenue].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','));
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'flight_admin_report.csv';
      a.click();
    });
  }

  function renderAuth(root) {
    root.innerHTML = `
      <div class="grid grid-3">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Passenger / Admin Login Page</h2></div>
          <form id="fl-login" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" id="fl-email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" id="fl-pw" required /></div>
            <div class="field" style="grid-column:1/-1;"><label><input type="checkbox" name="require_admin" style="width:auto;" /> Administrator User Login Only</label></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Login</button></div>
          </form>
          <div class="actions-row" style="margin-top:0.75rem;">
            <button class="btn btn-sm" id="fl-demo-user">Demo Passenger (ananya@example.com)</button>
            <button class="btn btn-sm" id="fl-demo-admin">Demo Admin (admin@skyway.aero)</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Register Passenger</h2></div>
          <form id="fl-reg" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Full Name</label><input name="name" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" required /></div>
            <div class="field"><label>Phone</label><input name="phone" /></div>
            <div class="field"><label>Security Hint</label><input name="security_hint" placeholder="e.g. chennai" required /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Register</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Forgot Password Page</h2></div>
          <form id="fl-forgot" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Security Hint (e.g. bengaluru)</label><input name="security_hint" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>New Password</label><input type="password" name="new_password" required /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-warning">Reset Password</button></div>
          </form>
        </div>
      </div>
    `;
    document.getElementById('fl-demo-user').addEventListener('click', () => {
      document.getElementById('fl-email').value = 'ananya@example.com';
      document.getElementById('fl-pw').value = 'User@123';
    });
    document.getElementById('fl-demo-admin').addEventListener('click', () => {
      document.getElementById('fl-email').value = 'admin@skyway.aero';
      document.getElementById('fl-pw').value = 'Admin@123';
    });
    document.getElementById('fl-login').addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = new FormData(e.target);
      const payload = {
        email: raw.get('email'),
        password: raw.get('password'),
        require_admin: raw.get('require_admin') === 'on',
      };
      try {
        const res = await api(KEY, 'api/auth/login', { method: 'POST', body: JSON.stringify(payload) });
        setSession(KEY, res.token, res.user);
        currentTab = res.user.role === 'admin' ? 'admin' : 'search';
        toast(`Welcome, ${res.user.name}`, 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('fl-reg').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = 'search';
        toast('Account registered!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('fl-forgot').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/forgot-password', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        e.target.reset();
        toast(res.message, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function render() {
    renderHeader();
    const root = document.getElementById('view-root');
    try {
      if (currentTab === 'search') await renderSearch(root);
      else if (currentTab === 'book') renderBookAndPayment(root);
      else if (currentTab === 'myticket') await renderMyTickets(root);
      else if (currentTab === 'print') renderPrintTicket(root);
      else if (currentTab === 'status') renderBookingStatus(root);
      else if (currentTab === 'cancel') renderCancelPage(root);
      else if (currentTab === 'feedback') await renderFeedback(root);
      else if (currentTab === 'admin') await renderAdmin(root);
      else if (currentTab === 'auth') renderAuth(root);
    } catch (err) {
      root.innerHTML = `<div class="card">Error: ${esc(err.message)}</div>`;
    }
  }

  render();
})();
