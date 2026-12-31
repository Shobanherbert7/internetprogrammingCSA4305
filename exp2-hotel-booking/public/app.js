(function () {
  const KEY = 'exp2_hotel';
  const { api, esc, toast, openModal, closeModal, getUser, setSession } = window.LabUI;
  let currentTab = 'search';
  let lastSearch = {
    check_in: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    check_out: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    guests: 2,
    q: '',
  };

  function getTabs(user) {
    const tabs = [
      { id: 'search', label: 'Search & Book Rooms' },
      { id: 'guide', label: 'Hotel Info & Policies' },
    ];
    if (user && user.role === 'user') {
      tabs.push({ id: 'bookings', label: 'My Bookings & Emails' });
      tabs.push({ id: 'profile', label: 'My Profile' });
    }
    if (user && user.role === 'admin') {
      tabs.push({ id: 'admin', label: 'Hotel Admin' });
    }
    if (!user) tabs.push({ id: 'auth', label: 'Login / Register' });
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
    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">Check Room Availability</h2></div>
        <form id="hotel-search-form" class="form-grid">
          <div class="field"><label>Destination / Room Keyword</label><input name="q" value="${esc(lastSearch.q)}" placeholder="Chennai, Suite, Wi-Fi..." /></div>
          <div class="field"><label>Check-In Date</label><input type="date" name="check_in" value="${esc(lastSearch.check_in)}" required /></div>
          <div class="field"><label>Check-Out Date</label><input type="date" name="check_out" value="${esc(lastSearch.check_out)}" required /></div>
          <div class="field"><label>Guests</label><input type="number" min="1" max="6" name="guests" value="${lastSearch.guests}" required /></div>
          <div class="field" style="justify-content:flex-end;"><button type="submit" class="btn btn-primary">Check Availability</button></div>
        </form>
      </div>
      <div id="rooms-list" class="grid grid-2"></div>
    `;

    async function loadRooms() {
      const p = new URLSearchParams(lastSearch);
      const data = await api(KEY, 'api/rooms?' + p.toString());
      const list = document.getElementById('rooms-list');
      if (!data.rooms.length) {
        list.innerHTML = '<div class="card muted">No rooms matched your guest count or search.</div>';
        return;
      }
      list.innerHTML = data.rooms.map((r) => `
        <div class="card">
          <div class="actions-row" style="justify-content:space-between;">
            <span class="badge badge-primary">${esc(r.destination)}</span>
            <span class="badge ${r.available_rooms > 0 ? 'badge-success' : 'badge-danger'}">${r.available_rooms} / ${r.total_quantity} Available</span>
          </div>
          <h3 style="margin:0.5rem 0 0.25rem;">${esc(r.name)}</h3>
          <div style="font-size:1.25rem; font-weight:800; color:var(--primary);">Rs. ${r.price_per_night} <span class="muted" style="font-size:0.85rem; font-weight:500;">/ night &bull; Max ${r.max_guests} guests</span></div>
          <p class="muted">${esc(r.description)}</p>
          <p style="font-size:0.85rem;"><strong>Amenities:</strong> ${esc(r.amenities)}</p>
          <div class="actions-row" style="justify-content:space-between; margin-top:0.65rem;">
            <span class="badge badge-warning">Rating: ${r.avg_rating || 'New'} (${r.review_count})</span>
            <div class="actions-row">
              <button class="btn btn-sm reviews-btn" data-id="${r.id}">Reviews</button>
              <button class="btn btn-sm btn-primary book-room-btn" data-id="${r.id}" ${r.available_rooms < 1 ? 'disabled' : ''}>Book Room</button>
            </div>
          </div>
        </div>
      `).join('');

      list.querySelectorAll('.reviews-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = data.rooms.find((x) => x.id === Number(btn.dataset.id));
          openModal(`Guest Reviews — ${r.name}`, `
            ${r.reviews.length ? r.reviews.map((rv) => `
              <div style="padding:0.65rem 0; border-bottom:1px solid var(--border);">
                <strong>${esc(rv.user_name)}</strong> &bull; <span class="badge badge-warning">${rv.rating}/5</span>
                <div>${esc(rv.comment)}</div>
              </div>
            `).join('') : '<p class="muted">No reviews yet.</p>'}
            <form id="add-review-form" class="form-grid" style="margin-top:0.85rem;">
              <div class="field"><label>Rating (1-5)</label><select name="rating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
              <div class="field" style="grid-column:1/-1;"><label>Write a Review</label><textarea name="comment" rows="2" required></textarea></div>
              <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary btn-sm">Submit Review</button></div>
            </form>
          `);
          document.getElementById('add-review-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!getUser(KEY)) { toast('Please login first to leave a review.', 'error'); return; }
            try {
              const fd = Object.fromEntries(new FormData(e.target).entries());
              await api(KEY, 'api/reviews', { method: 'POST', body: JSON.stringify({ ...fd, room_type_id: r.id }) });
              closeModal();
              toast('Review submitted!', 'success');
              loadRooms();
            } catch (err) { toast(err.message, 'error'); }
          });
        });
      });

      list.querySelectorAll('.book-room-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const user = getUser(KEY);
          if (!user) {
            toast('Please login or register to book a room.', 'error');
            currentTab = 'auth';
            render();
            return;
          }
          const r = data.rooms.find((x) => x.id === Number(btn.dataset.id));
          const nights = Math.max(1, Math.round((new Date(lastSearch.check_out) - new Date(lastSearch.check_in)) / 86400000));
          openModal(`Book ${r.name}`, `
            <p class="muted">${esc(lastSearch.check_in)} to ${esc(lastSearch.check_out)} (${nights} night(s)) &bull; Rs. ${r.price_per_night}/night</p>
            <form id="hotel-book-form" class="form-grid">
              <div class="field"><label>Guest Name</label><input name="guest_name" value="${esc(user.name)}" required /></div>
              <div class="field"><label>Guest Email</label><input type="email" name="guest_email" value="${esc(user.email)}" required /></div>
              <div class="field"><label>Phone</label><input name="guest_phone" value="${esc(user.phone || '9876543210')}" required /></div>
              <div class="field"><label>Rooms Count</label><input type="number" min="1" max="${r.available_rooms}" name="rooms_count" id="bk-rooms" value="1" required /></div>
              <div class="field"><label>Payment Gateway Method</label>
                <select name="payment_method"><option>Card</option><option>UPI</option><option>NetBanking</option></select>
              </div>
              <div class="field"><label>Card / UPI Ref (Simulated)</label><input placeholder="XXXX-XXXX-4242 or user@upi" required /></div>
              <div class="field" style="grid-column:1/-1;"><label>Special Requests</label><input name="special_requests" placeholder="Airport pickup, early check-in..." /></div>
              <div class="field" style="grid-column:1/-1;">
                <div class="badge badge-primary" id="bk-total-preview">Total Payable: Rs. ${nights * r.price_per_night}</div>
              </div>
              <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Pay &amp; Confirm Booking</button></div>
            </form>
          `);
          document.getElementById('bk-rooms').addEventListener('input', (e) => {
            const cnt = Math.max(1, Number(e.target.value) || 1);
            document.getElementById('bk-total-preview').textContent = `Total Payable: Rs. ${nights * cnt * r.price_per_night}`;
          });
          document.getElementById('hotel-book-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const fd = Object.fromEntries(new FormData(e.target).entries());
              const created = await api(KEY, 'api/bookings', {
                method: 'POST',
                body: JSON.stringify({
                  ...fd,
                  room_type_id: r.id,
                  check_in: lastSearch.check_in,
                  check_out: lastSearch.check_out,
                  guests: lastSearch.guests,
                }),
              });
              closeModal();
              toast(`Confirmed! Ref: ${created.booking_ref} (Confirmation email sent)`, 'success');
              currentTab = user.role === 'admin' ? 'admin' : 'bookings';
              render();
            } catch (err) { toast(err.message, 'error'); }
          });
        });
      });
    }

    document.getElementById('hotel-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      lastSearch = { check_in: fd.check_in, check_out: fd.check_out, guests: Number(fd.guests), q: fd.q };
      loadRooms().catch((err) => toast(err.message, 'error'));
    });

    await loadRooms();
  }

  async function renderGuide(root) {
    const pages = await api(KEY, 'api/pages');
    root.innerHTML = `<div class="grid grid-2">${pages.map((p) => `
      <div class="card">
        <div class="card-header"><h3 class="card-title">${esc(p.title)}</h3><span class="badge">${esc(p.slug)}</span></div>
        <p style="white-space:pre-line; margin:0;">${esc(p.content)}</p>
      </div>
    `).join('')}</div>`;
  }

  async function renderUserBookings(root) {
    const [bookings, emails] = await Promise.all([api(KEY, 'api/bookings'), api(KEY, 'api/emails')]);
    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">My Hotel Booking History</h2>
          <span class="muted">Changes &amp; cancellations permitted &ge; 3 days before arrival</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ref</th><th>Room</th><th>Dates</th><th>Guests / Rooms</th><th>Total &amp; Txn</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${bookings.length ? bookings.map((b) => {
                const canChange = b.status === 'confirmed' && b.days_until_checkin >= 3;
                return `
                  <tr>
                    <td><strong>${esc(b.booking_ref)}</strong></td>
                    <td>${esc(b.room_name)}<div class="muted">${esc(b.destination)}</div></td>
                    <td>${esc(b.check_in)} &rarr; ${esc(b.check_out)}<div class="muted">${b.days_until_checkin}d until arrival</div></td>
                    <td>${b.guests} guests / ${b.rooms_count} rm</td>
                    <td>Rs. ${b.total_amount}<div class="muted">${esc(b.payment_method)} (${esc(b.payment_txn_id)})</div></td>
                    <td><span class="badge ${b.status === 'confirmed' ? 'badge-success' : 'badge-danger'}">${esc(b.status.toUpperCase())}</span></td>
                    <td class="actions-row">
                      ${b.status === 'confirmed' ? `
                        <button class="btn btn-sm edit-bk-btn" data-id="${b.id}" ${canChange ? '' : 'title="Requires >= 3 days before check-in"'}>Change</button>
                        <button class="btn btn-sm btn-danger cancel-bk-btn" data-id="${b.id}">Cancel</button>
                      ` : '—'}
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="7" class="muted">No bookings yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Confirmation Emails</h3></div>
        ${emails.length ? emails.map((em) => `
          <div style="padding:0.65rem 0; border-bottom:1px solid var(--border);">
            <strong>${esc(em.subject)}</strong> <span class="muted">(${esc(em.sent_at)})</span>
            <div>${esc(em.body)}</div>
          </div>
        `).join('') : '<p class="muted">No confirmation emails yet.</p>'}
      </div>
    `;

    root.querySelectorAll('.edit-bk-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = bookings.find((x) => x.id === Number(btn.dataset.id));
        openModal(`Modify Booking ${b.booking_ref}`, `
          <form id="user-edit-bk" class="form-grid">
            <div class="field"><label>Check-In</label><input type="date" name="check_in" value="${esc(b.check_in)}" required /></div>
            <div class="field"><label>Check-Out</label><input type="date" name="check_out" value="${esc(b.check_out)}" required /></div>
            <div class="field"><label>Guests</label><input type="number" min="1" name="guests" value="${b.guests}" required /></div>
            <div class="field"><label>Special Requests</label><input name="special_requests" value="${esc(b.special_requests)}" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Save Changes</button></div>
          </form>
        `);
        document.getElementById('user-edit-bk').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api(KEY, `api/bookings/${b.id}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            closeModal();
            toast('Booking updated!', 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });

    root.querySelectorAll('.cancel-bk-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/bookings/${btn.dataset.id}/cancel`, { method: 'POST' });
          toast('Booking cancelled!', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  async function renderProfile(root) {
    const p = await api(KEY, 'api/profile');
    root.innerHTML = `
      <div class="card" style="max-width:600px;">
        <div class="card-header"><h2 class="card-title">My Guest Profile</h2></div>
        <form id="hotel-profile-form" class="form-grid">
          <div class="field"><label>Name</label><input name="name" value="${esc(p.name)}" required /></div>
          <div class="field"><label>Email</label><input value="${esc(p.email)}" disabled /></div>
          <div class="field"><label>Phone</label><input name="phone" value="${esc(p.phone)}" /></div>
          <div class="field"><label>Address</label><input name="address" value="${esc(p.address)}" /></div>
          <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Update Profile</button></div>
        </form>
      </div>
    `;
    document.getElementById('hotel-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const updated = await api(KEY, 'api/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, window.LabUI.getToken(KEY), updated);
        toast('Profile saved!', 'success');
        renderHeader();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function renderAdmin(root) {
    const [roomsData, bookings, pages, users] = await Promise.all([
      api(KEY, 'api/rooms'),
      api(KEY, 'api/bookings'),
      api(KEY, 'api/pages'),
      api(KEY, 'api/users'),
    ]);

    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">Manage Four Room Types (Quantity &amp; Price)</h2></div>
        <div class="grid grid-2">
          ${roomsData.rooms.map((r) => `
            <form class="card room-admin-form" data-id="${r.id}" style="margin:0;">
              <h4 style="margin:0 0 0.5rem;">${esc(r.name)}</h4>
              <div class="form-grid">
                <div class="field"><label>Price / Night (Rs.)</label><input type="number" name="price_per_night" value="${r.price_per_night}" required /></div>
                <div class="field"><label>Total Room Quantity</label><input type="number" min="0" name="total_quantity" value="${r.total_quantity}" required /></div>
                <div class="field" style="grid-column:1/-1;"><label>Amenities</label><input name="amenities" value="${esc(r.amenities)}" /></div>
                <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-sm btn-primary">Save ${esc(r.name)}</button></div>
              </div>
            </form>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">All Reservations (Admin Modify / Cancel Anytime)</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ref</th><th>Guest</th><th>Room</th><th>Dates</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${bookings.map((b) => `
                <tr>
                  <td><strong>${esc(b.booking_ref)}</strong></td>
                  <td>${esc(b.guest_name)}<div class="muted">${esc(b.guest_email)}</div></td>
                  <td>${esc(b.room_name)} (${b.rooms_count})</td>
                  <td>${esc(b.check_in)} &rarr; ${esc(b.check_out)}</td>
                  <td>Rs. ${b.total_amount}</td>
                  <td><span class="badge ${b.status === 'confirmed' ? 'badge-success' : 'badge-danger'}">${esc(b.status)}</span></td>
                  <td class="actions-row">
                    <button class="btn btn-sm admin-edit-bk" data-id="${b.id}">Edit</button>
                    ${b.status !== 'cancelled' ? `<button class="btn btn-sm btn-danger admin-cancel-bk" data-id="${b.id}">Cancel</button>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Edit Static Hotel Pages</h2></div>
        <div class="grid grid-2">
          ${pages.map((p) => `
            <form class="card page-admin-form" data-slug="${esc(p.slug)}" style="margin:0;">
              <div class="field" style="margin-bottom:0.5rem;"><label>Page Title (${esc(p.slug)})</label><input name="title" value="${esc(p.title)}" required /></div>
              <div class="field" style="margin-bottom:0.5rem;"><label>Content</label><textarea name="content" rows="3" required>${esc(p.content)}</textarea></div>
              <button type="submit" class="btn btn-sm btn-primary">Update Page</button>
            </form>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Registered Accounts (${users.length})</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Phone</th></tr></thead>
            <tbody>
              ${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="badge">${esc(u.role)}</span></td><td>${esc(u.phone)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    root.querySelectorAll('.room-admin-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(KEY, `api/rooms/${form.dataset.id}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
          toast('Room settings updated!', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    root.querySelectorAll('.page-admin-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(KEY, `api/pages/${form.dataset.slug}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
          toast('Static page updated!', 'success');
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    root.querySelectorAll('.admin-cancel-bk').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/bookings/${btn.dataset.id}/cancel`, { method: 'POST' });
          toast('Booking cancelled by admin', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    root.querySelectorAll('.admin-edit-bk').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = bookings.find((x) => x.id === Number(btn.dataset.id));
        openModal(`Admin Edit Booking ${b.booking_ref}`, `
          <form id="adm-edit-bk-form" class="form-grid">
            <div class="field"><label>Guest Name</label><input name="guest_name" value="${esc(b.guest_name)}" required /></div>
            <div class="field"><label>Check-In</label><input type="date" name="check_in" value="${esc(b.check_in)}" required /></div>
            <div class="field"><label>Check-Out</label><input type="date" name="check_out" value="${esc(b.check_out)}" required /></div>
            <div class="field"><label>Rooms</label><input type="number" min="1" name="rooms_count" value="${b.rooms_count}" required /></div>
            <div class="field"><label>Special Requests</label><input name="special_requests" value="${esc(b.special_requests)}" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Save Booking</button></div>
          </form>
        `);
        document.getElementById('adm-edit-bk-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api(KEY, `api/bookings/${b.id}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            closeModal();
            toast('Booking updated!', 'success');
            render();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    });
  }

  function renderAuth(root) {
    root.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Guest / Admin Login</h2></div>
          <form id="h-login-form" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" id="h-email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" id="h-pw" required /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Login</button></div>
          </form>
          <div class="actions-row" style="margin-top:0.75rem;">
            <button class="btn btn-sm" id="h-demo-user">Demo Guest (karthik@example.com)</button>
            <button class="btn btn-sm" id="h-demo-admin">Demo Admin (admin@grandhotel.com)</button>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h2 class="card-title">Register Guest Account</h2></div>
          <form id="h-reg-form" class="form-grid">
            <div class="field"><label>Full Name</label><input name="name" required /></div>
            <div class="field"><label>Email</label><input type="email" name="email" required /></div>
            <div class="field"><label>Password</label><input type="password" name="password" required /></div>
            <div class="field"><label>Phone</label><input name="phone" /></div>
            <div class="field" style="grid-column:1/-1;"><label>Address</label><input name="address" /></div>
            <div class="field" style="grid-column:1/-1;"><button class="btn btn-success" type="submit">Register</button></div>
          </form>
        </div>
      </div>
    `;
    document.getElementById('h-demo-user').addEventListener('click', () => {
      document.getElementById('h-email').value = 'karthik@example.com';
      document.getElementById('h-pw').value = 'User@123';
    });
    document.getElementById('h-demo-admin').addEventListener('click', () => {
      document.getElementById('h-email').value = 'admin@grandhotel.com';
      document.getElementById('h-pw').value = 'Admin@123';
    });
    document.getElementById('h-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = res.user.role === 'admin' ? 'admin' : 'search';
        toast(`Welcome, ${res.user.name}`, 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('h-reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = 'search';
        toast('Registration successful!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function render() {
    renderHeader();
    const root = document.getElementById('view-root');
    try {
      if (currentTab === 'search') await renderSearch(root);
      else if (currentTab === 'guide') await renderGuide(root);
      else if (currentTab === 'bookings') await renderUserBookings(root);
      else if (currentTab === 'profile') await renderProfile(root);
      else if (currentTab === 'admin') await renderAdmin(root);
      else if (currentTab === 'auth') renderAuth(root);
    } catch (err) {
      root.innerHTML = `<div class="card">Error: ${esc(err.message)}</div>`;
    }
  }

  render();
})();
