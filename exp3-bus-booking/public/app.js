(function () {
  const KEY = 'exp3_bus';
  const { api, esc, toast, openModal, closeModal, getUser, setSession } = window.LabUI;
  let currentTab = 'search';

  function getTabs(user) {
    const tabs = [{ id: 'search', label: 'Search Buses' }];
    if (user && user.role === 'user') {
      tabs.push({ id: 'bookings', label: 'My Tickets & Emails' });
      tabs.push({ id: 'account', label: 'Change Password' });
    }
    if (user && user.role === 'admin') {
      tabs.push({ id: 'admin', label: 'Admin & Reports' });
      tabs.push({ id: 'account', label: 'Change Password' });
    }
    if (!user) tabs.push({ id: 'auth', label: 'Login / Register / Forgot' });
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
        currentTab = 'search';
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

  async function renderSearch(root) {
    const [categories, news] = await Promise.all([api(KEY, 'api/categories'), api(KEY, 'api/news')]);
    root.innerHTML = `
      ${news.length ? `
        <div class="card" style="background:#faf5ff; border-color:#ddd6fe;">
          <strong>Latest Bus Service News:</strong>
          ${news.map((n) => `<div style="margin-top:0.25rem;"><span class="badge badge-primary">${esc(n.title)}</span> ${esc(n.body)}</div>`).join('')}
        </div>
      ` : ''}

      <div class="card">
        <div class="card-header"><h2 class="card-title">Search Buses by Route, Date &amp; Time</h2></div>
        <form id="bus-search-form" class="form-grid">
          <div class="field"><label>From (Origin)</label><input name="origin" id="b-orig" placeholder="Chennai, Bengaluru..." /></div>
          <div class="field"><label>To (Destination)</label><input name="destination" id="b-dest" placeholder="Bengaluru, Madurai..." /></div>
          <div class="field"><label>Date</label><input type="date" name="date" id="b-date" /></div>
          <div class="field"><label>Depart After</label><input type="time" name="time" id="b-time" /></div>
          <div class="field"><label>Bus Category</label>
            <select name="category_id" id="b-cat">
              <option value="">All Categories</option>
              ${categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="justify-content:flex-end;"><button class="btn btn-primary" type="submit">Search Buses</button></div>
        </form>
      </div>
      <div id="bus-results" class="grid grid-2"></div>
    `;

    async function loadBuses() {
      const p = new URLSearchParams();
      const orig = document.getElementById('b-orig').value.trim();
      const dest = document.getElementById('b-dest').value.trim();
      const date = document.getElementById('b-date').value;
      const time = document.getElementById('b-time').value;
      const cat = document.getElementById('b-cat').value;
      if (orig) p.set('origin', orig);
      if (dest) p.set('destination', dest);
      if (date) p.set('date', date);
      if (time) p.set('time', time);
      if (cat) p.set('category_id', cat);

      const buses = await api(KEY, 'api/buses?' + p.toString());
      const box = document.getElementById('bus-results');
      if (!buses.length) {
        box.innerHTML = '<div class="card muted">No buses found matching your search.</div>';
        return;
      }

      box.innerHTML = buses.map((b) => `
        <div class="card">
          <div class="actions-row" style="justify-content:space-between;">
            <span class="badge badge-primary">${esc(b.category_name)}</span>
            <span class="badge ${b.available_seats > 0 ? 'badge-success' : 'badge-danger'}">${b.available_seats} / ${b.total_seats} Seats Open</span>
          </div>
          <h3 style="margin:0.45rem 0 0.2rem;">${esc(b.bus_name)} <span class="muted">(${esc(b.bus_number)})</span></h3>
          <div style="font-weight:700;">${esc(b.origin)} &rarr; ${esc(b.destination)}</div>
          <div class="muted">${esc(b.travel_date)} &bull; ${esc(b.departure_time)} &rarr; ${esc(b.arrival_time)}</div>
          ${b.tour_location ? `<div class="muted" style="font-size:0.82rem;">Via / Tour: ${esc(b.tour_location)}</div>` : ''}
          <p class="muted" style="margin:0.45rem 0;">${esc(b.description)}</p>
          <div class="actions-row" style="justify-content:space-between;">
            <strong style="font-size:1.15rem; color:var(--primary);">Rs. ${b.fare} / seat</strong>
            <div class="actions-row">
              <button class="btn btn-sm comments-btn" data-id="${b.id}">Comments (${b.comments.length})</button>
              <button class="btn btn-sm btn-primary select-seats-btn" data-id="${b.id}" ${b.available_seats < 1 ? 'disabled' : ''}>Select Seats</button>
            </div>
          </div>
        </div>
      `).join('');

      box.querySelectorAll('.comments-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const b = buses.find((x) => x.id === Number(btn.dataset.id));
          openModal(`Passenger Comments — ${b.bus_name}`, `
            ${b.comments.length ? b.comments.map((c) => `
              <div style="padding:0.55rem 0; border-bottom:1px solid var(--border);">
                <strong>${esc(c.user_name)}</strong> <span class="badge badge-warning">${c.rating}/5</span>
                <div>${esc(c.comment)}</div>
              </div>
            `).join('') : '<p class="muted">No comments yet.</p>'}
            <form id="bus-comment-form" class="form-grid" style="margin-top:0.85rem;">
              <div class="field"><label>Rating</label><select name="rating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
              <div class="field" style="grid-column:1/-1;"><label>Post Comment</label><textarea name="comment" rows="2" required></textarea></div>
              <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary btn-sm">Post Comment</button></div>
            </form>
          `);
          document.getElementById('bus-comment-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!getUser(KEY)) { toast('Please login to post a comment.', 'error'); return; }
            try {
              await api(KEY, `api/buses/${b.id}/comments`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
              closeModal();
              toast('Comment posted!', 'success');
              loadBuses();
            } catch (err) { toast(err.message, 'error'); }
          });
        });
      });

      box.querySelectorAll('.select-seats-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const user = getUser(KEY);
          if (!user) {
            toast('Please login to book bus tickets.', 'error');
            currentTab = 'auth';
            render();
            return;
          }
          const b = buses.find((x) => x.id === Number(btn.dataset.id));
          const bookedSet = new Set(b.booked_seats);
          const selected = new Set();

          const seatButtons = Array.from({ length: b.total_seats }, (_, idx) => {
            const label = 'S' + (idx + 1);
            const isBooked = bookedSet.has(label);
            return `<button type="button" class="seat-btn ${isBooked ? 'booked' : ''}" data-seat="${label}" ${isBooked ? 'disabled' : ''}>${label}</button>`;
          }).join('');

          openModal(`Book Ticket — ${b.bus_name}`, `
            <p class="muted">${esc(b.origin)} &rarr; ${esc(b.destination)} on ${esc(b.travel_date)} (${esc(b.departure_time)}) &bull; Rs. ${b.fare}/seat</p>
            <div style="margin-bottom:0.85rem;">
              <label style="font-size:0.85rem; font-weight:600; display:block; margin-bottom:0.4rem;">Select Seats:</label>
              <div class="seat-grid" id="modal-seat-grid">${seatButtons}</div>
              <div class="muted" id="selected-seat-summary" style="margin-top:0.5rem;">No seats selected</div>
            </div>
            <form id="bus-book-form" class="form-grid">
              <div class="field"><label>Passenger Name</label><input name="passenger_name" value="${esc(user.name)}" required /></div>
              <div class="field"><label>Age</label><input type="number" min="1" max="120" name="passenger_age" value="24" required /></div>
              <div class="field"><label>Phone</label><input name="passenger_phone" value="${esc(user.phone || '9845012345')}" required /></div>
              <div class="field"><label>Email</label><input type="email" name="passenger_email" value="${esc(user.email)}" required /></div>
              <div class="field"><label>Payment Gateway</label><select name="payment_method"><option>UPI</option><option>Credit/Debit Card</option><option>NetBanking</option></select></div>
              <div class="field"><label>Payment Account / Card Ref</label><input placeholder="user@upi / 4242" required /></div>
              <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Pay &amp; Confirm Seats</button></div>
            </form>
          `);

          document.querySelectorAll('#modal-seat-grid .seat-btn:not(.booked)').forEach((sb) => {
            sb.addEventListener('click', () => {
              const s = sb.dataset.seat;
              if (selected.has(s)) { selected.delete(s); sb.classList.remove('selected'); }
              else { selected.add(s); sb.classList.add('selected'); }
              const arr = Array.from(selected);
              document.getElementById('selected-seat-summary').textContent = arr.length
                ? `Selected: ${arr.join(', ')} | Total Fare: Rs. ${arr.length * b.fare}`
                : 'No seats selected';
            });
          });

          document.getElementById('bus-book-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const seats = Array.from(selected);
            if (!seats.length) { toast('Please select at least 1 seat.', 'error'); return; }
            try {
              const fd = Object.fromEntries(new FormData(e.target).entries());
              const res = await api(KEY, 'api/bookings', { method: 'POST', body: JSON.stringify({ ...fd, bus_id: b.id, seats }) });
              closeModal();
              toast(`Ticket ${res.ticket_ref} confirmed! Confirmation email sent.`, 'success');
              currentTab = user.role === 'admin' ? 'admin' : 'bookings';
              render();
            } catch (err) { toast(err.message, 'error'); }
          });
        });
      });
    }

    document.getElementById('bus-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      loadBuses().catch((err) => toast(err.message, 'error'));
    });

    await loadBuses();
  }

  async function renderBookings(root) {
    const [bookings, emails] = await Promise.all([api(KEY, 'api/bookings'), api(KEY, 'api/emails')]);
    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">My Bus Tickets</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ticket Ref</th><th>Bus &amp; Route</th><th>Date &amp; Time</th><th>Seats</th><th>Fare &amp; Payment</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${bookings.length ? bookings.map((b) => `
                <tr>
                  <td><strong>${esc(b.ticket_ref)}</strong></td>
                  <td>${esc(b.bus_name)} (${esc(b.category_name)})<div class="muted">${esc(b.origin)} &rarr; ${esc(b.destination)}</div></td>
                  <td>${esc(b.travel_date)}<div class="muted">${esc(b.departure_time)} - ${esc(b.arrival_time)}</div></td>
                  <td><span class="badge badge-primary">${esc(b.seats.join(', '))}</span></td>
                  <td>Rs. ${b.total_fare}<div class="muted">${esc(b.payment_method)} (${esc(b.payment_txn_id)})</div></td>
                  <td><span class="badge ${b.status === 'confirmed' ? 'badge-success' : 'badge-danger'}">${esc(b.status.toUpperCase())}</span></td>
                  <td>${b.status === 'confirmed' ? `<button class="btn btn-sm btn-danger cancel-bus-btn" data-id="${b.id}">Cancel Ticket</button>` : 'Cancelled'}</td>
                </tr>
              `).join('') : '<tr><td colspan="7" class="muted">No bus bookings found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Booking Confirmation Emails</h3></div>
        ${emails.length ? emails.map((em) => `
          <div style="padding:0.55rem 0; border-bottom:1px solid var(--border);">
            <strong>${esc(em.subject)}</strong> <span class="muted">${esc(em.sent_at)}</span>
            <div>${esc(em.body)}</div>
          </div>
        `).join('') : '<p class="muted">No email confirmations yet.</p>'}
      </div>
    `;

    root.querySelectorAll('.cancel-bus-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/bookings/${btn.dataset.id}/cancel`, { method: 'POST' });
          toast('Ticket cancelled and seats released.', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function renderAccount(root) {
    root.innerHTML = `
      <div class="card" style="max-width:520px;">
        <div class="card-header"><h2 class="card-title">Change Password</h2></div>
        <form id="cp-form" class="form-grid">
          <div class="field" style="grid-column:1/-1;"><label>Current Password</label><input type="password" name="current_password" required /></div>
          <div class="field" style="grid-column:1/-1;"><label>New Password</label><input type="password" name="new_password" required /></div>
          <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Update Password</button></div>
        </form>
      </div>
    `;
    document.getElementById('cp-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/auth/change-password', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        e.target.reset();
        toast('Password updated!', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function renderAdmin(root) {
    const [categories, buses, users, news, reports] = await Promise.all([
      api(KEY, 'api/categories'),
      api(KEY, 'api/buses'),
      api(KEY, 'api/users'),
      api(KEY, 'api/news'),
      api(KEY, 'api/reports'),
    ]);

    root.innerHTML = `
      <div class="grid grid-4" style="margin-bottom:1rem;">
        <div class="stat-card"><div class="stat-label">Total Bookings</div><div class="stat-value">${reports.summary.total_bookings}</div></div>
        <div class="stat-card"><div class="stat-label">Confirmed</div><div class="stat-value">${reports.summary.confirmed_bookings || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Cancelled</div><div class="stat-value">${reports.summary.cancelled_bookings || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Net Revenue</div><div class="stat-value">Rs. ${reports.summary.total_revenue}</div></div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Add Bus Category</h3></div>
          <form id="add-cat-form" class="form-grid">
            <div class="field"><label>Category Name</label><input name="name" placeholder="e.g. AC Sleeper Volvo" required /></div>
            <div class="field"><label>Description</label><input name="description" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Add Category</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Manage News &amp; Announcements</h3></div>
          <form id="add-news-form" class="form-grid">
            <div class="field"><label>Title</label><input name="title" required /></div>
            <div class="field"><label>Details</label><input name="body" required /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Publish News</button></div>
          </form>
          <div style="margin-top:0.65rem;">
            ${news.map((n) => `<div class="actions-row" style="justify-content:space-between; margin-top:0.35rem;"><span><strong>${esc(n.title)}:</strong> ${esc(n.body)}</span><button class="btn btn-sm btn-danger del-news" data-id="${n.id}">Delete</button></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Add / Update Bus Information</h3></div>
        <form id="add-bus-form" class="form-grid" style="margin-bottom:1rem;">
          <div class="field"><label>Bus Number</label><input name="bus_number" placeholder="TN-09-AB-1234" required /></div>
          <div class="field"><label>Bus Name</label><input name="bus_name" required /></div>
          <div class="field"><label>Category</label><select name="category_id">${categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Origin</label><input name="origin" required /></div>
          <div class="field"><label>Destination</label><input name="destination" required /></div>
          <div class="field"><label>Tour Location / Via</label><input name="tour_location" /></div>
          <div class="field"><label>Date</label><input type="date" name="travel_date" value="${new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)}" required /></div>
          <div class="field"><label>Departure</label><input type="time" name="departure_time" value="21:00" required /></div>
          <div class="field"><label>Arrival</label><input type="time" name="arrival_time" value="05:30" required /></div>
          <div class="field"><label>Fare (Rs.)</label><input type="number" name="fare" value="850" required /></div>
          <div class="field"><label>Available / Total Seats</label><input type="number" name="total_seats" value="24" required /></div>
          <div class="field"><label>Description</label><input name="description" /></div>
          <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Add Bus</button></div>
        </form>

        <div class="table-wrap">
          <table>
            <thead><tr><th>Bus</th><th>Category</th><th>Route</th><th>Date / Time</th><th>Fare</th><th>Seats</th><th>Actions</th></tr></thead>
            <tbody>
              ${buses.map((b) => `
                <tr>
                  <td><strong>${esc(b.bus_name)}</strong><div class="muted">${esc(b.bus_number)}</div></td>
                  <td>${esc(b.category_name)}</td>
                  <td>${esc(b.origin)} &rarr; ${esc(b.destination)}</td>
                  <td>${esc(b.travel_date)} ${esc(b.departure_time)}</td>
                  <td>Rs. ${b.fare}</td>
                  <td>${b.available_seats}/${b.total_seats}</td>
                  <td><button class="btn btn-sm edit-bus-btn" data-id="${b.id}">Update</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Report Generation (Revenue &amp; Occupancy)</h3>
          <div class="actions-row">
            <button class="btn btn-sm btn-primary" id="export-bus-csv">Download CSV Report</button>
            <button class="btn btn-sm" onclick="window.print()">Print Report</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Bus No</th><th>Bus Name</th><th>Category</th><th>Route</th><th>Bookings</th><th>Revenue</th></tr></thead>
            <tbody>
              ${reports.byBus.map((r) => `
                <tr><td>${esc(r.bus_number)}</td><td>${esc(r.bus_name)}</td><td>${esc(r.category_name)}</td><td>${esc(r.origin)} &rarr; ${esc(r.destination)}</td><td>${r.bookings_count}</td><td>Rs. ${r.revenue}</td></tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Registered Users (${users.length})</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Phone</th></tr></thead>
            <tbody>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="badge">${esc(u.role)}</span></td><td>${esc(u.phone)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('add-cat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/categories', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Bus category added!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('add-news-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/news', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('News published!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelectorAll('.del-news').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(KEY, `api/news/${btn.dataset.id}`, { method: 'DELETE' });
        render();
      });
    });

    document.getElementById('add-bus-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/buses', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Bus added!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelectorAll('.edit-bus-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = buses.find((x) => x.id === Number(btn.dataset.id));
        openModal(`Update Bus ${b.bus_number}`, `
          <form id="edit-bus-modal" class="form-grid">
            <div class="field"><label>Bus Name</label><input name="bus_name" value="${esc(b.bus_name)}" required /></div>
            <div class="field"><label>Origin</label><input name="origin" value="${esc(b.origin)}" required /></div>
            <div class="field"><label>Destination</label><input name="destination" value="${esc(b.destination)}" required /></div>
            <div class="field"><label>Fare (Rs.)</label><input type="number" name="fare" value="${b.fare}" required /></div>
            <div class="field"><label>Total Seats</label><input type="number" name="total_seats" value="${b.total_seats}" required /></div>
            <div class="field"><label>Tour Location</label><input name="tour_location" value="${esc(b.tour_location)}" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Save Bus Info</button></div>
          </form>
        `);
        document.getElementById('edit-bus-modal').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api(KEY, `api/buses/${b.id}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            closeModal();
            toast('Bus info updated!', 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });

    document.getElementById('export-bus-csv').addEventListener('click', () => {
      const lines = ['Bus No,Bus Name,Category,Origin,Destination,Bookings,Revenue'];
      for (const r of reports.byBus) {
        lines.push([r.bus_number, r.bus_name, r.category_name, r.origin, r.destination, r.bookings_count, r.revenue].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','));
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'bus_report.csv';
      a.click();
    });
  }

  function renderAuth(root) {
    root.innerHTML = `
      <div class="grid grid-3">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Login</h2></div>
          <form id="b-login" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" id="bl-email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" id="bl-pw" required /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Login</button></div>
          </form>
          <div class="actions-row" style="margin-top:0.75rem;">
            <button class="btn btn-sm" id="b-demo-user">Demo User (divya@example.com)</button>
            <button class="btn btn-sm" id="b-demo-admin">Demo Admin (admin@expressbus.in)</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Register</h2></div>
          <form id="b-reg" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Name</label><input name="name" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" required /></div>
            <div class="field"><label>Phone</label><input name="phone" /></div>
            <div class="field"><label>Security Hint (Favorite City)</label><input name="security_hint" placeholder="e.g. chennai" required /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-success" type="submit">Register</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Forgot Password</h2></div>
          <form id="b-forgot" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Registered Email</label><input type="email" name="email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Security Hint (e.g. madurai)</label><input name="security_hint" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>New Password</label><input type="password" name="new_password" required /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-warning" type="submit">Reset Password</button></div>
          </form>
        </div>
      </div>
    `;
    document.getElementById('b-demo-user').addEventListener('click', () => {
      document.getElementById('bl-email').value = 'divya@example.com';
      document.getElementById('bl-pw').value = 'User@123';
    });
    document.getElementById('b-demo-admin').addEventListener('click', () => {
      document.getElementById('bl-email').value = 'admin@expressbus.in';
      document.getElementById('bl-pw').value = 'Admin@123';
    });
    document.getElementById('b-login').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = res.user.role === 'admin' ? 'admin' : 'search';
        toast(`Welcome, ${res.user.name}`, 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('b-reg').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = 'search';
        toast('Registered successfully!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('b-forgot').addEventListener('submit', async (e) => {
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
      else if (currentTab === 'bookings') await renderBookings(root);
      else if (currentTab === 'account') renderAccount(root);
      else if (currentTab === 'admin') await renderAdmin(root);
      else if (currentTab === 'auth') renderAuth(root);
    } catch (err) {
      root.innerHTML = `<div class="card">Error: ${esc(err.message)}</div>`;
    }
  }

  render();
})();
