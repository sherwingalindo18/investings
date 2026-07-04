/* ============================================================
 *  LOCAL DEV MOCK for google.script.run
 *  ------------------------------------------------------------
 *  The real backend (paluwagan/Code.gs) only runs inside Google
 *  Apps Script. This file re-implements the same API surface in
 *  the browser so you can run and edit the site locally without
 *  deploying. Data is kept in localStorage (the browser stands in
 *  for the Google Sheet). Nothing here ships to Apps Script — it
 *  is only injected by dev/server.js.
 *
 *  Keep the function signatures in sync with Code.gs. If you add
 *  or change a server endpoint there, mirror it here so the local
 *  preview keeps working.
 * ============================================================ */
(function () {
  'use strict';

  var STORE_KEY = 'paluwagan_dev_db_v1';
  var TOKENS = {}; // in-memory sessions (cleared on reload, like CacheService)

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return seed();
  }
  function save(db) {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  }
  function seed() {
    // Mirrors setupPaluwagan() + the sample members from the README.
    var db = {
      members: [
        { username: 'admin', password: 'admin123', name: 'System Admin', role: 'admin', date: '', active: 'YES', photo: '' },
        { username: 'maria', password: 'maria123', name: 'Maria Santos', role: 'member', date: futureISO(7),  active: 'YES', photo: '' },
        { username: 'jose',  password: 'jose123',  name: 'Jose Rizal',   role: 'member', date: futureISO(21), active: 'YES', photo: '' },
        { username: 'ana',   password: 'ana123',   name: 'Ana Cruz',     role: 'member', date: futureISO(35), active: 'YES', photo: '' }
      ],
      txns: [
        // A little starter history so balances aren't all zero.
        { ts: daysAgo(20), username: 'maria', type: 'HULOG', amount: 500, by: 'admin', note: 'Week 1 hulog' },
        { ts: daysAgo(13), username: 'maria', type: 'HULOG', amount: 500, by: 'admin', note: 'Week 2 hulog' },
        { ts: daysAgo(20), username: 'jose',  type: 'HULOG', amount: 500, by: 'admin', note: 'Week 1 hulog' },
        { ts: daysAgo(13), username: 'ana',   type: 'HULOG', amount: 500, by: 'admin', note: 'Week 1 hulog' }
      ]
    };
    save(db);
    return db;
  }

  /* ---------- date helpers (match Code.gs formatting) ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO() { return isoOf(new Date()); }
  function futureISO(days) { var d = new Date(); d.setDate(d.getDate() + days); return isoOf(d); }
  function daysAgo(days) { var d = new Date(); d.setDate(d.getDate() - days); return d.getTime(); }
  function fmtTs(ms) {
    var d = new Date(ms);
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ' ' + h + ':' + pad(d.getMinutes()) + ' ' + ap;
  }

  /* ---------- domain helpers (mirror Code.gs) ---------- */
  function findMember(db, username) {
    username = String(username || '').trim().toLowerCase();
    for (var i = 0; i < db.members.length; i++) {
      if (db.members[i].username === username) return db.members[i];
    }
    return null;
  }
  function balances(db) {
    var b = {};
    db.txns.forEach(function (t) {
      var u = String(t.username).trim().toLowerCase();
      b[u] = (b[u] || 0) + (t.type === 'WITHDRAWAL' ? -t.amount : t.amount);
    });
    return b;
  }
  function historyFor(db, username, limit) {
    var out = [];
    for (var i = db.txns.length - 1; i >= 0 && out.length < limit; i--) {
      var t = db.txns[i];
      if (String(t.username).trim().toLowerCase() !== username) continue;
      out.push({ when: fmtTs(t.ts), type: t.type, amount: t.amount, by: t.by || '', note: t.note || '' });
    }
    return out;
  }
  function nextToWithdraw(db) {
    var today = todayISO();
    // Any active participant with a date — members and admins who joined the pool.
    var cands = db.members.filter(function (m) {
      return String(m.active).toUpperCase() === 'YES' && m.date && m.date >= today;
    });
    if (!cands.length) return null;
    cands.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return { name: cands[0].name, date: cands[0].date };
  }
  function session(token) { return TOKENS[token] || null; }
  function requireAdmin(token) {
    var s = session(token);
    if (!s) return { error: { ok: false, error: 'SESSION_EXPIRED' } };
    if (s.role !== 'admin') return { error: { ok: false, error: 'Admins only.' } };
    return { session: s };
  }
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  /* ============================================================
   *  API — one function per Code.gs endpoint the frontend calls
   * ============================================================ */
  var API = {
    apiLogin: function (username, password) {
      var db = load();
      username = String(username || '').trim().toLowerCase();
      password = String(password || '');
      if (!username || !password) return { ok: false, error: 'Enter your username and password.' };
      var m = findMember(db, username);
      if (!m || String(m.active).toUpperCase() !== 'YES') return { ok: false, error: 'Wrong username or password.' };
      if (m.password !== password) return { ok: false, error: 'Wrong username or password.' };
      var token = uuid();
      TOKENS[token] = { u: m.username, role: m.role, name: m.name };
      return { ok: true, token: token, role: m.role, name: m.name, username: m.username };
    },

    apiLogout: function (token) { delete TOKENS[token]; return { ok: true }; },

    apiGetMemberData: function (token) {
      var s = session(token);
      if (!s) return { ok: false, error: 'SESSION_EXPIRED' };
      var db = load();
      var m = findMember(db, s.u);
      if (!m) return { ok: false, error: 'Account not found.' };
      return {
        ok: true, name: m.name, photo: m.photo,
        balance: balances(db)[m.username] || 0,
        withdrawalDate: m.date || '',
        next: nextToWithdraw(db),
        history: historyFor(db, m.username, 25)
      };
    },

    apiGetAdminData: function (token) {
      var gate = requireAdmin(token);
      if (gate.error) return gate.error;
      var db = load();
      var bal = balances(db);
      // Members plus the logged-in admin, so the admin can contribute too.
      var members = db.members.filter(function (m) {
        return m.role === 'member' || m.username === gate.session.u;
      }).map(function (m) {
        return { username: m.username, name: m.name, date: m.date, active: String(m.active).toUpperCase() === 'YES', photo: m.photo, balance: bal[m.username] || 0, isAdmin: m.role === 'admin', isSelf: m.username === gate.session.u };
      });
      members.sort(function (a, b) { return (a.date || '9999') < (b.date || '9999') ? -1 : 1; });
      var total = 0;
      members.forEach(function (m) { if (m.active) total += m.balance; });
      var me = findMember(db, gate.session.u);
      return { ok: true, members: members, next: nextToWithdraw(db), totalPool: total, me: { name: me ? me.name : gate.session.name, photo: me ? me.photo : '' } };
    },

    apiAddFunds:    function (token, username, amount, note, dateStr) { return recordTxn(token, username, amount, note, 'HULOG', dateStr); },
    apiDeductFunds: function (token, username, amount, note, dateStr) { return recordTxn(token, username, amount, note, 'WITHDRAWAL', dateStr); },

    apiAddMember: function (token, payload) {
      var gate = requireAdmin(token);
      if (gate.error) return gate.error;
      var db = load();
      var username = String(payload.username || '').trim().toLowerCase();
      var name = String(payload.name || '').trim();
      var password = String(payload.password || '');
      var date = String(payload.date || '').trim();
      if (!/^[a-z0-9_.-]{3,20}$/.test(username)) return { ok: false, error: 'Username: 3–20 characters, letters/numbers/._- only.' };
      if (!name) return { ok: false, error: 'Enter the member\'s full name.' };
      if (password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
      if (findMember(db, username)) return { ok: false, error: 'That username is already taken.' };
      db.members.push({ username: username, password: password, name: name, role: 'member', date: date, active: 'YES', photo: '' });
      save(db);
      return API.apiGetAdminData(token);
    },

    apiChangePassword: function (token, currentPass, newPass) {
      var s = session(token);
      if (!s) return { ok: false, error: 'SESSION_EXPIRED' };
      var db = load();
      var m = findMember(db, s.u);
      if (!m) return { ok: false, error: 'Account not found.' };
      if (m.password !== String(currentPass || '')) return { ok: false, error: 'Current password is wrong.' };
      if (String(newPass || '').length < 6) return { ok: false, error: 'New password must be at least 6 characters.' };
      m.password = String(newPass);
      save(db);
      return { ok: true };
    },

    apiSetPhoto: function (token, dataUrl, username) {
      var s = session(token);
      if (!s) return { ok: false, error: 'SESSION_EXPIRED' };
      var target = String(username || '').trim().toLowerCase() || s.u;
      if (target !== s.u && s.role !== 'admin') return { ok: false, error: 'Admins only.' };
      var db = load();
      var m = findMember(db, target);
      if (!m) return { ok: false, error: 'Member not found.' };
      dataUrl = String(dataUrl || '');
      if (dataUrl && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) return { ok: false, error: 'Invalid image.' };
      m.photo = dataUrl;
      save(db);
      return { ok: true, photo: dataUrl };
    },

    apiGetMemberHistory: function (token, username) {
      var gate = requireAdmin(token);
      if (gate.error) return gate.error;
      var db = load();
      var m = findMember(db, username);
      if (!m) return { ok: false, error: 'Member not found.' };
      return { ok: true, name: m.name, balance: balances(db)[m.username] || 0, history: historyFor(db, m.username, 100) };
    },

    apiUpdateWithdrawalDate: function (token, username, date) {
      var gate = requireAdmin(token);
      if (gate.error) return gate.error;
      var db = load();
      var m = findMember(db, username);
      if (!m) return { ok: false, error: 'Member not found.' };
      m.date = String(date || '').trim();
      save(db);
      return API.apiGetAdminData(token);
    }
  };

  function recordTxn(token, username, amount, note, type, dateStr) {
    var gate = requireAdmin(token);
    if (gate.error) return gate.error;
    var db = load();
    username = String(username || '').trim().toLowerCase();
    amount = Number(amount);
    if (!findMember(db, username)) return { ok: false, error: 'Member not found.' };
    if (!(amount > 0)) return { ok: false, error: 'Enter an amount greater than zero.' };
    if (type === 'WITHDRAWAL') {
      var bal = balances(db)[username] || 0;
      if (amount > bal) return { ok: false, error: 'Amount is more than this member\'s balance (₱' + bal.toLocaleString() + ').' };
    }
    var ts;
    dateStr = String(dateStr || '').trim();
    if (!dateStr || dateStr === todayISO()) ts = Date.now();
    else { var d = new Date(dateStr + 'T12:00:00'); ts = isNaN(d.getTime()) ? Date.now() : d.getTime(); }
    db.txns.push({ ts: ts, username: username, type: type, amount: amount, by: gate.session.u, note: String(note || '') });
    save(db);
    return API.apiGetAdminData(token);
  }

  /* ============================================================
   *  google.script.run shim
   *  Builder pattern: .withSuccessHandler().withFailureHandler().fn(args)
   * ============================================================ */
  function makeRunner() {
    var onSuccess = function () {}, onFailure = function () {};
    var runner = {
      withSuccessHandler: function (fn) { onSuccess = fn || onSuccess; return runner; },
      withFailureHandler: function (fn) { onFailure = fn || onFailure; return runner; },
      withUserObject: function () { return runner; }
    };
    Object.keys(API).forEach(function (name) {
      runner[name] = function () {
        var args = Array.prototype.slice.call(arguments);
        // async, like the real google.script.run
        setTimeout(function () {
          try { onSuccess(API[name].apply(null, args)); }
          catch (e) { onFailure(e); }
        }, 120);
      };
    });
    return runner;
  }

  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = makeRunner();
  // google.script.run returns a fresh runner per chain in Apps Script; emulate that:
  Object.defineProperty(window.google.script, 'run', { get: makeRunner });

  console.info('[paluwagan] local dev mock active. Logins: admin/admin123, maria/maria123, jose/jose123, ana/ana123. Data in localStorage key "' + STORE_KEY + '".');
})();
