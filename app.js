/* Charis Attendance - Charis Missionary Church KZN
   Works offline. Records live on this phone; each branch exports a CSV after every service. */
(function () {
  'use strict';

  /* ---------- settings you may want to change ---------- */
  const DEFAULT_BRANCHES = [{ name: 'Durban', prefix: 'DBN' }, { name: 'Molweni', prefix: 'MOL' }, { name: 'Mbumbulu', prefix: 'MBU' }];
  const BRANCHES = [], PREFIX = {};   /* filled from the saved branch list (the Administrator can add branches) */
  const COMBINED = 'Combined Gathering';
  const AGE_GROUPS = ['Sunday School', 'Youth', 'Adult'];
  const SS_MAX_AGE = 12;      // up to this age = Sunday School (to be confirmed by the church)
  const YOUTH_MAX_AGE = 35;   // up to this age = Youth, older = Adult (to be confirmed)
  const ADMIN = 'Administrator';
  /* Kinds of gathering that can be recorded. Edit this list to add more (for example a cell group name). The first one is the main service. */
  const GATHERINGS = ['Sunday Service', "Manna's Prayer", 'Bible Study', 'Home Cell'];
  const MAIN = GATHERINGS[0];
  const DAY_DEFAULT = { 0: 'Sunday Service', 2: 'Bible Study', 6: "Manna's Prayer" };   // 0=Sunday, 2=Tuesday, 6=Saturday
  const defaultG = (d) => DAY_DEFAULT[new Date(d + 'T12:00:00').getDay()] || MAIN;
  /* Optional access codes. Leave '' for no code. If you set a code, people must type it to create an account for that branch.
     (A deterrent only: the code is visible to anyone who reads this file.) */
  const ACCESS_CODES = { 'Durban': '', 'Molweni': '', 'Mbumbulu': '', 'Combined Gathering': '', 'Administrator': '' };
  const KEY = 'charis_attendance_v1';
  const VERSE = 'For the grace of God that brings salvation has appeared to all men.';

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => ymd(new Date());
  const longDate = (s) => new Date(s.split('|')[0] + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDate = (s) => new Date(s.split('|')[0] + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });

  /* ---------- state ---------- */
  let S = load(); syncBranches();
  const session = { ok: false, wel: 'start', fails: 0, lockUntil: 0 };
  const ui = { tab: 'attendance', date: today(), g: defaultG(today()), q: '', filter: 'all', mq: '' };
  const ses = () => ui.date + '|' + ui.g;
  const slab = (k) => shortDate(k) + ' · ' + (k.split('|')[1] || MAIN);

  function blank() { return { branches: DEFAULT_BRANCHES.map((b) => Object.assign({}, b)), setup: null, accounts: [], members: [], marks: {}, visitors: [], n: 1, lastExport: 0, admin: { att: {}, mem: {}, files: [] } }; }
  function norm(d) {
    d.admin = d.admin || { att: {}, mem: {}, files: [] };
    if (!d.branches || !d.branches.length) d.branches = DEFAULT_BRANCHES.map((b) => Object.assign({}, b));
    d.accounts = d.accounts || [];
    if (d.setup && !d.accounts.length) d.accounts = [d.setup];
    d.setup = null;
    d.marks = d.marks || {}; d.visitors = d.visitors || [];
    Object.keys(d.marks).forEach((k) => { if (k.indexOf('|') < 0) { d.marks[k + '|' + MAIN] = d.marks[k]; delete d.marks[k]; } });
    return d;
  }
  const ser = () => JSON.stringify(Object.assign({}, S, { setup: null }));
  function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.members) return norm(d); } catch (e) {} return blank(); }
  function syncBranches() { BRANCHES.length = 0; Object.keys(PREFIX).forEach((k) => delete PREFIX[k]); S.branches.forEach((b) => { BRANCHES.push(b.name); PREFIX[b.name] = b.prefix; }); }
  function addBranch(name) {
    name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!name) return null;
    const ex = BRANCHES.find((b) => b.toLowerCase() === name.toLowerCase()); if (ex) return ex;
    if ([COMBINED, ADMIN, 'Other church'].some((x) => x.toLowerCase() === name.toLowerCase())) return null;
    let base = name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(); if (base.length < 2) base = (base + 'XXX').slice(0, 3);
    let p = base, n = 2; while (S.branches.some((b) => b.prefix === p)) p = base + (n++);
    S.branches.push({ name, prefix: p }); syncBranches(); return name;
  }
  function save() { syncBranches(); try { localStorage.setItem(KEY, ser()); } catch (e) { toast('Could not save. Is the phone storage full?'); } }
  function nid() { return 'v' + Date.now().toString(36) + (S.n++); }

  /* ---------- helpers ---------- */
  const isCombined = () => S.setup && S.setup.branch === COMBINED;
  const myBranch = () => S.setup.branch;
  function mine() { return isCombined() ? S.members : S.members.filter((m) => m.branch === myBranch()); }
  function visible() { return mine().filter((m) => !m.left); }
  const onDate = (d) => mine().filter((m) => !m.left || m.left >= d.split('|')[0]);
  function nextId(branch) {
    const p = PREFIX[branch]; let max = 0;
    S.members.forEach((m) => { if (m.id.startsWith(p + '-')) max = Math.max(max, parseInt(m.id.slice(p.length + 1), 10) || 0); });
    return p + '-' + String(max + 1).padStart(4, '0');
  }
  function ageGroupFor(dob) {
    if (!dob) return '';
    const b = new Date(dob + 'T12:00:00'), n = new Date();
    let a = n.getFullYear() - b.getFullYear();
    if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
    return a <= SS_MAX_AGE ? 'Sunday School' : a <= YOUTH_MAX_AGE ? 'Youth' : 'Adult';
  }
  const markOf = (date, id) => (S.marks[date] || {})[id] || '';
  function setMark(date, id, v) {
    S.marks[date] = S.marks[date] || {};
    if (!v) delete S.marks[date][id]; else S.marks[date][id] = v;
    if (!Object.keys(S.marks[date]).length) delete S.marks[date];
    S.lastMark = Date.now(); save();
  }
  function counts(date) {
    const mem = onDate(date); let p = 0, a = 0;
    mem.forEach((m) => { const v = markOf(date, m.id); if (v === 'P') p++; else if (v === 'A') a++; });
    const vis = S.visitors.filter((v) => v.date + '|' + (v.g || MAIN) === date);
    const cross = vis.filter((v) => v.home !== myBranch()).length;
    return { reg: mem.length, p, a, n: mem.length - p - a, vis: vis.length, cross };
  }
  async function sha(t) {
    if (window.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
      return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return 'f' + h;
  }
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400); }

  /* ---------- CSV ---------- */
  const csvCell = (v) => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const toCSV = (rows) => '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  function parseCSV(text) {
    text = text.replace(/^\ufeff/, ''); const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }
  async function outFile(name, text, mime, forceSave) {
    const blob = new Blob([text], { type: mime });
    if (!forceSave && window.File && navigator.canShare) {
      try {
        const file = new File([blob], name, { type: mime });
        if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; }
      } catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true;
  }
  const branchTag = () => (isCombined() ? 'Combined' : myBranch());

  function attendanceRows(keys) {
    const rows = [['ServiceDate', 'Gathering', 'RecordingBranch', 'MemberID', 'FullName', 'HomeBranch', 'AgeGroup', 'Status', 'Type', 'RecordedBy']];
    keys.forEach((k) => {
      const d = k.split('|')[0], g = k.split('|')[1] || MAIN;
      mine().filter((m) => !m.left || m.left >= d).forEach((m) => {
        const v = markOf(k, m.id);
        rows.push([d, g, branchTag(), m.id, m.name, m.branch, m.age, v === 'P' ? 'Present' : v === 'A' ? 'Absent' : 'Not marked', 'Member', S.setup.name]);
      });
      S.visitors.filter((v) => v.date + '|' + (v.g || MAIN) === k).forEach((v) => rows.push([d, g, branchTag(), 'VISITOR', v.name, v.home, '', 'Present', 'Visitor', S.setup.name]));
    });
    return rows;
  }
  const serviceDates = () => Array.from(new Set(Object.keys(S.marks).concat(S.visitors.map((v) => v.date + '|' + (v.g || MAIN))))).sort();
  function weekPack(from, to) {
    const keys = serviceDates().filter((k) => { const d = k.split('|')[0]; return d >= from && d <= to; });
    if (!keys.length) return null;
    const mrows = [['MemberID', 'FullName', 'Gender', 'DateOfBirth', 'AgeGroup', 'HomeBranch', 'Contact', 'LeftDate']].concat(mine().map((m) => [m.id, m.name, m.gender, m.dob, m.age, m.branch, m.phone, m.left || '']));
    const man = { app: 'charis-attendance', version: 2, branch: branchTag(), from, to, created: new Date().toISOString(), recordedBy: S.setup.name, membersComplete: !isCombined(), gatherings: Array.from(new Set(keys.map((k) => k.split('|')[1]))) };
    return zip([{ name: 'manifest.json', data: JSON.stringify(man, null, 1) }, { name: 'attendance.csv', data: toCSV(attendanceRows(keys)) }, { name: 'members.csv', data: toCSV(mrows) }]);
  }
  const fileG = (g) => g.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* ---------- sample data (?demo=1) ---------- */
  function seedDemo() {
    const first = ['Thando', 'Sipho', 'Nomsa', 'Bheki', 'Zanele', 'Lungile', 'Mandla', 'Thabo', 'Nokuthula', 'Sbu', 'Ayanda', 'Busisiwe', 'Sandile', 'Nonhlanhla', 'Mthunzi', 'Palesa', 'Lwazi', 'Zodwa', 'Siyabonga', 'Thuli', 'Musa', 'Andile', 'Phumzile', 'Jabu', 'Nandi', 'Vusi', 'Khanyisile', 'Themba', 'Ntombi', 'Sizwe', 'Lindiwe', 'Bongani', 'Precious', 'Nkosi', 'Fezile', 'Londiwe'];
    const last = ['Mkhize', 'Dlamini', 'Ndlovu', 'Zulu', 'Khumalo', 'Ngcobo', 'Cele', 'Shange', 'Mthembu', 'Nxumalo', 'Biyela', 'Sithole'];
    const plan = [['Durban', 14], ['Molweni', 12], ['Mbumbulu', 10]]; let k = 0;
    S.setup = { name: 'Sample Worker', branch: 'Durban', salt: 's', pin: null }; S.accounts = [S.setup];
    plan.forEach(([b, cnt]) => {
      for (let i = 0; i < cnt; i++, k++) {
        S.members.push({ id: PREFIX[b] + '-' + String(i + 1).padStart(4, '0'), name: first[k % first.length] + ' ' + last[(k * 5) % last.length], gender: k % 2 ? 'Female' : 'Male', dob: '', age: AGE_GROUPS[k % 7 === 0 ? 0 : k % 5 === 0 ? 1 : (k % 3 === 0 ? 1 : 2)], branch: b, phone: '07' + (1 + k % 8) + ' ' + String(100 + k * 7).slice(-3) + ' ' + String(1000 + k * 37).slice(-4) });
      }
    });
    const sundays = []; const d = new Date(); d.setDate(d.getDate() - d.getDay());
    for (let i = 0; i < 4; i++) { sundays.push(ymd(d)); d.setDate(d.getDate() - 7); }
    S.members.forEach((m, i) => { m.__i = i; });
    sundays.forEach((sd, si) => {
      S.members.filter((m) => m.branch === 'Durban').forEach((m, i) => {
        if (si === 0 && i > 8) return;               // latest service only partly marked
        const k = sd + '|' + MAIN; S.marks[k] = S.marks[k] || {};
        S.marks[k][m.id] = (i * 7 + si * 3) % 6 === 0 ? 'A' : 'P';
      });
    });
    (function () { const sat = new Date(sundays[0] + 'T12:00:00'); sat.setDate(sat.getDate() - 1); const sk = ymd(sat) + "|Manna's Prayer"; S.marks[sk] = {}; S.members.filter((m) => m.branch === 'Durban').forEach((m, i) => { if (i < 7) S.marks[sk][m.id] = i % 5 === 0 ? 'A' : 'P'; }); })();
    S.visitors.push({ id: 'vz1', g: MAIN, date: sundays[0], name: 'Visitor from Molweni', home: 'Molweni', phone: '', ts: Date.now() });
    S.members.forEach((m) => delete m.__i);
    ui.date = sundays[0]; save();
  }

  const branchOpts = () => BRANCHES.map((b) => '<option>' + esc(b) + '</option>').join('') + (session.adm ? '<option>' + ADMIN + '</option>' : '');
  /* ---------- welcome / sign in ---------- */
  function renderWelcome() {
    const w = session.wel; let body = '';
    const verse = '<div class="verse"><p>“' + esc(VERSE) + '”</p><small>Titus 2:11 (NKJV)</small></div>';
    if (w === 'setup') {
      body = '<h3 style="margin-top:0">Create account</h3><form id="setupForm" autocomplete="off">' +
        '<label>Your full name</label><input name="name" required>' +
        '<label>Which branch is this phone for?</label><select name="branch">' + branchOpts() + '</select>' +
        '<div id="codewrap"' + (ACCESS_CODES[BRANCHES[0]] ? '' : ' hidden') + '><label>Access code</label><input name="code" autocomplete="off"></div>' +
        '<label>Create a 6-digit PIN</label><div class="pw"><input class="pin" type="password" name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required><button type="button" class="eye" data-act="eye">Show</button></div><div class="err" id="pinerr" style="min-height:0;margin-top:4px"></div>' +
        '<label>Confirm PIN</label><div class="pw"><input class="pin" type="password" name="pin2" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required><button type="button" class="eye" data-act="eye">Show</button></div>' +
        '<div class="err" id="err"></div><button class="btn">Create account</button></form>' +
        '<button class="link" data-act="wel-back" style="color:#666">Back</button>';
    } else if (w === 'login' && S.accounts.length) {
      const all = S.accounts.map((a, i) => ({ a, i })), shown = all.filter((x) => session.adm || x.a.branch !== ADMIN), L = shown.length ? shown : all;
      body = '<form id="loginForm">' + (L.length > 1 ? '<label>Account</label><select name="acct">' + L.map((x) => '<option value="' + x.i + '">' + esc(x.a.name) + ' · ' + esc(x.a.branch) + '</option>').join('') + '</select><label>PIN</label>' : '<input type="hidden" name="acct" value="' + L[0].i + '"><label>' + esc(L[0].a.name) + ' · ' + esc(L[0].a.branch) + '</label>') + '<div class="pw"><input class="pin" type="password" name="pin" inputmode="numeric" maxlength="6" placeholder="PIN" autofocus required><button type="button" class="eye" data-act="eye">Show</button></div><div class="err" id="err"></div><button class="btn">Sign in</button></form>' +
        '<div class="row" style="justify-content:space-between"><button class="link" data-act="wel-back" style="color:#666">Back</button><button class="link" data-act="forgot" style="color:#666">Forgot PIN?</button></div>';
    } else {
      body = verse + '<button class="btn" data-act="wel-login">Sign in</button><button class="btn line" data-act="wel-setup">Create account</button>';
    }
    $('#app').innerHTML = '<div class="wel"><div class="top"><img class="lg" src="logo.png" alt="Charis Missionary Church KwaZulu Natal"><img class="ld" src="leaders.jpg" alt="Our spiritual leaders"></div>' +
      '<div class="ttl"><h1>Attendance</h1><p>Charis Missionary Church · KwaZulu Natal</p></div><div class="body">' + body + '</div></div>';
  }

  /* ---------- main shell ---------- */
  const TABS = [['attendance', '✅', 'Attendance'], ['members', '👥', 'Members'], ['overview', '📊', 'Overview'], ['more', '⚙️', 'More']];
  function renderMain() {
    $('#app').innerHTML =
      '<div class="hdr"><b>Charis Attendance</b><span class="grow"></span><button data-act="lock">Sign out</button></div>' +
      '<div class="sub"><span>' + esc(S.setup.branch) + '</span><span>' + esc(S.setup.name) + '</span></div>' +
      '<main id="view"></main><nav>' + TABS.map((t) => '<button class="' + (t[0] === ui.tab ? 'on' : '') + '" data-tab="' + t[0] + '"><i>' + t[1] + '</i>' + t[2] + '</button>').join('') + '</nav>';
    ({ attendance: vAttendance, members: vMembers, overview: vOverview, more: vMore })[ui.tab]();
  }
  function render() {
    if (!S.setup || !session.ok) return renderWelcome();
    if (isAdmin()) return renderAdmin();
    renderMain();
  }

  /* ---------- attendance ---------- */
  function vAttendance() {
    $('#view').innerHTML =
      '<div class="datebar"><div><label style="margin-top:0" id="datelab">Date</label><input type="date" id="sdate" value="' + ui.date + '"></div><div><label style="margin-top:0">Gathering</label><select id="sgath">' + GATHERINGS.map((g) => '<option value="' + esc(g) + '"' + (g === ui.g ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></div></div>' +
      '<div class="kpis" id="kpis"></div>' +
      '<div class="search"><input id="q" type="search" placeholder="Find member: name, ID or phone" value="' + esc(ui.q) + '" autocomplete="off"></div>' +
      '<div class="chips" id="chips"></div><div class="list" id="list"></div>' +
      '<div class="row wrap" style="margin-top:14px"><button class="btn line sm grow" data-act="visitor">+ Visitor from another branch</button><button class="btn dark sm grow" data-act="rest-absent">Mark the rest Absent</button></div>';
    fillAtt();
  }
  function fillAtt() {
    const c = counts(ses());
    $('#datelab').textContent = 'Date · ' + new Date(ui.date + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'long' });
    $('#kpis').innerHTML =
      '<div class="kpi"><small>Registered Members</small><b>' + c.reg + '</b></div><div class="kpi p"><small>Present</small><b>' + c.p + '</b></div><div class="kpi a"><small>Absent</small><b>' + c.a + '</b></div>' +
      '<div class="kpi n"><small>Not Yet Marked</small><b>' + c.n + '</b></div><div class="kpi x"><small>Cross-Branch Attendees</small><b>' + c.cross + '</b></div><div class="kpi"><small>Total in church (incl. visitors)</small><b>' + (c.p + c.vis) + '</b></div>';
    $('#chips').innerHTML = [['all', 'All'], ['none', 'Not marked'], ['P', 'Present'], ['A', 'Absent']].map((f) => '<button class="chip ' + (ui.filter === f[0] ? 'on' : '') + '" data-filter="' + f[0] + '">' + f[1] + '</button>').join('');
    const q = ui.q.trim().toLowerCase();
    let list = onDate(ui.date).filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, '')));
    list = list.filter((m) => { const v = markOf(ses(), m.id); return ui.filter === 'all' || (ui.filter === 'none' ? !v : v === ui.filter); });
    list.sort((a, b) => a.name.localeCompare(b.name));
    let h = list.map((m) => {
      const v = markOf(ses(), m.id);
      return '<div class="mem ' + v + '"><div class="grow"><div class="nm">' + esc(m.name) + (isCombined() ? '<span class="badge">' + esc(m.branch) + '</span>' : '') + '</div><small>' + esc(m.id) + ' · ' + esc(m.age) + '</small></div>' +
        '<div class="pa"><button class="bp ' + (v === 'P' ? 'on' : '') + '" data-mark="P" data-id="' + esc(m.id) + '">Present</button><button class="ba ' + (v === 'A' ? 'on' : '') + '" data-mark="A" data-id="' + esc(m.id) + '">Absent</button></div></div>';
    }).join('');
    if (!list.length) h = onDate(ui.date).length ? '<div class="empty">No one found.</div>' : '<div class="empty">No members yet.</div>';
    const vis = S.visitors.filter((v) => v.date + '|' + (v.g || MAIN) === ses() && (!q || v.name.toLowerCase().includes(q)));
    if (vis.length && (ui.filter === 'all' || ui.filter === 'P')) h += vis.map((v) => '<div class="mem P"><div class="grow"><div class="nm">' + esc(v.name) + '<span class="badge">Visitor · ' + esc(v.home) + '</span></div><small>Visitor</small></div><button class="chip" data-act="del-visitor" data-id="' + esc(v.id) + '">Remove</button></div>').join('');
    $('#list').innerHTML = h;
  }

  /* ---------- members ---------- */
  function vMembers() {
    $('#view').innerHTML = '<div class="row"><div class="grow"><input id="mq" type="search" placeholder="Search members" value="' + esc(ui.mq) + '" autocomplete="off"></div><button class="btn sm" data-act="add-member">+ Add</button></div><div class="chips" id="mchips" style="margin:8px 0 0"></div><p class="muted" id="mcount"></p><div class="list" id="mlist"></div>';
    fillMembers();
  }
  function fillMembers() {
    const q = ui.mq.trim().toLowerCase(), act = visible(), lft = mine().filter((m) => m.left);
    if (!lft.length) ui.ml = false;
    const all = ui.ml ? lft : act;
    $('#mchips').innerHTML = lft.length ? [[0, 'Active (' + act.length + ')'], [1, 'Left (' + lft.length + ')']].map((c) => '<button class="chip ' + ((ui.ml ? 1 : 0) === c[0] ? 'on' : '') + '" data-ml="' + c[0] + '">' + c[1] + '</button>').join('') : '';
    const list = all.filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, ''))).sort((a, b) => a.name.localeCompare(b.name));
    $('#mcount').textContent = list.length + ' of ' + all.length + ' members';
    $('#mlist').innerHTML = list.length ? list.map((m) => '<div class="mem" data-act="edit-member" data-id="' + esc(m.id) + '" style="cursor:pointer"><div class="grow"><div class="nm">' + esc(m.name) + '</div><small>' + esc(m.id) + ' · ' + esc(m.age) + ' · ' + esc(m.branch) + (m.left ? ' · left ' + shortDate(m.left) : '') + (m.phone ? ' · ' + esc(m.phone) : '') + '</small></div><span style="color:#aaa">›</span></div>').join('')
      : '<div class="empty">' + (all.length ? 'No one found.' : 'No members yet.') + '</div>';
  }
  function memberForm(m) {
    const edit = !!m; m = m || { name: '', gender: 'Female', dob: '', age: 'Adult', branch: isCombined() ? 'Durban' : myBranch(), phone: '' };
    $('#modal').hidden = false;
    $('#modal').innerHTML = '<div class="sheet"><h2>' + (edit ? 'Edit member' : 'Add member') + '</h2>' + (edit ? '<p class="muted" style="margin:0">Member ID: <b>' + esc(m.id) + '</b></p>' : '') +
      '<form id="memForm" data-id="' + esc(edit ? m.id : '') + '"><label>Full name</label><input name="name" value="' + esc(m.name) + '" required>' +
      '<label>Gender</label><select name="gender"><option' + (m.gender === 'Female' ? ' selected' : '') + '>Female</option><option' + (m.gender === 'Male' ? ' selected' : '') + '>Male</option></select>' +
      '<label>Date of birth (optional)</label><input type="date" name="dob" id="dob" value="' + esc(m.dob) + '">' +
      '<label>Age group</label><select name="age" id="agesel">' + AGE_GROUPS.map((g) => '<option' + (m.age === g ? ' selected' : '') + '>' + g + '</option>').join('') + '</select>' +
      '<label>Home branch</label><select name="branch" ' + (isCombined() || edit && false ? '' : 'disabled') + '>' + BRANCHES.map((b) => '<option' + (m.branch === b ? ' selected' : '') + '>' + b + '</option>').join('') + '</select>' +
      '<label>Contact number</label><input name="phone" inputmode="tel" value="' + esc(m.phone) + '">' +
      '<div class="row" style="margin-top:16px"><button type="button" class="btn line" data-act="close-modal">Cancel</button><button class="btn">Save</button></div>' +
      (edit ? (m.left ? '<p class="muted" style="margin:14px 0 0">Left the church on <b>' + longDate(m.left) + '</b></p><button type="button" class="btn dark" style="margin-top:8px" data-act="member-back" data-id="' + esc(m.id) + '">Back in the church</button>' : '<button type="button" class="btn dark" style="margin-top:14px" data-act="member-left" data-id="' + esc(m.id) + '">Left the church</button>') : '') +
      (edit ? '<button type="button" class="btn danger" style="margin-top:10px" data-act="del-member" data-id="' + esc(m.id) + '">Delete member</button>' : '') + '</form></div>';
  }

  /* ---------- overview ---------- */
  function vOverview() {
    const mem = visible(), total = mem.length;
    const grp = AGE_GROUPS.map((g) => [g, mem.filter((m) => m.age === g).length]);
    let h = '<div class="card"><small class="muted">Registered members' + (isCombined() ? ' (all branches on this phone)' : ' · ' + esc(myBranch())) + '</small><div style="font-size:34px;font-weight:800;color:var(--red)">' + total + '</div></div>';
    if (isCombined()) h += '<h3>By branch</h3><div class="card">' + BRANCHES.map((b) => { const n = mem.filter((m) => m.branch === b).length; return '<div style="margin:6px 0"><div class="row"><span class="grow">' + b + '</span><b>' + n + '</b></div><div class="bar"><i style="width:' + (total ? n * 100 / total : 0) + '%"></i></div></div>'; }).join('') + '</div>';
    h += '<h3>By age group</h3><div class="card">' + grp.map((g) => '<div style="margin:6px 0"><div class="row"><span class="grow">' + g[0] + '</span><b>' + g[1] + '</b></div><div class="bar"><i style="width:' + (total ? g[1] * 100 / total : 0) + '%"></i></div></div>').join('') + '</div>';
    const dates = serviceDates().reverse().slice(0, 8);
    h += '<h3>Recent gatherings</h3>';
    h += dates.length ? '<table class="tbl"><tr><th>Gathering</th><th>Present</th><th>Absent</th><th>Visitors</th><th>Rate</th></tr>' + dates.map((d) => { const c = counts(d); return '<tr><td>' + shortDate(d) + '<br><span class="muted" style="font-size:11px">' + esc(d.split('|')[1] || MAIN) + '</span></td><td style="color:var(--present);font-weight:700">' + c.p + '</td><td style="color:var(--absent)">' + c.a + '</td><td>' + c.vis + '</td><td>' + (c.reg ? Math.round(c.p * 100 / c.reg) + '%' : '-') + '</td></tr>'; }).join('') + '</table>' : '<div class="card empty">Nothing recorded yet.</div>';
    $('#view').innerHTML = h;
  }

  /* ---------- more ---------- */
  function vMore() {
    const last = S.lastExport ? new Date(S.lastExport).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';
    const wf = ymd(new Date(Date.now() - 6 * 86400000));
    $('#view').innerHTML =
      '<div class="card"><b>Send to the church office</b><p class="muted" style="margin:6px 0 4px">Last sent: <b>' + last + '</b></p>' +
      '<div class="row"><div class="grow"><label>From</label><input type="date" id="wfrom" value="' + wf + '"></div><div class="grow"><label>To</label><input type="date" id="wto" value="' + today() + '"></div></div>' +
      '<button class="btn" style="margin-top:12px" data-act="send-week">Send weekly file</button>' +
      '<button class="link" data-act="save-week" style="color:#555">Save to device</button>' +
      '<details style="margin-top:6px"><summary class="muted" style="cursor:pointer">Other files</summary><div class="row wrap" style="margin-top:8px"><button class="btn line sm grow" data-act="send-this">This gathering (CSV)</button><button class="btn line sm grow" data-act="send-all">Everything (CSV)</button><button class="btn line sm grow" data-act="send-members">Member list (CSV)</button></div></details></div>' +
      '<h3>Member list</h3><div class="card"><label class="btn dark" style="display:block;text-align:center">Load member list file<input type="file" accept=".csv,text/csv" id="impfile" hidden></label></div>' +
      '<h3>Backup</h3><div class="card"><div class="row"><button class="btn line sm grow" data-act="backup">Save backup</button><label class="btn line sm grow" style="text-align:center">Restore<input type="file" accept=".json" id="resfile" hidden></label></div></div>' +
      '<h3>This phone</h3><div class="card"><p class="muted" style="margin:0">Signed in as <b>' + esc(S.setup.name) + '</b> · ' + esc(S.setup.branch) + '</p><div class="row" style="margin-top:10px"><button class="btn line sm grow" data-act="change-pin">Change PIN</button><button class="btn line sm grow" data-act="lock">Sign out</button></div></div>' +
      (S.accounts.some((a) => a.branch === ADMIN) ? '<h3>Administrator tools</h3><div class="card"><button class="btn danger" data-act="clear-att">Clear attendance records</button><button class="btn danger" style="margin-top:8px" data-act="clear-mem">Delete all members</button><button class="btn danger" style="margin-top:8px" data-act="wipe">Delete everything</button></div>' : '') +
      '<h3>My account</h3><div class="card"><button class="btn danger" data-act="del-mine">Delete my account</button></div>';
  }

  function deleteAccount(i) {
    const a = S.accounts[i], last = S.accounts.length === 1;
    if (last) { if (!confirm('This is the only account on this phone. Deleting it also deletes all members and attendance records on this phone. Continue?')) return false; S = blank(); }
    else S.accounts.splice(i, 1);
    if (last || S.setup === a) { S.setup = null; session.ok = false; }
    session.wel = 'start'; save(); render(); return true;
  }
  function delAcctForm() {
    $('#modal').hidden = false;
    $('#modal').innerHTML = '<div class="sheet"><h2>Delete my account</h2><form id="delAcctForm"><label>Your PIN</label><div class="pw"><input class="pin" type="password" name="pin" inputmode="numeric" maxlength="6" required><button type="button" class="eye" data-act="eye">Show</button></div><div class="err" id="err3"></div><div class="row" style="margin-top:16px"><button type="button" class="btn line" data-act="close-modal">Cancel</button><button class="btn danger">Delete account</button></div></form></div>';
  }
  /* ---------- modals ---------- */
  function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
  function visitorForm() {
    $('#modal').hidden = false;
    $('#modal').innerHTML = '<div class="sheet"><h2>Visitor from another branch</h2><p class="muted" style="margin:0">Added as present for ' + esc(ui.g) + ', ' + shortDate(ui.date) + '.</p><form id="visForm"><label>Full name</label><input name="name" required><label>Home branch</label><select name="home">' + BRANCHES.map((b) => '<option>' + b + '</option>').join('') + '<option>Other church</option></select><div class="row" style="margin-top:16px"><button type="button" class="btn line" data-act="close-modal">Cancel</button><button class="btn">Add</button></div></form></div>';
  }
  function toolForm(what) {
    $('#modal').hidden = false;
    $('#modal').innerHTML = '<div class="sheet"><h2>Administrator PIN</h2><form id="toolForm" data-do="' + what + '"><div class="pw"><input class="pin" type="password" name="pin" inputmode="numeric" maxlength="6" placeholder="PIN" required><button type="button" class="eye" data-act="eye">Show</button></div><div class="err" id="err4"></div><div class="row" style="margin-top:16px"><button type="button" class="btn line" data-act="close-modal">Cancel</button><button class="btn danger">Continue</button></div></form></div>';
  }
  function doTool(what) {
    if (what === 'clear-att') { if (confirm('Delete all attendance records and visitors on this phone? Members stay.')) { S.marks = {}; S.visitors = []; S.lastMark = 0; S.lastExport = 0; save(); render(); toast('Attendance records cleared'); } }
    else if (what === 'clear-mem') { if (confirm('Delete ALL members on this phone, with their attendance records?')) { S.members = []; S.marks = {}; S.visitors = []; S.lastMark = 0; save(); render(); toast('All members deleted'); } }
    else if (what === 'wipe') { if (confirm('Delete everything on this phone (members and attendance)? Accounts stay.')) { const a = S.accounts, s = S.setup, b = S.branches; S = blank(); S.accounts = a; S.setup = s; S.branches = b; save(); render(); toast('All records deleted'); } }
  }
  function branchForm() {
    $('#modal').hidden = false;
    $('#modal').innerHTML = '<div class="sheet"><h2>Add branch</h2><form id="branchForm"><label>Branch name</label><input name="name" autocomplete="off" required><div class="err" id="err5"></div><div class="row" style="margin-top:16px"><button type="button" class="btn line" data-act="close-modal">Cancel</button><button class="btn">Add</button></div></form></div>';
  }
  function pinForm() {
    $('#modal').hidden = false;
    $('#modal').innerHTML = '<div class="sheet"><h2>Change PIN</h2><form id="pinForm"><label>New 6-digit PIN</label><div class="pw"><input class="pin" type="password" name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required><button type="button" class="eye" data-act="eye">Show</button></div><label>Confirm PIN</label><div class="pw"><input class="pin" type="password" name="pin2" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required><button type="button" class="eye" data-act="eye">Show</button></div><div class="err" id="err2"></div><div class="row" style="margin-top:16px"><button type="button" class="btn line" data-act="close-modal">Cancel</button><button class="btn">Save</button></div></form></div>';
  }

  /* ================= ADMINISTRATOR (church office) ================= */
  const isAdmin = () => S.setup && S.setup.branch === ADMIN;
  let _ix = null;
  const rankv = { P: 2, A: 1, '': 0 };
  function ix() {
    if (_ix) return _ix;
    const st = {}, vis = {}, keys = {};
    Object.values(S.admin.att).forEach((r) => {
      const k = r.d + '|' + (r.g || MAIN); keys[k] = 1;
      if (r.id === 'VISITOR') { (vis[k] = vis[k] || {})[r.name.toLowerCase() + '|' + r.home] = r; return; }
      const o = (st[k] = st[k] || {}); const v = r.st === 'Present' ? 'P' : r.st === 'Absent' ? 'A' : '';
      if (!(r.id in o) || rankv[v] > rankv[o[r.id]]) o[r.id] = v;
    });
    const list = Object.keys(keys).sort(), brDates = {}, brLast = {};
    BRANCHES.forEach((b) => { brDates[b] = []; brLast[b] = ''; });
    list.forEach((k) => {
      const seen = {};
      Object.keys(st[k] || {}).forEach((id) => { const m = S.admin.mem[id]; if (m && st[k][id] && BRANCHES.indexOf(m.branch) >= 0) seen[m.branch] = 1; });
      Object.keys(seen).forEach((b) => { if (k.endsWith('|' + MAIN)) brDates[b].push(k); if (k.split('|')[0] > brLast[b]) brLast[b] = k.split('|')[0]; });
    });
    const gathers = Array.from(new Set(list.map((k) => k.split('|')[1]))).sort((a, b) => (a === MAIN ? -1 : b === MAIN ? 1 : a.localeCompare(b)));
    _ix = { st, vis, dates: list, brDates, brLast, gathers }; return _ix;
  }
  const keysFor = (g) => ix().dates.filter((k) => k.endsWith('|' + g));
  const amemAll = () => Object.values(S.admin.mem);
  const amem = () => amemAll().filter((m) => !m.left);
  function lastPresent(id) { const I = ix(), ks = keysFor(MAIN); for (let i = ks.length - 1; i >= 0; i--) if ((I.st[ks[i]] || {})[id] === 'P') return ks[i].split('|')[0]; return ''; }
  function notSeen(m) {
    if (m.left) return false;
    const I = ix(), d3 = (I.brDates[m.branch] || []).slice(-3); if (d3.length < 3) return false;
    return !d3.some((d) => (I.st[d] || {})[m.id] === 'P');
  }
  function dayData(date) {
    const I = ix(), mem = amemAll().filter((m) => !m.left || m.left >= date.split('|')[0]);
    const rows = BRANCHES.map((b) => {
      const ms = mem.filter((m) => m.branch === b); let p = 0, a = 0;
      ms.forEach((m) => { const v = (I.st[date] || {})[m.id]; if (v === 'P') p++; else if (v === 'A') a++; });
      return { b, reg: ms.length, p, a, n: ms.length - p - a, has: p + a > 0 };
    });
    return { rows, vis: Object.keys(I.vis[date] || {}).length };
  }
  const pct = (a, b) => (b ? Math.round(a * 100 / b) + '%' : '-');
  function rd(file) { return new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(''); r.readAsText(file); }); }

  async function unzipAll(buf) {
    const u = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder(), out = [];
    let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('not a zip');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u.subarray(ds, ds + csz);
      let data = raw;
      if (method === 8) { const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')); data = new Uint8Array(await new Response(s).arrayBuffer()); }
      else if (method !== 0) throw new Error('unsupported zip');
      if (!name.endsWith('/')) out.push({ name, text: dec.decode(data) });
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  /* returns {msg, log}; ctx.replaceBranch = branch whose member list this file replaces completely */
  function procCSV(text, fname, ctx) {
    const A = S.admin, rows = parseCSV(text);
    if (rows.length < 2) return { msg: fname + ': empty' };
    const head = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s_]/g, ''));
    const col = (n) => head.indexOf(n);
    if (col('servicedate') >= 0 && col('status') >= 0) {
      const c = { d: col('servicedate'), g: col('gathering'), rb: col('recordingbranch'), id: col('memberid'), nm: col('fullname'), hb: col('homebranch'), ag: col('agegroup'), st: col('status'), ty: col('type'), by: col('recordedby') };
      let add = 0, upd = 0, bad = 0, rb0 = '';
      rows.slice(1).forEach((x) => {
        const g = (i) => (i >= 0 && x[i] != null ? x[i].trim() : '');
        const d = g(c.d), id = g(c.id), name = g(c.nm);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !id || !name) { bad++; return; }
        const rb = g(c.rb) || 'Unknown', home = g(c.hb); rb0 = rb0 || rb;
        const gg = g(c.g) || MAIN;
        const key = [d, gg, rb, id === 'VISITOR' ? 'V:' + name.toLowerCase() + '|' + home : id].join('|');
        const rec = { d, g: gg, rb, id, name, home, age: g(c.ag), st: g(c.st), type: g(c.ty), by: g(c.by) }, old = A.att[key], rk = { Present: 2, Absent: 1 };
        if (old) { upd++; if (old.by !== rec.by && (rk[old.st] || 0) > (rk[rec.st] || 0)) return; } else add++;
        A.att[key] = rec;
        const hb = BRANCHES.find((b) => b.toLowerCase() === home.toLowerCase());
        if (id !== 'VISITOR' && !A.mem[id] && hb) A.mem[id] = { id, name, gender: '', dob: '', age: g(c.ag), branch: hb, phone: '' };
      });
      return { msg: fname + ': ' + add + ' attendance records new, ' + upd + ' updated' + (bad ? ', ' + bad + ' skipped' : ''), log: { name: fname, kind: 'Attendance', branch: rb0, add, upd, bad } };
    }
    if (col('memberid') >= 0 && col('fullname') >= 0 && col('homebranch') >= 0) {
      const c = { lf: col('leftdate'), id: col('memberid'), nm: col('fullname'), g: col('gender'), dob: col('dateofbirth'), ag: col('agegroup'), hb: col('homebranch'), ph: col('contact') };
      let add = 0, upd = 0, bad = 0, gone = 0, clash = 0; const seen = {};
      rows.slice(1).forEach((x) => {
        const g = (i) => (i >= 0 && x[i] != null ? x[i].trim() : '');
        const id = g(c.id), name = g(c.nm), br = BRANCHES.find((b) => b.toLowerCase() === g(c.hb).toLowerCase());
        if (!id || !name || !br) { bad++; return; }
        if (A.mem[id] && A.mem[id].branch !== br) { bad++; clash++; return; }
        seen[id] = 1; if (A.mem[id]) upd++; else add++;
        A.mem[id] = { id, name, gender: g(c.g), dob: g(c.dob), age: AGE_GROUPS.find((a) => a.toLowerCase() === g(c.ag).toLowerCase()) || g(c.ag) || 'Adult', branch: br, phone: g(c.ph), left: /^\d{4}-\d{2}-\d{2}$/.test(g(c.lf)) ? g(c.lf) : (c.lf >= 0 ? '' : ((A.mem[id] || {}).left || '')) };
      });
      if (ctx && ctx.replaceBranch) Object.keys(A.mem).forEach((id) => { if (A.mem[id].branch === ctx.replaceBranch && !seen[id]) { delete A.mem[id]; gone++; } });
      return { msg: fname + ': ' + add + ' members new, ' + upd + ' updated' + (gone ? ', ' + gone + ' removed' : '') + (bad ? ', ' + bad + ' skipped' : '') + (clash ? ' (' + clash + ' with an ID already used by another branch)' : ''), log: { name: fname, kind: 'Members', branch: (ctx && ctx.replaceBranch) || '', add, upd, bad } };
    }
    return { msg: fname + ': not a Charis attendance or member file' };
  }
  async function importAdminFiles(files) {
    const A = S.admin, msg = [];
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer(), isZip = /\.zip$/i.test(f.name) || (new Uint8Array(buf, 0, 2)[0] === 0x50 && new Uint8Array(buf, 0, 2)[1] === 0x4b);
        if (isZip) {
          const ents = await unzipAll(buf), man = ents.find((x) => /manifest\.json$/i.test(x.name));
          let m = {}; try { m = JSON.parse(man.text); } catch (e) {}
          if (!m.app || m.app !== 'charis-attendance') { msg.push(f.name + ': not a Charis weekly file'); continue; }
          let bn = m.branch;
          if (bn) { const had = BRANCHES.some((b) => b.toLowerCase() === bn.toLowerCase()), c = addBranch(bn); if (c) { bn = c; if (!had) msg.push('Branch added: ' + c); } }
          const ctx = { replaceBranch: m.membersComplete && BRANCHES.indexOf(bn) >= 0 ? bn : null };
          const order = ents.filter((x) => /members\.csv$/i.test(x.name)).concat(ents.filter((x) => /attendance\.csv$/i.test(x.name)));
          let a = 0, u = 0, bad = 0, mem = 0;
          order.forEach((x) => { const r = procCSV(x.text, f.name + ' › ' + x.name, ctx); msg.push(r.msg); if (r.log) { if (r.log.kind === 'Attendance') { a += r.log.add; u += r.log.upd; bad += r.log.bad; } else mem += r.log.add + r.log.upd; } });
          A.files.unshift({ name: f.name, kind: 'Weekly file', branch: m.branch || '', add: a, upd: u, bad, ts: Date.now(), note: (m.from || '') + ' to ' + (m.to || '') });
        } else {
          const r = procCSV(new TextDecoder().decode(buf), f.name, null); msg.push(r.msg);
          if (r.log) { r.log.ts = Date.now(); A.files.unshift(r.log); }
        }
      } catch (e) { msg.push(f.name + ': could not be read'); }
    }
    A.files = A.files.slice(0, 60); _ix = null; save(); render();
    $('#importlog') && ($('#importlog').innerHTML = msg.map((m) => '<div>' + esc(m) + '</div>').join(''));
    toast('Files imported');
  }

  /* ---- admin screens ---- */
  const ATABS = [['a-over', '📊', 'Overview'], ['a-mem', '👥', 'Members'], ['a-imp', '📥', 'Import'], ['a-rep', '📄', 'Report'], ['a-more', '⚙️', 'More']];
  function renderAdmin() {
    if (ATABS.every((t) => t[0] !== ui.tab)) ui.tab = 'a-over';
    $('#app').innerHTML =
      '<div class="hdr"><b>Charis Administrator</b><span class="grow"></span><button data-act="lock">Sign out</button></div>' +
      '<div class="sub"><span>Church office · all branches</span><span>' + esc(S.setup.name) + '</span></div>' +
      '<main id="view"></main><nav>' + ATABS.map((t) => '<button class="' + (t[0] === ui.tab ? 'on' : '') + '" data-tab="' + t[0] + '"><i>' + t[1] + '</i>' + t[2] + '</button>').join('') + '</nav>';
    ({ 'a-over': aOver, 'a-mem': aMem, 'a-imp': aImp, 'a-rep': aRep, 'a-more': aMore })[ui.tab]();
  }
  function aOver() {
    const I = ix(), mem = amem();
    if (!mem.length && !I.dates.length) { $('#view').innerHTML = '<div class="card empty">Nothing imported yet.</div>'; return; }
    const gs = I.gathers.length ? I.gathers : [MAIN];
    const g = gs.indexOf(ui.ag) >= 0 ? ui.ag : gs[0], ks = keysFor(g);
    const key = ks.indexOf(ui.adate) >= 0 ? ui.adate : (ks[ks.length - 1] || '');
    const dd = key ? dayData(key) : { rows: BRANCHES.map((b) => ({ b, reg: mem.filter((m) => m.branch === b).length, p: 0, a: 0, n: 0, has: false })), vis: 0 };
    const tot = dd.rows.reduce((a, r) => ({ reg: a.reg + r.reg, p: a.p + r.p, a: a.a + r.a, n: a.n + (r.has ? r.n : 0), rr: a.rr + (r.has ? r.reg : 0) }), { reg: 0, p: 0, a: 0, n: 0, rr: 0 });
    let h = '<div class="kpis"><div class="kpi"><small>Members, all branches</small><b>' + tot.reg + '</b></div><div class="kpi p"><small>Present</small><b>' + tot.p + '</b></div><div class="kpi x"><small>Visitors</small><b>' + dd.vis + '</b></div></div>';
    h += '<div class="datebar" style="margin-top:6px"><div><label>Gathering</label><select id="agath">' + gs.map((x) => '<option value="' + esc(x) + '"' + (x === g ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select></div><div><label>Date</label><select id="adate">' + ks.slice().reverse().map((k) => '<option value="' + k + '"' + (k === key ? ' selected' : '') + '>' + shortDate(k) + ' ' + new Date(k.split('|')[0] + 'T12:00:00').getFullYear() + '</option>').join('') + '</select></div></div>';
    h += '<h3>Branches on this date</h3><table class="tbl"><tr><th>Branch</th><th>Reg.</th><th>Present</th><th>Absent</th><th>Not marked</th><th>Rate</th></tr>' +
      dd.rows.map((r) => '<tr><td><b>' + r.b + '</b></td><td>' + r.reg + '</td><td style="color:var(--present);font-weight:700">' + r.p + '</td><td style="color:var(--absent)">' + r.a + '</td><td>' + (r.has ? r.n : '-') + '</td><td>' + (r.has ? pct(r.p, r.reg) : '<span class="muted">no file</span>') + '</td></tr>').join('') +
      '<tr style="background:#f4ecd5"><td><b>Church</b></td><td><b>' + tot.reg + '</b></td><td><b>' + tot.p + '</b></td><td><b>' + tot.a + '</b></td><td><b>' + tot.n + '</b></td><td><b>' + pct(tot.p, tot.rr) + '</b></td></tr></table>' + (tot.rr < tot.reg ? '<p class="muted">Church rate counts only the branches that sent a file for this date.</p>' : '');
    h += '<p class="muted">Total at this gathering (members present + visitors): <b>' + (tot.p + dd.vis) + '</b></p>';
    h += '<h3>Age groups</h3><table class="tbl"><tr><th>Group</th>' + BRANCHES.map((b) => '<th>' + b + '</th>').join('') + '<th>Total</th></tr>' +
      AGE_GROUPS.map((x) => '<tr><td>' + x + '</td>' + BRANCHES.map((b) => '<td>' + mem.filter((m) => m.branch === b && m.age === x).length + '</td>').join('') + '<td><b>' + mem.filter((m) => m.age === x).length + '</b></td></tr>').join('') + '</table>';
    const last8 = ks.slice(-8).reverse();
    h += '<h3>Recent: ' + esc(g) + ' (present)</h3>' + (last8.length ? '<table class="tbl"><tr><th>Date</th>' + BRANCHES.map((b) => '<th>' + esc(b.slice(0, 3)) + '</th>').join('') + '<th>Vis.</th><th>Total</th></tr>' + last8.map((k) => { const x = dayData(k), tt = x.rows.reduce((a, r) => a + r.p, 0); return '<tr><td>' + shortDate(k) + '</td>' + x.rows.map((r) => '<td>' + (r.has ? r.p : '-') + '</td>').join('') + '<td>' + x.vis + '</td><td><b>' + (tt + x.vis) + '</b></td></tr>'; }).join('') + '</table>' : '<div class="card empty">No attendance files imported yet.</div>');
    h += '<h3>Files received</h3><div class="card">' + BRANCHES.map((b) => { const d = I.brLast[b]; return '<div class="row" style="margin:4px 0"><span class="grow">' + b + '</span>' + (d ? '<span class="muted">latest records ' + shortDate(d) + '</span>' : '<span class="badge" style="background:var(--absent-t);color:var(--absent)">no attendance yet</span>') + '</div>'; }).join('') + '</div>';
    const ns = mem.filter(notSeen).length;
    if (ns) h += '<button class="btn line" style="margin-top:12px" data-act="go-ns">' + ns + ' not seen lately</button>';
    $('#view').innerHTML = h;
  }
  function aMem() {
    $('#view').innerHTML = '<input id="amq" type="search" placeholder="Search all branches" value="' + esc(ui.amq || '') + '" autocomplete="off"><div class="chips" id="achips" style="margin-top:8px"></div><p class="muted" id="amcount"></p><div class="list" id="amlist"></div>';
    fillAMem();
  }
  function fillAMem() {
    const f = ui.af || 'all', q = (ui.amq || '').trim().toLowerCase();
    $('#achips').innerHTML = [['all', 'All'], ['ns', 'Not seen lately']].concat(BRANCHES.map((b) => [b, b]), amemAll().some((m) => m.left) ? [['left', 'Left']] : []).map((c) => '<button class="chip ' + (f === c[0] ? 'on' : '') + '" data-af="' + c[0] + '">' + c[1] + '</button>').join('');
    let list = (f === 'left' ? amemAll().filter((m) => m.left) : amem()).filter((m) => (f === 'all' || f === 'left' || (f === 'ns' ? notSeen(m) : m.branch === f)) && (!q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, ''))));
    list.sort((a, b) => a.name.localeCompare(b.name));
    $('#amcount').textContent = list.length + ' of ' + amem().length + ' members';
    $('#amlist').innerHTML = list.length ? list.slice(0, 300).map((m) => { const lp = lastPresent(m.id); return '<div class="mem"><div class="grow"><div class="nm">' + esc(m.name) + '<span class="badge">' + esc(m.branch) + '</span></div><small>' + esc(m.id) + ' · ' + esc(m.age) + (m.left ? ' · left ' + shortDate(m.left) : ' · last present: ' + (lp ? shortDate(lp) : 'not recorded')) + '</small></div></div>'; }).join('') + (list.length > 300 ? '<div class="empty">Showing the first 300. Use search to narrow down.</div>' : '') : '<div class="empty">No members here yet.</div>';
  }
  function aImp() {
    const fl = S.admin.files;
    $('#view').innerHTML = '<div class="card"><b>Load files from the branches</b><div style="height:10px"></div><label class="btn" style="display:block;text-align:center">Choose files<input type="file" id="admfiles" accept=".zip,.csv,application/zip,text/csv" multiple hidden></label><div id="importlog" class="muted" style="margin-top:10px"></div></div>' +
      (function () {
        const by = {}; Object.values(S.admin.att).forEach((r) => { const k = (r.by || 'Unknown') + '|' + r.rb; const o = (by[k] = by[k] || { name: r.by || 'Unknown', br: r.rb, last: '', n: {} }); if (r.d > o.last) o.last = r.d; o.n[r.d + r.g] = 1; });
        const list = Object.values(by).sort((a, b) => b.last.localeCompare(a.last)); if (!list.length) return '';
        const cut = ymd(new Date(Date.now() - 30 * 86400000));
        return '<h3>People recording attendance</h3><div class="list">' + list.map((o) => '<div class="mem"><div class="grow"><div class="nm">' + esc(o.name) + '<span class="badge">' + esc(o.br) + '</span></div><small>Last recorded ' + shortDate(o.last) + ' · ' + Object.keys(o.n).length + ' gatherings</small></div>' + (o.last < cut ? '<span class="badge" style="background:#f4ecd5;color:#7d6620">No activity for 30+ days</span>' : '<span class="badge" style="background:var(--present-t);color:var(--present)">Active</span>') + '</div>').join('') + '</div>';
      })() +
      '<h3>Imported so far</h3>' + (fl.length ? '<div class="list">' + fl.slice(0, 15).map((f) => '<div class="mem"><div class="grow"><div class="nm" style="font-size:13px;word-break:break-all">' + esc(f.name) + '</div><small>' + f.kind + (f.branch ? ' · ' + esc(f.branch) : '') + (f.note ? ' · ' + esc(f.note) : '') + ' · ' + f.add + ' new, ' + f.upd + ' updated' + (f.bad ? ', ' + f.bad + ' skipped' : '') + ' · ' + new Date(f.ts).toLocaleDateString('en-ZA') + '</small></div></div>').join('') + '</div>' : '<div class="card empty">No files yet.</div>');
  }
  function aRep() {
    const I = ix(), last = (I.dates[I.dates.length - 1] || today()).split('|')[0];
    ui.amonth = ui.amonth || last.slice(0, 7);
    $('#view').innerHTML = '<div class="card"><b>Monthly update for the pastors</b>' +
      '<label>Month</label><input type="month" id="amonth" value="' + ui.amonth + '">' +
      '<label class="row" style="margin-top:14px;font-size:14px;color:#333;font-weight:500"><input type="checkbox" id="incphone" style="width:auto"> Include phone numbers</label>' +
      '<button class="btn" style="margin-top:14px" data-act="a-report">Create Excel workbook</button><button class="btn line" style="margin-top:8px" data-act="a-csv">All attendance for the month (CSV)</button></div>' +
      '';
  }
  const A_count = (b) => amemAll().filter((m) => m.branch === b).length;
  function aMore() {
    $('#view').innerHTML = '<div class="card"><b>Backup</b><div class="row" style="margin-top:10px"><button class="btn line sm grow" data-act="backup">Save backup</button><label class="btn line sm grow" style="text-align:center">Restore<input type="file" accept=".json" id="resfile" hidden></label></div></div>' +
      '<h3>Branches</h3><div class="list">' + S.branches.map((b) => '<div class="mem"><div class="grow"><div class="nm">' + esc(b.name) + '</div><small>' + esc(b.prefix) + ' · ' + A_count(b.name) + ' members imported</small></div><button class="chip" data-act="bm-export" data-b="' + esc(b.name) + '">Member list</button><button class="chip" data-act="del-branch" data-b="' + esc(b.name) + '">Remove</button></div>').join('') + '</div><button class="btn line" style="margin-top:8px" data-act="add-branch">+ Add branch</button><button class="btn line" style="margin-top:8px" data-act="branch-file">Branch list file</button>' +
      '<h3>This phone</h3><div class="card"><p class="muted" style="margin:0">Signed in as <b>' + esc(S.setup.name) + '</b> · Administrator</p><div class="row" style="margin-top:10px"><button class="btn line sm grow" data-act="change-pin">Change PIN</button><button class="btn line sm grow" data-act="lock">Sign out</button></div></div>' +
      '<h3>Accounts on this phone</h3><div class="list">' + S.accounts.map((a, i) => '<div class="mem"><div class="grow"><div class="nm">' + esc(a.name) + '</div><small>' + esc(a.branch) + (S.setup === a ? ' · signed in' : '') + '</small></div><button class="chip" data-act="del-acc" data-i="' + i + '">Delete</button></div>').join('') + '</div>' +
      '<h3>Clear records</h3><div class="card"><button class="btn danger" data-act="a-clear">Clear all imported branch data</button><button class="btn danger" style="margin-top:8px" data-act="wipe-admin">Delete everything</button></div>';
  }

  /* ---- monthly workbook ---- */
  const monthName = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });
  function buildWorkbook(month, phones) {
    const I = ix(), allm = amemAll(), mem = allm.filter((m) => !m.left || m.left > month + '-31'), keys = I.dates.filter((k) => k.startsWith(month)), H = (v) => ({ v, s: 1 }), B = (v) => ({ v, s: 2 });
    const S1 = [[{ v: 'Charis Missionary Church KwaZulu Natal', s: 3 }], [{ v: 'Monthly update: ' + monthName(month), s: 3 }], ['Prepared on ' + today() + ' from the branches’ attendance files'], []];
    S1.push([B('Members')], [H('Branch'), H('Registered'), H('Sunday School'), H('Youth'), H('Adult')]);
    BRANCHES.forEach((b) => { const ms = mem.filter((m) => m.branch === b); S1.push([b, ms.length].concat(AGE_GROUPS.map((x) => ms.filter((m) => m.age === x).length))); });
    S1.push([B('Church total'), B(mem.length)].concat(AGE_GROUPS.map((x) => B(mem.filter((m) => m.age === x).length))), []);
    const gs = I.gathers.filter((x) => keys.some((k) => k.endsWith('|' + x)));
    gs.forEach((g) => {
      const ks = keys.filter((k) => k.endsWith('|' + g));
      S1.push([B('Attendance: ' + g + ' (people present)')], [H('Date')].concat(BRANCHES.map(H), [H('Visitors'), H('Total present')]));
      const sums = BRANCHES.map(() => 0), ns = BRANCHES.map(() => 0); let vsum = 0, tsum = 0;
      ks.forEach((k) => { const x = dayData(k), tt = x.rows.reduce((a, r) => a + r.p, 0); x.rows.forEach((r, i) => { if (r.has) { sums[i] += r.p; ns[i]++; } }); vsum += x.vis; tsum += tt + x.vis; S1.push([k.split('|')[0]].concat(x.rows.map((r) => (r.has ? r.p : 'no file')), [x.vis, tt + x.vis])); });
      const n = ks.length || 1;
      S1.push([B('Average per gathering (with a file)')].concat(sums.map((s, i) => B(ns[i] ? Math.round(s / ns[i]) : '-')), [B(Math.round(vsum / n)), B(Math.round(tsum / n))]));
      S1.push([B('Average attendance rate')].concat(BRANCHES.map((b, i) => { const reg = mem.filter((m) => m.branch === b).length; return B(reg && ns[i] ? Math.round(sums[i] / ns[i] * 100 / reg) + '%' : '-'); })), []);
    });
    if (!gs.length) S1.push(['No attendance was imported for this month.'], []);
    S1.push([B('Data received (latest records per branch)')]); BRANCHES.forEach((b) => { S1.push([b, I.brLast[b] || 'no attendance imported']); });
    const att = [[H('Date'), H('Gathering'), H('Home branch'), H('Member ID'), H('Full name'), H('Age group'), H('Status'), H('Type')]];
    const sorted = allm.filter((m) => !m.left || m.left >= month + '-01').sort((a, b) => a.branch.localeCompare(b.branch) || a.name.localeCompare(b.name));
    keys.forEach((k) => {
      const d = k.split('|')[0], g = k.split('|')[1];
      sorted.forEach((m) => { const v = (I.st[k] || {})[m.id]; if (v === undefined || (m.left && m.left < d)) return; att.push([d, g, m.branch, m.id, m.name, m.age, v === 'P' ? 'Present' : v === 'A' ? 'Absent' : 'Not marked', 'Member']); });
      Object.values(I.vis[k] || {}).forEach((v) => att.push([d, g, v.home, 'VISITOR', v.name, '', 'Present', 'Visitor']));
    });
    const mainK = keys.filter((k) => k.endsWith('|' + MAIN)), otherK = keys.filter((k) => !k.endsWith('|' + MAIN));
    const cnt = (ks, id) => ks.filter((k) => (I.st[k] || {})[id] === 'P').length;
    const mh = [H('Member ID'), H('Full name'), H('Gender'), H('Age group'), H('Branch'), H('Left')].concat(phones ? [H('Contact')] : [], [H('Last present (' + MAIN + ')'), H(MAIN + 's this month'), H('Other gatherings this month')]);
    const ms = [mh]; sorted.forEach((m) => ms.push([m.id, m.name, m.gender, m.age, m.branch, m.left || ''].concat(phones ? [m.phone] : [], [lastPresent(m.id) || '', cnt(mainK, m.id), cnt(otherK, m.id)])));
    const nsr = [[H('Member ID'), H('Full name'), H('Age group'), H('Branch')].concat(phones ? [H('Contact')] : [], [H('Last present (' + MAIN + ')')])];
    sorted.filter(notSeen).forEach((m) => nsr.push([m.id, m.name, m.age, m.branch].concat(phones ? [m.phone] : [], [lastPresent(m.id) || ''])));
    const used = {}, sn = (n) => { let b = String(n).replace(/[\\\/?*\[\]:]/g, ' ').trim().slice(0, 28) || 'Sheet', x = b, i = 2; while (used[x.toLowerCase()]) x = b + ' ' + (i++); used[x.toLowerCase()] = 1; return x; };
    const reg = (title, ms, brName) => {
      const wide = !brName, dl = (k) => new Date(k.split('|')[0] + 'T12:00:00').toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' }) + ' · ' + k.split('|')[1];
      const rows = [[{ v: title, s: 3 }], [monthName(month) + ' · ' + ms.length + ' members'], []];
      rows.push([H('Member ID'), H('Full name')].concat(wide ? [H('Branch')] : [], [H('Age group'), H('Left')], phones ? [H('Contact')] : [], keys.map((k) => H(dl(k))), [H('Present'), H('Absent'), H('Rate')]));
      ms.forEach((m) => {
        let p = 0, a = 0;
        const cells = keys.map((k) => { const v = (I.st[k] || {})[m.id]; if (v === 'P') { p++; return 'P'; } if (v === 'A') { a++; return 'A'; } return v === '' ? '-' : ''; });
        rows.push([m.id, m.name].concat(wide ? [m.branch] : [], [m.age, m.left || ''], phones ? [m.phone] : [], cells, [p, a, p + a ? Math.round(p * 100 / (p + a)) + '%' : '']));
      });
      rows.push([]);
      const fx = 2 + (wide ? 1 : 0) + 2 + (phones ? 1 : 0), pad = (lab, arr) => { const r = []; for (let i = 0; i < fx; i++) r.push(i === 0 ? B(lab) : ''); return r.concat(arr); };
      rows.push(pad('Members present', keys.map((k) => B(ms.filter((m) => (I.st[k] || {})[m.id] === 'P').length))));
      rows.push(pad('Visitors', keys.map((k) => B(Object.values(I.vis[k] || {}).filter((v) => !brName || v.rb === brName).length))));
      return { name: sn(wide ? 'Whole church' : brName), rows, widths: [12, 30].concat(wide ? [14] : [], [14, 12], phones ? [16] : [], keys.map(() => 22), [9, 9, 8]) };
    };
    const regs = [reg('Whole church', sorted, '')].concat(BRANCHES.map((b) => reg(b, sorted.filter((m) => m.branch === b), b)));
    return [{ name: sn('Summary'), rows: S1, widths: [42, 16, 16, 14, 14, 16, 14, 14, 14, 14] }].concat(regs, [{ name: 'Attendance', rows: att, widths: [12, 16, 14, 12, 30, 15, 12, 10] }, { name: 'Members', rows: ms, widths: [12, 30, 10, 15, 13, 12, 16, 20, 18, 22] }, { name: 'Not seen lately', rows: nsr, widths: [12, 30, 15, 13, 16, 22] }]);
  }

  /* ---- minimal .xlsx writer (no libraries, works offline) ---- */
  const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    const w16 = (v) => [v & 255, (v >> 8) & 255], w32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    files.forEach((f) => {
      const nm = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      const lh = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0].concat(w32(crc), w32(data.length), w32(data.length), w16(nm.length), [0, 0]));
      parts.push(lh, nm, data);
      cen.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0].concat(w32(crc), w32(data.length), w32(data.length), w16(nm.length), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], w32(off))), nm);
      off += lh.length + nm.length + data.length;
    });
    let cl = 0; cen.forEach((c) => { cl += c.length; });
    const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0].concat(w16(files.length), w16(files.length), w32(cl), w32(off), [0, 0]));
    const all = parts.concat(cen, [end]), out = new Uint8Array(all.reduce((a, p) => a + p.length, 0)); let p = 0;
    all.forEach((a) => { out.set(a, p); p += a.length; }); return out;
  }
  const xe = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const colL = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  function xlsx(sheets) {
    const sh = sheets.map((s, si) => {
      const rows = s.rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((c, ci) => {
        let v = c, st = 0; if (c && typeof c === 'object') { v = c.v; st = c.s || 0; }
        if (v === '' || v == null) return '';
        const ref = colL(ci) + (ri + 1), sa = st ? ' s="' + st + '"' : '';
        return typeof v === 'number' ? '<c r="' + ref + '"' + sa + '><v>' + v + '</v></c>' : '<c r="' + ref + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + xe(v) + '</t></is></c>';
      }).join('') + '</row>').join('');
      return { name: 'xl/worksheets/sheet' + (si + 1) + '.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + s.widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + rows + '</sheetData></worksheet>' };
    });
    const files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + xe(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF9E111E"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF222222"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' }
    ].concat(sh);
    return zip(files);
  }

  /* ---------- events ---------- */
  let tapN = 0, tapT = 0, pinTimer = 0;
  document.addEventListener('click', async (e) => {
    if (e.target.closest('.wel .ttl')) { const n = Date.now(); tapN = n - tapT < 1500 ? tapN + 1 : 1; tapT = n; if (tapN >= 5) { tapN = 0; session.adm = true; renderWelcome(); } return; }
    const t = e.target.closest('[data-tab],[data-mark],[data-filter],[data-act],[data-af],[data-ml]'); if (!t) return;
    if (t.dataset.ml !== undefined) { ui.ml = t.dataset.ml === '1'; fillMembers(); return; }
    if (t.dataset.af) { ui.af = t.dataset.af; fillAMem(); return; }
    if (t.dataset.tab) { ui.tab = t.dataset.tab; render(); window.scrollTo(0, 0); return; }
    if (t.dataset.mark) { const cur = markOf(ses(), t.dataset.id); setMark(ses(), t.dataset.id, cur === t.dataset.mark ? '' : t.dataset.mark); fillAtt(); return; }
    if (t.dataset.filter) { ui.filter = t.dataset.filter; fillAtt(); return; }
    const act = t.dataset.act, id = t.dataset.id;
    switch (act) {
      case 'wel-setup': session.wel = 'setup'; renderWelcome(); break;
      case 'wel-login': if (!S.accounts.length) { toast('No account on this phone yet. Tap Create account.'); break; } session.wel = 'login'; renderWelcome(); break;
      case 'wel-back': session.wel = 'start'; renderWelcome(); break;
      case 'forgot': if (confirm('If you forgot a PIN, this phone must be reset: all accounts and records on it are deleted. Restore from your latest backup afterwards. Reset now?') && confirm('Delete all accounts and records on this phone?')) { S = blank(); save(); session.wel = 'start'; renderWelcome(); } break;
      case 'lock': session.ok = false; S.setup = null; session.adm = false; session.wel = 'start'; render(); break;
      case 'close-modal': closeModal(); break;
      case 'add-member': memberForm(null); break;
      case 'edit-member': memberForm(S.members.find((m) => m.id === id)); break;
      case 'member-left': { const m = S.members.find((x) => x.id === id); if (m && confirm(m.name + ' has left the church?')) { m.left = today(); save(); closeModal(); fillMembers(); toast('Marked as left'); } break; }
      case 'member-back': { const m = S.members.find((x) => x.id === id); if (m) { delete m.left; save(); closeModal(); fillMembers(); toast('Back in the church'); } break; }
      case 'del-member': { const m = S.members.find((x) => x.id === id); if (confirm('Delete ' + m.name + ' (' + m.id + ')? This cannot be undone.')) { S.members = S.members.filter((x) => x.id !== id); Object.keys(S.marks).forEach((d) => { delete S.marks[d][id]; }); save(); closeModal(); fillMembers(); toast('Member deleted'); } break; }
      case 'visitor': visitorForm(); break;
      case 'del-visitor': S.visitors = S.visitors.filter((v) => v.id !== id); save(); fillAtt(); break;
      case 'rest-absent': { const c = counts(ses()); if (!c.n) { toast('Everyone is already marked'); break; } if (confirm('Mark the ' + c.n + ' people who are not yet marked as Absent?')) { onDate(ui.date).forEach((m) => { if (!markOf(ses(), m.id)) setMark(ses(), m.id, 'A'); }); fillAtt(); } break; }
      case 'send-week': case 'save-week': {
        const from = ($('#wfrom') || {}).value, to = ($('#wto') || {}).value;
        if (!from || !to || from > to) { toast('Choose the dates (From must be before To)'); break; }
        const pack = weekPack(from, to); if (!pack) { toast('Nothing was recorded between those dates'); break; }
        const ok = await outFile('Charis_' + branchTag() + '_Week_' + to + '.zip', pack, 'application/zip', act === 'save-week');
        if (ok) { S.lastExport = Date.now(); save(); vMore(); toast('Weekly file ready'); } break;
      }
      case 'send-this': case 'save-this': {
        const ok = await outFile('Charis_' + branchTag() + '_Attendance_' + ui.date + '_' + fileG(ui.g) + '.csv', toCSV(attendanceRows([ses()])), 'text/csv', act === 'save-this');
        if (ok) { S.lastExport = Date.now(); save(); vMore(); toast('Attendance file ready'); } break;
      }
      case 'send-all': { const d = serviceDates(); if (!d.length) { toast('No services recorded yet'); break; } if (await outFile('Charis_' + branchTag() + '_Attendance_ALL_' + today() + '.csv', toCSV(attendanceRows(d)), 'text/csv')) { S.lastExport = Date.now(); save(); vMore(); } break; }
      case 'send-members': await outFile('Charis_' + branchTag() + '_Members_' + today() + '.csv', toCSV([['MemberID', 'FullName', 'Gender', 'DateOfBirth', 'AgeGroup', 'HomeBranch', 'Contact', 'LeftDate']].concat(mine().map((m) => [m.id, m.name, m.gender, m.dob, m.age, m.branch, m.phone, m.left || '']))), 'text/csv'); break;
      case 'backup': await outFile('Charis_backup_' + today() + '.json', ser(), 'application/json', true); toast('Backup saved'); break;
      case 'change-pin': pinForm(); break;
      case 'a-report': {
        const m = ($('#amonth') || {}).value || ui.amonth; if (!m) { toast('Choose a month'); break; }
        await outFile('Charis_KZN_Monthly_Update_' + m + '.xlsx', xlsx(buildWorkbook(m, !!($('#incphone') || {}).checked)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); break;
      }
      case 'a-csv': {
        const m = ($('#amonth') || {}).value || ui.amonth; const I = ix(); const rows = [['ServiceDate', 'Gathering', 'RecordingBranch', 'MemberID', 'FullName', 'HomeBranch', 'AgeGroup', 'Status', 'Type', 'RecordedBy']];
        Object.values(S.admin.att).filter((r) => r.d.startsWith(m)).sort((a, b) => a.d.localeCompare(b.d)).forEach((r) => rows.push([r.d, r.g || MAIN, r.rb, r.id, r.name, r.home, r.age, r.st, r.type, r.by]));
        await outFile('Charis_KZN_Attendance_' + m + '.csv', toCSV(rows), 'text/csv'); break;
      }
      case 'wipe-admin': if (confirm('Delete everything on this phone, including all imported branch data? Accounts stay.') && confirm('Are you sure?')) { const a = S.accounts, s = S.setup, b = S.branches; S = blank(); S.accounts = a; S.setup = s; S.branches = b; _ix = null; save(); render(); toast('Deleted'); } break;
      case 'a-clear': if (confirm('Clear all imported branch attendance and member data from this phone?')) { S.admin = { att: {}, mem: {}, files: [] }; _ix = null; save(); render(); toast('Cleared'); } break;
      case 'del-mine': delAcctForm(); break;
      case 'del-acc': { const i = parseInt(t.dataset.i, 10), a = S.accounts[i]; if (a && confirm('Delete the account ' + a.name + ' · ' + a.branch + '?')) deleteAccount(i); break; }
      case 'clear-att': case 'clear-mem': case 'wipe': toolForm(act); break;
      case 'eye': { const i = t.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; break; }
      case 'add-branch': branchForm(); break;
      case 'branch-file': await outFile('branches.json', JSON.stringify(S.branches.map((b) => ({ name: b.name, prefix: b.prefix })), null, 2), 'application/json', true); toast('branches.json saved'); break;
      case 'bm-export': {
        const b = t.dataset.b, ms = amemAll().filter((m) => m.branch === b).sort((x, y) => x.id.localeCompare(y.id));
        if (!ms.length) { toast('No members imported for ' + b + ' yet'); break; }
        await outFile('Charis_' + b + '_Members_' + today() + '.csv', toCSV([['MemberID', 'FullName', 'Gender', 'DateOfBirth', 'AgeGroup', 'HomeBranch', 'Contact', 'LeftDate']].concat(ms.map((m) => [m.id, m.name, m.gender, m.dob, m.age, m.branch, m.phone, m.left || '']))), 'text/csv');
        toast(b + ' member list ready'); break;
      }
      case 'go-ns': ui.tab = 'a-mem'; ui.af = 'ns'; render(); break;
      case 'del-branch': {
        const b = t.dataset.b; if (A_count(b)) { toast(b + ' still has imported members'); break; }
        if (confirm('Remove the branch ' + b + '?')) { S.branches = S.branches.filter((x) => x.name !== b); save(); _ix = null; render(); toast('Branch removed'); } break;
      }
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'q') { ui.q = e.target.value; fillAtt(); }
    else if (e.target.id === 'mq') { ui.mq = e.target.value; fillMembers(); }
    else if (e.target.id === 'amq') { ui.amq = e.target.value; fillAMem(); }
    else if (e.target.id === 'dob') { const g = ageGroupFor(e.target.value); if (g) $('#agesel').value = g; }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'sdate') { if (e.target.value) { ui.date = e.target.value; ui.g = defaultG(ui.date); $('#sgath').value = ui.g; fillAtt(); } }
    else if (e.target.id === 'sgath') { ui.g = e.target.value; fillAtt(); }
    else if (e.target.id === 'adate') { ui.adate = e.target.value; aOver(); }
    else if (e.target.id === 'agath') { ui.ag = e.target.value; ui.adate = ''; aOver(); }
    else if (e.target.id === 'amonth') { ui.amonth = e.target.value; }
    else if (e.target.id === 'admfiles') importAdminFiles(Array.from(e.target.files));
    else if (e.target.name === 'branch' && e.target.closest('#setupForm')) { const cw = $('#codewrap'); cw.hidden = !ACCESS_CODES[e.target.value] }
    else if (e.target.id === 'impfile') importMembers(e.target.files[0]);
    else if (e.target.id === 'resfile') restore(e.target.files[0]);
  });
  document.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f).entries());
    if (f.id === 'setupForm') {
      if (!/^\d{6}$/.test(v.pin)) { $('#err').textContent = 'The PIN must be 6 digits.'; return; }
      if (v.pin !== v.pin2) { $('#err').textContent = 'The PINs do not match.'; return; }
      if (ACCESS_CODES[v.branch] && (v.code || '').trim() !== ACCESS_CODES[v.branch]) { $('#err').textContent = 'The access code is not correct. Ask the church office.'; return; }
      const nm = v.name.trim();
      const bname = v.branch;
      for (const a of S.accounts) {
        if (a.pin !== null && (await sha(a.salt + v.pin)) === a.pin) {
          const pe = $('#pinerr'); pe.textContent = 'PIN already exists'; clearTimeout(pinTimer); pinTimer = setTimeout(() => { pe.textContent = ''; }, 3000); return;
        }
      }
      if (S.accounts.some((a) => a.name.toLowerCase() === nm.toLowerCase() && a.branch === bname)) { $('#err').textContent = 'That account already exists on this phone. Use Sign in.'; return; }
      const salt = Math.random().toString(36).slice(2);
      const acct = { name: nm, branch: bname, salt, pin: await sha(salt + v.pin) }; S.accounts.push(acct); S.setup = acct; save(); session.ok = true; ui.tab = isAdmin() ? 'a-imp' : 'more'; render(); toast('Welcome, ' + S.setup.name);
    } else if (f.id === 'loginForm') {
      if (Date.now() < session.lockUntil) { $('#err').textContent = 'Too many tries. Wait ' + Math.ceil((session.lockUntil - Date.now()) / 1000) + ' seconds.'; return; }
      const acc = S.accounts[parseInt(v.acct || '0', 10)] || S.accounts[0];
      if (acc.pin === null || (await sha(acc.salt + v.pin)) === acc.pin) { S.setup = acc; session.ok = true; session.fails = 0; ui.tab = isAdmin() ? 'a-over' : 'attendance'; render(); }
      else { session.fails++; if (session.fails >= 3) { session.lockUntil = Date.now() + 30000; session.fails = 0; } $('#err').textContent = 'Wrong PIN.'; f.pin.value = ''; }
    } else if (f.id === 'delAcctForm') {
      const a = S.setup;
      if (a.pin !== null && (await sha(a.salt + v.pin)) !== a.pin) { $('#err3').textContent = 'Wrong PIN.'; return; }
      closeModal(); deleteAccount(S.accounts.indexOf(a));
    } else if (f.id === 'toolForm') {
      let ok = false; for (const a of S.accounts) { if (a.branch === ADMIN && (a.pin === null || (await sha(a.salt + v.pin)) === a.pin)) { ok = true; break; } }
      if (!ok) { $('#err4').textContent = 'Wrong PIN.'; return; }
      closeModal(); doTool(f.dataset.do);
    } else if (f.id === 'branchForm') {
      const nm = (v.name || '').replace(/\s+/g, ' ').trim();
      if (BRANCHES.some((b) => b.toLowerCase() === nm.toLowerCase())) { $('#err5').textContent = 'That branch is already on the list.'; return; }
      if (!addBranch(nm)) { $('#err5').textContent = 'That name cannot be used.'; return; }
      save(); closeModal(); render(); toast('Branch added');
    } else if (f.id === 'pinForm') {
      if (!/^\d{6}$/.test(v.pin)) { $('#err2').textContent = 'The PIN must be 6 digits.'; return; }
      if (v.pin !== v.pin2) { $('#err2').textContent = 'The PINs do not match.'; return; }
      S.setup.salt = Math.random().toString(36).slice(2); S.setup.pin = await sha(S.setup.salt + v.pin); save(); closeModal(); toast('PIN changed');
    } else if (f.id === 'memForm') {
      const mid = f.dataset.id; const name = v.name.trim(); if (!name) return;
      const branch = isCombined() ? v.branch : myBranch();
      if (mid) { const m = S.members.find((x) => x.id === mid); Object.assign(m, { name, gender: v.gender, dob: v.dob, age: v.age, phone: v.phone.trim() }); }
      else {
        const dup = S.members.find((x) => x.name.toLowerCase() === name.toLowerCase() && x.branch === branch);
        if (dup && !confirm(name + ' already exists (' + dup.id + '). Add another person with the same name?')) return;
        S.members.push({ id: nextId(branch), name, gender: v.gender, dob: v.dob, age: v.age, branch, phone: v.phone.trim() });
      }
      save(); closeModal(); fillMembers(); toast(mid ? 'Saved' : 'Member added');
    } else if (f.id === 'visForm') {
      S.visitors.push({ id: nid(), date: ui.date, g: ui.g, name: v.name.trim(), home: v.home, ts: Date.now() }); S.lastMark = Date.now(); save(); closeModal(); fillAtt(); toast('Visitor added');
    }
  });

  function importMembers(file) {
    if (!file) return; const r = new FileReader();
    r.onload = () => {
      const rows = parseCSV(String(r.result)); if (rows.length < 2) return toast('That file has no members');
      const head = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s_]/g, ''));
      const col = (n) => head.indexOf(n);
      const ci = { left: col('leftdate'), id: col('memberid'), name: col('fullname'), g: col('gender'), dob: col('dateofbirth'), age: col('agegroup'), br: col('homebranch'), ph: col('contact') };
      if (ci.name < 0 || ci.br < 0) return toast('The file needs FullName and HomeBranch columns');
      let add = 0, upd = 0, skip = 0;
      rows.slice(1).forEach((x) => {
        const get = (i) => (i >= 0 && x[i] != null ? x[i].trim() : '');
        const name = get(ci.name); let br = BRANCHES.find((b) => b.toLowerCase() === get(ci.br).toLowerCase());
        if (!name || !br) { skip++; return; }
        if (!isCombined() && br !== myBranch()) { skip++; return; }
        const age = AGE_GROUPS.find((g) => g.toLowerCase() === get(ci.age).toLowerCase()) || ageGroupFor(get(ci.dob)) || 'Adult';
        const rec = { name, gender: get(ci.g) || 'Female', dob: get(ci.dob), age, branch: br, phone: get(ci.ph) };
        const lf = get(ci.left); if (/^\d{4}-\d{2}-\d{2}$/.test(lf)) rec.left = lf;
        let id = get(ci.id), ex = id && S.members.find((m) => m.id === id);
        if (ex && ci.left >= 0 && !rec.left) delete ex.left;
        if (ex) { Object.assign(ex, rec); upd++; } else { rec.id = id || nextId(br); S.members.push(rec); add++; }
      });
      save(); render(); toast(add + ' added, ' + upd + ' updated' + (skip ? ', ' + skip + ' skipped (other branch or incomplete)' : ''));
    };
    r.readAsText(file);
  }
  function restore(file) {
    if (!file) return; const r = new FileReader();
    r.onload = () => { try { let d = JSON.parse(r.result); if (!d.members || !(d.accounts || d.setup)) throw 0; d = norm(d); if (confirm('Replace everything on this phone with this backup?')) { S = d; save(); session.ok = false; render(); toast('Backup restored. Sign in with the PIN from that backup.'); } } catch (x) { toast('That is not a valid backup file'); } };
    r.readAsText(file);
  }

  /* ---------- start ---------- */
  const params = new URLSearchParams(location.search);
  if (params.get('demo') === '1' && !S.accounts.length) { seedDemo(); session.ok = true; }
  if (params.get('tab')) ui.tab = params.get('tab');
  fetch('branches.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).then((list) => {
    let ch = false;
    (Array.isArray(list) ? list : []).forEach((b) => {
      const name = b && String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 40), pre = b && String(b.prefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      if (!name || BRANCHES.some((x) => x.toLowerCase() === name.toLowerCase()) || [COMBINED, ADMIN].indexOf(name) >= 0) return;
      if (pre && !S.branches.some((x) => x.prefix === pre)) S.branches.push({ name, prefix: pre }); else addBranch(name);
      ch = true;
    });
    if (ch) { save(); const sel = $('#setupForm select[name=branch]'); if (sel) { const cur = sel.value; sel.innerHTML = branchOpts(); sel.value = cur; } }
  }).catch(() => {});
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
