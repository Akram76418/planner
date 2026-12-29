/* التواصل: محادثات فردية (tawasul) + قنوات الموظفين + إعلانات الشعب + إدارة الحسابات.
   يعتمد على sync.js (window.PLANNER_AUTH) وعلى ملفي comm-schema.sql و accounts.sql. */
(function () {
  'use strict';
  var P = window.PLANNER_AUTH;
  if (!P) return;
  var h = P.h;
  var ST = { tab: null, conv: null, convs: [], msgs: [], recips: null, q: '', chan: 'all', cohorts: [], cohort: null,
    items: [], home: { sup: null, ann: [] }, sched: { rows: [], form: null }, polls: { rows: [], form: false }, week: { rows: [], note: '' }, unread: {}, dmUnread: 0, busy: false, err: '', draft: '', file: null, admin: { pending: [], students: [], staff: [], reqs: [], rows: null, rowsInfo: '', sheet: null, sel: {}, dups: null, dupSel: {}, note: '', q: '', res: null, sub: 'create' }, timer: null, loaded: false };
  var CHAN = { all: ['الجميع', 'Everyone'], academic: ['أكاديمي', 'Academic'], practical: ['مشرف عملي', 'Practical supervisor'], admin: ['إداري', 'Administrative'] };
  var ROLE = { student: ['طالب', 'Student'], professor: ['عضو هيئة تدريس', 'Faculty'], staff: ['موظف', 'Staff'], admin: ['إدارة', 'Admin'] };

  function ar() { return P.lang() === 'ar'; }
  function T(a, e) { return ar() ? a : e; }
  function sb() { return P.sb(); }
  function me() { return (P.user() || {}).id; }
  function ctx() { return window.CTX || {}; }
  function role() { return ctx().role; }
  function isAdmin() { return role() === 'admin'; }
  function CAN(k) { return typeof window.CAN === 'function' ? window.CAN(k) : isAdmin(); }
  function kindBar() { var k = ST.admin.kind === 'ext' ? 'ext' : 'int'; return '<div class="cm-tabs" style="margin:6px 0"><button class="btn sm' + (k === 'int' ? ' pri' : '') + '" data-act="cm-kind" data-k="int">🏫 ' + h(T('طلبة الكلية', 'College students')) + '</button><button class="btn sm' + (k === 'ext' ? ' pri' : '') + '" data-act="cm-kind" data-k="ext">🌐 ' + h(T('الطلبة الخارجيون', 'External students')) + '</button></div>'; }
  function isExt() { return role() === 'student' && !!ctx().external; }      /* طالب شعبة خارجية: محادثة مع محاضريه + إعلانات شعبته فقط */
  function extAnn() { if (role() !== 'professor') return false; var c = (ST.cohorts || []).filter(function (x) { return x.id === ST.cohort; })[0]; return !!(c && c.is_external); }
  function canAnn() { return CAN('ann') || extAnn(); }
  function isStaff() { return role() === 'admin' || role() === 'professor' || role() === 'staff'; }
  function toast_(m) { if (typeof toast === 'function') toast(m); }
  function $c(s) { return document.querySelector(s); }
  function fmt(d) { try { var x = new Date(d); return x.toLocaleDateString(ar() ? 'ar' : 'en', { month: 'short', day: 'numeric' }) + ' ' + x.toLocaleTimeString(ar() ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function size(n) { n = Number(n) || 0; return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  async function rpc(name, args) {
    var r = await sb().rpc(name, args || {});
    if (r.error) throw new Error(r.error.message);
    return r.data;
  }
  function fail(e) { ST.err = (e && e.message) || String(e); draw(); }

  /* ---------- CSS (once) ---------- */
  var css = document.createElement('style');
  css.textContent = '.cm-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.cm-tabs .btn{position:relative}.cm-b{background:var(--bad,#c0392b);color:#fff;border-radius:99px;font-size:11px;padding:1px 6px;margin-inline-start:6px}' +
    '.cm-grid{display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:12px}@media(max-width:860px){.cm-grid{grid-template-columns:1fr}.cm-grid.open .cm-side{display:none}.cm-grid:not(.open) .cm-main{display:none}}' +
    '.cm-msgs{display:flex;flex-direction:column;gap:8px;max-height:58vh;overflow-y:auto;padding:4px}.cm-m{max-width:82%;padding:8px 12px;border-radius:12px;background:var(--card-2,rgba(127,127,127,.12));align-self:flex-start;white-space:pre-wrap;word-break:break-word}' +
    '.cm-m.me{align-self:flex-end;background:var(--accent-soft,#dbeafe)}.cm-m small{display:block;color:var(--muted);font-size:11px;margin-top:4px}.cm-m .nm{font-weight:600;font-size:12px;color:var(--muted)}' +
    '.cm-comp{display:flex;gap:8px;align-items:flex-end;margin-top:10px}.cm-comp textarea{flex:1;min-height:44px;max-height:140px}.cm-file{display:inline-flex;gap:6px;align-items:center;margin-top:6px;font-size:13px}' +
    '.cm-list .row.sel{outline:2px solid var(--accent)}.cm-ta{width:100%;min-height:120px;font-family:monospace;direction:ltr}';
  document.head.appendChild(css);

  /* ---------- entry points used by app.html ---------- */
  window.commView = function () { return '<div id="cm-root"></div>'; };
  window.commMount = function () {
    if (!ST.tab || (isExt() && ['dm', 'ann', 'me'].indexOf(ST.tab) < 0)) ST.tab = (role() === 'student' && !isExt()) ? 'home' : 'dm';
    draw();
    if (!ST.loaded) { ST.loaded = true; boot(); }
    clearInterval(ST.timer); ST.timer = setInterval(poll, 8000);
  };
  async function boot() {
    try {
      if (!isAdmin()) { try { ST.admNames = {}; (await rpc('comm_admin_names') || []).forEach(function (x) { ST.admNames[String(x).trim()] = 1; }); ST.admIds = {}; (await rpc('comm_admin_ids') || []).forEach(function (x) { ST.admIds[x] = 1; }); } catch (e) {} }
      if (role() === 'student' && window.EXAMS && window.EXAMS.visible()) { try { await window.EXAMS.load(); } catch (e) {} }
      ST.tkr = []; if (isStaff()) { try { ST.tkr = (await rpc('tk_my_rounds')) || []; } catch (e) { ST.tkr = []; } }
      ST.access = null; if (isStaff() && !isAdmin()) { try { ST.access = await rpc('comm_my_access'); } catch (e) { ST.access = { weekly: true, cohorts: true }; } }
      if (isStaff()) ST.cohorts = (await rpc('comm_list_cohorts')) || [];
      if (role() === 'student' && ctx().cohort_id) ST.cohort = ctx().cohort_id;
      else if (ST.cohorts[0]) ST.cohort = ST.cohorts[0].id;
      if (isAdmin()) { ST.admin.pending = CAN('reset') ? await rpc('comm_pending_passwords').catch(function () { return []; }) : []; ST.admin.reqs = CAN('requests') ? await rpc('comm_list_requests').catch(function () { return []; }) : []; }
      await loadDm(); await loadUnread(); await loadTab();
      if (!isAdmin()) { try { await loadPolls(); } catch (e) {} }
    } catch (e) { ST.err = e.message; }
    draw();
  }
  async function poll() {
    if (typeof UI === 'undefined' || UI.view !== 'comm' || document.hidden || !navigator.onLine) { if (UI && UI.view !== 'comm') clearInterval(ST.timer); return; }
    try {
      await loadUnread();
      if (ST.tab === 'dm') { await loadDm(); if (ST.conv) await loadMsgs(true); }
      else if (ST.tab === 'staff' || ST.tab === 'ann') await loadTab(true);
      softDraw();
    } catch (e) {}
  }
  async function loadUnread() {
    var u = {}, rows = await rpc('comm_unread_counts').catch(function () { return []; });
    (rows || []).forEach(function (r) { u[r.scope] = Number(r.unread) || 0; });
    ST.unread = u;
    try { ST.dmUnread = Number(await rpc('communication_unread_total')) || 0; } catch (e) { ST.dmUnread = 0; }
  }
  function peerId(c) { return c.counterpart_id || c.other_user_id || c.counterpart_user_id || c.participant_id; }
  async function loadDm() {
    ST.convs = (await rpc('list_communication_conversations', { folder: 'inbox', page_size: 50 })) || [];
    if (isStaff()) {   // شعبة كل طالب بجانب اسمه (لا يتعطل العرض إن لم يُشغَّل ملف SQL)
      var ids = ST.convs.map(peerId).filter(Boolean); ST.peerCoh = ST.peerCoh || {};
      if (ids.length) { try { (await rpc('comm_peer_cohorts', { p_ids: ids }) || []).forEach(function (x) { ST.peerCoh[x.user_id] = x.cohorts; }); } catch (e) {} }
    }
  }
  function cohTag(id) { var c = ST.peerCoh && ST.peerCoh[id]; return c ? ' <span class="pill" style="font-weight:400">' + h(c) + '</span>' : ''; }
  async function loadMsgs(keepScroll) {
    var rows = await rpc('comm_dm_messages', { p_conv: ST.conv.id, p_limit: 60 });
    ST.msgs = (rows || []).slice().reverse();
    if (!keepScroll) { try { await rpc('mark_communication_conversation_read', { target_conversation_id: ST.conv.id }); } catch (e) {} }
  }
  function acc(k) { return !(isStaff() && !isAdmin()) || !ST.access || !!ST.access[k]; }
  function blocked(tab) { return (tab === 'week' && !acc('weekly')) || ((tab === 'sched' || tab === 'ann') && isStaff() && !acc('cohorts')); }
  function lockHtml() { return '<div class="card"><h2>🔒 ' + h(T('ليست لديك صلاحية', 'No permission')) + '</h2><p class="sub">' + h(T('ليس لديك صلاحية لعرض هذا القسم. إن كنت تحتاجه فتواصل مع الإدارة لمنحك الصلاحية.', 'You do not have permission to view this section. Contact the administration to request access.')) + '</p></div>'; }
  async function loadTab(quiet) {
    if (blocked(ST.tab)) return;
    if (ST.tab === 'home') return loadHome();
    if (ST.tab === 'sched') return loadSched();
    if (ST.tab === 'poll') return loadPolls();
    if (ST.tab === 'week') return loadWeek();
    if (ST.tab === 'tk') return loadTk();
    if (ST.tab === 'mystu') return loadMyStu();
    if (ST.tab === 'staff') {
      var rows = await rpc('comm_channel_list', { p_channel: ST.chan, p_limit: 60 });
      ST.items = (rows || []).slice().reverse();
      await sb().from('comm_reads').upsert({ user_id: me(), scope: 'ch:' + ST.chan, last_read_at: new Date().toISOString() });
    } else if (ST.tab === 'ann' && ST.cohort) {
      ST.items = annSort((await rpc('comm_ann_list', { p_cohort: ST.cohort })) || []);
      await sb().from('comm_reads').upsert({ user_id: me(), scope: 'ann', last_read_at: new Date().toISOString() });
      if (!isAdmin()) { try { await rpc('comm_ann_mark_read', { p_cohort: ST.cohort }); } catch (e) {} }
    } else if (ST.tab === 'admin') {
      if (ST.admin.sub === 'requests') ST.admin.reqs = await rpc('comm_list_requests');
      if (ST.admin.sub === 'pending') ST.admin.pending = await rpc('comm_pending_passwords');
      if (ST.admin.sub === 'students') { try { ST.admin.students = await rpc('comm_list_students', { p_search: ST.admin.q || '', p_external: ST.admin.kind === 'ext' }); } catch (e1) { if (ST.admin.kind === 'ext') throw new Error(T('شغّل account-lockdown.sql في Supabase لعرض الطلبة الخارجيين.', 'Run account-lockdown.sql in Supabase to list external students.')); ST.admin.students = await rpc('comm_list_students', { p_search: ST.admin.q || '' }); } }
      if (ST.admin.sub === 'report') { ST.admin.rep = (await rpc('comm_cohort_report')) || []; }
      if (ST.admin.sub === 'audit') { ST.admin.au = (await rpc('comm_audit_list', { p_q: ST.admin.aq || '', p_limit: 200 })) || []; }
      if (ST.admin.sub === 'people' && !ST.cohorts) { try { ST.cohorts = await rpc('comm_list_cohorts'); } catch (e) { ST.cohorts = []; } }
      if (ST.admin.sub === 'people') { ST.admin.pp = ST.admin.pq ? ((await rpc('comm_people_search', { p_q: ST.admin.pq })) || []) : []; }
      if (ST.admin.sub === 'staff') { ST.admin.staff = await rpc('comm_list_staff'); await loadAcc(); }
      if (ST.admin.sub === 'assign') { ST.admin.staff = await rpc('comm_list_staff'); ST.admin.cp = await rpc('comm_cohort_professors'); }
      if (ST.admin.sub === 'cohorts') {
        ST.cohorts = await rpc('comm_list_cohorts'); ST.admin.cm = {};
        await Promise.all(ST.cohorts.map(async function (c) { try { ST.admin.cm[c.id] = (await rpc('comm_list_students', { p_cohort: c.id, p_search: '' })) || []; } catch (e) { ST.admin.cm[c.id] = []; } }));
      }
      if (ST.admin.sub === 'admins') { ST.admin.admins = await rpc('comm_list_admins'); ST.admin.staff = await rpc('comm_list_staff'); try { ST.admin.uperms = await rpc('comm_list_user_perms'); } catch (e) { ST.admin.uperms = null; } }
    }
  }

  /* ---------- files ---------- */
  function safeName(n) { var m = /\.[A-Za-z0-9]{1,8}$/.exec(n || ''); return Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6) + (m ? m[0] : ''); }
  async function upload(prefix, f) {
    if (f.size > 20 * 1048576) throw new Error(T('الحجم الأقصى 20 ميغابايت', 'Max file size is 20 MB'));
    var path = prefix + '/' + me() + '/' + safeName(f.name);
    var r = await sb().storage.from('comm-files').upload(path, f, { contentType: f.type || 'application/octet-stream' });
    if (r.error) throw new Error(T('تعذّر رفع الملف: ', 'File upload failed: ') + (r.error.message || r.error.error || r.error.statusCode || ''));
    return { file_path: path, file_name: f.name.slice(0, 200), file_type: f.type || '', file_size: f.size };
  }
  async function openFile(path) {
    var r = await sb().storage.from('comm-files').createSignedUrl(path, 120);
    if (r.error) return toast_(r.error.message);
    window.open(r.data.signedUrl, '_blank', 'noopener');
  }
  /* مُلتقط الملفات ثابت خارج الواجهة المُعاد رسمها: التحديث الدوري كان يحذف خانة الملف أثناء فتح نافذة الاختيار فيضيع الملف */
  function picker() {
    var P = document.getElementById('cm-picker');
    if (!P) {
      P = document.createElement('input'); P.type = 'file'; P.id = 'cm-picker'; P.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
      P.addEventListener('change', function () { var f = P.files && P.files[0]; if (f) { ST.file = f; ST.err = ''; draw(); } P.value = ''; });
      document.body.appendChild(P);
    }
    return P;
  }
  /* مُلتقط ملفات ثابت لصفحات الإدارة: التحديث الدوري (softDraw كل 8 ثوانٍ) كان يعيد رسم الصفحة ويحذف خانة الملف أثناء فتح نافذة الاختيار، فلا يصل الملف ولا تظهر أي رسالة */
  function filePicker(accept, cb) {
    var P = document.getElementById('cm-picker2');
    if (!P) { P = document.createElement('input'); P.type = 'file'; P.id = 'cm-picker2'; P.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0'; document.body.appendChild(P); }
    P.accept = accept;
    P.onchange = function () { var f = P.files && P.files[0]; P.value = ''; if (f) cb(f); };
    P.click();
  }
  function fileChip(m) { return m.file_path ? '<div><button class="btn sm" data-act="cm-file" data-p="' + h(m.file_path) + '">📎 ' + h(m.file_name || 'file') + ' · ' + size(m.file_size) + '</button></div>' : ''; }

  /* ---------- drawing ---------- */
  function badge(n) { return n > 0 ? '<span class="cm-b">' + n + '</span>' : ''; }
  function tabs() {
    var chU = 0; Object.keys(ST.unread).forEach(function (k) { if (k.indexOf('ch:') === 0) chU += ST.unread[k]; });
    if (isExt()) return '<div class="cm-tabs">' + [['dm', T('المحادثات', 'Chats'), ST.dmUnread], ['ann', T('إعلانات الشعبة', 'Cohort announcements'), ST.unread.ann || 0], ['me', T('حسابي', 'My account'), 0]].map(function (x) { return '<button class="btn' + (ST.tab === x[0] ? ' pri' : '') + '" data-act="cm-tab" data-t="' + x[0] + '">' + h(x[1]) + badge(x[2]) + '</button>'; }).join('') + '</div>';
    var t = role() === 'student' ? [['home', T('الرئيسية', 'Home'), 0]] : [];
    t.push(['dm', T('المحادثات', 'Chats'), ST.dmUnread]);
    if (isStaff()) t.push(['staff', T('قنوات الموظفين', 'Staff channels'), chU]);
    t.push(['ann', (blocked('ann') ? '🔒 ' : '') + T('إعلانات الشعب', 'Cohort announcements'), blocked('ann') ? 0 : (ST.unread.ann || 0)]);
    t.push(['sched', (blocked('sched') ? '🔒 ' : '') + T('الجدول', 'Schedule'), 0]);
    t.push(['poll', T('استبيانات', 'Polls'), !isAdmin() ? unvoted() : 0]);
    if (isStaff()) t.push(['tk', '🤝 ' + T('التكافل', 'Takaful'), tkTodo()]);
    if (role() === 'professor') t.push(['mystu', '👥 ' + T('طلبة شعبتي', 'My students'), 0]);
    if (isStaff()) t.push(['week', (blocked('week') ? '🔒 ' : '') + T('جدول الدوام', 'Weekly roster'), 0]);
    if (isAdmin() && admSubs().length) t.push(['admin', T('إدارة', 'Admin'), 0]);
    t.push(['me', T('حسابي', 'My account'), 0]);
    return '<div class="cm-tabs">' + t.map(function (x) { return '<button class="btn' + (ST.tab === x[0] ? ' pri' : '') + '" data-act="cm-tab" data-t="' + x[0] + '">' + h(x[1]) + badge(x[2]) + '</button>'; }).join('') + '</div>';
  }
  function draw() {
    var root = $c('#cm-root'); if (!root) return;
    var body = '';
    if (blocked(ST.tab)) body = lockHtml(); else if (ST.tab === 'dm') body = dmHtml(); else if (ST.tab === 'staff') body = staffHtml(); else if (ST.tab === 'ann') body = annHtml();
    else if (ST.tab === 'home') body = homeHtml(); else if (ST.tab === 'sched') body = schedHtml(); else if (ST.tab === 'poll') body = pollHtml(); else if (ST.tab === 'week') body = weekHtml(); else if (ST.tab === 'tk') body = tkHtml(); else if (ST.tab === 'mystu') body = myStuHtml();
    else if (ST.tab === 'admin') body = adminHtml(); else body = meHtml();
    root.innerHTML = '<header class="top"><h1>' + h(T('التواصل', 'Communication')) + '</h1></header>' + (window.EXAMS && window.EXAMS.noticeHtml ? window.EXAMS.noticeHtml() : '') + tabs() +
      (ST.err && body.indexOf('cm-comp') < 0 ? '<p class="pill bad">' + h(ST.err) + '</p>' : '') + body;
    var box = root.querySelector('.cm-msgs'); if (box) box.scrollTop = ST.tab === 'ann' ? 0 : box.scrollHeight;
    var ta = root.querySelector('#cm-text'); if (ta) ta.value = ST.draft;
    if (isAdmin()) {
      if (!CAN('delete')) root.querySelectorAll('[data-act^="cm-del"]').forEach(function (b) { b.remove(); });
      if (!CAN('reset')) root.querySelectorAll('[data-act^="cm-reset"]').forEach(function (b) { b.remove(); });
    }
  }
  function softDraw() { var a = document.activeElement; if (a && (a.id === 'cm-text' || a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return; draw(); }

  function composer(ph) {
    return (ST.err ? '<p class="pill bad" id="cm-err" style="display:block;margin-top:8px">⚠ ' + h(ST.err) + '</p>' : '') + '<div class="cm-comp"><textarea id="cm-text" placeholder="' + h(ph) + '" data-cm="draft"></textarea>' +
      '<button type="button" class="btn" data-act="cm-pick" title="' + h(T('إرفاق ملف', 'Attach file')) + '">📎</button>' +
      '<button class="btn pri" data-act="cm-send"' + (ST.busy ? ' disabled' : '') + '>' + h(ST.busy && ST.file ? T('جارٍ الرفع…', 'Uploading…') : T('إرسال', 'Send')) + '</button></div>' +
      (ST.file ? '<div class="cm-file">📎 ' + h(ST.file.name) + ' (' + size(ST.file.size) + ') <button class="btn sm" data-act="cm-unfile">✕</button></div>' : '');
  }
  /* أسماء المدراء تظهر لغير المدراء باسم «PCN» */
  function dn(n, id) { if (isAdmin()) return n; if (id && ST.admIds && ST.admIds[id]) return 'PCN'; return ST.admNames && ST.admNames[String(n || '').trim()] ? 'PCN' : n; }
  function msgHtml(m, mine, showName) {
    return '<div class="cm-m' + (mine ? ' me' : '') + '">' + (showName && !mine ? '<div class="nm">' + h(dn(m.sender_name || '', m.sender_id)) + '</div>' : '') +
      (m.title ? '<b>' + h(m.title) + '</b><br>' : '') + h(m.body || '') + fileChip(m) + '<small>' + h(fmt(m.created_at)) + '</small></div>';
  }

  function dmHtml() {
    var open = ST.conv ? ' open' : '';
    var list = '';
    if (ST.recips) {
      list = '<div class="form" style="margin-bottom:8px"><label>' + h(T('ابحث بالاسم أو الرقم', 'Search by name or number')) + '<input id="cm-q" value="' + h(ST.q) + '" data-cm="q"></label></div><div class="list cm-list">' +
        (ST.recips.map(function (r) { return '<button class="row click" data-act="cm-start" data-id="' + h(r.id) + '" data-n="' + h(dn(r.full_name, r.id)) + '"><div class="main"><div class="t">' + h(dn(r.full_name, r.id)) + '</div><div class="sub">' + h((ROLE[r.role] || [r.role, r.role])[ar() ? 0 : 1]) + (r.university_id ? ' · ' + h(r.university_id) : '') + '</div></div></button>'; }).join('') || '<div class="empty">' + h(T('لا نتائج', 'No results')) + '</div>') +
        '</div><button class="btn sm" data-act="cm-newclose">' + h(T('رجوع', 'Back')) + '</button>';
    } else {
      list = '<button class="btn pri" data-act="cm-new" style="margin-bottom:8px">' + h(T('+ محادثة جديدة', '+ New chat')) + '</button><div class="list cm-list">' +
        (ST.convs.map(function (c) { return '<button class="row click' + (ST.conv && ST.conv.id === c.id ? ' sel' : '') + '" data-act="cm-open" data-id="' + h(c.id) + '"><div class="main"><div class="t">' + h(dn(c.counterpart_name, peerId(c)) || '—') + cohTag(peerId(c)) + badge(c.unread_count) + '</div><div class="sub">' + h(c.last_message_preview || '') + '</div></div></button>'; }).join('') || '<div class="empty">' + h(T('لا محادثات بعد', 'No chats yet')) + '</div>') + '</div>';
    }
    var main = ST.conv ? '<div class="card"><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><button class="btn sm" data-act="cm-back">' + h(T('رجوع', 'Back')) + '</button><b>' + h(ST.conv.name || '') + '</b>' + cohTag(ST.conv.peer) + '</div><div class="cm-msgs">' +
      ST.msgs.map(function (m) { return msgHtml(m, m.sender_id === me(), false); }).join('') + '</div>' + composer(T('اكتب رسالة…', 'Type a message…')) + '</div>'
      : '<div class="card"><div class="empty">' + h(T('اختر محادثة أو ابدأ محادثة جديدة', 'Pick a chat or start a new one')) + '</div></div>';
    return '<div class="cm-grid' + open + '"><div class="cm-side">' + list + '</div><div class="cm-main">' + main + '</div></div>';
  }

  function chanOptions() {
    var out = ['all'];
    if (isAdmin() || role() === 'professor') out = ['all', 'academic', 'practical', 'admin']; else if (ctx().category) out.push(ctx().category);
    return out;
  }
  function staffHtml() {
    var opts = chanOptions();
    if (opts.indexOf(ST.chan) < 0) ST.chan = 'all';
    return '<div class="card"><label>' + h(T('القناة', 'Channel')) + ' <select id="cm-chan" data-cm="chan">' + opts.map(function (c) { return '<option value="' + c + '"' + (c === ST.chan ? ' selected' : '') + '>' + h(CHAN[c][ar() ? 0 : 1]) + (ST.unread['ch:' + c] ? ' (' + ST.unread['ch:' + c] + ')' : '') + '</option>'; }).join('') + '</select></label>' +
      (!isAdmin() && role() !== 'professor' && !ctx().category ? '<p class="sub">' + h(T('لم تحدّد الإدارة تصنيفك بعد، لذلك ترى قناة «الجميع» فقط.', 'Your category is not set yet; you only see the Everyone channel.')) + '</p>' : '') +
      '<div class="cm-msgs" style="margin-top:10px">' + (ST.items.map(function (m) { return msgHtml(m, m.sender_id === me(), true); }).join('') || '<div class="empty">' + h(T('لا رسائل', 'No messages')) + '</div>') + '</div>' +
      composer(T('اكتب للقناة…', 'Write to the channel…')) + '</div>';
  }

  function annHtml() {
    var sel = '';
    if (isStaff()) sel = '<label>' + h(T('الشعبة', 'Cohort')) + ' <select id="cm-coh" data-cm="coh">' + ST.cohorts.filter(function (c) { return c.is_active; }).map(function (c) { return '<option value="' + c.id + '"' + (c.id === ST.cohort ? ' selected' : '') + '>' + h(c.name) + '</option>'; }).join('') + '</select></label>';
    else if (!ST.cohort) return '<div class="card"><div class="empty">' + h(T('لم تُسنَد إلى شعبة بعد. تواصل مع الإدارة.', 'You are not assigned to a cohort yet. Contact the administration.')) + '</div></div>';
    else sel = '<b>' + h(ctx().cohort_name || '') + '</b>';
    var post = canAnn() ? '<div style="margin:10px 0;padding-bottom:10px;border-bottom:1px solid var(--bd)">' + (CAN('ann') ? annPick() : '<div class="sub">' + h(T('إعلان إلى شعبتك الخارجية: يراه طلبتها فقط.', 'Announcement to your external cohort: only its students see it.')) + '</div>') + '<input id="cm-title" placeholder="' + h(T('عنوان الإعلان (اختياري)', 'Title (optional)')) + '" data-cm="title" style="width:100%;margin:6px 0">' + composer(T('نص الإعلان…', 'Announcement…')) + '</div>' : '';
    return '<div class="card">' + sel + '<p class="sub">' + h(isExt() ? T('إعلانات محاضريك وإدارة الاختبارات. للرد راسل محاضرك من «المحادثات».', 'Announcements from your lecturers. To reply, message them from Chats.') : T('الإعلانات من الإدارة فقط، ولا يمكن الرد عليها.', 'Announcements come from the administration only; replies are not possible.')) + '</p>' +
      post + '<div class="cm-msgs">' + (ST.items.map(annMsg).join('') || '<div class="empty">' + h(T('لا إعلانات', 'No announcements')) + '</div>') + '</div></div>';
  }

  function meHtml() {
    var c = ctx();
    return '<div class="card"><h2>' + h(c.name || '') + '</h2><p class="sub">' + h((ROLE[c.role] || ['', ''])[ar() ? 0 : 1]) + (c.cohort_name ? ' · ' + h(c.cohort_name) : '') + '</p>' +
      '<div class="form"><label>' + h(T('كلمة مرور جديدة (8 أحرف على الأقل)', 'New password (min 8)')) + '<input id="cm-np" type="password" autocomplete="new-password"></label></div>' +
      '<div class="tabs"><button class="btn pri" data-act="cm-pw">' + h(T('تغيير كلمة المرور', 'Change password')) + '</button><button class="btn" data-act="push-enable">' + h(T('تفعيل إشعارات الرسائل على هذا الجهاز', 'Enable message notifications on this device')) + '</button><button class="btn" data-act="sign-out">' + h(T('تسجيل الخروج', 'Sign out')) + '</button></div></div>';
  }

  var SUBPERM = { create: 'create', requests: 'requests', pending: 'reset', students: 'students', people: 'students', dups: 'students', staff: 'staff', assign: 'staff', cohorts: 'cohorts', report: 'students', audit: 'main', admins: 'main' };
  function admSubs() { return Object.keys(SUBPERM).filter(function (k) { return CAN(SUBPERM[k]); }).map(function (k) { return [k]; }); }
  var PERM_LIST = [['create', 'إنشاء حسابات', 'Create accounts'], ['requests', 'طلبات التسجيل', 'Sign-up requests'], ['students', 'الطلبة والشعب والتكرار', 'Students, cohorts, duplicates'], ['staff', 'الموظفون والأكاديميون', 'Staff & academics'], ['cohorts', 'إدارة الشعب', 'Manage cohorts'], ['reset', 'إعادة كلمات المرور', 'Reset passwords'], ['delete', 'حذف الحسابات', 'Delete accounts'], ['ann', 'الإعلانات والقنوات', 'Announcements & channels'], ['sched', 'جدول المحاضرات', 'Schedule'], ['poll', 'الاستبيانات', 'Polls'], ['weekly', 'جدول الدوام', 'Weekly roster'], ['logs', 'السجلات', 'Logs'], ['wipe', 'مسح الرسائل', 'Wipe messages'], ['proj', 'المشاريع الخارجية', 'External projects'], ['book', 'حجز المحاضرات', 'Lecture booking'], ['tk', 'التكافل (إدارة الدورات والمبالغ)', 'Takaful management'], ['iv', 'المقابلات', 'Interviews'], ['ex', 'الاختبارات (إدارة وتصحيح)', 'Exams (manage & grade)'], ['rs', 'أبحاث الماجستير (إدارة كل المجموعات)', 'Master research (manage all groups)'], ['wb', 'الويبنار (إدارة كل الويبنارات)', 'Webinars (manage all)'], ['sales', 'المبيعات (حسابات توصيل يومية خاصة)', 'Sales (private daily accounts)'], ['all_ex', 'يرى كل الاختبارات (وليس اختباراته فقط)', 'See ALL exams (not only own)'], ['all_wb', 'يرى كل الويبنارات (وليس ما أنشأه فقط)', 'See ALL webinars (not only own)'], ['all_rs', 'يرى كل مجموعات الأبحاث', 'See ALL research groups'], ['all_iv', 'يرى كل جلسات المقابلات', 'See ALL interview sessions'], ['all_poll', 'يدير كل الاستبيانات', 'Manage ALL polls'], ['p_dash', 'منظّم الأعمال: لوحة التحكم', 'Planner: Dashboard'], ['p_cal', 'منظّم الأعمال: التقويم', 'Planner: Calendar'], ['p_appts', 'منظّم الأعمال: المواعيد', 'Planner: Appointments'], ['p_follow', 'منظّم الأعمال: متابعاتي اليومية', 'Planner: Daily follow-ups'], ['p_reports', 'منظّم الأعمال: التقارير والإنجازات', 'Planner: Reports']];
  function normQ(t) { return String(t || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim(); }
  function staffTools(A) {
    var found = A.found ? '<div class="list" style="margin-top:6px">' + (A.found.map(function (x) {
      var isStf = x.role === 'staff' || x.role === 'professor';
      return '<div class="row"><div class="main"><div class="t">' + h(x.full_name) + '</div><div class="sub">' + h((ROLE[x.role] || [x.role, x.role])[ar() ? 0 : 1]) + (x.number ? ' · ' + h(x.number) : '') + '</div></div><div class="act">' +
        (isStf ? '<span class="pill ok">' + h(T('ضمن الموظفين', 'In staff list')) + '</span>' : '<button class="btn sm pri" data-act="cm-mkstaff" data-id="' + h(x.id) + '" data-n="' + h(x.full_name) + '" data-confirm="1" data-confirm-text="اضغط لتأكيد التحويل">' + h(T('تحويل إلى موظف', 'Make staff')) + '</button>') + '</div></div>';
    }).join('') || '<div class="empty">' + h(T('لا نتائج في أي نوع حساب', 'No account found')) + '</div>') + '</div>' : '';
    return '<div class="card" style="margin:8px 0"><div class="form">' +
      '<label>' + h(T('بحث في قائمة الموظفين (اسم أو رقم)', 'Filter staff list (name or number)')) + '<input id="st-q" data-cm="stq" value="' + h(A.stq || '') + '" placeholder="' + h(T('اكتب ثم Enter', 'Type then Enter')) + '"></label>' +
      '<label>' + h(T('بحث في كل الحسابات (لو لم تجد الموظف)', 'Search all accounts')) + '<input id="st-fq" data-cm="stfq" value="' + h(A.fq || '') + '" placeholder="' + h(T('اسم أو رقم ثم Enter', 'Name or number, Enter')) + '"></label></div>' + found +
      '<details style="margin-top:8px"' + (A.addOpen ? ' open' : '') + '><summary><b>' + h(T('+ إضافة موظف جديد', '+ Add a staff member')) + '</b></summary><div class="form" style="margin-top:6px">' +
      '<label>' + h(T('الاسم الكامل', 'Full name')) + '<input id="sa-name" value="' + h(A.saName || '') + '"></label>' +
      '<label>' + h(T('الرقم الوظيفي (اسم الدخول)', 'Employee number')) + '<input id="sa-num" dir="ltr" value="' + h(A.saNum || '') + '"></label>' +
      '<label>' + h(T('النوع', 'Type')) + '<select id="sa-role"><option value="staff">' + h(ROLE.staff[ar() ? 0 : 1]) + '</option><option value="professor">' + h(ROLE.professor[ar() ? 0 : 1]) + '</option></select></label>' +
      '<label>' + h(T('التصنيف', 'Category')) + '<select id="sa-cat"><option value="">—</option>' + ['academic', 'practical', 'admin'].map(function (k) { return '<option value="' + k + '">' + h(CHAN[k][ar() ? 0 : 1]) + '</option>'; }).join('') + '</select></label>' +
      '<label class="ck" style="grid-column:1/-1"><input id="sa-same" type="checkbox"> ' + h(T('السماح بإنشائه حتى لو وُجد اسم مشابه', 'Allow even if a similar name exists')) + '</label></div>' +
      '<button class="btn pri" data-act="cm-addstaff">' + h(T('إضافة', 'Add')) + '</button></details></div>';
  }
  var UP_LIST = [['book', 'حجز المحاضرات (حجوزاته فقط)', 'Lecture booking (own only)'], ['ex', 'إنشاء الاختبارات وتصحيحها (اختباراته فقط)', 'Create & grade exams (own only)'], ['wb', 'إنشاء الويبنارات (ما أنشأه فقط)', 'Create webinars (own only)'], ['rs', 'إنشاء مجموعات أبحاث (مجموعاته فقط)', 'Create research groups (own only)'], ['iv', 'إدارة جلسات المقابلات (جلساته فقط)', 'Manage interview sessions (own only)'], ['sales', 'المبيعات (حسابات توصيل يومية خاصة به)', 'Sales (own private daily accounts)']];
  function upPane() {
    var A = ST.admin, L = A.uperms, q = normQ(A.upq || '');
    if (!L) return '<div class="card"><h2>' + h(T('صلاحيات الحسابات', 'Account permissions')) + '</h2><div class="empty">' + h(T('شغّل ملف user-perms.sql في Supabase أولاً', 'Run user-perms.sql in Supabase first')) + '</div></div>';
    var rows = L.filter(function (x) { return !q || normQ(x.full_name).indexOf(q) > -1; }).map(function (x) {
      var dr = (A.upDraft && A.upDraft[x.id]) || x.perms || {}, n = UP_LIST.filter(function (p) { return dr[p[0]]; }).length;
      return '<details class="card" style="margin:6px 0"' + (A.upOpen === x.id ? ' open' : '') + '><summary><b>' + h(x.full_name) + '</b> <span class="sub">' + h((ROLE[x.role] || [x.role, x.role])[ar() ? 0 : 1]) + '</span>' + (n ? ' <span class="pill ok">' + n + '</span>' : '') + '</summary><div class="form" style="margin-top:6px">' +
        UP_LIST.map(function (p) { return '<label class="ck"><input type="checkbox" data-cm="uperm" data-id="' + h(x.id) + '" data-k="' + p[0] + '"' + (dr[p[0]] ? ' checked' : '') + '> ' + h(T(p[1], p[2])) + '</label>'; }).join('') +
        '</div><button class="btn sm pri" style="margin-top:8px" data-act="cm-up-save" data-id="' + h(x.id) + '">' + h(T('حفظ', 'Save')) + '</button></details>';
    }).join('') || '<div class="empty">—</div>';
    return '<div class="card"><h2>' + h(T('صلاحيات الحسابات', 'Account permissions')) + '</h2><p class="sub">' + h(T('كل حساب يملك افتراضياً ما يلزم دوره فقط. ضع علامة أمام أي إضافة تريد منحها لشخص دون ترقيته إلى مسؤول؛ ويبقى يرى ما أنشأه هو فقط.', 'Each account has only what its role needs. Tick extras to grant them without promoting to admin; they still see only what they created.')) + '</p>' +
      '<label>' + h(T('بحث بالاسم', 'Search by name')) + '<input id="up-q" data-cm="upq" value="' + h(A.upq || '') + '"></label><div class="list">' + rows + '</div></div>';
  }
  function adminsPane() {
    var A = ST.admin, list = A.admins || [], cand = (A.staff || []).filter(function (x) { return x.role !== 'admin'; });
    var rows = list.map(function (a) {
      if (!a.is_sub) return '<div class="row"><div class="main"><div class="t">' + h(a.full_name) + '</div><div class="sub">' + h(T('مسؤول رئيسي — كل الصلاحيات', 'Main admin — full access')) + '</div></div></div>';
      var dr = A.permDraft && A.permDraft[a.id] || a.perms || {};
      return '<div class="card" style="margin:8px 0"><h3>' + h(a.full_name) + ' <span class="pill">' + h(T('مسؤول فرعي', 'Sub-admin')) + '</span></h3><div class="form">' +
        PERM_LIST.map(function (x) { return '<label class="ck"><input type="checkbox" data-cm="admperm" data-id="' + h(a.id) + '" data-k="' + x[0] + '"' + (dr[x[0]] ? ' checked' : '') + '> ' + h(T(x[1], x[2])) + '</label>'; }).join('') +
        '</div><div class="tabs" style="margin-top:8px"><button class="btn sm pri" data-act="cm-adm-save" data-id="' + h(a.id) + '">' + h(T('حفظ الصلاحيات', 'Save permissions')) + '</button> <button class="btn sm bad" data-act="cm-adm-rm" data-id="' + h(a.id) + '" data-confirm="1" data-confirm-text="اضغط لتأكيد الإزالة">' + h(T('إلغاء المسؤولية', 'Remove admin')) + '</button></div></div>';
    }).join('') || '<div class="empty">—</div>';
    return upPane() + '<div class="card"><h2>' + h(T('المسؤولون', 'Admins')) + '</h2><p class="sub">' + h(T('رقّ موظفاً أو عضو هيئة تدريس إلى مسؤول فرعي، ثم حدّد ما يُسمح له به. الدفتر المالي وهذه الشاشة للمسؤول الرئيسي وحده.', 'Promote a staff or faculty member to sub-admin and choose what they may do. The ledger and this screen stay main-admin only.')) + '</p>' +
      '<div class="tabs"><select id="adm-new" data-cm="admnew"><option value="">' + h(T('اختر موظفاً…', 'Choose a staff member…')) + '</option>' + cand.map(function (x) { return '<option value="' + h(x.id) + '"' + (A.admNew === x.id ? ' selected' : '') + '>' + h(x.full_name) + '</option>'; }).join('') + '</select> <button class="btn sm pri" data-act="cm-adm-add">' + h(T('ترقية إلى مسؤول فرعي', 'Promote to sub-admin')) + '</button></div>' +
      '<div class="list">' + rows + '</div></div>';
  }
  function adminHtml() {
    var A = ST.admin, subs = [['create', T('إنشاء حسابات', 'Create accounts')], ['requests', T('طلبات التسجيل', 'Sign-up requests') + ' (' + A.reqs.length + ')'], ['pending', T('لم يغيّروا كلمتهم', 'Not changed yet') + ' (' + A.pending.length + ')'], ['students', T('الطلبة والشعب', 'Students & cohorts')], ['people', T('🔎 بحث شامل', 'Search all')], ['dups', T('التكرار', 'Duplicates')], ['staff', T('تصنيف الموظفين', 'Staff categories')], ['assign', T('ربط الأكاديميين', 'Assign academics')], ['cohorts', T('الشعب', 'Cohorts')], ['report', T('📊 تقرير الشعب', 'Cohort report')], ['audit', T('🕘 سجل التعديلات', 'Audit log')], ['admins', T('المسؤولون', 'Admins')]];
    var okSub = admSubs().map(function (x) { return x[0]; }); subs = subs.filter(function (x) { return okSub.indexOf(x[0]) >= 0; });
    if (okSub.indexOf(A.sub) < 0) A.sub = okSub[0];
    var nav = '<div class="cm-tabs">' + subs.map(function (s) { return '<button class="btn sm' + (A.sub === s[0] ? ' pri' : '') + '" data-act="cm-sub" data-s="' + s[0] + '">' + h(s[1]) + '</button>'; }).join('') + '</div>';
    var cohOpt = function (selId) { return ST.cohorts.map(function (c) { return '<option value="' + c.id + '"' + (c.id === selId ? ' selected' : '') + '>' + h(c.name) + '</option>'; }).join(''); };
    var body = '';
    if (A.sub === 'create') {
      body = '<p class="sub">' + h(T('ألصق سطراً لكل شخص: الرقم الأكاديمي (للموظف: الرقم الوظيفي) ثم فاصلة أو Tab ثم الاسم. كلمة المرور الافتراضية 12345678 ويُلزَم تغييرها عند أول دخول.', 'One person per line: academic number, comma or Tab, name. Default password 12345678; they must change it at first sign-in.')) + '</p>' +
        '<div style="margin:8px 0"><button type="button" class="btn" data-act="cm-pick-xlsx">📄 ' + h(T('رفع ملف Excel أو CSV', 'Upload Excel or CSV')) + '</button> <span class="sub">' + h(T('أعمدة الملف: الرقم الجامعي، الاسم (اختياري: التخصص، الشعبة)', 'Columns: number, name (optional: major, cohort)')) + '</span></div>' +
        (A.rows ? '<p class="pill ok">' + h(A.rowsInfo) + ' <button class="btn sm" data-act="cm-clearrows">✕</button></p>' : '') +
        (A.sheet ? sheetHtml() : '') +
        (A.rows ? '' : quickAdd(A)) +
        '<details style="margin:6px 0"' + (A.rows ? ' open' : '') + '><summary class="sub">' + h(T('لصق قائمة جاهزة (اختياري)', 'Paste a ready list (optional)')) + '</summary><textarea id="ac-list" class="cm-ta" data-cm="cf" data-k="list" placeholder="20250071, الاسم"' + (A.rows ? ' disabled' : '') + '>' + h(A.clist || '') + '</textarea></details>' +
        '<label class="ck" style="margin:6px 0"><input id="ac-same" type="checkbox" data-cm="cf" data-k="same"' + (A.csame ? ' checked' : '') + '> ' + h(T('السماح بأسماء متشابهة (الافتراضي: يُتخطى من اسمه موجود)', 'Allow similar names (default: skip existing names)')) + '</label>' +
        '<div class="card" style="margin:6px 0;padding:8px 10px"><label class="ck"><input id="ac-pfx" type="checkbox" data-cm="cf" data-k="pfx"' + (A.cpfx ? ' checked' : '') + '> ' + h(T('طلبة من جامعة أخرى: إن كان الرقم الجامعي موجوداً لطالب آخر في الكلية، أنشئ الحساب برقم يبدأ بالبادئة:', 'Students from another university: if the number already belongs to another student, create the account with this prefix:')) + '</label> <input id="ac-pfxv" data-cm="cf" data-k="pfxv" value="' + h(A.cpfxv || 'EX') + '" maxlength="4" style="width:70px" dir="ltr"><div class="sub">' + h(T('يدخل الطالب بالرقم مع البادئة، مثل EX120260051. من أُنشئ سابقاً بنفس الاسم يُتخطى ولا يتكرر. تُعرض لك أرقام الدخول الجديدة لتسلّمها لهم.', 'The student logs in with the prefixed number, e.g. EX120260051. Accounts already created with the same name are skipped. You get the new login numbers to hand out.')) + '</div></div>' +
        '<div class="form"><label>' + h(T('النوع', 'Type')) + '<select id="ac-role" data-cm="cf" data-k="role">' + ['student', 'staff', 'professor'].map(function (k) { return '<option value="' + k + '"' + ((A.crole || 'student') === k ? ' selected' : '') + '>' + h(ROLE[k][ar() ? 0 : 1]) + '</option>'; }).join('') + '</select></label>' +
        '<label>' + h(T('التخصص (اختياري)', 'Major (optional)')) + '<input id="ac-major" data-cm="cf" data-k="major" value="' + h(A.cmajor || '') + '"></label>' +
        '<label>' + h(T('الشعبة (للطلبة)', 'Cohort (students)')) + '<select id="ac-coh" data-cm="cf" data-k="coh"><option value="">—</option>' + cohOpt(Number(A.ccoh) || 0) + '</select></label>' +
        '<label>' + h(T('تصنيف (للموظفين)', 'Category (staff)')) + '<select id="ac-cat" data-cm="cf" data-k="cat"><option value="">—</option>' + ['academic', 'practical', 'admin'].map(function (k) { return '<option value="' + k + '"' + (A.ccat === k ? ' selected' : '') + '>' + h(CHAN[k][ar() ? 0 : 1]) + '</option>'; }).join('') + '</select></label></div>' +
        '<button class="btn pri" data-act="cm-create"' + (ST.busy ? ' disabled' : '') + '>' + h(ST.busy ? T('جارٍ الإنشاء…', 'Creating…') : T('إنشاء الحسابات', 'Create accounts')) + '</button>' +
        (A.res ? '<p class="sub">' + h(A.res) + '</p>' : '') +
        (A.pfxList && A.pfxList.length ? '<div class="card" style="margin:6px 0"><b>' + h(T('أرقام الدخول الجديدة (ببادئة): ', 'New prefixed logins: ') + A.pfxList.length) + '</b><div class="sub" dir="ltr" style="white-space:pre-wrap">' + h(A.pfxList.slice(0, 40).map(function (x) { return x.login + '  ←  ' + x.name; }).join('\n')) + '</div><button class="btn sm" data-act="cm-pfx-csv">⬇ ' + h(T('تنزيل القائمة (CSV)', 'Download list (CSV)')) + '</button></div>' : '');
    } else if (A.sub === 'requests') {
      body = '<p class="sub">' + h(T('عند الموافقة يُنشأ الحساب بكلمة المرور 12345678 ويُلزَم الطالب بتغييرها.', 'On approval the account is created with password 12345678; the student must change it.')) + '</p>' +
        (A.reqs.length ? '<div class="form"><label>' + h(T('الشعبة عند الموافقة', 'Cohort on approval')) + '<select id="rq-coh"><option value="">—</option>' + cohOpt(0) + '</select></label><div style="align-self:end"><button class="btn pri" data-act="cm-approve-all" data-confirm="1" data-confirm-text="اضغط لتأكيد الاعتماد"' + (ST.busy ? ' disabled' : '') + '>' + h(T('موافقة على الكل', 'Approve all')) + '</button></div></div>' : '') +
        '<div class="list">' + (A.reqs.map(function (r) { return '<div class="row"><div class="main"><div class="t">' + h(r.full_name) + '</div><div class="sub">' + (r.kind === 'staff' ? h(T('موظف', 'Staff')) + ' · ' : '') + h(r.number) + (r.major ? ' · ' + h(r.major) : '') + (r.phone ? ' · ' + h(r.phone) : '') + '</div></div><div class="act"><button class="btn sm pri" data-act="cm-approve" data-id="' + r.id + '">' + h(T('موافقة', 'Approve')) + '</button> <button class="btn sm bad" data-act="cm-reject" data-id="' + r.id + '" data-confirm="1" data-confirm-text="اضغط لتأكيد الرفض">' + h(T('رفض', 'Reject')) + '</button></div></div>'; }).join('') || '<div class="empty">' + h(T('لا طلبات', 'No requests')) + '</div>') + '</div>';
    } else if (A.sub === 'pending') {
      var pendAll = A.pending, pendShown = pendAll.filter(function (p) { return (A.kind === 'ext') === !!p.is_external; });
      body = kindBar() + '<p class="sub">' + h(T('هؤلاء لم يغيّروا كلمة المرور الافتراضية بعد.', 'These people have not changed the default password yet.')) + '</p>' +
        (pendShown.length ? '<div class="tabs" style="margin:8px 0"><label class="ck"><input type="checkbox" data-cm="pselall"' + (pendShown.length && pendSelCount() === pendShown.length ? ' checked' : '') + '> ' + h(T('تحديد الكل', 'Select all')) + '</label><button class="btn sm bad" data-act="cm-del-pend"' + (pendSelCount() ? '' : ' disabled') + '>' + h(T('حذف المحدد', 'Delete selected')) + ' (' + pendSelCount() + ')</button></div>' : '') + '<div class="list">' +
        (pendShown.map(function (p) { return '<div class="row"><label style="padding-inline-end:8px"><input type="checkbox" data-cm="psel" data-id="' + h(p.user_id) + '"' + (A.sel[p.user_id] ? ' checked' : '') + '></label><div class="main"><div class="t">' + h(p.full_name) + '</div><div class="sub">' + h(p.university_id || '') + ' · ' + h(fmt(p.created_at)) + '</div></div></div>'; }).join('') || '<div class="empty">' + h(T('الجميع غيّروا كلمتهم', 'Everyone has changed it')) + '</div>') + '</div>';
    } else if (A.sub === 'students') {
      body = kindBar() + '<div class="form"><label>' + h(T('بحث', 'Search')) + '<input id="cm-sq" value="' + h(A.q) + '" data-cm="sq"></label><div style="align-self:end"><button class="btn" data-act="cm-sfind">' + h(T('بحث', 'Search')) + '</button></div></div>' +
        '<details style="margin:8px 0"><summary>' + h(T('إسناد جماعي بالأرقام', 'Bulk assign by numbers')) + '</summary><textarea id="bk-ids" class="cm-ta" placeholder="20250071&#10;20250072"></textarea><select id="bk-coh">' + cohOpt(0) + '</select> <button class="btn pri" data-act="cm-bulk">' + h(T('إسناد', 'Assign')) + '</button></details>' +
        '<div class="tabs" style="margin:8px 0"><label class="ck"><input type="checkbox" data-cm="selall"' + ((A.students || []).length && selCount() === (A.students || []).length ? ' checked' : '') + '> ' + h(T('تحديد الكل المعروض', 'Select all shown')) + '</label><button class="btn sm bad" data-act="cm-del-sel"' + (selCount() ? '' : ' disabled') + '>' + h(T('حذف المحدد', 'Delete selected')) + ' (' + selCount() + ')</button> <button class="btn sm" data-act="cm-reset-sel"' + (selCount() ? '' : ' disabled') + '>' + h(T('كلمة افتراضية للمحدد', 'Reset selected')) + '</button> <button class="btn sm bad" data-act="cm-reset-all" data-scope="students">' + h(T('إعادة كلمة المرور لكل الطلبة', 'Reset all students')) + '</button><span class="sub">' + h(T('المعروض: ', 'Shown: ') + (A.students || []).length) + '</span></div>' +
        '<div class="list">' + ((A.students || []).map(function (s) { return '<div class="row"><label style="padding-inline-end:8px"><input type="checkbox" data-cm="sel" data-id="' + h(s.id) + '"' + (A.sel[s.id] ? ' checked' : '') + '></label><div class="main"><div class="t">' + h(s.full_name) + '</div><div class="sub">' + h(s.university_id || '') + ' · ' + h(s.major || '') + '</div></div><div class="act"><select data-cm="assign" data-id="' + h(s.id) + '"><option value="">—</option>' + cohOpt(s.cohort_id) + '</select> <button class="btn sm bad" data-act="cm-reset" data-id="' + h(s.id) + '" data-confirm="1" data-confirm-text="اضغط لتأكيد إعادة التعيين">' + h(T('كلمة افتراضية', 'Reset pw')) + '</button></div></div>'; }).join('') || '<div class="empty">' + h(T('اكتب اسماً أو رقماً ثم ابحث', 'Search by name or number')) + '</div>') + '</div>';
    } else if (A.sub === 'report') {
      body = '<p class="sub">' + h(T('النشاط آخر 14 يوماً، والإعلانات آخر 30 يوماً. نسبة القراءة = القراءات ÷ (عدد الإعلانات × أعضاء الشعبة).', 'Activity over 14 days; announcements over 30 days. Read % = reads ÷ (announcements × members).')) + '</p>' +
        '<div class="tabs"><button class="btn" data-act="cm-backup">💾 ' + h(T('نسخة احتياطية (Excel)', 'Backup (Excel)')) + '</button> <button class="btn pri" data-act="cm-actxl">📊 ' + h(T('تصدير النشطين وغير النشطين (Excel)', 'Export active / inactive students (Excel)')) + '</button></div>' +
        (A.note ? '<p class="pill ok">' + h(A.note) + '</p>' : '') +
        '<div class="list">' + ((A.rep || []).map(function (r) {
          return '<div class="row"><div class="main"><b dir="ltr">' + h(r.cohort_name) + '</b><div class="sub">' + r.members + ' ' + h(T('طالب', 'students')) + ' · ' + h(T('لم يدخلوا أبداً', 'never signed in')) + ': ' + r.never_signed + ' · ' + h(T('غائبون 14 يوماً', 'inactive 14d')) + ': ' + r.inactive_14 + ' · ' + h(T('كلمة افتراضية', 'default password')) + ': ' + r.default_pw + ' · ' + h(T('إعلانات', 'announcements')) + ': ' + r.ann_30 + (r.read_pct == null ? '' : ' · ' + h(T('قراءة', 'read')) + ' ' + r.read_pct + '%') + '</div>' +
            (A.inactCoh === r.cohort_id ? '<div style="max-height:220px;overflow:auto;margin-top:4px">' + ((A.inact || []).map(function (m) { return '<div class="sub">• ' + h(m.full_name) + ' <small dir="ltr">(' + h(m.university_id || '') + ')</small> — ' + h(m.last_sign_in ? String(m.last_sign_in).slice(0, 10) : T('لم يدخل أبداً', 'never')) + (m.default_pw ? ' · ' + h(T('كلمة افتراضية', 'default pw')) : '') + '</div>'; }).join('') || '<div class="sub">' + h(T('لا أحد', 'None')) + '</div>') + '</div>' : '') +
            '</div><div class="act"><button class="btn sm" data-act="cm-inact" data-id="' + r.cohort_id + '">' + h(A.inactCoh === r.cohort_id ? T('إخفاء', 'Hide') : T('غير النشطين', 'Inactive')) + '</button></div></div>';
        }).join('') || '<div class="empty">' + h(T('لا شعب', 'No cohorts')) + '</div>') + '</div>';
    } else if (A.sub === 'audit') {
      body = '<div class="form"><label>' + h(T('بحث في السجل', 'Search log')) + '<input id="au-q" value="' + h(A.aq || '') + '" data-cm="auq"></label><div style="align-self:end"><button class="btn pri" data-act="cm-aufind">' + h(T('بحث', 'Search')) + '</button></div></div>' +
        '<div class="list">' + ((A.au || []).map(function (r) {
          return '<div class="row"><div class="main"><b>' + h(r.action) + '</b>' + (r.target_name ? ' — ' + h(r.target_name) : '') + '<div class="sub">' + h(String(r.at).replace('T', ' ').slice(0, 16)) + ' · ' + h(r.actor_name || '') + '</div>' + (r.detail ? '<div class="sub">' + h(r.detail) + '</div>' : '') + '</div></div>';
        }).join('') || '<div class="empty">' + h(T('لا سجلات بعد', 'No entries yet')) + '</div>') + '</div>';
    } else if (A.sub === 'people') {
      var RL = { student: T('طالب', 'Student'), professor: T('عضو هيئة', 'Faculty'), staff: T('موظف', 'Staff') };
      body = '<p class="sub">' + h(T('ابحث بالاسم أو الرقم في جميع الحسابات (طلبة، موظفون، أكاديميون) ثم عدّل الاسم أو الرقم. تغيير الرقم يغيّر رقم الدخول؛ كلمة المرور لا تتغيّر.', 'Search every account by name or number, then edit name or number. Changing the number changes the login number; password is unchanged.')) + '</p>' +
        '<details style="margin:6px 0"><summary class="btn sm">' + h(T('➕ إضافة طالب/حساب يدوياً', 'Add an account manually')) + '</summary><div class="form" style="margin-top:6px">' +
          '<label>' + h(T('الرقم *', 'Number *')) + '<input id="pa-num" dir="ltr"></label><label>' + h(T('الاسم *', 'Name *')) + '<input id="pa-name"></label>' +
          '<label>' + h(T('النوع', 'Type')) + '<select id="pa-role"><option value="student">' + h(T('طالب', 'Student')) + '</option><option value="professor">' + h(T('عضو هيئة', 'Faculty')) + '</option><option value="staff">' + h(T('موظف', 'Staff')) + '</option></select></label>' +
          '<label>' + h(T('الشعبة (للطالب)', 'Cohort (students)')) + '<select id="pa-coh"><option value="">—</option>' + (ST.cohorts || []).map(function (c) { return '<option value="' + c.id + '">' + h(c.name) + '</option>'; }).join('') + '</select></label>' +
          '<label>' + h(T('التخصص (اختياري)', 'Major (optional)')) + '<input id="pa-major"></label>' +
          '<label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="pa-same"> ' + h(T('السماح باسم مشابه', 'Allow similar name')) + '</label>' +
          '<div style="align-self:end"><button class="btn pri" data-act="cm-ppadd">' + h(T('إنشاء', 'Create')) + '</button></div></div><p class="sub">' + h(T('كلمة المرور الافتراضية 12345678 ويُلزَم بتغييرها عند أول دخول.', 'Default password 12345678; must be changed at first login.')) + '</p></details>' +
        '<div class="form"><label>' + h(T('بحث', 'Search')) + '<input id="pp-q" value="' + h(A.pq || '') + '" data-cm="ppq"></label><div style="align-self:end"><button class="btn pri" data-act="cm-ppfind">' + h(T('بحث', 'Search')) + '</button></div></div>' +
        (A.note ? '<p class="pill ok">' + h(A.note) + '</p>' : '') +
        '<div class="list">' + ((A.pp || []).map(function (x) {
          var ed = A.ppEdit === x.id;
          var curC = (ST.cohorts || []).filter(function (c) { return c.name === x.cohort_name; })[0];
          var cohSel = ed && x.role === 'student' ? '<div style="margin-top:4px"><select id="pe-c-' + x.id + '"><option value="">' + h(T('— بلا شعبة —', '— no cohort —')) + '</option>' + (ST.cohorts || []).map(function (c) { return '<option value="' + c.id + '"' + (curC && curC.id === c.id ? ' selected' : '') + '>' + h(c.name) + '</option>'; }).join('') + '</select></div>' : '';
          var hist = ed && A.pph && A.pph.length ? '<div class="sub" style="margin-top:4px">🕘 ' + A.pph.map(function (r) { return h(String(r.at).slice(0, 10) + ': ' + (r.from_name || '—') + ' ← ' + (r.to_name || '—')); }).join(' | ') + '</div>' : '';
          var main = ed ? '<input id="pe-n-' + x.id + '" value="' + h(x.full_name) + '" style="width:100%;max-width:320px"> <input id="pe-u-' + x.id + '" value="' + h(x.number || '') + '" dir="ltr" style="width:140px">' + cohSel + hist : '<div class="t">' + h(x.full_name) + '</div>';
          var acts = ed ? '<button class="btn sm pri" data-act="cm-ppsave" data-id="' + x.id + '">' + h(T('حفظ التغييرات', 'Save changes')) + '</button> <button class="btn sm" data-act="cm-ppedit" data-id="">' + h(T('إلغاء', 'Cancel')) + '</button>' : '<button class="btn sm" data-act="cm-ppedit" data-id="' + x.id + '">' + h(T('تعديل', 'Edit')) + '</button>';
          return '<div class="row"><div class="main">' + main + '<div class="sub">' + h(RL[x.role] || x.role) + (ed ? '' : ' · <span dir="ltr">' + h(x.number || '') + '</span>') + (x.cohort_name ? ' · ' + h(x.cohort_name) : '') + (x.major ? ' · ' + h(x.major) : '') + '</div></div><div class="act">' + acts + '</div></div>';
        }).join('') || '<div class="empty">' + h(A.pq ? T('لا نتائج', 'No results') : T('اكتب اسماً أو رقماً للبحث', 'Type a name or number')) + '</div>') + '</div>';
    } else if (A.sub === 'assign') {
      var profs = (A.staff || []).filter(function (x) { return x.role === 'professor'; });
      body = '<p class="sub">' + h(T('حدّد عضواً أو أكثر من الهيئة التدريسية لكل شعبة ثم اضغط «حفظ»: يُربطون بكل طلبة الشعبة. الأول في القائمة يصبح المشرف الأساسي. يظهر هنا من نوعه «عضو هيئة تدريس» فقط (غيّر النوع من «تصنيف الموظفين»).', 'Tick one or more faculty members per cohort and press Save. They are linked to all cohort students. Only faculty-type accounts are listed (change the type in Staff categories).')) + '</p>' +
        (A.note ? '<p class="pill ok">' + h(A.note) + '</p>' : '') +
        (profs.length ? '' : '<p class="pill bad">' + h(T('لا يوجد أعضاء هيئة تدريس. حوّل نوع الأكاديمي من «تصنيف الموظفين» إلى «عضو هيئة تدريس».', 'No faculty members yet. Change a person\'s type in Staff categories.')) + '</p>') +
        '<div class="list">' + ((A.cp || []).map(function (c) {
          var cur = {}; (c.profs || []).forEach(function (p) { cur[p.id] = 1; });
          return '<div class="row" style="align-items:flex-start"><div class="main"><div class="t" dir="ltr" style="text-align:start">' + h(c.cohort_name) + '</div><div class="sub">' + h(c.members + ' ' + T('طالب', 'students')) + ' · ' + h((c.profs || []).length ? T('الحاليون: ', 'Current: ') + (c.profs || []).map(function (p) { return p.name; }).join('، ') : T('غير مربوطة', 'Not assigned')) + '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:6px">' + profs.map(function (p) { return '<label class="ck"><input type="checkbox" class="ap-c-' + c.cohort_id + '" value="' + h(p.id) + '"' + (cur[p.id] ? ' checked' : '') + '> ' + h(p.full_name) + '</label>'; }).join('') + '</div></div>' +
            '<div class="act"><button class="btn sm pri" data-act="cm-assign-prof" data-id="' + c.cohort_id + '">' + h(T('حفظ', 'Save')) + '</button></div></div>';
        }).join('') || '<div class="empty">—</div>') + '</div>';
    } else if (A.sub === 'admins') {
      body = adminsPane();
    } else if (A.sub === 'dups') {
      body = dupsHtml();
    } else if (A.sub === 'staff') {
      var nq = normQ(A.stq || '');
      var stf = (A.staff || []).filter(function (x) { return !nq || normQ(x.full_name).indexOf(nq) >= 0 || String(x.university_id || '').toLowerCase().indexOf(nq) >= 0; }), stSel = stf.filter(function (x) { return A.sel[x.id]; }).length;
      body = '<p class="sub">' + h(T('اسم الدخول للموظف هو رقمه الوظيفي، وكلمة المرور الافتراضية 12345678.', 'Staff sign in with their employee number; default password 12345678.')) + '</p>' +
        (A.note ? '<p class="pill ok">' + h(A.note) + '</p>' : '') + staffTools(A) +
        '<div class="tabs" style="margin:8px 0"><button class="btn sm" data-act="cm-exp-staff-xlsx">⬇ ' + h(T('تصدير الموظفين Excel', 'Export staff (Excel)')) + '</button> <button class="btn sm" data-act="cm-exp-staff-csv">⬇ CSV</button></div>' +
        '<div class="tabs" style="margin:8px 0"><label class="ck"><input type="checkbox" data-cm="stselall"' + (stf.length && stSel === stf.length ? ' checked' : '') + '> ' + h(T('تحديد الكل', 'Select all')) + ' (' + stf.length + ')</label><button class="btn sm bad" data-act="cm-del-staff"' + (stSel ? '' : ' disabled') + '>' + h(T('حذف المحدد', 'Delete selected')) + (stSel ? ' (' + stSel + ')' : '') + '</button> <button class="btn sm" data-act="cm-reset-sel"' + (stSel ? '' : ' disabled') + '>' + h(T('كلمة افتراضية للمحدد', 'Reset selected')) + '</button> <button class="btn sm bad" data-act="cm-reset-all" data-scope="staff">' + h(T('إعادة كلمة المرور لكل الموظفين', 'Reset all staff')) + '</button> <button class="btn sm" data-act="cm-titles">' + h(T('تطبيق الألقاب (د./أ.)', 'Apply titles')) + '</button></div>' +
        '<div class="list">' + (stf.map(function (s) { return '<div class="row"><label style="padding-inline-end:8px"><input type="checkbox" data-cm="stsel" data-id="' + h(s.id) + '"' + (A.sel[s.id] ? ' checked' : '') + '></label><div class="main"><div class="t">' + h(s.full_name) + '</div><div class="sub">' + h((ROLE[s.role] || [s.role, s.role])[ar() ? 0 : 1]) + (s.university_id ? ' · ' + h(s.university_id) : '') + '</div></div><div class="act"><label class="sub" title="' + h(T('عرض جدول الدوام', 'View roster')) + '"><input type="checkbox" data-cm="sacc" data-k="weekly" data-id="' + h(s.id) + '"' + (((ST.admin.acc || {})[s.id] || {}).weekly ? ' checked' : '') + '> ' + h(T('الدوام', 'Roster')) + '</label> <label class="sub" title="' + h(T('عرض الشعب والطلبة', 'View cohorts & students')) + '"><input type="checkbox" data-cm="sacc" data-k="cohorts" data-id="' + h(s.id) + '"' + (((ST.admin.acc || {})[s.id] || {}).cohorts ? ' checked' : '') + '> ' + h(T('الشعب', 'Cohorts')) + '</label> <select data-cm="srole" data-id="' + h(s.id) + '"><option value="staff"' + (s.role === 'staff' ? ' selected' : '') + '>' + h(ROLE.staff[ar() ? 0 : 1]) + '</option><option value="professor"' + (s.role === 'professor' ? ' selected' : '') + '>' + h(ROLE.professor[ar() ? 0 : 1]) + '</option></select> <select data-cm="cat" data-id="' + h(s.id) + '"><option value="">—</option>' + ['academic', 'practical', 'admin'].map(function (k) { return '<option value="' + k + '"' + (s.category === k ? ' selected' : '') + '>' + h(CHAN[k][ar() ? 0 : 1]) + '</option>'; }).join('') + '</select> <button class="btn sm bad" data-act="cm-reset" data-id="' + h(s.id) + '" data-confirm="1" data-confirm-text="اضغط لتأكيد إعادة التعيين">' + h(T('كلمة افتراضية', 'Reset pw')) + '</button></div></div>'; }).join('') || '<div class="empty">—</div>') + '</div>';
    } else {
      body = '<div class="form"><label>' + h(T('اسم شعبة جديدة', 'New cohort')) + '<input id="co-name" dir="ltr"></label><div style="align-self:end"><button class="btn pri" data-act="cm-addcoh">' + h(T('إضافة', 'Add')) + '</button></div></div>' +
        '<button class="btn sm" data-act="cm-preset" style="margin:6px 0">' + h(T('إنشاء الشعب المعتمدة (11) وحذف الشعب الخمس القديمة الفارغة', 'Create the 11 standard cohorts and remove the old empty five')) + '</button>' +
        '<div class="list">' + ST.cohorts.map(function (c) {
          var ed = ST.admin.coEdit === c.id, ms = (ST.admin.cm || {})[c.id] || [];
          var names = ms.length ? ms.map(function (m) { return ed ? '<label style="display:flex;gap:6px;align-items:center;margin:2px 0"><input type="checkbox" class="co-rm-' + c.id + '" value="' + m.id + '"> <span>' + h(m.full_name) + (m.university_id ? ' <small dir="ltr">(' + h(m.university_id) + ')</small>' : '') + '</span></label>' : '<div class="sub" style="margin:1px 0">• ' + h(m.full_name) + (m.university_id ? ' <small dir="ltr">(' + h(m.university_id) + ')</small>' : '') + '</div>'; }).join('') : '<div class="sub">' + h(T('لا يوجد طلبة', 'No students')) + '</div>';
          var head = ed ? '<input id="coe-' + c.id + '" value="' + h(c.name) + '" dir="ltr" style="width:100%;max-width:260px">' : '<b dir="ltr">' + h(c.name) + '</b>';
          var acts = ed ? '<button class="btn sm pri" data-act="cm-coren" data-id="' + c.id + '">' + h(T('حفظ التغييرات', 'Save changes')) + '</button> <button class="btn sm" data-act="cm-coedit" data-id="">' + h(T('إلغاء', 'Cancel')) + '</button>' : '<button class="btn sm" data-act="cm-coedit" data-id="' + c.id + '">' + h(T('تعديل', 'Edit')) + '</button> <button class="btn sm bad" data-act="cm-codel" data-id="' + c.id + '">' + h(T('حذف', 'Delete')) + '</button>';
          return '<div class="row"><div class="main">' + head + '<div class="sub">' + c.members + ' ' + h(T('طالب', 'students')) + (ed && ms.length ? ' — ' + h(T('علّم من تريد إزالته من الشعبة', 'tick students to remove from the cohort')) : '') + '</div><div style="max-height:220px;overflow:auto;margin-top:4px">' + names + '</div></div><div class="act">' + acts + '</div></div>';
        }).join('') + '</div>';
    }
    return '<div class="card">' + nav + (A.note ? '<p class="pill ok">' + h(A.note) + '</p>' : '') + body + '</div>';
  }

  /* ---------- actions ---------- */
  async function guard(fn) { try { ST.err = ''; await fn(); } catch (e) { ST.err = e.message || String(e); } ST.busy = false; draw(); }
  var ACTS = {
    'cm-tab': function (el) { ST.tab = el.dataset.t; ST.err = ''; ST.items = []; ST.file = null; ST.draft = ''; draw(); guard(async function () { await loadTab(); if (ST.tab === 'dm') await loadDm(); }); },
    'cm-new': function () { ST.recips = []; ST.q = ''; draw(); searchRecips(); },
    'cm-newclose': function () { ST.recips = null; draw(); },
    'cm-start': function (el) { guard(async function () { var id = await rpc('ensure_direct_communication_conversation', { target_user_id: el.dataset.id, conversation_subject: null }); ST.recips = null; ST.tab = 'dm'; ST.conv = { id: id, name: el.dataset.n, peer: el.dataset.id }; ST.msgs = []; await loadMsgs(); await loadDm(); }); },
    'cm-open': function (el) { var c = ST.convs.filter(function (x) { return x.id === el.dataset.id; })[0]; if (!c) return; guard(async function () { ST.conv = { id: c.id, name: dn(c.counterpart_name, peerId(c)), peer: peerId(c) }; await loadMsgs(); await loadDm(); await loadUnread(); }); },
    'cm-back': function () { ST.conv = null; draw(); },
    'cm-file': function (el) { openFile(el.dataset.p); },
    'cm-pick': function () { picker().click(); },
    'cm-mystu-csv': function () { var l = ST.mystu || []; if (!l.length) return; var q = function (v) { v = String(v == null ? '' : v); return '"' + v.replace(/"/g, '""') + '"'; }; saveFile('my-students.csv', new Blob(['\ufeff' + ['الشعبة,الاسم,الرقم الجامعي,التخصص'].concat(l.map(function (r) { return [r.cohort_name, r.full_name, r.university_id, r.major].map(q).join(','); })).join('\r\n')], { type: 'text/csv;charset=utf-8' })); },
    'cm-pick-xlsx': function () { filePicker('.xlsx,.xls,.csv,.txt', readSheet); },
    'cm-pick-wk': function () { filePicker('.xlsx,.xls,.csv,.txt', importWeek); },
    'cm-unfile': function () { ST.file = null; draw(); },
    'cm-send': function () { send(); },
    'cm-kind': function (el) { ST.admin.kind = el.dataset.k; ST.admin.sel = {}; draw(); guard(loadTab); },
    'cm-sub': function (el) { ST.admin.sub = el.dataset.s; ST.admin.coEdit = null; draw(); guard(loadTab); },
    'cm-create': function () { createAccounts(); },
    'cm-pfx-csv': function () { var l = ST.admin.pfxList || []; if (!l.length) return; var q = function (v) { v = String(v == null ? '' : v); return '"' + v.replace(/"/g, '""') + '"'; }; saveFile('external-logins.csv', new Blob(['\ufeff' + ['رقم الدخول,الاسم,الرقم الأصلي,كلمة المرور الافتراضية'].concat(l.map(function (x) { return [x.login, x.name, x.orig, '12345678'].map(q).join(','); })).join('\r\n')], { type: 'text/csv;charset=utf-8' })); },
    'cm-mkstaff': function (el) { var id = el.dataset.id; guard(async function () { await rpc('comm_make_staff', { p_user: id, p_role: 'staff', p_category: null }); ST.admin.staff = await rpc('comm_list_staff'); ST.admin.found = await rpc('comm_find_account', { p_q: ST.admin.fq }); ST.admin.note = T('تم تحويل «' + el.dataset.n + '» إلى موظف. حدّد تصنيفه من القائمة أدناه.', 'Converted to staff.'); }); },
    'cm-addstaff': function () {
      var name = ($c('#sa-name').value || '').trim(), num = normNum(($c('#sa-num').value || '').trim()), role_ = $c('#sa-role').value, cat = $c('#sa-cat').value, same = $c('#sa-same').checked;
      ST.admin.saName = name; ST.admin.saNum = num; ST.admin.addOpen = true;
      if (name.length < 3 || !num) { window.alert(T('اكتب الاسم والرقم الوظيفي', 'Enter name and employee number')); return; }
      guard(async function () {
        var r = await sb().functions.invoke(((window.PLANNER_CONFIG || {}).ADMIN_FN || 'admin-accounts'), { body: { action: 'create', allow_same_name: same, rows: [{ number: num, name: name, role: role_, category: cat || null }] } });
        if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r));
        var x = (r.data.results || [])[0] || {}, msg = { created: T('أُضيف الموظف. اسم الدخول: رقمه الوظيفي وكلمة المرور 12345678', 'Added. Login = employee number, password 12345678'), exists: T('هذا الرقم مستخدم لحساب آخر. ابحث عنه في «بحث في كل الحسابات».', 'This number already belongs to an account — search all accounts.'), dup_name: T('يوجد اسم مشابه (ربما كحساب طالب). ابحث عنه وحوّله إلى موظف، أو فعّل «السماح بإنشائه».', 'A similar name exists (maybe as a student). Search and convert, or tick "Allow".'), invalid: T('رقم غير صالح (3–20 حرفاً أو رقماً إنجليزياً)', 'Invalid number') }[x.status] || (x.message || x.status || '?');
        ST.admin.note = msg; if (x.status === 'created') { ST.admin.saName = ''; ST.admin.saNum = ''; ST.admin.addOpen = false; }
        ST.admin.staff = await rpc('comm_list_staff');
      });
    },
    'cm-up-save': function (el) { var id = el.dataset.id, a = (ST.admin.uperms || []).filter(function (x) { return x.id === id; })[0] || {}, pr = (ST.admin.upDraft || {})[id] || a.perms || {}; guard(async function () { await rpc('comm_set_user_perms', { p_user: id, p_perms: pr }); ST.admin.uperms = await rpc('comm_list_user_perms'); if (ST.admin.upDraft) delete ST.admin.upDraft[id]; ST.admin.upOpen = id; toast_(T('حُفظت الصلاحيات', 'Saved')); }); },
    'cm-adm-add': function () { var id = ST.admin.admNew; if (!id) return; guard(async function () { await rpc('comm_set_admin', { p_user: id, p_on: true, p_perms: {} }); ST.admin.admNew = ''; ST.admin.admins = await rpc('comm_list_admins'); ST.admin.staff = await rpc('comm_list_staff'); toast_(T('تمت الترقية. حدّد الصلاحيات ثم احفظ.', 'Promoted. Pick permissions and save.')); }); },
    'cm-adm-save': function (el) { var id = el.dataset.id, a = (ST.admin.admins || []).filter(function (x) { return x.id === id; })[0] || {}, pr = (ST.admin.permDraft || {})[id] || a.perms || {}; guard(async function () { await rpc('comm_set_admin', { p_user: id, p_on: true, p_perms: pr }); ST.admin.admins = await rpc('comm_list_admins'); if (ST.admin.permDraft) delete ST.admin.permDraft[id]; toast_(T('تم حفظ الصلاحيات', 'Saved')); }); },
    'cm-adm-rm': function (el) { var id = el.dataset.id; guard(async function () { await rpc('comm_set_admin', { p_user: id, p_on: false }); ST.admin.admins = await rpc('comm_list_admins'); ST.admin.staff = await rpc('comm_list_staff'); toast_(T('أُلغيت المسؤولية', 'Removed')); }); },
    'cm-clearrows': function () { ST.admin.rows = null; ST.admin.rowsInfo = ''; ST.admin.sheet = null; draw(); },
    'cm-map-ok': function () { applyMap(); draw(); },
    'cm-del-sel': function () { var ids = Object.keys(ST.admin.sel).filter(function (k) { return ST.admin.sel[k]; }); deleteIds(ids, loadTab); },
    'cm-dups-find': function () { findDups(); },
    'cm-exp-staff-xlsx': function () { guard(async function () { var a = staffAoa(); await loadXlsx(); var wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(a), 'Staff'); var out = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' }); saveFile('staff-' + new Date().toISOString().slice(0, 10) + '.xlsx', new Blob([out], { type: 'application/octet-stream' })); }); },
    'cm-exp-staff-csv': function () { var a = staffAoa(); var csv = '\ufeff' + a.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n'); saveFile('staff-' + new Date().toISOString().slice(0, 10) + '.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' })); },
    'cm-assign-prof': function (el) { var ids = Array.prototype.map.call(document.querySelectorAll('.ap-c-' + el.dataset.id + ':checked'), function (x) { return x.value; }); assignProf(Number(el.dataset.id), ids); },
    'cm-ann-tgt': function (el) {
      var act = ST.cohorts.filter(function (c) { return c.is_active && !c.is_external; }), t = annTargets(), sel = {};
      if (el.dataset.id === 'all') { var all = act.every(function (c) { return t.indexOf(c.id) >= 0; }); act.forEach(function (c) { sel[c.id] = !all; }); }
      else { t.forEach(function (i) { sel[i] = true; }); var id = Number(el.dataset.id); sel[id] = !sel[id]; }
      ST.annSel = sel; draw();
    },
    'cm-ann-del': function (el) { var id = Number(el.dataset.id); guard(async function () { var r = await sb().from('comm_announcements').delete().eq('id', id); if (r.error) throw r.error; await loadTab(); }); },
    'cm-pin': function (el) { guard(async function () { await rpc('comm_ann_pin', { p_id: Number(el.dataset.id), p_pinned: el.dataset.p === '1' }); await loadTab(); }); },
    'sc-new': function () { ST.sched.form = { kind: 'lecture' }; draw(); },
    'sc-cancel': function () { ST.sched.form = null; draw(); },
    'sc-edit': function (el) { ST.sched.form = (ST.sched.rows.filter(function (x) { return String(x.id) === el.dataset.id; })[0]) || null; draw(); },
    'sc-save': function () {
      var f = ST.sched.form || {}, title = val('sf-title').trim(), date = val('sf-date');
      if (!title || !date) { toast_(T('العنوان والتاريخ مطلوبان', 'Title and date are required')); return; }
      guard(async function () {
        await rpc('comm_sched_save', { p_id: f.id || null, p_cohort: val('sf-cohort') ? Number(val('sf-cohort')) : null, p_kind: val('sf-kind'), p_title: title, p_date: date, p_start: val('sf-start') || null, p_end: val('sf-end') || null, p_place: val('sf-place'), p_notes: val('sf-notes') });
        ST.sched.form = null; await loadSched(); toast_(T('تم الحفظ', 'Saved'));
      });
    },
    'sc-del': function (el) { guard(async function () { await rpc('comm_sched_delete', { p_id: Number(el.dataset.id) }); await loadSched(); }); },
    'pl-new': function () { ST.polls.form = true; draw(); },
    'pl-cancel': function () { ST.polls.form = false; draw(); },
    'pl-create': function () {
      var q = val('pf-q').trim(), opts = val('pf-opts').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (!q || opts.length < 2) { toast_(T('اكتب السؤال وخيارين على الأقل', 'Write a question and at least two options')); return; }
      guard(async function () { await rpc('comm_poll_create', { p_cohort: /^\d+$/.test(val('pf-cohort')) ? Number(val('pf-cohort')) : null, p_question: q, p_options: opts, p_audience: /^staff_/.test(val('pf-cohort')) ? val('pf-cohort') : null }); ST.polls.form = false; await loadPolls(); toast_(T('تم النشر', 'Published')); });
    },
    'pl-edit': function (el) { ST.polls.edit = Number(el.dataset.id); draw(); },
    'pl-edit-cancel': function () { ST.polls.edit = null; draw(); },
    'pl-edit-save': function (el) {
      var q = val('pe-q').trim(), opts = val('pe-opts').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (!q || opts.length < 2) { toast_(T('اكتب السؤال وخيارين على الأقل', 'Write a question and at least two options')); return; }
      guard(async function () { await rpc('comm_poll_update', { p_id: Number(el.dataset.id), p_question: q, p_options: opts }); ST.polls.edit = null; await loadPolls(); toast_(T('تم الحفظ', 'Saved')); });
    },
    'tk-go': function () { var n = document.querySelector('#side [data-v=tk]'); if (n) n.click(); },
    'tk-pledge': function (el) {
      var id = Number(el.dataset.id), v = Number(val('tkp-' + id)); if (!(v > 0)) { toast_(T('أدخل مبلغاً صحيحاً', 'Enter a valid amount')); return; }
      guard(async function () { await rpc('tk_pledge', { p_round: id, p_amount: v }); await loadTk(); toast_(T('شكراً لك، سُجّل تبرعك', 'Recorded')); });
    },
    'tk-confirm': function (el) { var id = Number(el.dataset.id); guard(async function () { await rpc('tk_confirm_receipt', { p_round: id }); await loadTk(); toast_(T('سُجّل تأكيد الاستلام', 'Recorded')); }); },
    'pl-pick': function (el) { ST.polls.pick = ST.polls.pick || {}; ST.polls.pick[el.dataset.p] = Number(el.dataset.o); draw(); },
    'pl-xlsx': function (el) {
      var p = (ST.polls.rows || []).filter(function (x) { return String(x.id) === el.dataset.id; })[0]; if (!p) return;
      guard(async function () {
        await loadXlsx();
        var tot = Number(p.total) || 0, names = !!(ST.polls.voters && Object.keys(ST.polls.voters).length);
        var aoa = [[T('السؤال', 'Question'), p.question], [T('الموجَّه إليه', 'Audience'), AUD[p.audience] ? AUD[p.audience][ar() ? 0 : 1] : (p.cohort_name || T('كل الطلبة', 'All students'))], [T('الحالة', 'Status'), p.closed ? T('مغلق', 'Closed') : T('مفتوح', 'Open')], [T('عدد المجيبين', 'Answered'), tot], [], [T('الخيار', 'Option'), T('العدد', 'Count'), T('النسبة', '%')].concat(names ? [T('الأسماء', 'Names')] : [])];
        (p.options || []).forEach(function (o, i) { var n = Number((p.counts || [])[i]) || 0; aoa.push([o, n, tot ? Math.round(n * 100 / tot) + '%' : '0%'].concat(names ? [((ST.polls.voters || {})[p.id + ':' + i] || []).join('، ')] : [])); });
        if (names) { aoa.push([], [T('الاسم', 'Name'), T('الخيار', 'Option')]); (p.options || []).forEach(function (o, i) { ((ST.polls.voters || {})[p.id + ':' + i] || []).forEach(function (nm) { aoa.push([nm, o]); }); }); }
        var wb = window.XLSX.utils.book_new(); var ws = window.XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 36 }, { wch: 10 }, { wch: 10 }, { wch: 60 }]; wb.Workbook = { Views: [{ RTL: true }] };
        window.XLSX.utils.book_append_sheet(wb, ws, T('النتائج', 'Results')); window.XLSX.writeFile(wb, 'poll-' + p.id + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
      });
    },
    'pl-vote': function (el) { var pid = el.dataset.p, o = (ST.polls.pick || {})[pid]; if (o == null) { toast_(T('اختر إجابة أولاً', 'Pick an answer first')); return; } guard(async function () { await rpc('comm_poll_vote', { p_poll: Number(pid), p_opt: o }); delete ST.polls.pick[pid]; await loadPolls(); toast_(T('تم تسجيل إجابتك', 'Answer recorded')); }); },
    'pl-close': function (el) { guard(async function () { await rpc('comm_poll_close', { p_id: Number(el.dataset.id), p_closed: el.dataset.c === '1' }); await loadPolls(); }); },
    'pl-del': function (el) { guard(async function () { await rpc('comm_poll_delete', { p_id: Number(el.dataset.id) }); await loadPolls(); }); },
    'wk-add': function () { var n = window.prompt(T('اسم الموظف:', 'Name:')); if (!n || !n.trim()) return; var nn0 = n.trim().replace(/\s+/g, ' '); if ((ST.week.rows || []).some(function (r) { return String(r.name || '').trim().replace(/\s+/g, ' ') === nn0; })) { toast_(T('الاسم موجود مسبقاً في الجدول', 'Name already exists')); return; } guard(async function () { await rpc('comm_weekly_save', { p_id: null, p_name: n.trim(), p_cells: {}, p_notes: '', p_user: null }); await loadWeek(); }); },
    'wk-imp-hint': function () { ST.week.note = T('الأعمدة: الاسم | السبت | الأحد | الاثنين | الثلاثاء | الأربعاء | الخميس | ملاحظات (الصف الأول عناوين). الموجود بنفس الاسم يُحدَّث والجديد يُضاف.', 'Columns: Name | Sat..Thu | Notes (header row). Same name is updated, new names added.'); draw(); },
    'wk-fill': function () { guard(async function () { var n = await rpc('comm_weekly_fill'); await loadWeek(); ST.week.note = T('أُضيف ' + n + ' موظف', n + ' added'); }); },
    'wk-del': function (el) { guard(async function () { await rpc('comm_weekly_delete', { p_id: Number(el.dataset.id) }); await loadWeek(); }); },
    'wk-clear': function () { guard(async function () { await rpc('comm_weekly_clear'); await loadWeek(); ST.week.note = T('تم مسح الجدول', 'Cleared'); }); },
    'wk-export': function () { saveWord('weekly-schedule-' + new Date().toISOString().slice(0, 10) + '.doc', weekDoc()); },
    'cm-reset-sel': function () { var ids = Object.keys(ST.admin.sel).filter(function (k) { return ST.admin.sel[k]; }); resetBulk({ ids: ids }, ids.length); },
    'cm-reset-all': function (el) { resetBulk({ scope: el.dataset.scope }, null, el.dataset.scope); },
    'cm-titles': function () { guard(async function () { var r = await rpc('comm_apply_titles'); ST.admin.staff = await rpc('comm_list_staff'); ST.admin.note = T('تم: د. لـ ' + r.doctors + '، وأ. لـ ' + r.teachers, 'Done: Dr. ' + r.doctors + ', Mr/Ms ' + r.teachers); }); },
    'cm-del-staff': function () { var ids = (ST.admin.staff || []).filter(function (p) { return ST.admin.sel[p.id]; }).map(function (p) { return p.id; }); deleteIds(ids, async function () { ST.admin.staff = await rpc('comm_list_staff'); }); },
    'cm-del-pend': function () { var ids = ST.admin.pending.filter(function (p) { return ST.admin.sel[p.user_id]; }).map(function (p) { return p.user_id; }); deleteIds(ids, async function () { ST.admin.pending = await rpc('comm_pending_passwords'); }); },
    'cm-del-dups': function () { var ids = Object.keys(ST.admin.dupSel).filter(function (k) { return ST.admin.dupSel[k]; }); deleteIds(ids, findDups); },
    'cm-approve': function (el) { approve([Number(el.dataset.id)]); },
    'cm-approve-all': function () { approve(ST.admin.reqs.map(function (r) { return r.id; })); },
    'cm-reject': function (el) { guard(async function () { await rpc('comm_decide_request', { p_id: Number(el.dataset.id), p_status: 'rejected' }); await loadTab(); }); },
    'cm-sfind': function () { ST.admin.q = ($c('#cm-sq') || {}).value || ''; guard(loadTab); },
    'cm-bulk': function () { guard(async function () { var ids = ($c('#bk-ids').value || '').split(/[\s,;]+/).filter(Boolean), c = Number($c('#bk-coh').value); var n = await rpc('comm_bulk_assign_cohort', { p_university_ids: ids, p_cohort: c }); toast_(T('تم إسناد ' + n, 'Assigned ' + n)); await loadTab(); }); },
    'cm-reset': function (el) { guard(async function () { var r = await sb().functions.invoke(((window.PLANNER_CONFIG||{}).ADMIN_FN||'admin-accounts'), { body: { action: 'reset', user_id: el.dataset.id } }); aud('إعادة كلمة مرور', null, 'المعرّف: ' + el.dataset.id); if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r)); toast_(T('أُعيدت كلمة المرور إلى 12345678 وسيُلزَم بتغييرها', 'Password reset to 12345678; change required')); }); },
    'cm-addcoh': function () { guard(async function () { var n = ($c('#co-name').value || '').trim(); if (!n) return; await rpc('comm_add_cohort', { p_name: n }); aud('إضافة شعبة', n); await loadTab(); }); },
    'cm-preset': function () { guard(async function () {
      var codes = ['BSN20240', 'BSN20230', 'BSN20231', 'BSN20241', 'BSM20231', 'BSM20241', 'BSN20250', 'BSN20251', 'BSM20251', 'BSN20261', 'BSN20260'];
      var old = ['شعبة 2023 تمريض', 'شعبة 2023 قبالة', 'شعبة 2024 تمريض وقبالة', 'شعبة 2025 تمريض وقبالة', 'شعبة 2026 تمريض وقبالة'], removed = 0, kept = [];
      for (var i = 0; i < codes.length; i++) await rpc('comm_add_cohort', { p_name: codes[i] });
      var cur = await rpc('comm_list_cohorts');
      for (var k = 0; k < cur.length; k++) if (old.indexOf(cur[k].name) > -1) { var r = await rpc('comm_delete_cohort', { p_id: cur[k].id, p_force: false }); if (r && r.deleted) removed++; else kept.push(cur[k].name); }
      ST.admin.note = T('أُضيفت الشعب المعتمدة. حُذفت ' + removed + ' شعبة قديمة' + (kept.length ? '، وبقيت (فيها طلبة أو إعلانات): ' + kept.join('، ') : '') + '.', 'Standard cohorts added. Removed ' + removed + ' old cohort(s)' + (kept.length ? '; kept (not empty): ' + kept.join(', ') : '') + '.');
      await loadTab();
    }); },
    'cm-qadd': function () {
      var num = normNum((($c('#qa-num') || {}).value || '').trim()), name = (($c('#qa-name') || {}).value || '').trim(), A = ST.admin;
      if (!/^[A-Za-z0-9]{3,20}$/.test(num)) { A.qnote = T('الرقم غير صالح (3–20 حرفاً أو رقماً إنجليزياً)', 'Invalid number (3–20 letters/digits)'); return draw(); }
      if (!name) { A.qnote = T('اكتب الاسم', 'Enter a name'); return draw(); }
      if (listRows(A.clist).some(function (l) { return l.split(/[,\t;،\s]/)[0] === num; })) { A.qnote = T('هذا الرقم موجود في القائمة', 'Number already in list'); return draw(); }
      A.qnote = ''; A.clist = (A.clist ? String(A.clist).replace(/\s+$/, '') + '\n' : '') + num + ', ' + name; draw();
      setTimeout(function () { var n = $c('#qa-num'); if (n) n.focus(); }, 30);
    },
    'cm-qrm': function (el) { var rows = listRows(ST.admin.clist); rows.splice(Number(el.dataset.i), 1); ST.admin.clist = rows.join('\n'); draw(); },
    'cm-ppadd': function () {
      var num = (($c('#pa-num') || {}).value || '').trim(), name = (($c('#pa-name') || {}).value || '').trim(), role_ = ($c('#pa-role') || {}).value || 'student',
          coh = ($c('#pa-coh') || {}).value, major = (($c('#pa-major') || {}).value || '').trim(), same = !!($c('#pa-same') || {}).checked;
      if (!num || !name) { ST.admin.note = T('اكتب الرقم والاسم', 'Enter number and name'); return draw(); }
      guard(async function () {
        var row = { number: num, name: name, role: role_ }; if (major) row.major = major; if (coh && role_ === 'student') row.cohort_id = Number(coh);
        var r = await sb().functions.invoke(((window.PLANNER_CONFIG || {}).ADMIN_FN || 'admin-accounts'), { body: { action: 'create', allow_same_name: same, rows: [row] } });
        if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r));
        var x = (r.data.results || [])[0] || {}, msg;
        if (x.status === 'created') { msg = T('تم إنشاء الحساب: ' + name, 'Account created: ' + name); aud('إنشاء حساب', name, 'الرقم: ' + num); }
        else if (x.status === 'dup_name') msg = T('يوجد اسم مشابه. علّم «السماح باسم مشابه» وأعد المحاولة.', 'Similar name exists. Tick "Allow similar name" and retry.');
        else if (x.status === 'exists') msg = T('الرقم موجود مسبقاً.', 'Number already exists.');
        else msg = T('لم يُنشأ: ', 'Not created: ') + (x.message || x.status || '');
        ST.admin.note = msg; ST.admin.pq = name; ST.admin.ppEdit = null; await loadTab();
      });
    },
    'cm-inact': function (el) {
      var id = Number(el.dataset.id);
      if (ST.admin.inactCoh === id) { ST.admin.inactCoh = null; return draw(); }
      guard(async function () { ST.admin.inact = (await rpc('comm_cohort_inactive', { p_cohort: id, p_days: 14 })) || []; ST.admin.inactCoh = id; });
    },
    'cm-aufind': function () { ST.admin.aq = (($c('#au-q') || {}).value || '').trim(); guard(loadTab); },
    'cm-backup': function () {
      guard(async function () {
        var d = await rpc('comm_backup_export'); await loadXlsx();
        var X = window.XLSX, wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
        var add = function (n, head, rows) { var ws = X.utils.aoa_to_sheet([head].concat(rows)); ws['!cols'] = head.map(function () { return { wch: 24 }; }); X.utils.book_append_sheet(wb, ws, n); };
        add('الأشخاص', ['النوع', 'الاسم', 'الرقم', 'التخصص', 'الشعبة'], (d.people || []).map(function (p) { return [p.role, p.name, p.number, p.major || '', p.cohort || '']; }));
        add('الشعب', ['الشعبة', 'فعّالة', 'عدد الطلبة'], (d.cohorts || []).map(function (c) { return [c.name, c.active ? 'نعم' : 'لا', c.members]; }));
        add('الإعلانات', ['الشعبة', 'العنوان', 'النص', 'التاريخ'], (d.announcements || []).map(function (a) { return [a.cohort || '', a.title || '', a.body || '', String(a.at || '').slice(0, 16)]; }));
        add('سجل التعديلات', ['التاريخ', 'المنفّذ', 'الإجراء', 'الشخص', 'التفاصيل'], (d.audit || []).map(function (a) { return [String(a.at || '').slice(0, 16), a.actor || '', a.action || '', a.target || '', a.detail || '']; }));
        saveFile('backup-' + new Date().toISOString().slice(0, 10) + '.xlsx', new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/octet-stream' }));
        ST.admin.note = T('تم تنزيل النسخة الاحتياطية', 'Backup downloaded');
      });
    },
    'cm-actxl': function () {
      guard(async function () {
        var rows = (await rpc('comm_cohort_students_activity')) || []; await loadXlsx();
        var X = window.XLSX, wb = X.utils.book_new(), DAYS = 14, now = Date.now(); wb.Workbook = { Views: [{ RTL: true }] };
        var dt = function (v) { return v ? String(v).replace('T', ' ').slice(0, 16) : ''; };
        var list = rows.map(function (r) {
          var ls = r.last_sign_in ? new Date(r.last_sign_in).getTime() : null, d = ls == null ? null : Math.floor((now - ls) / 86400000);
          var st = ls == null ? 'لم يدخل أبداً' : d > DAYS ? 'غير نشط (غائب ' + DAYS + '+ يوماً)' : 'نشط';
          return { coh: r.cohort_name || 'بلا شعبة', name: r.full_name || '', num: r.university_id || '', st: st, active: st === 'نشط', never: ls == null, last: dt(r.last_sign_in), days: d == null ? '' : d, pw: r.default_pw ? 'نعم' : 'لا', ann: Number(r.ann_30) || 0, reads: Number(r.reads_30) || 0, lr: dt(r.last_read) };
        });
        var head = ['الشعبة', 'الاسم', 'الرقم الجامعي', 'الحالة', 'آخر دخول', 'أيام منذ آخر دخول', 'كلمة المرور الافتراضية', 'إعلانات الشعبة (30 يوماً)', 'قرأها (30 يوماً)', 'نسبة القراءة %', 'آخر قراءة إعلان'];
        var line = function (x) { return [x.coh, x.name, x.num, x.st, x.last, x.days, x.pw, x.ann, x.reads, x.ann ? Math.round(100 * x.reads / x.ann) : '', x.lr]; };
        var add = function (n, hd, data, w) { var ws = X.utils.aoa_to_sheet([hd].concat(data)); ws['!cols'] = (w || hd.map(function () { return 22; })).map(function (c) { return { wch: c }; }); X.utils.book_append_sheet(wb, ws, n); };
        var cohs = {}; list.forEach(function (x) { var c = cohs[x.coh] || (cohs[x.coh] = { n: 0, a: 0, i: 0, nv: 0, pw: 0 }); c.n++; if (x.active) c.a++; else if (x.never) c.nv++; else c.i++; if (x.pw === 'نعم') c.pw++; });
        var tot = { n: 0, a: 0, i: 0, nv: 0, pw: 0 }, sum = Object.keys(cohs).sort().map(function (k) { var c = cohs[k]; Object.keys(tot).forEach(function (q) { tot[q] += c[q]; }); return [k, c.n, c.a, c.n ? Math.round(100 * c.a / c.n) : 0, c.i, c.nv, c.pw]; });
        sum.push(['المجموع', tot.n, tot.a, tot.n ? Math.round(100 * tot.a / tot.n) : 0, tot.i, tot.nv, tot.pw]);
        add('ملخص الشعب', ['الشعبة', 'عدد الطلبة', 'النشطون', 'نسبة النشاط %', 'غير نشطين (غائبون)', 'لم يدخلوا أبداً', 'كلمة افتراضية'], sum, [26, 12, 12, 14, 18, 16, 14]);
        var W = [24, 34, 16, 22, 18, 14, 16, 16, 12, 12, 18];
        add('النشطون', head, list.filter(function (x) { return x.active; }).map(line), W);
        add('غير النشطين', head, list.filter(function (x) { return !x.active; }).sort(function (a, b) { return (a.never ? 0 : 1) - (b.never ? 0 : 1); }).map(line), W);
        add('كل الطلبة', head, list.map(line), W);
        add('ملاحظات', ['القاعدة'], [['نشط = سجّل دخوله خلال آخر ' + DAYS + ' يوماً. غير نشط = آخر دخول قبل أكثر من ' + DAYS + ' يوماً. لم يدخل أبداً = لم يسجّل دخوله منذ إنشاء حسابه.'], ['«آخر دخول» هو آخر تسجيل دخول فعلي؛ من يبقى مفتوح الجلسة على جواله قد يبدو قديماً رغم استخدامه، فراجع عمود «آخر قراءة إعلان» أيضاً.'], ['تاريخ التصدير: ' + new Date().toISOString().slice(0, 16).replace('T', ' ')]], [120]);
        saveFile('students-activity-' + new Date().toISOString().slice(0, 10) + '.xlsx', new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/octet-stream' }));
        ST.admin.note = T('تم تنزيل ملف النشطين وغير النشطين (' + list.length + ' طالب)', 'Downloaded (' + list.length + ' students)');
      });
    },
    'cm-ppfind': function () { ST.admin.pq = (($c('#pp-q') || {}).value || '').trim(); ST.admin.ppEdit = null; ST.admin.note = ''; guard(loadTab); },
    'cm-ppedit': function (el) {
      ST.admin.pq = (($c('#pp-q') || {}).value || ST.admin.pq || '').trim(); ST.admin.ppEdit = el.dataset.id || null; ST.admin.pph = [];
      if (!ST.admin.ppEdit) return draw();
      draw(); rpc('comm_person_history', { p_user: ST.admin.ppEdit }).then(function (r) { ST.admin.pph = r || []; draw(); }, function () {});
    },
    'cm-ppsave': function (el) {
      var id = el.dataset.id, n = (($c('#pe-n-' + id) || {}).value || '').trim(), u = (($c('#pe-u-' + id) || {}).value || '').trim(), cs = $c('#pe-c-' + id);
      var coh = cs ? (cs.value ? Number(cs.value) : null) : undefined;
      var x = (ST.admin.pp || []).filter(function (y) { return y.id === id; })[0] || {};
      var curC = (ST.cohorts || []).filter(function (c) { return c.name === x.cohort_name; })[0], curId = curC ? curC.id : null;
      guard(async function () {
        await rpc('comm_person_update', { p_user: id, p_name: n, p_number: u });
        if (coh !== undefined && coh !== curId) await rpc('comm_assign_cohort', { p_user: id, p_cohort: coh });
        ST.admin.ppEdit = null; ST.admin.pph = []; ST.admin.note = T('تم حفظ التغييرات', 'Changes saved'); await loadTab();
      });
    },
    'cm-coedit': function (el) { ST.admin.coEdit = el.dataset.id ? Number(el.dataset.id) : null; draw(); },
    'cm-coren': function (el) {
      var id = Number(el.dataset.id), v = (($c('#coe-' + id) || {}).value || '').trim();
      var rm = Array.prototype.map.call(document.querySelectorAll('.co-rm-' + id + ':checked'), function (x) { return x.value; });
      var c = ST.cohorts.filter(function (x) { return x.id === id; })[0] || {};
      if (rm.length && !window.confirm(T('سيتم إزالة ' + rm.length + ' طالب من الشعبة. متابعة؟', 'Remove ' + rm.length + ' student(s) from this cohort?'))) return;
      guard(async function () {
        if (v && v !== c.name) { await rpc('comm_rename_cohort', { p_id: id, p_name: v }); aud('إعادة تسمية شعبة', v, c.name + ' ← ' + v); }
        for (var k = 0; k < rm.length; k++) await rpc('comm_assign_cohort', { p_user: rm[k], p_cohort: null });
        ST.admin.coEdit = null; ST.admin.note = T('تم حفظ التغييرات', 'Changes saved'); await loadTab();
      });
    },
    'cm-codel': function (el) { guard(async function () {
      var id = Number(el.dataset.id), c = ST.cohorts.filter(function (x) { return x.id === id; })[0] || {};
      var r = await rpc('comm_delete_cohort', { p_id: id, p_force: false });
      if (r && r.blocked) {
        if (!window.confirm(T('في الشعبة «' + c.name + '» ' + r.members + ' طالب و' + r.announcements + ' إعلان. عند الحذف يصير طلبتها بلا شعبة وتُحذف إعلاناتها نهائياً. هل تريد الحذف؟', 'Cohort "' + c.name + '" has ' + r.members + ' student(s) and ' + r.announcements + ' announcement(s). Deleting makes the students unassigned and removes the announcements. Delete?'))) return;
        r = await rpc('comm_delete_cohort', { p_id: id, p_force: true });
      }
      aud('حذف شعبة', c.name); ST.admin.note = T('تم حذف الشعبة', 'Cohort deleted'); await loadTab();
    }); },
    'cm-pw': function () { guard(async function () { var v = ($c('#cm-np').value || ''); if (v.length < 8) throw new Error(T('8 أحرف على الأقل', 'At least 8 characters')); var r = await sb().auth.updateUser({ password: v }); if (r.error) throw r.error; toast_(T('تم تغيير كلمة المرور', 'Password changed')); }); }
  };
  window.EXTRA_ACT = Object.assign(window.EXTRA_ACT || {}, ACTS);
  window.COMM_API = { rpc: rpc, sb: sb, ar: ar, role: role, CAN: CAN, draw: function () { draw(); }, me: me };

  async function searchRecips() {
    try { ST.recips = (await rpc('search_communication_recipients', { search_text: ST.q || '', page_size: 40 })) || []; } catch (e) { ST.err = e.message; }
    var a = document.activeElement, keep = a && a.id === 'cm-q'; draw();
    if (keep) { var q = $c('#cm-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }
  var qT; 
  document.addEventListener('keydown', function (e) {
    var t = e.target; if (e.key !== 'Enter' || !t || (t.id !== 'qa-num' && t.id !== 'qa-name')) return;
    e.preventDefault();
    if (t.id === 'qa-num') { var n = $c('#qa-name'); if (n) n.focus(); } else { var b = document.querySelector('[data-act="cm-qadd"]'); if (b) b.click(); }
  });
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t || t.id !== 'mystq') return;
    var q = t.value.trim().toLowerCase(); document.querySelectorAll('[data-ms]').forEach(function (r) { r.style.display = !q || r.getAttribute('data-ms').indexOf(q) > -1 ? '' : 'none'; });
  });
  document.addEventListener('input', function (e) {
    var k = e.target.dataset && e.target.dataset.cm; if (!k) return;
    if (k === 'draft') ST.draft = e.target.value; else if (k === 'title') ST.title = e.target.value; else if (k === 'sq') ST.admin.q = e.target.value; else if (k === 'ppq') ST.admin.pq = e.target.value; else if (k === 'auq') ST.admin.aq = e.target.value;
    else if (k === 'q') { ST.q = e.target.value; clearTimeout(qT); qT = setTimeout(searchRecips, 350); }
  });
  document.addEventListener('change', function (e) {
    var k = e.target.dataset && e.target.dataset.cm; if (!k) return;
    if (k === 'file') { ST.file = e.target.files[0] || null; e.target.value = ''; ST.err = ''; draw(); }
    else if (k === 'wkxlsx') { var f1 = e.target.files[0]; e.target.value = ''; importWeek(f1); }
    else if (k === 'xlsx') { var f0 = e.target.files[0]; e.target.value = ''; readSheet(f0); }
    else if (k === 'map') { ST.admin.sheet.map[e.target.dataset.k] = Number(e.target.value); draw(); }
    else if (k === 'sel') { ST.admin.sel[e.target.dataset.id] = e.target.checked; draw(); }
    else if (k === 'psel') { ST.admin.sel[e.target.dataset.id] = e.target.checked; draw(); }
    else if (k === 'pselall') { ST.admin.pending.forEach(function (x) { ST.admin.sel[x.user_id] = e.target.checked; }); draw(); }
    else if (k === 'dsel') { ST.admin.dupSel[e.target.dataset.id] = e.target.checked; draw(); }
    else if (k === 'selall') { (ST.admin.students || []).forEach(function (x) { ST.admin.sel[x.id] = e.target.checked; }); draw(); }
    else if (k === 'stsel') { ST.admin.sel[e.target.dataset.id] = e.target.checked; draw(); }
    else if (k === 'stselall') { (ST.admin.staff || []).forEach(function (x) { ST.admin.sel[x.id] = e.target.checked; }); draw(); }
    else if (k === 'admperm') { var did = e.target.dataset.id, cur = ((ST.admin.permDraft = ST.admin.permDraft || {})[did] = ST.admin.permDraft[did] || Object.assign({}, ((ST.admin.admins || []).filter(function (x) { return x.id === did; })[0] || {}).perms)); cur[e.target.dataset.k] = e.target.checked; }
    else if (k === 'uperm') { var uid = e.target.dataset.id, uc = ((ST.admin.upDraft = ST.admin.upDraft || {})[uid] = ST.admin.upDraft[uid] || Object.assign({}, ((ST.admin.uperms || []).filter(function (x) { return x.id === uid; })[0] || {}).perms)); uc[e.target.dataset.k] = e.target.checked; }
    else if (k === 'upq') { ST.admin.upq = e.target.value; draw(); }
    else if (k === 'admnew') { ST.admin.admNew = e.target.value; }
    else if (k === 'stq') { ST.admin.stq = e.target.value; draw(); }
    else if (k === 'stfq') { ST.admin.fq = e.target.value; var qv = e.target.value.trim(); if (qv.length < 2) { ST.admin.found = null; draw(); } else guard(async function () { ST.admin.found = await rpc('comm_find_account', { p_q: qv }); }); }
    else if (k === 'qcoh') { ST.admin.ccoh = e.target.value; draw(); }
    else if (k === 'cf') { var cv = e.target.type === 'checkbox' ? e.target.checked : e.target.value; ST.admin['c' + e.target.dataset.k] = cv; }
    else if (k === 'sacc') { var uid = e.target.dataset.id, cur = (ST.admin.acc = ST.admin.acc || {})[uid] || { user_id: uid, weekly: false, cohorts: false }; cur[e.target.dataset.k] = e.target.checked; ST.admin.acc[uid] = cur; guard(async function () { await rpc('comm_set_staff_access', { p_user: uid, p_weekly: !!cur.weekly, p_cohorts: !!cur.cohorts }); toast_(T('تم حفظ الصلاحية', 'Saved')); }); }
    else if (k === 'srole') guard(async function () { await rpc('comm_set_staff_role', { p_user: e.target.dataset.id, p_role: e.target.value }); ST.admin.staff = await rpc('comm_list_staff'); toast_('OK'); });
    else if (k === 'wk') {
      var wid = e.target.dataset.id, v = weekRowValues(wid), row = (ST.week.rows || []).filter(function (x) { return String(x.id) === wid; })[0] || {};
      if (!(v.name || '').trim()) { toast_(T('الاسم مطلوب', 'Name is required')); return; }
      rpc('comm_weekly_save', { p_id: Number(wid), p_name: v.name, p_cells: v.cells, p_notes: v.notes, p_user: row.user_id || null }).then(function () { row.name = v.name; row.cells = v.cells; row.notes = v.notes; toast_(T('تم الحفظ', 'Saved')); }, function (er) { toast_((er && er.message) || 'error'); });
    }
    else if (k === 'chan') { ST.chan = e.target.value; guard(loadTab); }
    else if (k === 'coh') { ST.cohort = Number(e.target.value); ST.annSel = null; guard(loadTab); }
    else if (k === 'assign') guard(async function () { await rpc('comm_assign_cohort', { p_user: e.target.dataset.id, p_cohort: e.target.value ? Number(e.target.value) : null }); toast_('OK'); });
    else if (k === 'cat') guard(async function () { await rpc('comm_set_staff_category', { p_user: e.target.dataset.id, p_category: e.target.value || null }); toast_('OK'); });
  });

  async function send() {
    var body = (ST.draft || '').trim(), f = ST.file;
    if (!body && !f) return;
    if (!navigator.onLine) { ST.err = T('لا يوجد اتصال', 'You are offline'); return draw(); }
    ST.busy = true; draw();
    await guard(async function () {
      if (ST.tab === 'dm' && ST.conv) {
        var up = f ? await upload('dm/' + ST.conv.id, f) : null;
        var id = await rpc('send_communication_message', { target_conversation_id: ST.conv.id, message_subject: '', message_body: body || (up ? up.file_name : '') });
        if (up) {
          var mid = id; if (mid && typeof mid === 'object') { mid = Array.isArray(mid) ? mid[0] : mid; mid = mid && typeof mid === 'object' ? (mid.id || mid.message_id || mid.send_communication_message) : mid; }
          try {
            if (mid != null && mid !== '') await rpc('comm_dm_attach', { p_message: mid, p_path: up.file_path, p_name: up.file_name, p_type: up.file_type, p_size: up.file_size });
            else await rpc('comm_dm_attach_last', { p_conv: ST.conv.id, p_path: up.file_path, p_name: up.file_name, p_type: up.file_type, p_size: up.file_size });
          } catch (ea) { ST.draft = ''; ST.file = null; try { await loadMsgs(true); await loadDm(); } catch (e9) {} throw new Error(T('أُرسلت الرسالة لكن تعذّر إرفاق الملف: ', 'Message sent but the file could not be attached: ') + ea.message); }
        }
        ST.draft = ''; ST.file = null; await loadMsgs(true); await loadDm();
      } else if (ST.tab === 'staff') {
        var u2 = f ? await upload('ch/' + ST.chan, f) : null;
        var r = await sb().from('comm_channel_messages').insert(Object.assign({ channel: ST.chan, body: body || (u2 ? u2.file_name : '') }, u2 || {}));
        if (r.error) throw r.error;
        ST.draft = ''; ST.file = null; await loadTab();
      } else if (ST.tab === 'ann' && canAnn() && ST.cohort) {
        var tgt = CAN('ann') ? annTargets() : [ST.cohort]; if (!tgt.length) throw new Error(T('اختر شعبة واحدة على الأقل', 'Select at least one cohort'));
        if (tgt.length > 1 && !window.confirm(T('سيُرسل الإعلان إلى ' + tgt.length + ' شعبة. متابعة؟', 'This will be sent to ' + tgt.length + ' cohorts. Continue?'))) { ST.busy = false; return draw(); }
        var rows3 = [];
        for (var ci = 0; ci < tgt.length; ci++) {
          var u3 = f ? await upload('ann/' + tgt[ci], f) : null;
          rows3.push(Object.assign({ cohort_id: tgt[ci], title: (ST.title || '').trim() || null, body: body || (u3 ? u3.file_name : '') }, u3 || {}));
        }
        var r2 = await sb().from('comm_announcements').insert(rows3);
        if (r2.error) throw r2.error;
        ST.annSel = null;
        ST.draft = ''; ST.title = ''; ST.file = null; await loadTab();
      }
    });
  }

  function assignProf(coh, ids) {
    guard(async function () {
      var n = await rpc('comm_assign_professors', { p_cohort: coh, p_profs: ids });
      ST.admin.cp = await rpc('comm_cohort_professors');
      ST.admin.note = T('تم الحفظ: ' + ids.length + ' أكاديمي، وربط ' + n + ' طالب', 'Saved: ' + ids.length + ' academics, ' + n + ' students linked');
    });
  }
  async function ferr(r) { try { var b = await r.error.context.json(); if (b && b.error) return b.error; } catch (e) {} return (r.error && r.error.message) || 'error'; }
  async function resetBulk(base, count, scope) {
    if (base.ids && !base.ids.length) return;
    var what = scope === 'students' ? T('كل الطلبة', 'ALL students') : scope === 'staff' ? T('كل الموظفين وأعضاء الهيئة', 'ALL staff and faculty') : T(count + ' حساب', count + ' account(s)');
    var w = window.prompt(T('ستُعاد كلمة المرور إلى 12345678 لـ ' + what + '، ويُلزَمون بتغييرها عند الدخول.\nمن غيّر كلمته سابقاً ستُلغى كلمته الحالية. حسابات المدراء لا تتأثر.\n\nللتأكيد اكتب: إعادة', 'Password will be reset to 12345678 for ' + what + '; they must change it at next sign-in.\nAdmin accounts are not affected.\n\nTo confirm type: reset'));
    if (!w || ['إعادة', 'reset'].indexOf(w.trim().toLowerCase()) < 0) return;
    ST.busy = true; draw();
    await guard(async function () {
      var okN = 0, skipped = 0, errs = [], fn = (window.PLANNER_CONFIG || {}).ADMIN_FN || 'admin-accounts';
      if (base.scope) {
        var after = null, guardN = 0;
        do {
          var r = await sb().functions.invoke(fn, { body: { action: 'reset', scope: base.scope, after: after } });
          if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r));
          okN += r.data.reset; skipped += r.data.skipped; (r.data.errors || []).forEach(function (e) { errs.push(e); });
          after = r.data.done ? null : r.data.next; guardN++;
        } while (after && guardN < 100);
      } else {
        for (var i = 0; i < base.ids.length; i += 40) {
          var r2 = await sb().functions.invoke(fn, { body: { action: 'reset', ids: base.ids.slice(i, i + 40) } });
          if (r2.error || (r2.data && r2.data.error)) throw new Error((r2.data && r2.data.error) || await ferr(r2));
          okN += r2.data.reset; skipped += r2.data.skipped; (r2.data.errors || []).forEach(function (e) { errs.push(e); });
        }
      }
      ST.admin.sel = {};
      ST.admin.note = T('أُعيدت كلمة المرور إلى 12345678 لـ ' + okN + ' حساب' + (skipped ? ' · تخطّى ' + skipped : '') + (errs.length ? ' · أخطاء: ' + errs[0] : ''), 'Reset ' + okN + ' account(s)' + (skipped ? ' · skipped ' + skipped : '') + (errs.length ? ' · errors: ' + errs[0] : ''));
      ST.admin.pending = await rpc('comm_pending_passwords');
    });
  }
  function staffAoa() {
    var rows = ST.admin.staff || [];
    var cn = { academic: ['أكاديمي', 'Academic'], practical: ['مشرف عملي', 'Practical supervisor'], admin: ['إداري', 'Administrative'] };
    var out = [[T('الرقم الوظيفي', 'Employee number'), T('الاسم', 'Name'), T('النوع', 'Type'), T('التصنيف', 'Category')]];
    rows.forEach(function (x) { out.push([x.university_id || '', x.full_name || '', (ROLE[x.role] || [x.role, x.role])[ar() ? 0 : 1], x.category && cn[x.category] ? cn[x.category][ar() ? 0 : 1] : '']); });
    return out;
  }
  /* إضافة ديناميكية: أدخل الرقم والاسم ثم Enter أو «إضافة» فتُضاف إلى قائمة معاينة قابلة للحذف (تغذّي مربع القائمة أدناه) */
  function listRows(txt) { return String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean); }
  function quickAdd(A) {
    var rows = listRows(A.clist);
    return '<div class="card" style="margin:8px 0;padding:8px 10px"><b>' + h(T('➕ إضافة سريعة', 'Quick add')) + '</b><div class="form" style="align-items:end;margin-top:6px">' +
      '<label>' + h(T('الرقم', 'Number')) + '<input id="qa-num" dir="ltr" autocomplete="off" inputmode="text"></label>' +
      '<label>' + h(T('الاسم', 'Name')) + '<input id="qa-name" autocomplete="off"></label>' +
      '<label>' + h(T('الشعبة (للطلبة)', 'Cohort (students)')) + '<select id="qa-coh" data-cm="qcoh"><option value="">—</option>' + (ST.cohorts || []).map(function (c) { return '<option value="' + c.id + '"' + (Number(A.ccoh) === c.id ? ' selected' : '') + '>' + h(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<button type="button" class="btn pri" data-act="cm-qadd">' + h(T('إضافة للقائمة', 'Add to list')) + '</button></div>' +
      (A.qnote ? '<p class="pill bad" style="display:block">' + h(A.qnote) + '</p>' : '') +
      (rows.length ? '<div class="sub" style="margin-top:6px">' + h(T('في القائمة: ', 'In list: ')) + rows.length + ' — <button type="button" class="btn sm pri" data-act="cm-create"' + (ST.busy ? ' disabled' : '') + '>' + h(T('إنشاء الحسابات الآن', 'Create accounts now')) + '</button></div><div style="max-height:200px;overflow:auto">' + rows.map(function (l, i) { return '<div class="row" style="padding:4px 6px"><div class="main"><span dir="ltr">' + h(l) + '</span></div><div class="act"><button type="button" class="btn sm bad" data-act="cm-qrm" data-i="' + i + '">✕</button></div></div>'; }).join('') + '</div>' : '') + '</div>';
  }
  function aud(a, name, d) { try { var p = rpc('comm_audit_add', { p_action: a, p_target: null, p_target_name: name || null, p_detail: d || null }); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  function saveFile(name, blob) { var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
  /* ---------- ميزات الطلبة: الرئيسية، الجدول، الاستبيانات ---------- */
  var KINDS = { lecture: ['محاضرة', 'Lecture', ''], clinical: ['تدريب عملي', 'Clinical', 'warn'], exam: ['امتحان', 'Exam', 'bad'], event: ['فعالية', 'Event', 'ok'], other: ['أخرى', 'Other', ''] };
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dayLabel(ds) {
    var t = todayStr(); if (ds === t) return T('اليوم', 'Today');
    var d = new Date(ds + 'T00:00:00'), n = new Date(t + 'T00:00:00'), diff = Math.round((d - n) / 86400000);
    if (diff === 1) return T('غداً', 'Tomorrow');
    return d.toLocaleDateString(ar() ? 'ar' : 'en', { weekday: 'long', month: 'long', day: 'numeric' });
  }
  function hhmm(t) { return t ? String(t).slice(0, 5) : ''; }
  async function loadSched() { ST.sched.rows = (await rpc('comm_sched_list', { p_from: todayStr() })) || []; }
  async function loadPolls() { ST.polls.rows = (await rpc('comm_poll_list')) || []; ST.polls.voters = {}; if (CAN('main')) { try { ((await rpc('comm_poll_voters')) || []).forEach(function (x) { var k = x.poll_id + ':' + x.opt; (ST.polls.voters[k] = ST.polls.voters[k] || []).push(x.voter); }); } catch (e) {} } }
  async function loadHome() {
    try { ST.home.sup = (await rpc('comm_my_supervisor')) || []; } catch (e) { ST.home.sup = []; }
    try { await loadSched(); } catch (e) {}
    try { await loadPolls(); } catch (e) {}
    try { ST.home.ann = ST.cohort ? ((await rpc('comm_ann_list', { p_cohort: ST.cohort, p_limit: 3 })) || []) : []; } catch (e) { ST.home.ann = []; }
  }
  function unvoted() { return (ST.polls.rows || []).filter(function (p) { return !p.closed && p.my_vote == null && p.can_vote; }).length; }

  function homeHtml() {
    var c = ctx(), sups = ST.home.sup || [], nx = (ST.sched.rows || []).slice(0, 4), an = (ST.home.ann || [])[0], uv = unvoted();
    var quick = '<div class="tabs" style="margin:10px 0">' +
      '<button class="btn pri" data-act="cm-tab" data-t="dm">💬 ' + h(T('المحادثات', 'Chats')) + (ST.dmUnread ? ' (' + ST.dmUnread + ')' : '') + '</button>' +
      sups.map(function (sup) { return '<button class="btn" data-act="cm-start" data-id="' + h(sup.id) + '" data-n="' + h(sup.full_name) + '">✉ ' + h(T('راسل: ', 'Message: ')) + h(dn(sup.full_name, sup.id)) + '</button>'; }).join('') +
      '<button class="btn" data-act="cm-tab" data-t="ann">📢 ' + h(T('الإعلانات', 'Announcements')) + (ST.unread.ann ? ' (' + ST.unread.ann + ')' : '') + '</button></div>';
    var annCard = '<div class="card"><h2>' + h(T('آخر إعلان', 'Latest announcement')) + '</h2>' + (an ? '<div class="cm-msgs" style="max-height:none">' + annMsg(an) + '</div><button class="btn sm" data-act="cm-tab" data-t="ann">' + h(T('كل الإعلانات', 'All announcements')) + '</button>' : '<div class="empty">' + h(T('لا إعلانات', 'No announcements')) + '</div>') + '</div>';
    var schCard = '<div class="card"><h2>' + h(T('الأقرب في الجدول', 'Coming up')) + '</h2>' + (nx.length ? '<div class="list">' + nx.map(schedRow).join('') + '</div><button class="btn sm" data-act="cm-tab" data-t="sched">' + h(T('الجدول كاملاً', 'Full schedule')) + '</button>' : '<div class="empty">' + h(T('لا مواعيد قادمة', 'Nothing scheduled')) + '</div>') + '</div>';
    var pollCard = uv ? '<div class="card"><h2>' + h(T('استبيانات بانتظارك', 'Polls waiting for you')) + '</h2><p class="sub">' + h(T('لديك ' + uv + ' استبيان لم تجب عنه.', 'You have ' + uv + ' unanswered poll(s).')) + '</p><button class="btn pri" data-act="cm-tab" data-t="poll">' + h(T('أجب الآن', 'Answer now')) + '</button></div>' : '';
    return '<div class="card"><h2>' + h(T('مرحباً ', 'Welcome ') + (c.name || '')) + '</h2><p class="sub">' + h(c.cohort_name ? T('شعبتك: ', 'Your cohort: ') + c.cohort_name : T('لم تُسنَد إلى شعبة بعد، راجع الإدارة.', 'No cohort assigned yet.')) + '</p>' + quick + '</div>' + annCard + schCard + pollCard;
  }

  function schedRow(s) {
    var k = KINDS[s.kind] || KINDS.other, tm = hhmm(s.start_time) + (s.end_time ? ' – ' + hhmm(s.end_time) : '');
    return '<div class="row"><div class="main"><div class="t"><span class="pill ' + k[2] + '">' + h(k[ar() ? 0 : 1]) + '</span> ' + h(s.title) + '</div><div class="sub">' + h(dayLabel(s.event_date)) + (tm.trim() ? ' · ' + h(tm) : '') + (s.place ? ' · ' + h(s.place) : '') + (isStaff() ? ' · ' + h(s.cohort_name || T('كل الشعب', 'All cohorts')) : '') + (s.notes ? ' · ' + h(s.notes) : '') + '</div></div>' +
      (CAN('sched') ? '<div class="act"><button class="btn sm" data-act="sc-edit" data-id="' + s.id + '">' + h(T('تعديل', 'Edit')) + '</button> <button class="btn sm bad" data-act="sc-del" data-id="' + s.id + '" data-confirm="1">' + h(T('حذف', 'Delete')) + '</button></div>' : '') + '</div>';
  }
  function schedForm() {
    var f = ST.sched.form; if (!f) return '';
    var coh = '<option value="">' + h(T('كل الشعب', 'All cohorts')) + '</option>' + ST.cohorts.filter(function (c) { return c.is_active; }).map(function (c) { return '<option value="' + c.id + '"' + (String(f.cohort_id || '') === String(c.id) ? ' selected' : '') + '>' + h(c.name) + '</option>'; }).join('');
    var kinds = Object.keys(KINDS).map(function (k) { return '<option value="' + k + '"' + ((f.kind || 'lecture') === k ? ' selected' : '') + '>' + h(KINDS[k][ar() ? 0 : 1]) + '</option>'; }).join('');
    return '<div class="card" style="margin:8px 0"><b>' + h(f.id ? T('تعديل موعد', 'Edit entry') : T('إضافة موعد', 'Add entry')) + '</b><div class="form">' +
      '<label>' + h(T('الشعبة', 'Cohort')) + '<select id="sf-cohort">' + coh + '</select></label>' +
      '<label>' + h(T('النوع', 'Type')) + '<select id="sf-kind">' + kinds + '</select></label>' +
      '<label>' + h(T('العنوان *', 'Title *')) + '<input id="sf-title" value="' + h(f.title || '') + '"></label>' +
      '<label>' + h(T('التاريخ *', 'Date *')) + '<input id="sf-date" type="date" value="' + h(f.event_date || todayStr()) + '"></label>' +
      '<label>' + h(T('من', 'From')) + '<input id="sf-start" type="time" value="' + h(hhmm(f.start_time)) + '"></label>' +
      '<label>' + h(T('إلى', 'To')) + '<input id="sf-end" type="time" value="' + h(hhmm(f.end_time)) + '"></label>' +
      '<label>' + h(T('المكان', 'Place')) + '<input id="sf-place" value="' + h(f.place || '') + '"></label>' +
      '<label>' + h(T('ملاحظات', 'Notes')) + '<input id="sf-notes" value="' + h(f.notes || '') + '"></label></div>' +
      '<div class="tabs"><button class="btn pri" data-act="sc-save"' + (ST.busy ? ' disabled' : '') + '>' + h(T('حفظ', 'Save')) + '</button><button class="btn" data-act="sc-cancel">' + h(T('إلغاء', 'Cancel')) + '</button></div></div>';
  }
  function schedHtml() {
    var rows = ST.sched.rows || [], byDay = {}, days = [];
    rows.forEach(function (s) { if (!byDay[s.event_date]) { byDay[s.event_date] = []; days.push(s.event_date); } byDay[s.event_date].push(s); });
    return '<div class="card"><h2>' + h(T('الجدول والمواعيد', 'Schedule')) + '</h2>' +
      '<p class="sub">' + h(CAN('sched') ? T('أضف المحاضرات والتدريب العملي والامتحانات لشعبة أو لكل الشعب، فتظهر للطلبة في جدولهم.', 'Add lectures, clinical sessions and exams for a cohort or all cohorts.') : T('المواعيد القادمة لشعبتك.', 'Upcoming entries for your cohort.')) + '</p>' +
      (CAN('sched') && !ST.sched.form ? '<button class="btn pri" data-act="sc-new">+ ' + h(T('إضافة موعد', 'Add entry')) + '</button>' : '') + schedForm() +
      (days.map(function (d) { return '<h3 style="margin:12px 0 4px">' + h(dayLabel(d)) + '</h3><div class="list">' + byDay[d].map(schedRow).join('') + '</div>'; }).join('') || '<div class="empty">' + h(T('لا مواعيد قادمة', 'Nothing scheduled')) + '</div>') + '</div>';
  }

  var AUD = { staff_all: ['كل الموظفين', 'All staff'], staff_trainers: ['المدربون', 'Trainers'], staff_admin: ['الإداريون', 'Administrative staff'] };
  function pollHtml() {
    var rows = ST.polls.rows || [], form = '';
    if (CAN('poll')) {
      form = ST.polls.form ? '<div class="card" style="margin:8px 0"><b>' + h(T('استبيان جديد', 'New poll')) + '</b><div class="form"><label>' + h(T('لمن؟', 'For')) + '<select id="pf-cohort"><option value="">' + h(T('كل الطلبة', 'All students')) + '</option>' + ST.cohorts.filter(function (c) { return c.is_active; }).map(function (c) { return '<option value="' + c.id + '">' + h(c.name) + '</option>'; }).join('') + '<optgroup label="' + h(T('الموظفون', 'Staff')) + '"><option value="staff_all">' + h(T('كل الموظفين', 'All staff')) + '</option><option value="staff_trainers">' + h(T('المدربون', 'Trainers')) + '</option><option value="staff_admin">' + h(T('الإداريون', 'Administrative staff')) + '</option></optgroup></select></label>' +
        '<label style="grid-column:1/-1">' + h(T('السؤال *', 'Question *')) + '<input id="pf-q"></label></div><label>' + h(T('الخيارات: خيار في كل سطر (2 إلى 8)', 'Options: one per line (2 to 8)')) + '<textarea id="pf-opts" class="cm-ta" style="direction:rtl;font-family:inherit"></textarea></label>' +
        '<div class="tabs"><button class="btn pri" data-act="pl-create"' + (ST.busy ? ' disabled' : '') + '>' + h(T('نشر', 'Publish')) + '</button><button class="btn" data-act="pl-cancel">' + h(T('إلغاء', 'Cancel')) + '</button></div></div>'
        : '<button class="btn pri" data-act="pl-new">+ ' + h(T('استبيان جديد', 'New poll')) + '</button>';
    }
    return '<div class="card"><h2>' + h(T('الاستبيانات', 'Polls')) + '</h2>' + form +
      (rows.map(function (p) {
        var canVote = !!p.can_vote && p.my_vote == null, showRes = p.counts != null, total = Number(p.total) || 0;
        var ord = (p.options || []).map(function (o, i) { return i; });
        if (showRes) ord.sort(function (a, b) { return (Number((p.counts || [])[b]) || 0) - (Number((p.counts || [])[a]) || 0) || a - b; });
        var top = showRes && total ? Number((p.counts || [])[ord[0]]) || 0 : -1;
        var opts = ord.map(function (i) {
          var o = p.options[i];
          var n = showRes ? Number((p.counts || [])[i]) || 0 : 0, pc = total ? Math.round(n * 100 / total) : 0, mine = p.my_vote === i;
          var bar = showRes ? '<div style="height:6px;border-radius:4px;background:rgba(127,127,127,.2);margin-top:4px"><div style="height:6px;border-radius:4px;background:var(--accent,#0b8a97);width:' + pc + '%"></div></div>' : '';
          var label = h(o) + (showRes ? ' — ' + n + ' (' + pc + '%)' : '') + (top > 0 && n === top ? ' 🏆' : '');
          var vn = (ST.polls.voters || {})[p.id + ':' + i]; var names = vn && vn.length ? '<div class="sub" style="margin-top:4px">' + vn.map(h).join('، ') + '</div>' : '';
          var picked = (ST.polls.pick || {})[p.id] === i;
          return canVote ? '<button class="btn" style="display:block;width:100%;text-align:start;margin:4px 0' + (picked ? ';outline:2px solid var(--accent,#0b8a97);font-weight:bold' : '') + '" data-act="pl-pick" data-p="' + p.id + '" data-o="' + i + '">' + (picked ? '◉ ' : '○ ') + label + '</button>' : '<div style="margin:6px 0">' + (mine ? '✓ ' : '') + label + bar + names + '</div>';
        }).join('');
        var hint = canVote ? '<p class="sub" style="margin:6px 0">' + h(T('اختر إجابة واحدة ثم اضغط «تأكيد الإجابة». لا يمكن التصويت أكثر من مرة ولا تغيير الإجابة بعد التأكيد.', 'Pick one answer, then confirm. You can only answer once and cannot change it afterwards.')) + '</p>' : '';
        var confirmBtn = canVote ? '<button class="btn pri" data-act="pl-vote" data-p="' + p.id + '"' + ((ST.polls.pick || {})[p.id] == null ? ' disabled' : '') + '>' + h(T('تأكيد الإجابة', 'Confirm answer')) + '</button>' : '';
        var done = !isAdmin() && p.my_vote != null ? '<p class="pill ok" style="margin:6px 0">' + h(T('✓ تمت إجابتك، شكراً', '✓ Answered, thank you')) + '</p>' : '';
        if (CAN('poll') && ST.polls.edit === p.id) return '<div class="card" style="margin:10px 0"><label>' + h(T('السؤال', 'Question')) + '<input id="pe-q" value="' + h(p.question) + '"></label><label>' + h(T('الخيارات: خيار في كل سطر (مع وجود أصوات لا يمكن تقليل العدد)', 'Options: one per line (cannot reduce if votes exist)')) + '<textarea id="pe-opts" class="cm-ta" style="direction:rtl;font-family:inherit">' + h((p.options || []).join('\n')) + '</textarea></label><div class="tabs"><button class="btn pri" data-act="pl-edit-save" data-id="' + p.id + '">' + h(T('حفظ', 'Save')) + '</button><button class="btn" data-act="pl-edit-cancel">' + h(T('إلغاء', 'Cancel')) + '</button></div></div>';
        return '<div class="card" style="margin:10px 0"><b>' + h(p.question) + '</b> ' + (p.closed ? '<span class="pill">' + h(isAdmin() ? T('مغلق: مخفي عن الجميع، يراه الإدارة فقط', 'Closed: hidden from everyone') : T('مغلق', 'Closed')) + '</span>' : '') +
          '<div class="sub">' + h(AUD[p.audience] ? AUD[p.audience][ar() ? 0 : 1] : (p.cohort_name || T('كل الطلبة', 'All students'))) + ((isStaff() && (!p.audience || isAdmin())) ? ' · ' + h(T('أجاب ', 'Answered ') + total + T(' من ', ' of ') + p.eligible) : '') + '</div>' + hint + opts + confirmBtn + done +
          (CAN('poll') ? '<div class="tabs"><button class="btn sm" data-act="pl-edit" data-id="' + p.id + '">' + h(T('تعديل', 'Edit')) + '</button> <button class="btn sm" data-act="pl-close" data-id="' + p.id + '" data-c="' + (p.closed ? 0 : 1) + '">' + h(p.closed ? T('إعادة فتح وإظهار', 'Reopen') : T('إغلاق وإخفاء عن الجميع', 'Close & hide')) + '</button> <button class="btn sm" data-act="pl-xlsx" data-id="' + p.id + '">⬇ ' + h(T('تصدير Excel', 'Export Excel')) + '</button> <button class="btn sm bad" data-act="pl-del" data-id="' + p.id + '" data-confirm="1">' + h(T('حذف', 'Delete')) + '</button></div>' : '') + '</div>';
      }).join('') || '<div class="empty">' + h(T('لا استبيانات', 'No polls')) + '</div>') + '</div>';
  }

  function annSort(a) { return a.slice().sort(function (x, y) { return (y.pinned ? 1 : 0) - (x.pinned ? 1 : 0) || (new Date(y.created_at) - new Date(x.created_at)) || (Number(y.id) - Number(x.id)); }); }
  function annTargets() { var a = ST.annSel ? Object.keys(ST.annSel).filter(function (k) { return ST.annSel[k]; }).map(Number) : [ST.cohort]; return a; }
  function annPick() {
    var act = ST.cohorts.filter(function (c) { return c.is_active && !c.is_external; }), t = annTargets(), all = act.length > 0 && act.every(function (c) { return t.indexOf(c.id) >= 0; });
    return '<div class="sub" style="margin:6px 0 4px">' + h(T('الشعب المستهدفة بالإعلان (اضغط للتحديد):', 'Target cohorts (tap to select):')) + '</div><div class="tabs" style="flex-wrap:wrap">' +
      '<button type="button" class="btn sm' + (all ? ' pri' : '') + '" data-act="cm-ann-tgt" data-id="all">' + (all ? '✔ ' : '') + h(T('الجميع', 'All')) + '</button>' +
      act.map(function (c) { var on = t.indexOf(c.id) >= 0; return '<button type="button" class="btn sm' + (on ? ' pri' : '') + '" data-act="cm-ann-tgt" data-id="' + c.id + '">' + (on ? '✔ ' : '') + h(c.name) + '</button>'; }).join('') + '</div>' +
      '<div class="sub">' + h(T('المحدد: ' + t.length + ' شعبة', 'Selected: ' + t.length)) + '</div>';
  }
  function annMsg(m) {
    var base = msgHtml(m, false, true), extra = '';
    if (m.pinned) extra += '<div><span class="pill warn">📌 ' + h(T('مثبّت', 'Pinned')) + '</span></div>';
    if (!CAN('ann') && extAnn() && m.id && m.sender_id === me()) extra += '<div class="sub"><button class="btn sm bad" data-act="cm-ann-del" data-id="' + m.id + '" data-confirm="1">🗑 ' + h(T('حذف', 'Delete')) + '</button></div>';
    if (CAN('ann') && m.id) {
      var coh = ST.cohorts.filter(function (c) { return c.id === ST.cohort; })[0], mem = coh ? Number(coh.members) : 0;
      extra += '<div class="sub">👁 ' + h(T('اطّلع ' + (m.readers || 0) + ' من ' + mem, 'Seen by ' + (m.readers || 0) + ' of ' + mem)) + ' · <button class="btn sm" data-act="cm-pin" data-id="' + m.id + '" data-p="' + (m.pinned ? 0 : 1) + '">' + h(m.pinned ? T('إلغاء التثبيت', 'Unpin') : T('📌 تثبيت', '📌 Pin')) + '</button> <button class="btn sm bad" data-act="cm-ann-del" data-id="' + m.id + '" data-confirm="1">🗑 ' + h(T('حذف', 'Delete')) + '</button></div>';
    }
    return base.slice(0, -6) + extra + '</div>';
  }
  function val(id) { var e = $c('#' + id); return e ? e.value : ''; }
  /* ---------- الجدول الأسبوعي للمحاضرين والموظفين ---------- */
  var DAYS = [['sat', 'السبت', 'Sat'], ['sun', 'الأحد', 'Sun'], ['mon', 'الاثنين', 'Mon'], ['tue', 'الثلاثاء', 'Tue'], ['wed', 'الأربعاء', 'Wed'], ['thu', 'الخميس', 'Thu']];
  async function importWeek(file) {
    if (!file) return;
    await guard(async function () {
      await loadXlsx();
      var wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
      var data = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false }).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
      if (!data.length) throw new Error(T('الملف فارغ', 'Empty file'));
      var norm = function (x) { return String(x == null ? '' : x).replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim().toLowerCase(); };
      var dayRe = { sat: /^(السبت|sat)/, sun: /^(الاحد|sun)/, mon: /^(الاثنين|الاتنين|mon)/, tue: /^(الثلاثاء|tue)/, wed: /^(الاربعاء|wed)/, thu: /^(الخميس|thu)/ };
      var hi = -1, col = {};
      for (var r = 0; r < Math.min(data.length, 6) && hi < 0; r++) {
        var m = {}, cnt = 0;
        data[r].forEach(function (c, j) { var n = norm(c); Object.keys(dayRe).forEach(function (k) { if (m[k] == null && dayRe[k].test(n)) { m[k] = j; cnt++; } }); });
        if (cnt >= 2) { hi = r; col = m; }
      }
      var iName, iNotes = -1, start;
      if (hi >= 0) {
        var hd = data[hi].map(norm);
        iName = hd.findIndex(function (x) { return /^(الاسم|اسم|الموظف|المحاضر|name)/.test(x); });
        if (iName < 0) { var minD = Math.min.apply(null, Object.keys(col).map(function (k) { return col[k]; })); iName = minD > 1 ? 1 : 0; if (hd[0] === '#' || /^(م|الرقم|رقم|no\.?|#)$/.test(hd[0] || '')) iName = Math.max(iName, 1); }
        iNotes = hd.findIndex(function (x) { return /^(ملاحظات|ملاحظه|notes)/.test(x); });
        start = hi + 1;
      } else {
        var off = /^\d+$/.test(String(data[0][0]).trim()) ? 1 : 0; iName = off; start = 0;
        ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'].forEach(function (k, i) { col[k] = off + 1 + i; }); iNotes = off + 7;
      }
      var nm = function (x) { return norm(x).replace(/ـ/g, '').replace(/\s+/g, ' '); };
      var rowsW = (ST.week.rows || []).map(function (x) { return { id: x.id, name: x.name, cells: x.cells || {}, notes: x.notes || '', user_id: x.user_id || null, k: nm(x.name), tk: nm(x.name).split(' ') }; });
      var findEx = function (name) {
        var k = nm(name), tk = k.split(' '), i2;
        for (i2 = 0; i2 < rowsW.length; i2++) if (rowsW[i2].k === k) return rowsW[i2];
        if (tk.length < 2) return null;
        var hit = rowsW.filter(function (r) { var a = r.tk.length <= tk.length ? r.tk : tk, b = r.tk.length <= tk.length ? tk : r.tk; return a.length >= 2 && a.every(function (w) { return b.indexOf(w) >= 0; }); });
        return hit.length === 1 ? hit[0] : null;
      };
      var seen = {}, added = [], updated = 0, dup = 0, skipped = 0;
      for (var i = start; i < data.length; i++) {
        var row = data[i], name = String(row[iName] == null ? '' : row[iName]).trim();
        if (!name || /^(الاسم|اسم|name)$/i.test(name)) { skipped++; continue; }
        if (seen[nm(name)]) { dup++; continue; }
        seen[nm(name)] = 1;
        var cells = {}; Object.keys(col).forEach(function (k) { var v = String(row[col[k]] == null ? '' : row[col[k]]).trim(); if (v) cells[k] = v; });
        var notes = iNotes >= 0 ? String(row[iNotes] == null ? '' : row[iNotes]).trim() : '';
        var ex = findEx(name);
        if (ex) {
          var mc = Object.assign({}, ex.cells, cells), mn = notes || ex.notes;
          await rpc('comm_weekly_save', { p_id: ex.id, p_name: ex.name, p_cells: mc, p_notes: mn, p_user: ex.user_id });
          ex.cells = mc; ex.notes = mn; updated++;
        } else {
          var nid = await rpc('comm_weekly_save', { p_id: null, p_name: name, p_cells: cells, p_notes: notes, p_user: null });
          var nr = { id: Number(nid), name: name, cells: cells, notes: notes, user_id: null, k: nm(name), tk: nm(name).split(' ') }; rowsW.push(nr); added.push(name);
        }
      }
      await loadWeek();
      ST.week.note = T('تم الاستيراد: أُضيف ' + added.length + (added.length ? ' (' + added.slice(0, 6).join('، ') + (added.length > 6 ? '…' : '') + ')' : '') + '، وحُدّثت بياناته لـ ' + updated + ' موجودين بأسمائهم دون تغيير' + (dup ? '، وتُجوهل ' + dup + ' اسم مكرر في الملف' : ''), 'Imported: ' + added.length + ' added, ' + updated + ' existing updated (names unchanged), ' + dup + ' duplicates ignored');
    });
  }
  async function loadAcc() { ST.admin.acc = {}; try { ((await rpc('comm_staff_access_list')) || []).forEach(function (x) { ST.admin.acc[x.user_id] = x; }); } catch (e) { ST.admin.accErr = true; } }
  async function loadMyStu() { ST.mystu = (await rpc('comm_my_cohort_students')) || []; }
  function myStuHtml() {
    var rows = ST.mystu || [], by = {}, order = [];
    rows.forEach(function (r) { if (!by[r.cohort_id]) { by[r.cohort_id] = { name: r.cohort_name, list: [] }; order.push(r.cohort_id); } by[r.cohort_id].list.push(r); });
    var body = order.map(function (id) {
      var g = by[id];
      return '<div class="card" style="margin:8px 0"><h3 style="margin:0 0 6px">' + h(g.name) + ' <span class="pill">' + g.list.length + '</span></h3><div class="list">' + g.list.map(function (r, i) {
        return '<div class="row" data-ms="' + h((r.full_name + ' ' + (r.university_id || '') + ' ' + (r.major || '')).toLowerCase()) + '"><div class="main"><div class="t">' + (i + 1) + '. ' + h(r.full_name) + '</div><div class="sub" dir="auto">' + h((r.university_id || '') + (r.major ? ' · ' + r.major : '')) + '</div></div></div>';
      }).join('') + '</div></div>';
    }).join('');
    return '<div class="card"><h2>👥 ' + h(T('طلبة شعبتي', 'My cohort students')) + ' <span class="pill">' + rows.length + '</span></h2>' +
      '<p class="sub">' + h(T('الطلبة المسجّلون في الشعب المرتبطة بك فقط.', 'Students of the cohorts linked to you only.')) + '</p>' +
      '<div class="tabs"><input id="mystq" type="search" placeholder="' + h(T('بحث بالاسم أو الرقم الجامعي…', 'Search name or university number…')) + '" style="flex:1;min-width:180px"><button class="btn sm" data-act="cm-mystu-csv"' + (rows.length ? '' : ' disabled') + '>⬇ ' + h(T('تصدير CSV', 'Export CSV')) + '</button></div></div>' +
      (body || '<div class="card"><div class="empty">' + h(T('لا توجد شعبة مرتبطة بك أو لا طلبة فيها. اطلب من الإدارة ربطك بشعبتك من «إدارة ← الشعب».', 'No cohort is linked to you yet, or it has no students. Ask the admin to link you.')) + '</div></div>');
  }
  async function loadTk() { ST.tkr = (await rpc('tk_my_rounds')) || []; tkSeen(tkList().join(',')); }
  function tkList() { var l = []; (ST.tkr || []).forEach(function (r) { if (r.accepting && r.my_pledge == null) l.push('p' + r.round_id); if (r.published && r.out_amount != null && !r.out_confirmed) l.push('c' + r.round_id); }); return l; }
  function tkSeen(v) { try { if (v === undefined) return localStorage.getItem('tk_seen_' + (ctx().id || '')) || ''; localStorage.setItem('tk_seen_' + (ctx().id || ''), v); } catch (e) { return ''; } return ''; }
  function tkTodo() { var l = tkList(); return l.length && tkSeen() !== l.join(',') ? l.length : 0; }
  function tkMoney(n, c) { return (Math.round(Number(n) * 100) / 100).toLocaleString('en', { maximumFractionDigits: 2 }) + ' ' + ({ ILS: '₪', USD: '$', JOD: 'د.أ', EUR: '€' }[c] || ''); }
  function tkTotals(r, cur) {
    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><div class="card" style="flex:1;min-width:150px;padding:8px 12px"><div class="sub">' + h(T('إجمالي المبلغ المتعهَّد به حتى اللحظة', 'Total pledged so far')) + '</div><b>' + h(tkMoney(r.total_pledged, cur)) + '</b></div>' +
      '<div class="card" style="flex:1;min-width:150px;padding:8px 12px"><div class="sub">' + h(T('إجمالي المدفوعات الفعلية (المستلَمة)', 'Total actually paid (received)')) + '</div><b>' + h(tkMoney(r.total_received, cur)) + '</b></div></div>';
  }
  function tkHtml() {
    var rows = ST.tkr || [], out = CAN('tk') ? '<div class="card"><b>' + h(T('إدارة التكافل', 'Takaful management')) + '</b><p class="sub">' + h(T('لإنشاء دورة جديدة وفتح باب التبرع وتسجيل المبالغ وتحديد بيانات التحويل.', 'Create rounds, open pledging, record amounts and set payment details.')) + '</p><button class="btn pri" data-act="tk-go">🤝 ' + h(T('فتح صفحة إدارة التكافل', 'Open Takaful management')) + '</button></div>' : '';
    rows.forEach(function (r) {
      var cur = r.currency, body = '', hasOut = r.published && r.out_amount != null;
      if (r.accepting) {
        var mine = r.my_pledge != null;
        body += '<div class="card" style="margin:8px 0"><b>' + h(T('المساهمة في التكافل', 'Contribute')) + '</b>';
        if (!mine) body += '<p class="sub">' + h(T('يمكنك المساهمة بما تيسّر. أدخل المبلغ الذي تريد التبرع به ثم اضغط «تأكيد التبرع».', 'Enter the amount you wish to donate.')) + '</p>';
        else body += '<p style="line-height:1.9">' + h(T('جزاك الله خيراً، شكراً لك على مساهمتك الكريمة بمبلغ ', 'Thank you for your generous contribution of ') + tkMoney(r.my_pledge, cur) + T('. نسأل الله أن يجعله في ميزان حسناتك.', '.')) + '</p>' +
          (r.my_pledge_done ? '<p class="pill ok">' + h(T('✓ استلمت الإدارة مساهمتك، بارك الله فيك', '✓ Your contribution was received')) + '</p>' : '<p class="pill warn">' + h(T('نرجو إرسال المبلغ إلى الحساب التالي، وسيُسجَّل استلامه عند وصوله:', 'Please send the amount to the account below:')) + '</p>');
        if (!r.my_pledge_done && r.pay_info) body += '<div class="card" style="margin:6px 0;white-space:pre-wrap;font-weight:600;direction:ltr;text-align:start">' + h(r.pay_info) + '</div>';
        body += tkTotals(r, cur);
        if (!r.my_pledge_done) body += '<div class="form"><label>' + h(mine ? T('تعديل المبلغ', 'Change amount') : T('مبلغ التبرع', 'Amount')) + '<input id="tkp-' + r.round_id + '" type="number" step="0.01" min="1" inputmode="decimal" value="' + h(mine ? r.my_pledge : '') + '"></label><div style="align-self:end"><button class="btn pri" data-act="tk-pledge" data-id="' + r.round_id + '"' + (ST.busy ? ' disabled' : '') + '>' + h(mine ? T('تحديث المبلغ', 'Update') : T('تأكيد التبرع', 'Confirm donation')) + '</button></div></div>';
        body += '</div>';
      }
      if (hasOut) {
        body += '<div class="card" style="margin:8px 0"><b>' + h(T('نصيبك من التكافل', 'Your share')) + '</b>' +
          '<p style="line-height:1.9">' + h(T('خُصِّص لك مبلغ ', 'An amount was allocated to you: ') + tkMoney(r.out_amount, cur) + T('، جعله الله عوناً لك.', '')) + '</p>' +
          tkTotals(r, cur) +
          (r.out_confirmed ? '<p class="pill ok">' + h(T('✓ لقد استلمتَ مبلغاً وقدره ', '✓ You received ') + tkMoney(r.out_amount, cur)) + '</p>' : '<button class="btn pri" data-act="tk-confirm" data-id="' + r.round_id + '" data-confirm="1" data-confirm-text="' + h(T('اضغط مرة ثانية لتأكيد أنك استلمت المبلغ', 'Press again to confirm')) + '"' + (ST.busy ? ' disabled' : '') + '>✓ ' + h(T('أؤكد استلامي للمبلغ', 'I confirm I received it')) + '</button>') + '</div>';
      }
      if (body) out += '<div class="card"><h2>' + h(r.title) + ' <span class="sub">' + h(r.round_date) + '</span></h2>' + body + '</div>';
    });
    return out && rows.some(function (r) { return r.accepting || (r.published && r.out_amount != null); }) ? out : out + '<div class="card"><h2>🤝 ' + h(T('التكافل', 'Takaful')) + '</h2><div class="empty">' + h(T('لا توجد دورة تكافل مفتوحة لك حالياً.', 'No open Takaful round right now.')) + '</div></div>';
  }
  async function loadWeek() { ST.week.rows = (await rpc('comm_weekly_list')) || []; }
  function weekHtml() {
    var adm = CAN('weekly'), rows = ST.week.rows || [];
    var head = '<tr><th>#</th><th>' + h(T('الاسم', 'Name')) + '</th>' + DAYS.map(function (d) { return '<th>' + h(d[ar() ? 1 : 2]) + '</th>'; }).join('') + '<th>' + h(T('ملاحظات', 'Notes')) + '</th>' + (adm ? '<th></th>' : '') + '</tr>';
    var body = rows.map(function (r, i) {
      var c = r.cells || {};
      var cell = function (k, v, ph) { return adm ? '<input data-cm="wk" data-id="' + r.id + '" data-k="' + k + '" value="' + h(v || '') + '" placeholder="' + h(ph || '') + '" style="width:100%;min-width:90px">' : h(v || ''); };
      return '<tr><td>' + (i + 1) + '</td><td>' + (adm ? cell('name', r.name) : '<b>' + h(r.name) + '</b>') + '</td>' + DAYS.map(function (d) { return '<td>' + cell(d[0], c[d[0]]) + '</td>'; }).join('') + '<td>' + cell('notes', r.notes) + '</td>' +
        (adm ? '<td><button class="btn sm bad" data-act="wk-del" data-id="' + r.id + '" data-confirm="1">' + h(T('حذف', 'Delete')) + '</button></td>' : '') + '</tr>';
    }).join('');
    return '<div class="card"><h2>' + h(T('الجدول الأسبوعي للمحاضرين والموظفين', 'Weekly schedule: faculty & staff')) + '</h2>' +
      '<p class="sub">' + h(adm ? T('اكتب مكان عمل كل موظف في كل يوم (مثل: الكلية، مستشفى الشفاء، إجازة). يُحفظ التعديل تلقائياً عند الخروج من الخانة.', 'Type each person\'s workplace per day. Edits save automatically when you leave a cell.') : T('جدول أماكن العمل الأسبوعي.', 'Weekly workplace table.')) + '</p>' +
      (ST.week.note ? '<p class="pill ok">' + h(ST.week.note) + '</p>' : '') +
      '<div class="tabs" style="margin:8px 0">' + (adm ? '<button class="btn pri" data-act="wk-add">+ ' + h(T('إضافة صف', 'Add row')) + '</button><button class="btn" data-act="wk-fill">' + h(T('إضافة كل الموظفين المسجلين', 'Add all registered staff')) + '</button><button type="button" class="btn" data-act="cm-pick-wk">⬆ ' + h(T('استيراد من Excel', 'Import from Excel')) + '</button><button class="btn sm" data-act="wk-imp-hint">?</button>' : '') +
      '<button class="btn" data-act="wk-export">⬇ ' + h(T('تصدير Word', 'Export to Word')) + '</button>' + (adm && rows.length ? '<button class="btn sm bad" data-act="wk-clear" data-confirm="1" data-confirm-text="اضغط لتأكيد المسح">' + h(T('مسح الجدول', 'Clear table')) + '</button>' : '') + '</div>' +
      '<div style="overflow-x:auto"><table class="cm-wk" style="border-collapse:collapse;width:100%">' + head + (body || '<tr><td colspan="10" class="empty">' + h(T('لا بيانات. أضف صفاً أو أضف الموظفين المسجلين.', 'No rows yet.')) + '</td></tr>') + '</table></div></div>';
  }
  function weekRowValues(id) {
    var o = { cells: {}, notes: '' };
    Array.prototype.forEach.call(document.querySelectorAll('[data-cm=wk][data-id="' + id + '"]'), function (e) {
      var k = e.dataset.k; if (k === 'name') o.name = e.value; else if (k === 'notes') o.notes = e.value; else o.cells[k] = e.value;
    });
    return o;
  }
  function weekDoc() {
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var rows = ST.week.rows || [], d = new Date();
    var th = 'style="background:#12304D;color:#ffffff;border:1px solid #12304D;padding:6px 8px;text-align:center;font-size:12pt"';
    var td = function (x, b) { return '<td style="border:1px solid #8aa0b4;padding:6px 8px;text-align:center;font-size:11pt' + (b ? ';font-weight:bold' : '') + '">' + esc(x) + '</td>'; };
    return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>الجدول الأسبوعي</title>' +
      '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->' +
      '<style>@page Section1{size:841.9pt 595.3pt;mso-page-orientation:landscape;margin:40pt 40pt 40pt 40pt}div.Section1{page:Section1}body{font-family:Arial,sans-serif}table{border-collapse:collapse;width:100%}tr{page-break-inside:avoid}</style></head>' +
      '<body dir="rtl"><div class="Section1">' +
      '<p style="text-align:center;font-size:13pt;color:#0B8A97;margin:0"><b>كلية فلسطين للتمريض - غزة</b></p>' +
      '<p style="text-align:center;font-size:20pt;color:#12304D;margin:4pt 0 2pt"><b>الجدول الأسبوعي للمحاضرين والموظفين</b></p>' +
      '<p style="text-align:center;font-size:10pt;color:#6B7C8A;margin:0 0 10pt">تاريخ الإصدار: ' + esc(d.toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' })) + '</p>' +
      '<table dir="rtl" width="100%" border="1" cellspacing="0" cellpadding="4" style="width:100%;border-collapse:collapse"><thead><tr><th ' + th + ' width="4%">#</th><th ' + th + ' width="20%">الاسم</th>' + DAYS.map(function (x) { return '<th ' + th + ' width="11%">' + x[1] + '</th>'; }).join('') + '<th ' + th + ' width="12%">ملاحظات</th></tr></thead><tbody>' +
      rows.map(function (r, i) { var c = r.cells || {}; return '<tr>' + td(i + 1) + td(r.name, true) + DAYS.map(function (x) { return td(c[x[0]]); }).join('') + td(r.notes) + '</tr>'; }).join('') +
      '</tbody></table></div></body></html>';
  }
  function saveWord(name, html) {
    var blob = new Blob(['﻿', html], { type: 'application/msword;charset=utf-8' }), u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }
  function pendSelCount() { return ST.admin.pending.filter(function (p) { return ST.admin.sel[p.user_id]; }).length; }
  function selCount() { return Object.keys(ST.admin.sel).filter(function (k) { return ST.admin.sel[k]; }).length; }
  function dupSelCount() { return Object.keys(ST.admin.dupSel).filter(function (k) { return ST.admin.dupSel[k]; }).length; }
  var REASON = { name: ['الاسم متشابه', 'Same name'], number: ['الرقم الجامعي مكرر', 'Same academic number'], national_id: ['رقم الهوية مكرر', 'Same national ID'], number_vs_id: ['رقم جامعي يطابق رقم هوية طالب آخر', 'Academic number equals another student\'s national ID'] };
  function dupsHtml() {
    var A = ST.admin, d = A.dups;
    var head = '<p class="sub">' + h(T('يفحص التطبيق الطلبة المتشابهين بالاسم أو الرقم الجامعي أو رقم الهوية. يُقترح بقاء الأحدث وحذف الأقدم ممن لم يدخل أبداً. راجع القائمة قبل الحذف.', 'Finds students sharing a name, academic number or national ID. The newest is kept and older ones that never signed in are suggested for deletion. Review before deleting.')) + '</p>' +
      '<div class="tabs"><button class="btn pri" data-act="cm-dups-find"' + (ST.busy ? ' disabled' : '') + '>' + h(T('فحص التكرار', 'Scan for duplicates')) + '</button>' +
      (d && d.groups.length ? '<button class="btn bad" data-act="cm-del-dups"' + (dupSelCount() ? '' : ' disabled') + '>' + h(T('حذف المحدد', 'Delete selected')) + ' (' + dupSelCount() + ')</button>' : '') + '</div>';
    if (!d) return head;
    if (!d.groups.length) return head + '<div class="empty">' + h(T('لا يوجد تكرار', 'No duplicates found')) + '</div>';
    return head + '<p class="sub">' + h(T(d.groups.length + ' مجموعة تكرار', d.groups.length + ' duplicate group(s)')) + '</p>' + d.groups.map(function (g) {
      return '<div class="card" style="margin:8px 0"><b>' + h(REASON[g.reason] ? REASON[g.reason][ar() ? 0 : 1] : g.reason) + '</b><div class="list">' + g.rows.map(function (r) {
        return '<div class="row"><label style="padding-inline-end:8px"><input type="checkbox" data-cm="dsel" data-id="' + h(r.id) + '"' + (A.dupSel[r.id] ? ' checked' : '') + '></label><div class="main"><div class="t">' + h(r.full_name) + '</div><div class="sub">' + h(r.university_id || '') + (r.cohort_name ? ' · ' + h(r.cohort_name) : '') + ' · ' + h(T('أُنشئ ', 'created ') + fmt(r.created_at)) + ' · ' + h(r.last_sign_in ? T('آخر دخول ', 'last sign-in ') + fmt(r.last_sign_in) : T('لم يدخل أبداً', 'never signed in')) + (r.must_change ? ' · ' + h(T('كلمة افتراضية', 'default password')) : '') + '</div></div></div>';
      }).join('') + '</div></div>';
    }).join('');
  }
  async function findDups() {
    ST.busy = true; draw();
    await guard(async function () {
      var rows = await rpc('comm_find_duplicates'), by = {}, order = [];
      (rows || []).forEach(function (r) { var k = r.reason + '|' + r.grp; if (!by[k]) { by[k] = { reason: r.reason, rows: [] }; order.push(k); } if (!by[k].rows.some(function (x) { return x.id === r.id; })) by[k].rows.push(r); });
      var groups = order.map(function (k) { return by[k]; }), sel = {};
      groups.forEach(function (g) {
        var newest = g.rows.slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); })[0];
        g.rows.forEach(function (r) { if (r.id !== newest.id && !r.last_sign_in) sel[r.id] = true; });
      });
      ST.admin.dups = { groups: groups }; ST.admin.dupSel = sel; ST.admin.note = '';
    });
  }
  async function deleteIds(ids, after) {
    if (!ids.length) return;
    var withMsgs = 0, totalMsgs = 0;
    try {
      var act = await rpc('comm_student_activity', { p_ids: ids });
      (act || []).forEach(function (a) { if (Number(a.msgs) > 0) { withMsgs++; totalMsgs += Number(a.msgs); } });
    } catch (e) {}
    var warn = withMsgs ? T('\n\nتنبيه: ' + withMsgs + ' منهم لديهم رسائل سابقة (' + totalMsgs + ' رسالة) وستُحذف المحادثات كلها نهائياً حتى من جهة الطرف الآخر.', '\n\nNote: ' + withMsgs + ' of them have previous messages (' + totalMsgs + ' messages). Those conversations will be permanently deleted for the other side too.') : '';
    var big = ids.length > 20 ? T('\n\nالعدد كبير (' + ids.length + '). تأكد أنك حدّدت الصحيح فقط.', '\n\nThat is a large number (' + ids.length + '). Make sure the selection is right.') : '';
    var w = window.prompt(T('سيُحذف ' + ids.length + ' حساب نهائياً.', 'This permanently deletes ' + ids.length + ' account(s).') + warn + big + T('\n\nللتأكيد اكتب كلمة: حذف', '\n\nTo confirm type: delete'));
    if (!w || ['حذف', 'delete'].indexOf(w.trim().toLowerCase()) < 0) return;
    ST.busy = true; draw();
    await guard(async function () {
      var del = 0, skip = 0, errs = [], gone = 0;
      for (var i = 0; i < ids.length; i += 100) {
        var r = await sb().functions.invoke(((window.PLANNER_CONFIG || {}).ADMIN_FN || 'admin-accounts'), { body: { action: 'delete', ids: ids.slice(i, i + 100) } });
        if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r));
        r.data.results.forEach(function (x) { if (x.status === 'deleted') { del++; gone += Number(x.messages || 0); } else if (x.status === 'error') errs.push(x.message); else skip++; });
      }
      ST.admin.note = T('تم حذف ' + del + (gone ? ' (مع ' + gone + ' رسالة)' : '') + (skip ? ' · تخطّى ' + skip : '') + (errs.length ? ' · تعذّر ' + errs.length + ': ' + errs[0] : ''), 'Deleted ' + del + (skip ? ' · skipped ' + skip : '') + (errs.length ? ' · failed ' + errs.length + ': ' + errs[0] : ''));
      aud('حذف حسابات', null, 'العدد: ' + del); ST.admin.sel = {}; ST.admin.dupSel = {};
      await after();
    });
  }
  function sheetHtml() {
    var S = ST.admin.sheet, m = S.map;
    var opts = function (cur, optional) { return (optional ? '<option value="-1">—</option>' : '') + S.head.map(function (c, i) { return '<option value="' + i + '"' + (cur === i ? ' selected' : '') + '>' + h((c || T('عمود ', 'Column ') + (i + 1)) + (S.body[0] && S.body[0][i] ? '  ← ' + String(S.body[0][i]).slice(0, 22) : '')) + '</option>'; }).join(''); };
    var sel = function (k, label, optional) { return '<label>' + h(label) + '<select data-cm="map" data-k="' + k + '">' + opts(m[k], optional) + '</select></label>'; };
    var nine = S.body.slice(0, 50).filter(function (r) { return /^\d{9}$/.test(normNum(r[m.num])); }).length;
    var warn = nine > Math.min(S.body.length, 50) / 2 && m.nid < 0;
    return '<div class="card" style="margin:8px 0"><b>' + h(T('تحديد أعمدة الملف', 'Map the file columns')) + '</b><p class="sub">' + h(T('تأكد أن «الرقم الأكاديمي» هو عمود الرقم الجامعي وليس رقم الهوية. المثال بجانب كل عمود من أول سطر.', 'Make sure "Academic number" is the university number, not the national ID. An example from the first row is shown next to each column.')) + '</p>' +
      (warn ? '<p class="pill bad">' + h(T('الأرقام المختارة 9 خانات وتشبه أرقام هوية. اختر عمود الرقم الجامعي الصحيح.', 'The chosen numbers have 9 digits and look like national IDs. Pick the university number column.')) + '</p>' : '') +
      '<div class="form">' + sel('num', T('الرقم الأكاديمي / الوظيفي *', 'Academic / employee number *')) + sel('name', T('الاسم *', 'Name *')) + sel('nid', T('رقم الهوية (اختياري، للتحقق من التكرار)', 'National ID (optional, duplicate check)'), 1) + sel('maj', T('التخصص', 'Major'), 1) + sel('coh', T('الشعبة (للطلبة فقط)', 'Cohort (students only)'), 1) + '</div>' +
      '<div class="tabs"><button class="btn pri" data-act="cm-map-ok">' + h(T('اعتماد الأعمدة (' + S.body.length + ' سطر)', 'Use these columns (' + S.body.length + ' rows)')) + '</button><button class="btn" data-act="cm-clearrows">' + h(T('إلغاء', 'Cancel')) + '</button></div></div>';
  }
  function normNum(v) { return String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/[\u200b-\u200f\u202a-\u202e\ufeff\s\-_\/]/g, '').replace(/\.0+$/, ''); }
  var XLSX_SRC = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'];
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (window.__xlsxP) return window.__xlsxP;
    var p = XLSX_SRC.reduce(function (prev, src) {
      return prev.catch(function () { return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = src; sc.onload = function () { window.XLSX ? res() : rej(); }; sc.onerror = function () { sc.remove(); rej(); }; document.head.appendChild(sc); }); });
    }, Promise.reject()).catch(function () { window.__xlsxP = null; throw new Error(T('تعذّر تحميل مكتبة Excel من الإنترنت (جرّبنا 3 مصادر). احفظ الملف بصيغة CSV وارفعه، فهو لا يحتاج المكتبة.', 'Could not load the Excel library (3 sources tried). Save the file as CSV and upload that: it needs no library.')); });
    window.__xlsxP = p; return p;
  }
  // قارئ CSV مدمج بلا مكتبات: يدعم الفاصلة والفاصلة المنقوطة والتبويب والعلامات المقتبسة، وترميز UTF-8 أو Windows-1256
  window.parseCsvText = function (buf) {
    var txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { try { txt = new TextDecoder('windows-1256').decode(buf); } catch (e2) { txt = new TextDecoder('utf-8').decode(buf); } }
    txt = txt.replace(/^\ufeff/, '');
    var first = txt.split(/\r?\n/)[0] || '', d = [',', ';', '\t'].map(function (x) { return [x, first.split(x).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < txt.length; i++) {
      var ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  };
  window.readTableFile = async function (file) {
    var buf = await file.arrayBuffer();
    if (/\.(csv|txt|tsv)$/i.test(file.name) || /^text\//.test(file.type || '')) return window.parseCsvText(buf);
    await loadXlsx();
    var wb = window.XLSX.read(buf, { type: 'array' });
    return window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
  };
  async function readSheet(file) {
    if (!file) return;
    toast_(T('جارٍ قراءة الملف…', 'Reading the file…'));
    await guard(async function () {
      var data;
      try { data = await window.readTableFile(file); } catch (e) { toast_(e.message || String(e)); throw e; }
      data = data.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
      if (!data.length) throw new Error(T('الملف فارغ', 'Empty file'));
      var head = data[0].map(function (c) { return String(c).trim(); });
      var find = function (re, not) { for (var i = 0; i < head.length; i++) if (re.test(head[i]) && !(not && not.test(head[i]))) return i; return -1; };
      var NID = /هوي|national|identity/i;
      var iNid = find(NID), iName = find(/اسم|name/i);
      var iNum = find(/وظيف|employee|staff|جامع|اكاديم|أكاديم|academic|university|student|الطالب/i, NID);
      if (iNum < 0) iNum = find(/رقم|number|\bid\b|no\.?$/i, /هوي|national|identity|جوال|هاتف|موبايل|phone|mobile|tel/i);
      var iMaj = find(/تخصص|major/i), iCoh = find(/شعب|cohort/i);
      var hasHead = iName >= 0 && iNum >= 0 && iName !== iNum;
      var body;
      if (hasHead) body = data.slice(1);
      else { body = data; head = data[0].map(function () { return ''; }); iNum = 0; iName = Math.min(1, head.length - 1); iNid = -1; iMaj = -1; iCoh = -1; }
      ST.admin.rows = null; ST.admin.rowsInfo = '';
      ST.admin.sheet = { head: head, body: body, map: { num: iNum, name: iName, nid: iNid, maj: iMaj, coh: iCoh } };
      toast_(T('قُرئ الملف: ' + body.length + ' سطراً. راجع أعمدة الملف ثم اضغط «اعتماد الأعمدة».', 'File read: ' + body.length + ' rows. Check the columns and press Use these columns.'));
    });
  }
  function applyMap() {
    var S = ST.admin.sheet, m = S.map;
    var byName = {}; ST.cohorts.forEach(function (c) { byName[c.name.replace(/\s+/g, ' ').trim()] = c.id; });
    var unmatched = 0, rows = S.body.map(function (r) {
      var o = { number: normNum(r[m.num]), name: String(r[m.name] || '').trim() };
      if (m.nid >= 0 && normNum(r[m.nid])) o.national_id = normNum(r[m.nid]);
      if (m.maj >= 0 && String(r[m.maj]).trim()) o.major = String(r[m.maj]).trim();
      if (m.coh >= 0 && String(r[m.coh]).trim()) { var id = byName[String(r[m.coh]).replace(/\s+/g, ' ').trim()]; if (id) o.cohort_id = id; else unmatched++; }
      return o;
    }).filter(function (o) { return o.number || o.name; });
    ST.admin.rows = rows; ST.admin.sheet = null;
    ST.admin.rowsInfo = T('تمت قراءة ' + rows.length + ' سطراً من الملف' + (unmatched ? ' (شعب غير مطابقة: ' + unmatched + ')' : '') + '. راجع النوع والشعبة ثم اضغط إنشاء.', rows.length + ' rows read' + (unmatched ? ' (unmatched cohorts: ' + unmatched + ')' : '') + '. Check type/cohort, then create.');
  }
  async function approve(ids) {
    var list = ST.admin.reqs.filter(function (r) { return ids.indexOf(r.id) > -1; });
    if (!list.length) return;
    var coh = ($c('#rq-coh') || {}).value;
    ST.busy = true; draw();
    await guard(async function () {
      var heldNames = [];
      for (var i = 0; i < list.length; i += 100) {
        var part = list.slice(i, i + 100);
        var r = await sb().functions.invoke(((window.PLANNER_CONFIG || {}).ADMIN_FN || 'admin-accounts'), { body: { action: 'create', rows: part.map(function (q) { return { number: q.number, name: q.full_name, role: q.kind === 'staff' ? 'staff' : 'student', major: q.major, cohort_id: q.kind === 'staff' ? null : (coh ? Number(coh) : null) }; }) } });
        if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r));
        for (var j = 0; j < r.data.results.length; j++) {
          var x = r.data.results[j];
          if (x.status === 'created' || x.status === 'exists') await rpc('comm_decide_request', { p_id: part[j].id, p_status: 'approved' }); else if (x.status === 'dup_name') heldNames.push(part[j].full_name);
        }
      }
      ST.admin.reqs = await rpc('comm_list_requests'); ST.admin.pending = await rpc('comm_pending_passwords');
      toast_(heldNames.length ? T('لم يُنشأ (اسم موجود مسبقاً): ' + heldNames.slice(0, 3).join('، ') + '. راجعهم.', 'Not created (name exists): ' + heldNames.slice(0, 3).join(', ')) : T('تمت الموافقة', 'Approved'));
    });
  }

  async function createAccounts() {
    var same = !!($c('#ac-same') || {}).checked;
    var txt = ($c('#ac-list').value || ''), role_ = $c('#ac-role').value, major = $c('#ac-major').value.trim(), coh = $c('#ac-coh').value, cat = $c('#ac-cat').value;
    var rows = ST.admin.rows ? ST.admin.rows.map(function (r) { return Object.assign({}, r, { role: role_, major: r.major || major || null, cohort_id: r.cohort_id || (coh ? Number(coh) : null), category: cat || null }); }) : txt.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var m = /^([A-Za-z0-9]+)\s*[,\t;،]\s*(.+)$/.exec(l) || /^([A-Za-z0-9]+)\s+(.+)$/.exec(l);
      return m ? { number: normNum(m[1]), name: m[2].trim(), role: role_, major: major || null, cohort_id: coh ? Number(coh) : null, category: cat || null } : { number: '', name: l };
    });
    if (!rows.length) { window.alert(T('لا توجد أسطر للإنشاء. ألصق القائمة أو ارفع ملفاً واضغط «اعتماد الأعمدة» أولاً.', 'No rows to create. Paste a list or upload a file and press "Use these columns" first.')); return; }
    var rl = ({ student: T('طلبة', 'students'), staff: T('موظفين', 'staff'), professor: T('أعضاء هيئة تدريس', 'faculty') })[role_];
    if (role_ === 'student' && !coh && rows.some(function (r) { return !r.cohort_id; }) && !window.confirm(T('لم تختر شعبة للطلبة. بدون شعبة لن يرى الطالب الاختبارات ولا إعلانات الشعبة، وستحتاج إلى نقلهم لاحقاً من «الطلبة والشعب».\n\nهل تريد المتابعة دون شعبة؟', 'No cohort selected. Students without a cohort will not see exams or cohort announcements and must be moved later.\n\nContinue without a cohort?'))) return;
    if (!window.confirm(T('سيتم إنشاء ' + rows.length + ' حساب بنوع: ' + rl + '. متابعة؟', 'Create ' + rows.length + ' accounts as: ' + rl + '. Continue?'))) return;
    ST.busy = true; ST.admin.res = ''; draw();
    await guard(async function () {
      var tot = { created: 0, exists: 0, invalid: 0, error: 0, dup_name: 0 }, errs = [], dups = [], bad = [], ex = [];
      for (var i = 0; i < rows.length; i += 100) {
        var r = await sb().functions.invoke(((window.PLANNER_CONFIG||{}).ADMIN_FN||'admin-accounts'), { body: { action: 'create', allow_same_name: same, rows: rows.slice(i, i + 100) } });
        if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || await ferr(r));
        r.data.results.forEach(function (x) { tot[x.status] = (tot[x.status] || 0) + 1; if (x.status === 'error') errs.push(x.number + ': ' + x.message); if (x.status === 'dup_name') dups.push(x.name); if (x.status === 'invalid') bad.push(x.number || '(فارغ)'); if (x.status === 'exists') ex.push(x.number); });
      }
      /* طلبة جامعة أخرى: الأرقام الموجودة لطالب آخر تُنشأ ببادئة، أما من أُنشئ سابقاً بنفس الاسم فيُتخطى */
      var pfxRes = '';
      ST.admin.pfxList = [];
      if (($c('#ac-pfx') || {}).checked && ex.length && role_ === 'student') {
        var pv = String(($c('#ac-pfxv') || {}).value || 'EX').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'EX', byNum = {}, nm = function (x) { return String(x || '').replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase(); };
        rows.forEach(function (r) { byNum[r.number] = r; });
        var same_ = function (a, b) { var x = nm(a).split(' ').filter(Boolean), y = nm(b).split(' ').filter(Boolean); if (!x.length || !y.length) return false; var s = x.filter(function (w) { return y.indexOf(w) > -1; }).length; return s / Math.min(x.length, y.length) >= 0.75; };
        var retry = [], skipped = 0, noacc = 0;
        for (var k = 0; k < ex.length; k++) {
          var row = byNum[ex[k]]; if (!row) continue;
          var found = []; try { found = (await rpc('comm_list_students', { p_cohort: null, p_search: row.number, p_unassigned: false })) || []; } catch (e0) { found = null; }
          if (found === null) { noacc++; continue; }
          var mine = found.filter(function (f) { return String(f.university_id) === String(row.number); })[0];
          if (!mine) { skipped++; continue; }                 // غير ظاهر لك (حساب خارجي معزول) أو ليس طالباً: لا نكرّره
          if (same_(mine.full_name, row.name)) { skipped++; continue; }   // أُنشئ سابقاً لنفس الشخص
          retry.push(Object.assign({}, row, { number: pv + row.number, _orig: row.number }));
        }
        var made = 0, pErr = [];
        for (var q2 = 0; q2 < retry.length; q2 += 100) {
          var rr = await sb().functions.invoke(((window.PLANNER_CONFIG||{}).ADMIN_FN||'admin-accounts'), { body: { action: 'create', allow_same_name: true, rows: retry.slice(q2, q2 + 100).map(function (x) { var y = Object.assign({}, x); delete y._orig; return y; }) } });
          if (rr.error || (rr.data && rr.data.error)) throw new Error((rr.data && rr.data.error) || await ferr(rr));
          (rr.data.results || []).forEach(function (x) { if (x.status === 'created') { made++; var src = retry.filter(function (z) { return z.number === x.number; })[0] || {}; ST.admin.pfxList.push({ login: x.number, name: src.name || x.name || '', orig: src._orig || '' }); } else pErr.push(x.number + ': ' + x.status + (x.message ? ' ' + x.message : '')); });
        }
        tot.exists = Math.max(0, tot.exists - made); tot.created += made;
        pfxRes = ' — ' + T('البادئة ' + pv + ': أُنشئ ' + made + ' حساباً برقم جديد، وتُخطّي ' + skipped + ' (أُنشئوا سابقاً بنفس الاسم أو غير ظاهرين لك)' + (noacc ? '، وتعذّر فحص ' + noacc + ' لعدم الصلاحية' : '') + (pErr.length ? '، وفشل ' + pErr.length + ': ' + pErr.slice(0, 3).join(' | ') : ''), 'Prefix ' + pv + ': created ' + made + ', skipped ' + skipped);
      }
      ST.admin.res = T('أُنشئ ' + tot.created + ' · موجود مسبقاً ' + tot.exists + ' · اسم متشابه تُخطّي ' + tot.dup_name + ' · غير صالح ' + tot.invalid + ' · أخطاء ' + tot.error, 'Created ' + tot.created + ' · existing ' + tot.exists + ' · invalid ' + tot.invalid + ' · similar-name skipped ' + tot.dup_name + ' · errors ' + tot.error) + (dups.length ? ' — ' + T('أسماء مُتخطّاة: ', 'Skipped names: ') + dups.slice(0, 5).join('، ') : '') + (errs.length ? ' — ' + errs.slice(0, 3).join(' | ') : '');
      if (bad.length) ST.admin.res += ' — ' + T('أرقام غير صالحة (أمثلة): ', 'Invalid numbers (examples): ') + bad.slice(0, 5).join('، ') + T(' (المسموح 3–20 حرفاً أو رقماً إنجليزياً بلا رموز)', ' (3–20 letters/digits only)');
      ST.admin.res += pfxRes;
      if (ex.length && !pfxRes) ST.admin.res += ' — ' + T('موجودة مسبقاً (أمثلة): ', 'Already exist (examples): ') + ex.slice(0, 5).join('، ');
      try { window.alert(ST.admin.res); } catch (e) {}
      ST.admin.pending = await rpc('comm_pending_passwords'); ST.cohorts = await rpc('comm_list_cohorts'); ST.admin.rows = null; ST.admin.rowsInfo = ''; ST.admin.clist = '';
    });
  }
})();
