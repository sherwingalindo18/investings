/**
 * ============================================================
 *  PALUWAGAN SYSTEM — Google Apps Script backend
 *  Database: Google Sheets (container-bound)
 *  Frontend: Index.html (served via doGet / HtmlService)
 *
 *  SETUP (do this once):
 *    1. Create a new Google Sheet.
 *    2. Extensions → Apps Script. Paste this file as Code.gs.
 *    3. Add an HTML file named "Index" and paste Index.html into it.
 *    4. In the editor, run the function  setupPaluwagan  once.
 *       (Authorize when prompted. It creates the sheets, a salt,
 *        and a default admin account:  admin / admin123 )
 *    5. Deploy → New deployment → Web app.
 *       Execute as: Me.  Who has access: Anyone with the link.
 *    6. Open the web app URL. Log in as admin, change data as needed.
 *
 *  ADDING MEMBERS IN BULK (typed directly into the sheet):
 *    1. In the Members tab, fill each row with the PLAIN password
 *       in column B:
 *       Username | plain password | FullName | Role | WithdrawalDate | Active
 *    2. Run  hashPlainPasswords  once. Every plain password becomes
 *       a salted hash. Already-hashed rows are skipped, so it is
 *       always safe to re-run after adding more rows.
 *
 *  SHEETS:
 *    Members:      Username | PasswordHash | FullName | Role | WithdrawalDate | Active
 *    Transactions: Timestamp | Username | Type | Amount | RecordedBy | Note
 *
 *  Balances are always computed from the Transactions ledger
 *  (sum of HULOG minus sum of WITHDRAWAL), so the sheet itself
 *  is the single source of truth.
 * ============================================================
 */

var SHEET_MEMBERS = 'Members';
var SHEET_TXNS = 'Transactions';
var TOKEN_TTL_SECONDS = 21600; // 6 hours

/* ---------------------------------------------------------- */
/*  WEB APP ENTRY                                              */
/* ---------------------------------------------------------- */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Paluwagan')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------------------------------------------------------- */
/*  ONE-TIME SETUP                                             */
/* ---------------------------------------------------------- */

function setupPaluwagan() {
  var ss = SpreadsheetApp.getActive();

  ensureSalt_();

  // Members sheet
  var m = ss.getSheetByName(SHEET_MEMBERS);
  if (!m) {
    m = ss.insertSheet(SHEET_MEMBERS);
    m.appendRow(['Username', 'PasswordHash', 'FullName', 'Role', 'WithdrawalDate', 'Active', 'Photo']);
    m.setFrozenRows(1);
    m.getRange('1:1').setFontWeight('bold');
    // Default admin — CHANGE THIS PASSWORD after first login test
    m.appendRow(['admin', hashPassword_('admin', 'admin123'), 'System Admin', 'admin', '', 'YES']);
  }

  // Transactions sheet
  var t = ss.getSheetByName(SHEET_TXNS);
  if (!t) {
    t = ss.insertSheet(SHEET_TXNS);
    t.appendRow(['Timestamp', 'Username', 'Type', 'Amount', 'RecordedBy', 'Note']);
    t.setFrozenRows(1);
    t.getRange('1:1').setFontWeight('bold');
  }

  // Remove the default "Sheet1" if it is empty
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 2) {
    ss.deleteSheet(s1);
  }

  Logger.log('Setup complete. Default admin login: admin / admin123');
}

/* ---------------------------------------------------------- */
/*  BULK PASSWORD CONVERTER                                    */
/*  Type plain passwords in Members column B, then run this.   */
/* ---------------------------------------------------------- */

function hashPlainPasswords() {
  ensureSalt_();

  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_MEMBERS);
  if (!sheet) {
    Logger.log('No "' + SHEET_MEMBERS + '" tab found — check the tab name.');
    return;
  }

  var values = sheet.getDataRange().getValues();
  var updated = 0;

  for (var i = 1; i < values.length; i++) {
    var username = String(values[i][0] || '').trim().toLowerCase();
    var pass = String(values[i][1] || '').trim();
    if (!username || !pass) continue;

    // Skip rows already hashed (64-char hex string)
    if (/^[0-9a-f]{64}$/.test(pass)) continue;

    if (pass.length < 6) {
      Logger.log('SKIPPED "' + username + '" — password must be at least 6 characters.');
      continue;
    }

    sheet.getRange(i + 1, 2).setValue(hashPassword_(username, pass));
    sheet.getRange(i + 1, 1).setValue(username); // normalize to lowercase
    updated++;
  }
  Logger.log('Done. Hashed ' + updated + ' password(s).');
}

