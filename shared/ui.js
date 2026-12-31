/**
 * Shared frontend helper utilities for CSA4305 experiments.
 */
window.LabUI = (function () {
  function getToken(storageKey) {
    return localStorage.getItem(storageKey + '_token') || '';
  }

  function getUser(storageKey) {
    try {
      return JSON.parse(localStorage.getItem(storageKey + '_user') || 'null');
    } catch {
      return null;
    }
  }

  function setSession(storageKey, token, user) {
    if (token) localStorage.setItem(storageKey + '_token', token);
    else localStorage.removeItem(storageKey + '_token');
    if (user) localStorage.setItem(storageKey + '_user', JSON.stringify(user));
    else localStorage.removeItem(storageKey + '_user');
  }

  async function api(storageKey, url, options = {}) {
    const token = getToken(storageKey);
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(url, Object.assign({}, options, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function toast(message, type = 'info') {
    let stack = document.getElementById('toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
      document.body.appendChild(stack);
    }
    const el = document.createElement('div');
    el.className = 'toast ' + (type === 'error' ? 'error' : type === 'success' ? 'success' : '');
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function esc(val) {
    return String(val ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function openModal(title, bodyHtml) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'lab-modal-backdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true">
        <div class="card-header">
          <h3 class="card-title">${esc(title)}</h3>
          <button type="button" class="btn btn-sm" id="lab-modal-close">Close</button>
        </div>
        <div id="lab-modal-body">${bodyHtml}</div>
      </div>
    `;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);
    document.getElementById('lab-modal-close').addEventListener('click', closeModal);
  }

  function closeModal() {
    const existing = document.getElementById('lab-modal-backdrop');
    if (existing) existing.remove();
  }

  return { getToken, getUser, setSession, api, toast, esc, openModal, closeModal };
})();
