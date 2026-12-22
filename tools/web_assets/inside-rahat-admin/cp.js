(function () {
  'use strict';

  var state = {
    me: null,
    users: [],
    keys: [],
    devices: [],
    logs: [],
    settings: null,
    overview: null,
    currentTab: 'dashboard',
  };

  var $ = function (id) { return document.getElementById(id); };
  var pageTitles = {
    dashboard: ['Dashboard', 'Overview of your app access and API activity.'],
    users: ['Users', 'People who receive access keys.'],
    keys: ['Access Keys', 'Manage device-locked keys, expiry and status.'],
    devices: ['Bound Devices', 'Devices currently using a key.'],
    logs: ['Usage Logs', 'Logins, failed attempts and scraper requests.'],
    settings: ['API & Settings', 'Branding, scraper API and admin password.'],
  };

  // ---------------------------------------------------------------- helpers
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return esc(iso);
    try {
      return '<span title="' + esc(iso) + '">' + esc(d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })) + '</span>';
    } catch (e) {
      return esc(d.toLocaleString());
    }
  }

  function fmtDay(iso) {
    if (!iso) return '';
    var s = String(iso);
    return s.length >= 10 ? s.slice(0, 10) : s;
  }

  function statusBadge(status, expired) {
    var s = expired ? 'expired' : String(status || 'active');
    var cls = 'badge-active';
    if (s === 'paused') cls = 'badge-paused';
    else if (s === 'revoked') cls = 'badge-revoked';
    else if (s === 'disabled') cls = 'badge-disabled';
    else if (s === 'expired') cls = 'badge-expired';
    return '<span class="badge ' + cls + '">' + esc(s) + '</span>';
  }

  function actionBadge(action) {
    var a = String(action || '').toUpperCase();
    var cls = 'badge-other';
    if (a === 'LOGIN') cls = 'badge-login';
    else if (a === 'AUTH_FAILED' || a === 'SCRAPER_DENIED') cls = 'badge-failed';
    else if (a === 'SCRAPER') cls = 'badge-scraper';
    else if (a === 'LOGOUT') cls = 'badge-logout';
    return '<span class="badge ' + cls + '">' + esc(a) + '</span>';
  }

  function normalizeKeyInput(raw) {
    var s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    var groups = [];
    for (var i = 0; i < s.length; i += 4) groups.push(s.slice(i, i + 4));
    return groups.join('-');
  }

  function toast(message, isError) {
    var el = $('toast');
    el.textContent = message;
    el.classList.toggle('is-error', !!isError);
    el.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      el.hidden = true;
    }, 3000);
  }

  function copyText(text) {
    var value = String(text || '');
    var done = function () { toast('Copied: ' + value); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(function () { fallbackCopy(value, done); });
    } else {
      fallbackCopy(value, done);
    }
  }

  function fallbackCopy(value, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e) {
      toast('Could not copy — select it manually.', true);
    }
  }

  function jsonOpts(method, body) {
    return {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    };
  }

  function apiUrl(path) {
    return (window.__REEL_LENS_API_BASE__ || '') + path;
  }

  async function api(path, opts) {
    var requestOpts = Object.assign({ credentials: 'omit', cache: 'no-store' }, opts || {});
    requestOpts.headers = Object.assign({}, requestOpts.headers || {}, {
      'X-Admin-Token': localStorage.getItem('reellens_admin_token') || ''
    });
    var res = await fetch(apiUrl(path), requestOpts);
    var data = {};
    try {
      data = await res.json();
    } catch (e) {
      data = {};
    }
    if (res.status === 401 && path !== '/api/admin/login') {
      showLogin();
      throw new Error(data.error || 'Admin login required.');
    }
    if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
    return data;
  }

  // --------------------------------------------------------------- auth UI
  function showLogin() {
    $('loginView').hidden = false;
    $('adminView').hidden = true;
    closeModal();
    setTimeout(function () {
      try { $('adminPassword').focus(); } catch (e) { /* ignore */ }
    }, 80);
  }

  function showAdmin() {
    $('loginView').hidden = true;
    $('adminView').hidden = false;
  }

  async function boot() {
    try {
      var me = await api('/api/admin/me');
      state.me = me;
      showAdmin();
      await loadBranding();
      await switchTab('dashboard');
    } catch (e) {
      showLogin();
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    var input = $('adminPassword');
    var err = $('adminLoginError');
    var btn = $('adminLoginBtn');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Logging in…';
    try {
      var data = await api('/api/admin/login', jsonOpts('POST', { password: input.value }));
      if (!data || !data.token) throw new Error('Login failed.');
      localStorage.setItem('reellens_admin_token', data.token);
      input.value = '';
      state.me = { ok: true, username: 'admin', default_password: !!data.default_password };
      showAdmin();
      await loadBranding();
      await switchTab('dashboard');
    } catch (ex) {
      err.textContent = 'Wrong password. Try again.';
      err.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Log in to Admin';
    }
  }

  async function handleLogout() {
    try {
      await api('/api/admin/logout', jsonOpts('POST', {}));
    } catch (e) {
      // still show login
    }
    localStorage.removeItem('reellens_admin_token');
    state.me = null;
    showLogin();
  }

  // ----------------------------------------------------------- nav & data
  async function switchTab(tab) {
    if (!pageTitles[tab]) tab = 'dashboard';
    state.currentTab = tab;
    document.querySelectorAll('.nav-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('is-active', p.id === 'tab-' + tab);
    });
    $('pageTitle').textContent = pageTitles[tab][0];
    $('pageSubtitle').textContent = pageTitles[tab][1];
    try {
      if (tab === 'dashboard') await loadOverview();
      else if (tab === 'users') await loadUsers();
      else if (tab === 'keys') { await ensureUsers(); await loadKeys(); }
      else if (tab === 'devices') await loadDevices();
      else if (tab === 'logs') { await ensureKeysForFilter(); await loadLogs(); }
      else if (tab === 'settings') await loadSettings();
    } catch (e) {
      toast(e.message || 'Failed to load data.', true);
    }
  }

  async function refreshCurrent() {
    var tab = state.currentTab;
    if (tab === 'dashboard') await loadOverview();
    else if (tab === 'users') await loadUsers();
    else if (tab === 'keys') await loadKeys();
    else if (tab === 'devices') await loadDevices();
    else if (tab === 'logs') await loadLogs();
    else if (tab === 'settings') await loadSettings();
  }

  function applyBranding(cfg) {
    cfg = cfg || {};
    var name = cfg.brand_name || 'ReelLens';
    $('sideBrandName').textContent = name;
    document.title = 'Admin · ' + name;
    var logo = cfg.logo_url || '/brand-logo.svg';
    $('sideLogo').src = logo;
    $('loginLogo').src = logo;
    $('sideLogo').onerror = function () { $('sideLogo').onerror = null; $('sideLogo').src = '/brand-logo.svg'; };
    $('loginLogo').onerror = function () { $('loginLogo').onerror = null; $('loginLogo').src = '/brand-logo.svg'; };
  }

  async function loadBranding() {
    try {
      var cfg = await api('/api/app-config');
      applyBranding(cfg);
    } catch (e) {
      // keep defaults
    }
  }

  // ------------------------------------------------------------- dashboard
  async function loadOverview() {
    var data = await api('/api/admin/overview');
    state.overview = data;
    var s = data.stats || {};
    $('statRequests').textContent = s.requests != null ? s.requests : '—';
    $('statRequestsToday').textContent = 'Today: ' + (s.requests_today != null ? s.requests_today : '—');
    $('statActiveKeys').textContent = s.active_keys != null ? s.active_keys : '—';
    $('statKeys').textContent = 'All keys: ' + (s.keys != null ? s.keys : '—');
    $('statUsers').textContent = s.users != null ? s.users : '—';
    $('statDevices').textContent = s.devices != null ? s.devices : '—';
    renderTopKeys(data.top_keys || []);
    renderRecentLogs(data.recent_logs || []);
  }

  function renderTopKeys(rows) {
    var html = '<table class="data-table"><thead><tr><th>Key</th><th>Label / User</th><th>Status</th><th>Devices</th><th>Requests</th><th>Last used</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="6">No keys yet. Create your first key from Keys.</td></tr>';
    } else {
      rows.forEach(function (r) {
        html += '<tr><td><span class="key-text">' + esc(r.key_value) + '</span></td>' +
          '<td><div class="cell-main">' + esc(r.label || '—') + '</div><div class="cell-sub">' + esc(r.user_name || 'Unassigned') + '</div></td>' +
          '<td>' + statusBadge(r.status, false) + '</td>' +
          '<td>' + esc(r.devices_count || 0) + '</td>' +
          '<td><strong>' + esc(r.requests_count || 0) + '</strong></td>' +
          '<td>' + fmtDate(r.last_request_at) + '</td></tr>';
      });
    }
    html += '</tbody></table>';
    $('topKeysTable').innerHTML = html;
  }

  function renderRecentLogs(rows) {
    var html = '<table class="data-table"><thead><tr><th>Time</th><th>Key / User</th><th>Action</th><th>Device</th><th>Status</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="5">No activity recorded yet.</td></tr>';
    } else {
      rows.forEach(function (r) {
        html += '<tr><td>' + fmtDate(r.created_at) + '</td>' +
          '<td><div class="key-text">' + esc(r.key_value || '—') + '</div><div class="cell-sub">' + esc(r.user_name || '') + '</div></td>' +
          '<td>' + actionBadge(r.action) + '</td>' +
          '<td><span class="mono">' + esc(r.device_fp || '—') + '</span><div class="cell-sub">' + esc(r.ip || '') + '</div></td>' +
          '<td>' + esc(r.status) + '</td></tr>';
      });
    }
    html += '</tbody></table>';
    $('recentLogsTable').innerHTML = html;
  }

  // ----------------------------------------------------------------- users
  async function ensureUsers() {
    if (state.users.length) return;
    var data = await api('/api/admin/users');
    state.users = data.users || [];
  }

  async function loadUsers() {
    var data = await api('/api/admin/users');
    state.users = data.users || [];
    renderUsers();
  }

  function renderUsers() {
    var rows = state.users || [];
    var html = '<table class="data-table"><thead><tr><th>User</th><th>Access Key</th><th>Device ID</th><th>IP Address</th><th>Telegram</th><th>Contact</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="9">No users yet. A user is added here automatically the first time someone activates a key.</td></tr>';
    } else {
      rows.forEach(function (u) {
        var keys = u.keys || [];
        var devices = u.devices || [];
        var keyCell = keys.length
          ? keys.map(function (k) {
              return '<div><span class="key-text">' + esc(k.key_value) + '</span> <button type="button" class="copy-btn" data-copy="' + esc(k.key_value) + '">Copy</button></div>';
            }).join('')
          : '—';
        var deviceCell = devices.length
          ? devices.map(function (d) {
              return '<div><span class="mono">' + esc(d.fingerprint) + '</span><div class="cell-sub">' + esc(d.last_seen ? 'Seen ' + d.last_seen.slice(0, 10) : '') + '</div></div>';
            }).join('')
          : '<span class="cell-sub">Not activated yet</span>';
        var ips = (u.ip_addresses && u.ip_addresses.length ? u.ip_addresses : [u.last_ip]).filter(Boolean);
        var ipCell = ips.length ? ips.map(esc).join('<br>') : '—';
        var tg = u.telegram
          ? (/^https?:\/\//i.test(u.telegram)
              ? '<a href="' + esc(u.telegram) + '" target="_blank" rel="noopener noreferrer">' + esc(u.telegram.replace(/^https?:\/\/(t\.me\/)?/i, '@')) + '</a>'
              : esc(u.telegram))
          : '—';
        var contact = [u.email, u.phone].filter(Boolean).map(esc).join('<br>') || '—';
        html += '<tr><td><div class="cell-main">' + esc(u.name) + '</div>' + (u.notes ? '<div class="cell-sub" title="' + esc(u.notes) + '">' + esc(u.notes) + '</div>' : '') + '</td>' +
          '<td>' + keyCell + '</td>' +
          '<td>' + deviceCell + '</td>' +
          '<td>' + ipCell + '</td>' +
          '<td>' + tg + '</td>' +
          '<td>' + contact + '</td>' +
          '<td>' + statusBadge(u.status === 'disabled' ? 'disabled' : 'active', false) + '</td>' +
          '<td>' + fmtDate(u.created_at) + '</td>' +
          '<td><div class="row-actions">' +
          '<button type="button" class="btn btn-sm" data-action="edit-user" data-id="' + u.id + '">Edit</button>' +
          '<button type="button" class="btn btn-sm btn-danger" data-action="delete-user" data-id="' + u.id + '">Delete</button>' +
          '</div></td></tr>';
      });
    }
    html += '</tbody></table>';
    $('usersTable').innerHTML = html;
  }

  function openUserModal(user) {
    var isEdit = !!user;
    var u = user || {};
    var status = u.status === 'disabled' ? 'disabled' : 'active';
    openModal(isEdit ? 'Edit User' : 'Add User',
      '<form id="userForm">' +
      '<label>Name *<input name="name" type="text" maxlength="120" required value="' + esc(u.name || '') + '" placeholder="Customer name"></label>' +
      '<div class="form-row">' +
      '<label>Telegram<input name="telegram" type="text" maxlength="255" value="' + esc(u.telegram || '') + '" placeholder="@username or https://t.me/channel"></label>' +
      '<label>Status<select name="status"><option value="active"' + (status === 'active' ? ' selected' : '') + '>Active</option><option value="disabled"' + (status === 'disabled' ? ' selected' : '') + '>Disabled</option></select></label>' +
      '</div>' +
      '<div class="form-row">' +
      '<label>Email<input name="email" type="email" maxlength="180" value="' + esc(u.email || '') + '"></label>' +
      '<label>Phone<input name="phone" type="text" maxlength="80" value="' + esc(u.phone || '') + '"></label>' +
      '</div>' +
      '<label>Notes<textarea name="notes" maxlength="1000" placeholder="Plan, contact info, anything...">' + esc(u.notes || '') + '</textarea></label>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn" data-close-modal>Cancel</button>' +
      '<button type="submit" class="btn btn-primary">' + (isEdit ? 'Save Changes' : 'Add User') + '</button>' +
      '</div></form>');
    $('userForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var payload = {
        name: String(fd.get('name') || '').trim(),
        telegram: String(fd.get('telegram') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        notes: String(fd.get('notes') || '').trim(),
        status: String(fd.get('status') || 'active'),
      };
      if (!payload.name) { toast('Name is required.', true); return; }
      var btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        if (isEdit) {
          await api('/api/admin/users/' + u.id, jsonOpts('PATCH', payload));
          toast('User updated.');
        } else {
          await api('/api/admin/users', jsonOpts('POST', payload));
          toast('User added.');
        }
        closeModal();
        if (state.currentTab === 'users') await loadUsers();
        else await switchTab('users');
      } catch (ex) {
        toast(ex.message || 'Save failed.', true);
        btn.disabled = false;
      }
    });
  }

  async function deleteUser(id) {
    if (!confirm('Delete this user? This cannot be undone.')) return;
    try {
      await api('/api/admin/users/' + id, { method: 'DELETE' });
      toast('User deleted.');
      await loadUsers();
    } catch (e) {
      toast(e.message || 'Delete failed.', true);
    }
  }

  // ------------------------------------------------------------------ keys
  async function ensureKeysForFilter() {
    if (!state.keys.length) {
      try {
        var data = await api('/api/admin/keys');
        state.keys = data.keys || [];
      } catch (e) {
        state.keys = [];
      }
    }
    var sel = $('logKeyFilter');
    var current = sel.value;
    var html = '<option value="">All keys</option>';
    (state.keys || []).forEach(function (k) {
      html += '<option value="' + k.id + '">' + esc(k.key) + (k.label ? ' · ' + esc(k.label) : '') + '</option>';
    });
    sel.innerHTML = html;
    if (current && (state.keys || []).some(function (k) { return String(k.id) === String(current); })) {
      sel.value = current;
    }
  }

  async function loadKeys() {
    var data = await api('/api/admin/keys');
    state.keys = data.keys || [];
    renderKeys();
  }

  function renderKeys() {
    var rows = state.keys || [];
    var html = '<table class="data-table"><thead><tr><th>Key</th><th>Label / User</th><th>Status</th><th>Devices</th><th>Requests</th><th>Expiry</th><th>Actions</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="7">No keys yet. Click “Create Key” — it will be locked to one device by default.</td></tr>';
    } else {
      rows.forEach(function (k) {
        var expired = !!k.expired;
        var badge = expired ? statusBadge('active', true) : statusBadge(k.status, false);
        html += '<tr>' +
          '<td><span class="key-text">' + esc(k.key) + '</span><button type="button" class="copy-btn" data-copy="' + esc(k.key) + '">Copy</button></td>' +
          '<td><div class="cell-main">' + esc(k.label || '—') + '</div><div class="cell-sub">' + esc(k.user_name || 'Unassigned') + '</div></td>' +
          '<td>' + badge + '</td>' +
          '<td>' + esc(k.devices_count || 0) + ' / ' + esc(k.max_devices || 1) + '</td>' +
          '<td>' + esc(k.requests_count || 0) + '<div class="cell-sub">' + (k.last_request_at ? fmtDate(k.last_request_at) : 'Never') + '</div></td>' +
          '<td>' + (k.expires_at ? fmtDate(k.expires_at) : '<span class="muted">No expiry</span>') + '</td>' +
          '<td><div class="row-actions">' +
          '<button type="button" class="btn btn-sm" data-action="edit-key" data-id="' + k.id + '">Edit</button>' +
          ((k.devices_count || 0) > 0 ? '<button type="button" class="btn btn-sm" data-action="reset-key" data-id="' + k.id + '">Unbind devices</button>' : '') +
          '<button type="button" class="btn btn-sm btn-danger" data-action="delete-key" data-id="' + k.id + '">Delete</button>' +
          '</div></td></tr>';
      });
    }
    html += '</tbody></table>';
    $('keysTable').innerHTML = html;
  }

  async function openKeyModal(key) {
    try {
      await ensureUsers();
    } catch (e) {
      toast('Could not load users list.', true);
      return;
    }
    var isEdit = !!key;
    var k = key || {};
    var usersHtml = '<option value="">— Unassigned —</option>';
    (state.users || []).forEach(function (u) {
      usersHtml += '<option value="' + u.id + '"' + (String(k.user_id) === String(u.id) ? ' selected' : '') + '>' + esc(u.name) + (u.telegram ? ' · ' + esc(u.telegram) : '') + '</option>';
    });
    var status = k.status || 'active';
    var maxDevices = k.max_devices || 1;
    var expiresVal = k.expires_at ? fmtDay(k.expires_at) : '';
    var body =
      '<form id="keyForm">' +
      (isEdit
        ? '<div class="created-key-box"><span>Access key</span><strong>' + esc(k.key) + '</strong><button type="button" class="btn btn-sm" data-copy="' + esc(k.key) + '">Copy key</button></div>'
        : '<label>Custom key (optional)<input name="key" type="text" maxlength="14" placeholder="Leave empty to auto-generate" autocomplete="off"><small>Format: XXXX-XXXX-XXXX. Leave blank to generate a random key.</small></label>') +
      '<label>Label<input name="label" type="text" maxlength="120" value="' + esc(k.label || '') + '" placeholder="e.g. March customer / Rahim"></label>' +
      '<div class="form-row">' +
      '<label>User<select name="user_id">' + usersHtml + '</select></label>' +
      (isEdit
        ? '<label>Status<select name="status"><option value="active"' + (status === 'active' ? ' selected' : '') + '>Active</option><option value="paused"' + (status === 'paused' ? ' selected' : '') + '>Paused</option><option value="revoked"' + (status === 'revoked' ? ' selected' : '') + '>Revoked</option></select></label>'
        : '<label>Max devices<input name="max_devices" type="number" min="1" max="100" value="1"><small>1 = one device per key (recommended).</small></label>') +
      '</div>' +
      (isEdit
        ? '<div class="form-row">' +
          '<label>Max devices<input name="max_devices" type="number" min="1" max="100" value="' + esc(maxDevices) + '"></label>' +
          '<label>Expiry date<input name="expires_at" type="date" value="' + esc(expiresVal) + '"><small>Leave empty for no expiry.</small></label>' +
          '</div>'
        : '<label>Expiry date (optional)<input name="expires_at" type="date"><small>Leave empty for a non-expiring key.</small></label>') +
      '<label>Notes<textarea name="notes" maxlength="1000" placeholder="Internal note...">' + esc(k.notes || '') + '</textarea></label>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn" data-close-modal>Cancel</button>' +
      '<button type="submit" class="btn btn-primary">' + (isEdit ? 'Save Changes' : 'Create Key') + '</button>' +
      '</div></form>';
    openModal(isEdit ? 'Edit Key' : 'Create Key', body);

    var keyInput = document.querySelector('#keyForm input[name="key"]');
    if (keyInput) {
      keyInput.addEventListener('input', function () {
        var formatted = normalizeKeyInput(keyInput.value);
        if (formatted !== keyInput.value) keyInput.value = formatted;
      });
    }

    $('keyForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var payload = {
        label: String(fd.get('label') || '').trim(),
        user_id: String(fd.get('user_id') || '').trim() || null,
        max_devices: Number(fd.get('max_devices') || 1),
        expires_at: String(fd.get('expires_at') || ''),
        notes: String(fd.get('notes') || '').trim(),
      };
      if (isEdit) payload.status = String(fd.get('status') || 'active');
      else {
        var custom = String(fd.get('key') || '').trim();
        if (custom) {
          var normalized = normalizeKeyInput(custom);
          if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
            toast('Custom key must be in XXXX-XXXX-XXXX format.', true);
            return;
          }
          payload.key = normalized;
        }
      }
      if (!(payload.max_devices >= 1)) payload.max_devices = 1;
      var btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        var res;
        if (isEdit) {
          res = await api('/api/admin/keys/' + k.id, jsonOpts('PATCH', payload));
          toast('Key updated.');
        } else {
          res = await api('/api/admin/keys', jsonOpts('POST', payload));
          toast('Key created.');
        }
        closeModal();
        if (state.currentTab === 'keys') await loadKeys();
        else await switchTab('keys');
        if (!isEdit && res.key) showKeyCreated(res.key.key);
      } catch (ex) {
        toast(ex.message || 'Save failed.', true);
        btn.disabled = false;
      }
    });
  }

  function showKeyCreated(keyValue) {
    openModal('Key Created',
      '<div class="created-key-box"><span>New access key</span><strong>' + esc(keyValue) + '</strong>' +
      '<button type="button" class="btn btn-primary btn-sm" data-copy="' + esc(keyValue) + '">Copy key</button></div>' +
      '<p class="modal-note">Give this key to the user. The first device that logs in with it gets locked (maximum 1 device by default). You can reset the device anytime from Keys or Devices.</p>' +
      '<div class="modal-actions"><button type="button" class="btn btn-primary" data-close-modal>Done</button></div>');
  }

  async function resetKeyDevices(id) {
    if (!confirm('Unbind all devices from this key? The user can then log in on another device.')) return;
    try {
      var res = await api('/api/admin/keys/' + id + '/reset-devices', jsonOpts('POST', {}));
      toast('Unbound ' + (res.removed || 0) + ' device(s).');
      await loadKeys();
    } catch (e) {
      toast(e.message || 'Reset failed.', true);
    }
  }

  async function deleteKey(id) {
    if (!confirm('Delete this key permanently? Users with this key will be locked out immediately.')) return;
    try {
      await api('/api/admin/keys/' + id, { method: 'DELETE' });
      toast('Key deleted.');
      await loadKeys();
    } catch (e) {
      toast(e.message || 'Delete failed.', true);
    }
  }

  // --------------------------------------------------------------- devices
  async function loadDevices() {
    var data = await api('/api/admin/devices');
    state.devices = data.devices || [];
    renderDevices();
  }

  function renderDevices() {
    var rows = state.devices || [];
    var html = '<table class="data-table"><thead><tr><th>Device fingerprint</th><th>Device</th><th>Key / User</th><th>IP</th><th>First seen</th><th>Last seen</th><th>Action</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="7">No devices bound yet. A device is added when a key logs in.</td></tr>';
    } else {
      rows.forEach(function (d) {
        html += '<tr>' +
          '<td><span class="key-text">' + esc(d.fingerprint) + '</span></td>' +
          '<td><div class="cell-main">' + esc(d.label || 'Web device') + '</div><div class="ua-cell" title="' + esc(d.user_agent) + '">' + esc(d.user_agent || '') + '</div></td>' +
          '<td><div class="key-text">' + esc(d.key_value) + '</div><div class="cell-sub">' + esc(d.user_name || 'Unassigned') + (d.key_label ? ' · ' + esc(d.key_label) : '') + '</div></td>' +
          '<td>' + esc(d.last_ip || '—') + '</td>' +
          '<td>' + fmtDate(d.first_seen) + '</td>' +
          '<td>' + fmtDate(d.last_seen) + '</td>' +
          '<td><button type="button" class="btn btn-sm btn-danger" data-action="unbind-device" data-id="' + d.id + '">Unbind</button></td>' +
          '</tr>';
      });
    }
    html += '</tbody></table>';
    $('devicesTable').innerHTML = html;
  }

  async function unbindDevice(id) {
    if (!confirm('Unbind this device? The key can then be used on another device.')) return;
    try {
      await api('/api/admin/devices/' + id, { method: 'DELETE' });
      toast('Device unbound.');
      await loadDevices();
    } catch (e) {
      toast(e.message || 'Unbind failed.', true);
    }
  }

  // ------------------------------------------------------------------ logs
  async function loadLogs() {
    var params = new URLSearchParams();
    var keyId = $('logKeyFilter').value;
    var action = $('logActionFilter').value;
    if (keyId) params.set('key_id', keyId);
    if (action) params.set('action', action);
    params.set('limit', '150');
    var data = await api('/api/admin/logs?' + params.toString());
    state.logs = data.logs || [];
    $('logsTotal').textContent = (data.total != null ? data.total : state.logs.length) + ' matching log(s)';
    renderLogs();
  }

  function renderLogs() {
    var rows = state.logs || [];
    var html = '<table class="data-table"><thead><tr><th>Time</th><th>Key / User</th><th>Action</th><th>Path / Meta</th><th>Device</th><th>IP</th><th>Status</th></tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr class="empty-row"><td colspan="7">No logs match this filter.</td></tr>';
    } else {
      rows.forEach(function (r) {
        html += '<tr>' +
          '<td>' + fmtDate(r.created_at) + '</td>' +
          '<td><div class="key-text">' + esc(r.key_value || '—') + '</div><div class="cell-sub">' + esc(r.user_name || '') + '</div></td>' +
          '<td>' + actionBadge(r.action) + '</td>' +
          '<td><div class="mono">' + esc(r.path || '—') + '</div><div class="cell-sub" title="' + esc(r.meta || '') + '">' + esc(r.meta || '') + '</div></td>' +
          '<td><span class="mono">' + esc(r.device_fp || '—') + '</span></td>' +
          '<td>' + esc(r.ip || '—') + '</td>' +
          '<td>' + esc(r.status) + '</td></tr>';
      });
    }
    html += '</tbody></table>';
    $('logsTable').innerHTML = html;
  }

  // -------------------------------------------------------------- settings
  async function loadSettings() {
    var s = await api('/api/admin/settings');
    state.settings = s;
    $('brandNameInput').value = s.brand_name || '';
    $('brandTaglineInput').value = s.brand_tagline || '';
    $('telegramInput').value = s.telegram_support || '';
    $('logoUrlInput').value = s.logo_url || '/brand-logo.svg';
    $('logoPreview').src = s.logo_url || '/brand-logo.svg';
    $('logoPreview').onerror = function () { $('logoPreview').onerror = null; $('logoPreview').src = '/brand-logo.svg'; };
    $('apiModeInput').value = s.api_mode || 'mock';
    $('apiBaseInput').value = s.scrap_api_base || '';
    $('apiKeyInput').value = '';
    $('scraperFpInput').value = s.scrap_device_fp || 'DX-DEMO0000';
    $('apiKeyHint').textContent = s.scrap_api_key_set
      ? 'A key is saved (' + (s.scrap_api_key_hint || '••••') + '). Leave blank to keep it.'
      : 'No API key saved yet.';
    $('clearApiKeyBtn').disabled = !s.scrap_api_key_set;
    if (s.default_password !== undefined) {
      state.me = Object.assign({}, state.me || { ok: true, username: 'admin' }, { default_password: !!s.default_password });
      updateDefaultPwBanner();
    }
    applyBranding(s);
  }

  function updateDefaultPwBanner() {
    var show = !!(state.me && state.me.default_password);
    $('defaultPwBanner').hidden = !show;
  }

  async function saveBranding(e) {
    e.preventDefault();
    var payload = {
      brand_name: $('brandNameInput').value.trim(),
      brand_tagline: $('brandTaglineInput').value.trim(),
      telegram_support: $('telegramInput').value.trim(),
      logo_url: $('logoUrlInput').value.trim(),
    };
    var btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      var s = await api('/api/admin/settings', jsonOpts('PUT', payload));
      state.settings = s;
      applyBranding(s);
      toast('Brand settings saved. Login page updated.');
    } catch (ex) {
      toast(ex.message || 'Save failed.', true);
    } finally {
      btn.disabled = false;
    }
  }

  function readLogoFile(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 280 * 1024) {
      toast('Logo file is too large. Use under 280 KB.', true);
      e.target.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      $('logoUrlInput').value = dataUrl;
      $('logoPreview').src = dataUrl;
      toast('Logo loaded. Click “Save brand settings” to apply.');
    };
    reader.onerror = function () { toast('Could not read that image.', true); };
    reader.readAsDataURL(file);
  }

  async function saveApiSettings(e) {
    e.preventDefault();
    var payload = {
      api_mode: $('apiModeInput').value,
      scrap_api_base: $('apiBaseInput').value.trim(),
      scrap_device_fp: $('scraperFpInput').value.trim().toUpperCase(),
    };
    var newKey = $('apiKeyInput').value.trim();
    if (newKey) payload.scrap_api_key = newKey;
    var btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      var s = await api('/api/admin/settings', jsonOpts('PUT', payload));
      state.settings = s;
      await populateApiSettings(s);
      toast('API settings saved.');
    } catch (ex) {
      toast(ex.message || 'Save failed.', true);
    } finally {
      btn.disabled = false;
    }
  }

  async function populateApiSettings(s) {
    $('apiModeInput').value = s.api_mode || 'mock';
    $('apiBaseInput').value = s.scrap_api_base || '';
    $('apiKeyInput').value = '';
    $('scraperFpInput').value = s.scrap_device_fp || 'DX-DEMO0000';
    $('apiKeyHint').textContent = s.scrap_api_key_set
      ? 'A key is saved (' + (s.scrap_api_key_hint || '••••') + '). Leave blank to keep it.'
      : 'No API key saved yet.';
    $('clearApiKeyBtn').disabled = !s.scrap_api_key_set;
  }

  async function clearApiKey() {
    if (!confirm('Remove the saved scraper API key?')) return;
    try {
      var s = await api('/api/admin/settings', jsonOpts('PUT', { clear_scrap_api_key: true }));
      state.settings = s;
      await populateApiSettings(s);
      toast('Saved API key cleared.');
    } catch (e) {
      toast(e.message || 'Clear failed.', true);
    }
  }

  async function testApi() {
    var box = $('apiTestResult');
    var btn = $('testApiBtn');
    box.hidden = false;
    box.className = 'test-result';
    box.textContent = 'Testing connection…';
    btn.disabled = true;
    try {
      var data = await api('/api/admin/api-test', jsonOpts('POST', { scrap_api_base: $('apiBaseInput').value.trim() }));
      if (data.reachable) {
        box.className = 'test-result is-ok';
        box.innerHTML = '<strong>Reachable</strong> · HTTP ' + esc(data.status) + ' · ' + esc(data.ms || 0) + ' ms' +
          (data.content_type ? '<br>Type: ' + esc(data.content_type) : '') +
          (data.preview ? '<div class="mono" style="margin-top:6px;white-space:pre-wrap">' + esc(data.preview.slice(0, 220)) + '</div>' : '');
      } else {
        box.className = 'test-result is-fail';
        box.innerHTML = '<strong>Not reachable</strong> · ' + esc(data.error || 'Connection failed') + ' · ' + esc(data.ms || 0) + ' ms';
      }
    } catch (e) {
      box.className = 'test-result is-fail';
      box.textContent = e.message || 'Test failed.';
    } finally {
      btn.disabled = false;
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    var current = $('currentPwInput').value;
    var next = $('newPwInput').value;
    var confirmPw = $('confirmPwInput').value;
    if (next.length < 8) { toast('New password must be at least 8 characters.', true); return; }
    if (next !== confirmPw) { toast('New password and confirmation do not match.', true); return; }
    var btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await api('/api/admin/password', jsonOpts('POST', { current_password: current, new_password: next }));
      $('currentPwInput').value = '';
      $('newPwInput').value = '';
      $('confirmPwInput').value = '';
      state.me = Object.assign({}, state.me || { ok: true, username: 'admin' }, { default_password: false });
      updateDefaultPwBanner();
      toast('Admin password changed. Other sessions were logged out.');
    } catch (ex) {
      toast(ex.message || 'Password change failed.', true);
    } finally {
      btn.disabled = false;
    }
  }

  // ----------------------------------------------------------------- modal
  function openModal(title, bodyHtml) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = bodyHtml;
    $('modalRoot').hidden = false;
    setTimeout(function () {
      var first = $('modalBody').querySelector('input, select, textarea');
      if (first) {
        try { first.focus(); } catch (e) { /* ignore */ }
      }
    }, 50);
  }

  function closeModal() {
    var root = $('modalRoot');
    if (!root) return;
    root.hidden = true;
    var body = $('modalBody');
    if (body) body.innerHTML = '';
  }

  // ---------------------------------------------------------------- events
  function bindEvents() {
    $('adminLoginForm').addEventListener('submit', handleLogin);
    $('logoutBtn').addEventListener('click', handleLogout);
    $('refreshBtn').addEventListener('click', refreshCurrent);
    $('refreshDevicesBtn').addEventListener('click', loadDevices);
    $('applyLogFilter').addEventListener('click', function () { loadLogs().catch(function (e) { toast(e.message, true); }); });
    $('brandForm').addEventListener('submit', saveBranding);
    $('apiForm').addEventListener('submit', saveApiSettings);
    $('passwordForm').addEventListener('submit', changePassword);
    $('testApiBtn').addEventListener('click', testApi);
    $('clearApiKeyBtn').addEventListener('click', clearApiKey);
    $('logoFileInput').addEventListener('change', readLogoFile);
    $('logoUrlInput').addEventListener('input', function () {
      $('logoPreview').src = $('logoUrlInput').value.trim() || '/brand-logo.svg';
    });
    document.querySelectorAll('.nav-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        switchTab(b.getAttribute('data-tab')).catch(function (e) { toast(e.message, true); });
      });
    });

    document.addEventListener('click', function (e) {
      var target = e.target.closest ? e.target.closest('[data-goto],[data-open],[data-close-modal],[data-action],[data-copy]') : null;
      if (!target) return;
      if (target.hasAttribute('data-close-modal')) {
        closeModal();
        return;
      }
      if (target.hasAttribute('data-goto')) {
        switchTab(target.getAttribute('data-goto')).catch(function (ex) { toast(ex.message, true); });
        return;
      }
      if (target.hasAttribute('data-open')) {
        var kind = target.getAttribute('data-open');
        if (kind === 'new-user') openUserModal();
        else if (kind === 'new-key') openKeyModal();
        return;
      }
      if (target.hasAttribute('data-copy')) {
        copyText(target.getAttribute('data-copy'));
        return;
      }
      var action = target.getAttribute('data-action');
      if (!action) return;
      var id = target.getAttribute('data-id');
      if (action === 'edit-user') {
        var user = (state.users || []).find(function (u) { return u.id === id; });
        if (user) openUserModal(user);
      } else if (action === 'delete-user') {
        deleteUser(id);
      } else if (action === 'edit-key') {
        var key = (state.keys || []).find(function (k) { return k.id === id; });
        if (key) openKeyModal(key);
      } else if (action === 'reset-key') {
        resetKeyDevices(id);
      } else if (action === 'delete-key') {
        deleteKey(id);
      } else if (action === 'unbind-device') {
        unbindDevice(id);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('modalRoot').hidden) closeModal();
    });
  }

  // ------------------------------------------------------------------ init
  bindEvents();
  boot();
  setInterval(function () {
    if (!document.hidden && state.me) refreshCurrent().catch(function () {});
  }, 10000);
})();