/* ---------------------------------------------------------- */
/*  AUTH                                                       */
/* ---------------------------------------------------------- */

function ensureSalt_() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) {
    props.setProperty('SALT', Utilities.getUuid() + Utilities.getUuid());
  }
}

function hashPassword_(username, password) {
  var salt = PropertiesService.getScriptProperties().getProperty('SALT') || '';
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    username.toLowerCase() + ':' + password + ':' + salt,
    Utilities.Charset.UTF_8
  );
  return raw.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function apiLogin(username, password) {
  username = String(username || '').trim().toLowerCase();
  password = String(password || '');
  if (!username || !password) {
    return { ok: false, error: 'Enter your username and password.' };
  }

  var member = findMember_(username);
  if (!member || member.active !== 'YES') {
    return { ok: false, error: 'Wrong username or password.' };
  }
  if (member.hash !== hashPassword_(username, password)) {
    return { ok: false, error: 'Wrong username or password.' };
  }

  var token = Utilities.getUuid();
  CacheService.getScriptCache().put(
    'tok_' + token,
    JSON.stringify({ u: member.username, role: member.role, name: member.name }),
    TOKEN_TTL_SECONDS
  );
  return { ok: true, token: token, role: member.role, name: member.name, username: member.username };
}

function requireSession_(token) {
  var raw = CacheService.getScriptCache().get('tok_' + String(token || ''));
  if (!raw) return null;
  return JSON.parse(raw);
}

function apiLogout(token) {
  CacheService.getScriptCache().remove('tok_' + String(token || ''));
  return { ok: true };
}

/* ---------------------------------------------------------- */
/*  DATA HELPERS                                               */
/* ---------------------------------------------------------- */

function getMembersData_() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_MEMBERS);
  var values = sheet.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0]) continue;
    out.push({
      row: i + 1,
      username: String(r[0]).trim().toLowerCase(),
      hash: String(r[1]),
      name: String(r[2]),
      role: String(r[3]).trim().toLowerCase(),
      date: normalizeDate_(r[4]),
      active: String(r[5]).trim().toUpperCase(),
      photo: String(r[6] || '')
    });
  }
  return out;
}

function findMember_(username) {
  var members = getMembersData_();
  for (var i = 0; i < members.length; i++) {
    if (members[i].username === username) return members[i];
  }
  return null;
}

function normalizeDate_(v) {
  if (!v) return '';
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(v).trim();
}

function getBalances_() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_TXNS);
  var values = sheet.getDataRange().getValues();
  var balances = {};
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var user = String(r[1]).trim().toLowerCase();
    if (!user) continue;
    var amt = Number(r[3]) || 0;
    var type = String(r[2]).trim().toUpperCase();
    if (!balances[user]) balances[user] = 0;
    balances[user] += (type === 'WITHDRAWAL') ? -amt : amt;
  }
  return balances;
}

function getTransactionsFor_(username, limit) {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_TXNS);
  var values = sheet.getDataRange().getValues();
  var out = [];
  for (var i = values.length - 1; i >= 1 && out.length < limit; i--) {
    var r = values[i];
    if (String(r[1]).trim().toLowerCase() !== username) continue;
    out.push({
      when: normalizeTimestamp_(r[0]),
      type: String(r[2]).trim().toUpperCase(),
      amount: Number(r[3]) || 0,
      by: String(r[4] || ''),
      note: String(r[5] || '')
    });
  }
  return out;
}

function normalizeTimestamp_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'MMM d, yyyy h:mm a');
  }
  return String(v);
}

/**
 * The next person due to withdraw: any ACTIVE participant (a member, OR an
 * admin who has joined the pool) with the earliest WithdrawalDate that is
 * today or later. An admin only enters the rotation once they set their own
 * withdrawal date, so admins who don't contribute are unaffected.
 * Returns { name, date } or null when the cycle is finished.
 */
