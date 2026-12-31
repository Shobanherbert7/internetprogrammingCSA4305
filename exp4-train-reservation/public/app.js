(function () {
  const KEY = 'exp4_train';
  const { api, esc, toast, openModal, closeModal, getUser, setSession } = window.LabUI;
  let currentTab = 'search';

  function getTabs(user) {
    const tabs = [
      { id: 'search', label: 'Search Trains & Book' },
      { id: 'pnr', label: 'PNR Status & Cancel' },
    ];
    if (user && user.role === 'passenger') {
      tabs.push({ id: 'bookings', label: 'My Tickets & Print' });
    }
    if (user && user.role === 'admin') {
      tabs.push({ id: 'admin', label: 'Railway Admin' });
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
        <div class="card-header"><h2 class="card-title">Search Trains (Origin, Destination, Date &amp; Class)</h2></div>
        <form id="train-search-form" class="form-grid">
          <div class="field"><label>Origin Station</label><input id="t-orig" placeholder="Chennai, Katpadi..." /></div>
          <div class="field"><label>Destination Station</label><input id="t-dest" placeholder="Bengaluru, Madurai..." /></div>
          <div class="field"><label>Journey Date</label><input type="date" id="t-date" /></div>
          <div class="field"><label>Class Type</label>
            <select id="t-cls">
              <option value="">All Classes</option>
              <option value="1A">1A (First AC)</option>
              <option value="2A">2A (AC 2 Tier)</option>
              <option value="3A">3A (AC 3 Tier)</option>
              <option value="SL">SL (Sleeper)</option>
              <option value="CC">CC (AC Chair Car)</option>
            </select>
          </div>
          <div class="field" style="justify-content:flex-end;"><button type="submit" class="btn btn-primary">Search Trains</button></div>
        </form>
      </div>
      <div id="trains-list"></div>
    `;

    async function loadTrains() {
      const p = new URLSearchParams();
      const orig = document.getElementById('t-orig').value.trim();
      const dest = document.getElementById('t-dest').value.trim();
      const dt = document.getElementById('t-date').value;
      const cls = document.getElementById('t-cls').value;
      if (orig) p.set('origin', orig);
      if (dest) p.set('destination', dest);
      if (dt) p.set('date', dt);
      if (cls) p.set('class_type', cls);

      const trains = await api(KEY, 'api/trains?' + p.toString());
      const list = document.getElementById('trains-list');
      if (!trains.length) {
        list.innerHTML = '<div class="card muted">No trains matched your route/date filter.</div>';
        return;
      }

      list.innerHTML = trains.map((t) => `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 style="margin:0;">${esc(t.train_number)} — ${esc(t.train_name)}</h3>
              <div class="muted">${esc(t.zone)} &bull; ${esc(t.journey_date)}</div>
            </div>
            <span class="badge badge-primary">${esc(t.departure_time)} &rarr; ${esc(t.arrival_time)}</span>
          </div>
          <div><strong>Route:</strong> ${esc(t.origin_station)} &rarr; ${esc(t.destination_station)}</div>
          <div class="muted" style="margin:0.35rem 0 0.75rem;"><strong>Via Details:</strong> ${esc(t.via_details)}</div>
          <div class="actions-row">
            ${Object.entries(t.classes).map(([cName, info]) => `
              <button class="btn btn-sm book-cls-btn" data-train="${t.id}" data-cls="${cName}">
                <strong>${cName}</strong> &bull; Rs. ${info.fare} &bull;
                <span style="color:${info.available > 0 ? 'var(--success)' : 'var(--warning)'};">
                  ${info.available > 0 ? `AVL ${info.available}` : 'RAC/WL'}
                </span>
              </button>
            `).join('')}
          </div>
        </div>
      `).join('');

      list.querySelectorAll('.book-cls-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const user = getUser(KEY);
          if (!user) {
            toast('Passenger must login with valid credentials before reserving tickets.', 'error');
            currentTab = 'auth';
            render();
            return;
          }
          const t = trains.find((x) => x.id === Number(btn.dataset.train));
          const cls = btn.dataset.cls;
          const fare = t.classes[cls].fare;

          openModal(`Reserve Ticket — ${t.train_number} ${t.train_name} (${cls})`, `
            <p class="muted">${esc(t.origin_station)} &rarr; ${esc(t.destination_station)} | ${esc(t.journey_date)} | Rs. ${fare}/passenger</p>
            <form id="train-book-form" class="form-grid">
              <div class="field"><label>Origin Station</label><input name="origin_station" value="${esc(t.origin_station)}" required /></div>
              <div class="field"><label>Destination Station</label><input name="destination_station" value="${esc(t.destination_station)}" required /></div>
              <div class="field"><label>Passenger 1 Name</label><input name="p1_name" value="${esc(user.name)}" required /></div>
              <div class="field"><label>Age</label><input type="number" min="1" max="120" name="p1_age" value="28" required /></div>
              <div class="field"><label>Gender</label><select name="p1_gender"><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option></select></div>
              <div class="field"><label>Berth Preference</label><select name="p1_berth"><option>Lower</option><option>Middle</option><option>Upper</option><option>Side Lower</option></select></div>
              <div class="field"><label>Co-Passenger Name (Optional)</label><input name="p2_name" placeholder="Leave blank for 1 passenger" /></div>
              <div class="field"><label>Co-Passenger Age</label><input type="number" min="1" max="120" name="p2_age" value="25" /></div>
              <div class="field" style="grid-column:1/-1;"><label>Payment Mode</label>
                <select name="payment_mode">
                  <option>Online (UPI)</option>
                  <option>Online (Card / NetBanking)</option>
                  <option>Offline (Station Counter Challan)</option>
                </select>
              </div>
              <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Pay &amp; Generate PNR Ticket</button></div>
            </form>
          `);

          document.getElementById('train-book-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = Object.fromEntries(new FormData(e.target).entries());
            const passengers = [{ name: fd.p1_name, age: Number(fd.p1_age), gender: fd.p1_gender, berth: fd.p1_berth }];
            if (fd.p2_name && fd.p2_name.trim()) {
              passengers.push({ name: fd.p2_name.trim(), age: Number(fd.p2_age) || 25, gender: 'M', berth: 'Upper' });
            }
            try {
              const res = await api(KEY, 'api/reservations', {
                method: 'POST',
                body: JSON.stringify({
                  train_id: t.id,
                  class_type: cls,
                  journey_date: t.journey_date,
                  origin_station: fd.origin_station,
                  destination_station: fd.destination_station,
                  payment_mode: fd.payment_mode,
                  passengers,
                }),
              });
              closeModal();
              toast(`PNR ${res.pnr_no} Generated (${res.pnr_status})!`, 'success');
              currentTab = user.role === 'admin' ? 'admin' : 'bookings';
              render();
            } catch (err) { toast(err.message, 'error'); }
          });
        });
      });
    }

    document.getElementById('train-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      loadTrains().catch((err) => toast(err.message, 'error'));
    });

    await loadTrains();
  }

  async function renderPnrLookup(root) {
    const rules = await api(KEY, 'api/refund-rules');
    root.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Check PNR Status &amp; Cancel by PNR</h2></div>
          <form id="pnr-check-form" class="form-grid">
            <div class="field"><label>Enter PNR Number (try PNR4012891 or PNR4012892)</label><input id="pnr-input" placeholder="PNR4012891" required /></div>
            <div class="field" style="justify-content:flex-end;"><button type="submit" class="btn btn-primary">Check PNR Status</button></div>
          </form>
          <div id="pnr-result" style="margin-top:1rem;"></div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Railway Refund Rules</h2></div>
          <table>
            <thead><tr><th>Cancellation Timing</th><th>Refundable %</th></tr></thead>
            <tbody>
              ${rules.map((r) => `<tr><td>${esc(r.rule_name)}</td><td><strong>${r.refund_percentage}%</strong></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('pnr-check-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pnr = document.getElementById('pnr-input').value.trim();
      const box = document.getElementById('pnr-result');
      try {
        const r = await api(KEY, `api/pnr/${encodeURIComponent(pnr)}`);
        box.innerHTML = `
          <div class="ticket-sheet">
            <div class="actions-row" style="justify-content:space-between;">
              <strong>PNR: ${esc(r.pnr_no)}</strong>
              <span class="badge ${r.pnr_status === 'Confirmed' ? 'badge-success' : r.pnr_status === 'Cancelled' ? 'badge-danger' : 'badge-warning'}">${esc(r.pnr_status)}</span>
            </div>
            <p style="margin:0.4rem 0;"><strong>${esc(r.train_number)} ${esc(r.train_name)}</strong> (${esc(r.class_type)})</p>
            <div class="muted">${esc(r.origin_station)} &rarr; ${esc(r.destination_station)} &bull; ${esc(r.journey_date)} (${esc(r.departure_time)})</div>
            <div style="margin:0.4rem 0;">Seats: <strong>${esc(r.seat_numbers.join(', '))}</strong> &bull; Fare: Rs. ${r.ticket_fare} (${esc(r.payment_mode)})</div>
            ${r.cancel_requested ? `<div class="badge badge-primary">Refund Status: ${esc(r.refund_status)} — Rs. ${r.refundable_amount} (${r.refund_percentage}%)</div>` : ''}
            ${r.pnr_status !== 'Cancelled' ? `<div style="margin-top:0.75rem;"><button class="btn btn-sm btn-danger" id="cancel-pnr-btn">Request Ticket Cancellation</button></div>` : ''}
          </div>
        `;
        const cBtn = document.getElementById('cancel-pnr-btn');
        if (cBtn) {
          cBtn.addEventListener('click', async () => {
            try {
              const updated = await api(KEY, `api/pnr/${encodeURIComponent(r.pnr_no)}/cancel`, { method: 'POST' });
              toast(`Cancellation requested! Refundable: Rs. ${updated.refundable_amount} (${updated.refund_status})`, 'success');
              document.getElementById('pnr-check-form').dispatchEvent(new Event('submit'));
            } catch (err) { toast(err.message, 'error'); }
          });
        }
      } catch (err) {
        box.innerHTML = `<div class="badge badge-danger">${esc(err.message)}</div>`;
      }
    });
  }

  function showPrintableTicket(r) {
    openModal(`E-Ticket — ${r.pnr_no}`, `
      <div class="ticket-sheet">
        <h3 style="margin-top:0;">INDIAN RAILWAYS — ELECTRONIC RESERVATION SLIP</h3>
        <p><strong>PNR:</strong> ${esc(r.pnr_no)} &nbsp;|&nbsp; <strong>Status:</strong> ${esc(r.pnr_status)} &nbsp;|&nbsp; <strong>Class:</strong> ${esc(r.class_type)}</p>
        <p><strong>Train:</strong> ${esc(r.train_number)} ${esc(r.train_name)} (${esc(r.zone)})</p>
        <p><strong>From:</strong> ${esc(r.origin_station)} &rarr; <strong>To:</strong> ${esc(r.destination_station)}</p>
        <p><strong>Date:</strong> ${esc(r.journey_date)} &nbsp;|&nbsp; <strong>Departure:</strong> ${esc(r.departure_time)} &nbsp;|&nbsp; <strong>Arrival:</strong> ${esc(r.arrival_time)}</p>
        <p><strong>Via:</strong> ${esc(r.via_details)}</p>
        <p><strong>Passengers:</strong> ${r.passengers.map((p, idx) => `${esc(p.name)} (${p.age}/${esc(p.gender)}, Seat ${esc(r.seat_numbers[idx] || '')})`).join('; ')}</p>
        <p><strong>Payment:</strong> Rs. ${r.ticket_fare} via ${esc(r.payment_mode)} (Txn: ${esc(r.payment_txn_id)})</p>
        ${r.cancel_requested ? `<p><strong>Refund:</strong> ${esc(r.refund_status)} — Rs. ${r.refundable_amount}</p>` : ''}
      </div>
      <div style="margin-top:0.85rem;"><button class="btn btn-primary no-print" onclick="window.print()">Print Ticket</button></div>
    `);
  }

  async function renderBookings(root) {
    const [resvs, emails] = await Promise.all([api(KEY, 'api/reservations'), api(KEY, 'api/emails')]);
    root.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">My Train Reservations &amp; Refunds</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>PNR</th><th>Train &amp; Route</th><th>Date / Class</th><th>Seats &amp; Status</th><th>Fare &amp; Payment</th><th>Refund Info</th><th>Actions</th></tr></thead>
            <tbody>
              ${resvs.length ? resvs.map((r) => `
                <tr>
                  <td><strong>${esc(r.pnr_no)}</strong></td>
                  <td>${esc(r.train_number)} ${esc(r.train_name)}<div class="muted">${esc(r.origin_station)} &rarr; ${esc(r.destination_station)}</div></td>
                  <td>${esc(r.journey_date)}<div class="muted">Class ${esc(r.class_type)}</div></td>
                  <td>${esc(r.seat_numbers.join(', '))}<div><span class="badge ${r.pnr_status === 'Confirmed' ? 'badge-success' : r.pnr_status === 'Cancelled' ? 'badge-danger' : 'badge-warning'}">${esc(r.pnr_status)}</span></div></td>
                  <td>Rs. ${r.ticket_fare}<div class="muted">${esc(r.payment_mode)}</div></td>
                  <td>${r.cancel_requested ? `${esc(r.refund_status)}<div class="muted">Rs. ${r.refundable_amount} (${r.refund_percentage}%)</div>` : '—'}</td>
                  <td class="actions-row">
                    <button class="btn btn-sm btn-primary print-resv-btn" data-id="${r.id}">Print Ticket</button>
                    ${r.pnr_status !== 'Cancelled' ? `<button class="btn btn-sm btn-danger cancel-resv-btn" data-pnr="${esc(r.pnr_no)}">Cancel</button>` : ''}
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="7" class="muted">No reservations yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Ticket Confirmation Emails</h3></div>
        ${emails.length ? emails.map((e) => `<div style="padding:0.5rem 0; border-bottom:1px solid var(--border);"><strong>${esc(e.subject)}</strong><div>${esc(e.body)}</div></div>`).join('') : '<p class="muted">No emails yet.</p>'}
      </div>
    `;

    root.querySelectorAll('.print-resv-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = resvs.find((x) => x.id === Number(btn.dataset.id));
        showPrintableTicket(r);
      });
    });

    root.querySelectorAll('.cancel-resv-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const updated = await api(KEY, `api/pnr/${encodeURIComponent(btn.dataset.pnr)}/cancel`, { method: 'POST' });
          toast(`Cancelled! Refundable Rs. ${updated.refundable_amount} sent for Admin approval.`, 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  async function renderAdmin(root) {
    const [trains, fares, resvs, users] = await Promise.all([
      api(KEY, 'api/trains'),
      api(KEY, 'api/fares'),
      api(KEY, 'api/reservations'),
      api(KEY, 'api/users'),
    ]);

    root.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Add Train Schedule</h3></div>
          <form id="add-train-form" class="form-grid">
            <div class="field"><label>Train No</label><input name="train_number" required placeholder="12675" /></div>
            <div class="field"><label>Train Name</label><input name="train_name" required placeholder="Kovai Express" /></div>
            <div class="field"><label>Zone</label><input name="zone" value="SR (Southern)" required /></div>
            <div class="field"><label>Journey Date</label><input type="date" name="journey_date" value="${new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)}" required /></div>
            <div class="field"><label>Origin Station</label><input name="origin_station" required /></div>
            <div class="field"><label>Destination Station</label><input name="destination_station" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Via Details</label><input name="via_details" placeholder="Katpadi -> Salem -> Erode" required /></div>
            <div class="field"><label>Departure</label><input type="time" name="departure_time" value="06:10" /></div>
            <div class="field"><label>Arrival</label><input type="time" name="arrival_time" value="13:50" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Add Train</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Maintain Fare Rules (Zone, Class &amp; Date Wise)</h3></div>
          <form id="add-fare-form" class="form-grid" style="margin-bottom:0.75rem;">
            <div class="field"><label>Zone</label><select name="zone"><option>SR (Southern)</option><option>SWR (South Western)</option></select></div>
            <div class="field"><label>Class</label><select name="class_type"><option>1A</option><option>2A</option><option>3A</option><option>SL</option><option>CC</option></select></div>
            <div class="field"><label>Date</label><input type="date" name="journey_date" value="${new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)}" required /></div>
            <div class="field"><label>Base Fare (Rs.)</label><input type="number" name="base_fare" value="1050" required /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Save Fare Rule</button></div>
          </form>
          <div class="table-wrap" style="max-height:190px; overflow-y:auto;">
            <table>
              <thead><tr><th>Zone</th><th>Class</th><th>Date</th><th>Fare</th></tr></thead>
              <tbody>${fares.map((f) => `<tr><td>${esc(f.zone)}</td><td>${esc(f.class_type)}</td><td>${esc(f.journey_date)}</td><td>Rs. ${f.base_fare}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">All PNR Reservations, Payment Details &amp; Refund Approvals</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>PNR</th><th>Passenger Account</th><th>Train &amp; Date</th><th>PNR Status</th><th>Payment Details</th><th>Refund Control</th></tr></thead>
            <tbody>
              ${resvs.map((r) => `
                <tr>
                  <td><strong>${esc(r.pnr_no)}</strong><div class="muted">${esc(r.class_type)}</div></td>
                  <td>${esc(r.user_name)}<div class="muted">${esc(r.user_email)}</div></td>
                  <td>${esc(r.train_number)} ${esc(r.train_name)}<div class="muted">${esc(r.journey_date)}</div></td>
                  <td>
                    <select class="pnr-status-sel" data-id="${r.id}">
                      ${['Confirmed', 'RAC', 'Waiting List', 'Cancelled'].map((st) => `<option ${r.pnr_status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                  </td>
                  <td>Rs. ${r.ticket_fare}<div class="muted">${esc(r.payment_mode)} (${esc(r.payment_txn_id)})</div></td>
                  <td>
                    ${r.cancel_requested ? `
                      <div>${esc(r.refund_status)} (Rs. ${r.refundable_amount})</div>
                      ${r.refund_status !== 'Refund Credited to Passenger' ? `<button class="btn btn-sm btn-success pass-refund-btn" data-id="${r.id}" data-amt="${r.refundable_amount}">Pass Refund Rs. ${r.refundable_amount}</button>` : ''}
                    ` : '<span class="muted">Active</span>'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Trains Directory (${trains.length}) &amp; Users (${users.length})</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Train</th><th>Zone</th><th>Route</th><th>Date</th><th>Via</th></tr></thead>
            <tbody>${trains.map((t) => `<tr><td>${esc(t.train_number)} ${esc(t.train_name)}</td><td>${esc(t.zone)}</td><td>${esc(t.origin_station)} &rarr; ${esc(t.destination_station)}</td><td>${esc(t.journey_date)}</td><td class="muted">${esc(t.via_details)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('add-train-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/trains', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Train added!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('add-fare-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(KEY, 'api/fares', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        toast('Fare rule saved!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    root.querySelectorAll('.pnr-status-sel').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          await api(KEY, `api/admin/reservations/${sel.dataset.id}/pnr-status`, { method: 'PUT', body: JSON.stringify({ pnr_status: sel.value }) });
          toast('PNR status updated!', 'success');
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    root.querySelectorAll('.pass-refund-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(KEY, `api/admin/reservations/${btn.dataset.id}/refund`, { method: 'POST', body: JSON.stringify({ refundable_amount: Number(btn.dataset.amt) }) });
          toast('Refund passed to passenger!', 'success');
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function renderAuth(root) {
    root.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Railway Login</h2></div>
          <form id="r-login" class="form-grid">
            <div class="field" style="grid-column:1/-1;"><label>Email</label><input type="email" name="email" id="rl-email" required /></div>
            <div class="field" style="grid-column:1/-1;"><label>Password</label><input type="password" name="password" id="rl-pw" required /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-primary">Login</button></div>
          </form>
          <div class="actions-row" style="margin-top:0.75rem;">
            <button class="btn btn-sm" id="r-demo-user">Demo Passenger (suresh@example.com)</button>
            <button class="btn btn-sm" id="r-demo-admin">Demo Admin (admin@irctc-lab.in)</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Passenger Registration</h2></div>
          <form id="r-reg" class="form-grid">
            <div class="field"><label>Full Name</label><input name="name" required /></div>
            <div class="field"><label>Email</label><input type="email" name="email" required /></div>
            <div class="field"><label>Password</label><input type="password" name="password" required /></div>
            <div class="field"><label>Phone</label><input name="phone" /></div>
            <div class="field" style="grid-column:1/-1;"><button type="submit" class="btn btn-success">Register</button></div>
          </form>
        </div>
      </div>
    `;
    document.getElementById('r-demo-user').addEventListener('click', () => {
      document.getElementById('rl-email').value = 'suresh@example.com';
      document.getElementById('rl-pw').value = 'User@123';
    });
    document.getElementById('r-demo-admin').addEventListener('click', () => {
      document.getElementById('rl-email').value = 'admin@irctc-lab.in';
      document.getElementById('rl-pw').value = 'Admin@123';
    });
    document.getElementById('r-login').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = res.user.role === 'admin' ? 'admin' : 'search';
        toast(`Welcome, ${res.user.name}`, 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('r-reg').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api(KEY, 'api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        setSession(KEY, res.token, res.user);
        currentTab = 'search';
        toast('Account created!', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function render() {
    renderHeader();
    const root = document.getElementById('view-root');
    try {
      if (currentTab === 'search') await renderSearch(root);
      else if (currentTab === 'pnr') await renderPnrLookup(root);
      else if (currentTab === 'bookings') await renderBookings(root);
      else if (currentTab === 'admin') await renderAdmin(root);
      else if (currentTab === 'auth') renderAuth(root);
    } catch (err) {
      root.innerHTML = `<div class="card">Error: ${esc(err.message)}</div>`;
    }
  }

  render();
})();