function getNextToWithdraw_() {
  var tz = Session.getScriptTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var candidates = getMembersData_().filter(function (m) {
    return m.active === 'YES' && m.date && m.date >= today;
  });
  if (candidates.length === 0) return null;
  candidates.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  return { name: candidates[0].name, date: candidates[0].date };
}

/* ---------------------------------------------------------- */
/*  MEMBER API                                                 */
/* ---------------------------------------------------------- */

function apiGetMemberData(token) {
  var s = requireSession_(token);
  if (!s) return { ok: false, error: 'SESSION_EXPIRED' };

  var member = findMember_(s.u);
  if (!member) return { ok: false, error: 'Account not found.' };

  var balances = getBalances_();
  return {
    ok: true,
    name: member.name,
    photo: member.photo,
    balance: balances[member.username] || 0,
    withdrawalDate: member.date || '',
    next: getNextToWithdraw_(),           // name + date only — never the amount
    history: getTransactionsFor_(member.username, 25)
  };
}

/* ---------------------------------------------------------- */
/*  ADMIN API                                                  */
/* ---------------------------------------------------------- */

function requireAdmin_(token) {
  var s = requireSession_(token);
  if (!s) return { error: { ok: false, error: 'SESSION_EXPIRED' } };
  if (s.role !== 'admin') return { error: { ok: false, error: 'Admins only.' } };
  return { session: s };
}

function apiGetAdminData(token) {
  var gate = requireAdmin_(token);
  if (gate.error) return gate.error;

  var balances = getBalances_();
  // Participants shown on the admin dashboard: every member, plus the
  // logged-in admin themselves so they can contribute their own hulog and
  // take a withdrawal turn. Other admins are not exposed to each other.
  var members = getMembersData_()
    .filter(function (m) { return m.role === 'member' || m.username === gate.session.u; })
    .map(function (m) {
      return {
        username: m.username,
        name: m.name,
        date: m.date,
        active: m.active === 'YES',
        photo: m.photo,
        balance: balances[m.username] || 0,
        isAdmin: m.role === 'admin',
        isSelf: m.username === gate.session.u
      };
    });
  members.sort(function (a, b) { return (a.date || '9999') < (b.date || '9999') ? -1 : 1; });

  var total = 0;
  members.forEach(function (m) { if (m.active) total += m.balance; });

  var me = findMember_(gate.session.u);
  return {
    ok: true, members: members, next: getNextToWithdraw_(), totalPool: total,
    me: { name: me ? me.name : gate.session.name, photo: me ? me.photo : '' }
  };
}

function apiAddFunds(token, username, amount, note, dateStr) {
  return recordTxn_(token, username, amount, note, 'HULOG', dateStr);
}

function apiDeductFunds(token, username, amount, note, dateStr) {
  return recordTxn_(token, username, amount, note, 'WITHDRAWAL', dateStr);
}

/**
 * dateStr (optional, 'yyyy-mm-dd'): the actual date of the hulog /
 * withdrawal. If it's today or blank, the exact current time is used;
 * if it's another day (backdated entry), noon of that day is stored.
 */
function txnDate_(dateStr) {
  dateStr = String(dateStr || '').trim();
  if (!dateStr) return new Date();
  var tz = Session.getScriptTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  if (dateStr === today) return new Date();
  var d = new Date(dateStr + 'T12:00:00');
  return isNaN(d.getTime()) ? new Date() : d;
}

function recordTxn_(token, username, amount, note, type, dateStr) {
  var gate = requireAdmin_(token);
  if (gate.error) return gate.error;

  username = String(username || '').trim().toLowerCase();
  amount = Number(amount);
  if (!findMember_(username)) return { ok: false, error: 'Member not found.' };
  if (!(amount > 0)) return { ok: false, error: 'Enter an amount greater than zero.' };

  if (type === 'WITHDRAWAL') {
    var bal = getBalances_()[username] || 0;
    if (amount > bal) {
      return { ok: false, error: 'Amount is more than this member\'s balance (₱' + bal.toLocaleString() + ').' };
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    SpreadsheetApp.getActive().getSheetByName(SHEET_TXNS).appendRow([
      txnDate_(dateStr), username, type, amount, gate.session.u, String(note || '')
    ]);
  } finally {
    lock.releaseLock();
  }
  return apiGetAdminData(token);
}

function apiAddMember(token, payload) {
  var gate = requireAdmin_(token);
  if (gate.error) return gate.error;

  var username = String(payload.username || '').trim().toLowerCase();
  var name = String(payload.name || '').trim();
  var password = String(payload.password || '');
  var date = String(payload.date || '').trim();

  if (!/^[a-z0-9_.-]{3,20}$/.test(username)) {
    return { ok: false, error: 'Username: 3–20 characters, letters/numbers/._- only.' };
  }
  if (!name) return { ok: false, error: 'Enter the member\'s full name.' };
  if (password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
  if (findMember_(username)) return { ok: false, error: 'That username is already taken.' };

  SpreadsheetApp.getActive().getSheetByName(SHEET_MEMBERS).appendRow([
    username, hashPassword_(username, password), name, 'member', date, 'YES', ''
  ]);
  return apiGetAdminData(token);
}

/* ---------------------------------------------------------- */
/*  ACCOUNT SETTINGS (any logged-in user)                      */
/* ---------------------------------------------------------- */

var PHOTO_MAX_CHARS = 45000; // stays under the 50k Google Sheets cell limit

/**
 * Change your own password. Requires the current password.
 */
function apiChangePassword(token, currentPass, newPass) {
  var s = requireSession_(token);
  if (!s) return { ok: false, error: 'SESSION_EXPIRED' };

  var member = findMember_(s.u);
  if (!member) return { ok: false, error: 'Account not found.' };
  if (member.hash !== hashPassword_(s.u, String(currentPass || ''))) {
    return { ok: false, error: 'Current password is wrong.' };
  }
  if (String(newPass || '').length < 6) {
    return { ok: false, error: 'New password must be at least 6 characters.' };
  }

  SpreadsheetApp.getActive()
    .getSheetByName(SHEET_MEMBERS)
    .getRange(member.row, 2)
    .setValue(hashPassword_(s.u, String(newPass)));
  return { ok: true };
}

/**
 * Set a profile photo (small base64 data URL, resized client-side).
 * - No username: sets YOUR OWN photo (any logged-in user).
 * - With username: sets that member's photo (admins only).
 */
function apiSetPhoto(token, dataUrl, username) {
  var s = requireSession_(token);
  if (!s) return { ok: false, error: 'SESSION_EXPIRED' };

  var target = String(username || '').trim().toLowerCase() || s.u;
  if (target !== s.u && s.role !== 'admin') {
    return { ok: false, error: 'Admins only.' };
  }

  var member = findMember_(target);
  if (!member) return { ok: false, error: 'Member not found.' };

  dataUrl = String(dataUrl || '');
  if (dataUrl && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    return { ok: false, error: 'Invalid image.' };
  }
  if (dataUrl.length > PHOTO_MAX_CHARS) {
    return { ok: false, error: 'Image too large — try a smaller photo.' };
  }

  SpreadsheetApp.getActive()
    .getSheetByName(SHEET_MEMBERS)
    .getRange(member.row, 7)
    .setValue(dataUrl);
  return { ok: true, photo: dataUrl };
}

function apiGetMemberHistory(token, username) {
  var gate = requireAdmin_(token);
  if (gate.error) return gate.error;

  var member = findMember_(String(username || '').trim().toLowerCase());
  if (!member) return { ok: false, error: 'Member not found.' };

  var balances = getBalances_();
  return {
    ok: true,
    name: member.name,
    balance: balances[member.username] || 0,
    history: getTransactionsFor_(member.username, 100)
  };
}

function apiUpdateWithdrawalDate(token, username, date) {
  var gate = requireAdmin_(token);
  if (gate.error) return gate.error;

  var member = findMember_(String(username || '').trim().toLowerCase());
  if (!member) return { ok: false, error: 'Member not found.' };

  SpreadsheetApp.getActive()
    .getSheetByName(SHEET_MEMBERS)
    .getRange(member.row, 5)
    .setValue(String(date || '').trim());
  return apiGetAdminData(token);
}
