/* takaful.js: «التكافل» داخل المشاريع (للمدير الرئيسي وحده): تدوين مساهمات موظفي المشاريع وتوزيعها على الزملاء بلا مشروع. */
(function () {
  'use strict';
  var PA = function () { return window.PLANNER_AUTH || null; };
  function sb() { return PA() && PA().sb(); }
  function ar() { return PA() ? PA().lang() === 'ar' : true; }
  function T(a, e) { return ar() ? a : e; }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isMain() { return !!(window.CAN && window.CAN('tk')); }
  function hasProj() { return !!(window.CAN && window.CAN('proj')); }
  function $q(s) { return document.querySelector(s); }
  function val(id) { var e = $q('#' + id); return e ? e.value : ''; }
  function num(n) { return Number(n) || 0; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var CUR = { ILS: '₪', USD: '$', JOD: 'د.أ', EUR: '€' };
  function money(n, c) { return (Math.round(num(n) * 100) / 100).toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ' + (CUR[c] || CUR.ILS); }
  var K = { led: false, ledKind: 'in', ledAll: false, ledCur: '', tab: 'sum', setOpen: false, pend: [], pay: '', on: false, rounds: [], items: [], emps: [], sel: null, form: false, loaded: false, busy: false, err: '', ok: '' };

  /* «التكافل» صفحة مستقلة (زرّها الخاص في القائمة) وليست جزءاً من المشاريع الخارجية */
  window.tkView = function () { return '<div id="tk-root"></div>'; };
  window.tkMount = function () { draw(); if (!K.loaded && !K.busy) load(); };
  function draw() { var r = $q('#tk-root'); if (!r) return; r.innerHTML = isMain() ? window.takafulHtml() : '<div class="card"><div class="empty">' + h(T('هذه الصفحة للمدير الرئيسي فقط', 'Main admin only')) + '</div></div>'; }
  function redraw() { draw(); }
  async function load() {
    if (!isMain() || !sb()) return;
    K.busy = true; K.err = ''; redraw();
    try {
      var r = await sb().from('tk_rounds').select('*').order('round_date', { ascending: false }).order('id', { ascending: false }).limit(500); if (r.error) throw r.error;
      var i = await sb().from('tk_items').select('*').order('id', { ascending: true }).limit(20000); if (i.error) throw i.error;
      K.rounds = (r.data || []).slice().sort(function (a, b) { return cmpR(b, a); }); K.items = i.data || [];
      try { var pe = await sb().from('tk_pending').select('*').order('id', { ascending: false }).limit(1000); K.pend = pe.error ? [] : (pe.data || []); } catch (e4) { K.pend = []; }
      try { var st = await sb().from('tk_settings').select('*').limit(1); if (!st.error && st.data && st.data[0]) K.pay = st.data[0].pay_info || ''; } catch (e3) {}
      var e = await sb().from('external_projects').select('id,full_name,employee_number,has_project').order('full_name', { ascending: true }).limit(2000);
      K.emps = e.error ? [] : (e.data || []);
      K.loaded = true;
    } catch (e2) { K.err = (e2 && e2.message) || String(e2); if (/tk_|schema cache|does not exist|relation/i.test(K.err)) K.err += ' — ' + T('شغّل takaful.sql في Supabase أولاً.', 'Run takaful.sql in Supabase first.'); }
    K.busy = false; redraw();
  }
  async function guard(fn) { try { K.err = ''; K.ok = ''; await fn(); } catch (e) { K.err = (e && e.message) || String(e); } K.busy = false; redraw(); }

  /* الدورة السابقة = أقرب دورة أقدم بنفس العملة (حسب التاريخ ثم الرقم). الرصيد السابق يُرحَّل منها تلقائياً. */
  /* ترتيب الدورات حسب «شهرها» (من العنوان أولاً) لا حسب يوم إنشائها: قد تُنشأ دورة أكتوبر في ديسمبر فيكون تاريخها بعد نوفمبر */
  function rkey(r) {
    var dt = r.round_date ? new Date(r.round_date) : null, dy = dt ? dt.getFullYear() : 0, dm = dt ? dt.getMonth() + 1 : 0, m = monthOf(r) || dm;
    var ty = String(r.title || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).match(/(?:^|[^\d])(20\d\d)(?!\d)/), y = ty ? +ty[1] : dy;
    if (!ty && dm) { if (m - dm > 6) y -= 1; else if (dm - m > 6) y += 1; }
    return y * 100 + m;
  }
  function cmpR(a, b) { var ka = rkey(a), kb = rkey(b); if (ka !== kb) return ka - kb; if (String(a.round_date) !== String(b.round_date)) return String(a.round_date) < String(b.round_date) ? -1 : 1; return a.id - b.id; }   /* الأقدم أولاً */
  function before(x, r) { return cmpR(x, r) < 0; }
  function prevRound(r) {
    return K.rounds.filter(function (x) { return x.id !== r.id && x.currency === r.currency && before(x, r); })
      .sort(function (a, b) { return cmpR(b, a); })[0] || null;
  }
  /* رقم الشهر: من عنوان الدورة أولاً (أكتوبر/تشرين الأول/شهر 10…)، وإلا من تاريخها. تاريخ الدورة الافتراضي هو يوم إنشائها فقد يختلف عن شهرها الفعلي */
  var MONTHS = [['تشرين الأول', 10], ['تشرين الثاني', 11], ['كانون الأول', 12], ['كانون الثاني', 1], ['أكتوبر', 10], ['اكتوبر', 10], ['نوفمبر', 11], ['ديسمبر', 12], ['يناير', 1], ['فبراير', 2], ['مارس', 3], ['أبريل', 4], ['ابريل', 4], ['مايو', 5], ['يونيو', 6], ['يوليو', 7], ['أغسطس', 8], ['اغسطس', 8], ['سبتمبر', 9], ['شباط', 2], ['آذار', 3], ['نيسان', 4], ['أيار', 5], ['حزيران', 6], ['تموز', 7], ['أيلول', 9], ['october', 10], ['november', 11], ['december', 12], ['january', 1], ['february', 2], ['march', 3], ['april', 4], ['may', 5], ['june', 6], ['july', 7], ['august', 8], ['september', 9]];
  function monthOf(f) {
    if (!f) return 0;
    var t = String(f.title || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }), tl = t.toLowerCase();
    for (var i = 0; i < MONTHS.length; i++) if (tl.indexOf(MONTHS[i][0]) >= 0) return MONTHS[i][1];
    var m = t.match(/(?:شهر|month)\s*[:\-]?\s*(\d{1,2})(?!\d)/i) || t.match(/(?:^|[^\d])(1[0-2]|[1-9])\s*[\/\-.]\s*\d{2,4}/);
    if (m && +m[1] >= 1 && +m[1] <= 12) return +m[1];
    return f.round_date ? new Date(f.round_date).getMonth() + 1 : 0;
  }
  function rnd(v) { return Math.round(num(v) * 100) / 100; }
  function monthLab(f) { var m = monthOf(f); return (m ? T('شهر ', 'Month ') + m + ' — ' : '') + (f.title || ''); }
  /* تفصيل الرصيد السابق شهراً بشهر (من أقدم دورة مُرحَّلة حتى الدورة السابقة مباشرة) مع الرصيد التراكمي */
  function chainOf(r) { var ch = [], seen = {}, cur = r, f; while ((f = prevRound(cur)) && !seen[f.id]) { seen[f.id] = 1; ch.push(f); cur = f; } return ch.reverse(); }   /* الأقدم أولاً */
  /* الرصيد السابق تلقائي دائماً = رصيد الدورة السابقة (مع كل ما قبلها). أقدم دورة تُؤخذ مما أُدخل يدوياً فيها إن وُجد. */
  function effCarry(r) { var ch = chainOf(r), run = ch.length ? rnd(ch[0].carry) : rnd(r.carry); ch.forEach(function (x) { var sx = sumsRaw(x); run = rnd(run + sx.inD - sx.outD); }); return run; }
  function carryParts(r) {
    var chain = chainOf(r), parts = [], run = 0;
    if (chain.length && num(chain[0].carry)) { run = rnd(chain[0].carry); parts.push({ label: T('رصيد افتتاحي قبل ', 'Opening balance before ') + monthLab(chain[0]), amt: run, cum: run }); }
    chain.forEach(function (x) { var sx = sumsRaw(x), net = rnd(sx.inD - sx.outD); run = rnd(run + net); parts.push({ label: monthLab(x), amt: net, cum: run }); });
    if (!chain.length && num(r.carry)) parts.push({ label: T('رصيد افتتاحي مُدخَل يدوياً', 'Opening balance (manual)'), amt: rnd(r.carry), cum: rnd(r.carry) });
    return { parts: parts, total: run || (!chain.length ? rnd(r.carry) : 0), months: chain.map(function (x) { return monthOf(x); }).filter(Boolean) };
  }
  function carryLabel(r) {
    var cp = carryParts(r);
    if (!cp.parts.length) return T('الرصيد السابق: 0', 'Previous balance: 0');
    return T('الرصيد السابق', 'Previous balance') + (cp.months.length ? ' (' + T('الشهور: ', 'months: ') + cp.months.join('، ') + ')' : '');
  }
  function cpRow(label, sub, val, bold, bg, cur) {
    return '<div class="row"' + (bg ? ' style="background:' + bg + '"' : '') + '><div class="main"><div class="t"' + (bold ? '' : ' style="font-weight:500"') + '>' + h(label) + '</div>' + (sub ? '<div class="sub">' + h(sub) + '</div>' : '') + '</div>' +
      '<div class="act"><input type="text" disabled style="width:110px' + (bold ? ';font-weight:700' : '') + '" value="' + h(money(val, cur)) + '"> <span class="ck" style="visibility:hidden"><input type="checkbox" disabled> ' + h(T('استُلم', 'Received')) + '</span> <button class="btn sm bad" style="visibility:hidden" tabindex="-1" disabled>' + h(T('حذف', 'Delete')) + '</button></div></div>';
  }
  function carryRow(r) {
    var cp = carryParts(r), c = r.currency, bg = 'rgba(11,138,151,.08)';
    var head = cpRow(carryLabel(r), cp.total ? '' : (cp.parts.length ? T('مجموع الشهور السابقة = 0', 'Previous months net to 0') : T('لا رصيد مُرحَّل من شهور سابقة', 'Nothing carried from earlier months')), cp.total, true, bg, c);
    return head + cp.parts.map(function (x) { return cpRow('   ↳ ' + x.label, T('الرصيد التراكمي: ', 'Running balance: ') + money(x.cum, c), x.amt, false, bg, c); }).join('');
  }
  function totalRow(r) {
    var s = sums(r), c = s.carry;
    return '<div class="row" style="border-top:2px solid var(--accent,#0b8a97)"><div class="main"><div class="t">' + h(T('المجموع: المساهمات المستلَمة + الرصيد السابق', 'Total: received + previous balance')) + '</div>' + (s.inT > s.inD + 0.0001 ? '<div class="sub">' + h(T('مع احتساب التعهّدات غير المستلَمة: ', 'Including pending pledges: ') + money(s.inT + c, r.currency)) + '</div>' : '') + '</div><div class="act"><input type="text" disabled style="width:110px;font-weight:700" value="' + h(money(s.inD + c, r.currency)) + '"> <span class="ck" style="visibility:hidden"><input type="checkbox" disabled> ' + h(T('استُلم', 'Received')) + '</span> <button class="btn sm bad" style="visibility:hidden" tabindex="-1" disabled>' + h(T('حذف', 'Delete')) + '</button></div></div>';
  }
  /* ── التقرير الشامل: مدخلات ومخرجات ورصيد نهائي (عرض + Excel + Word) ── */
  function repData(r) {
    var its = K.items.filter(function (x) { return x.round_id === r.id; }), s = sums(r), c = r.currency;
    var kindOf = function (x) { return x.ext ? (x.ext === 'course' ? T('مساهمة خارجية: رسوم دورة', 'External: course fee') : T('مساهمة خارجية: تبرع', 'External: donation')) : T('مساهم', 'Contributor'); };
    return {
      r: r, s: s, c: c,
      ins: its.filter(function (x) { return x.kind === 'in'; }).map(function (x) { return { kind: kindOf(x), name: x.person, amt: num(x.amount), done: !!x.done, at: x.done_at || '' }; }),
      outs: its.filter(function (x) { return x.kind === 'out'; }).map(function (x) { return { name: x.person, amt: num(x.amount), done: !!x.done, at: x.done_at || '' }; }),
      carryLabel: carryLabel(r), carryParts: carryParts(r).parts, totalIn: s.inD + s.carry
    };
  }
  function repHtml(r, word) {
    var d = repData(r), c = d.c, m = function (v) { return h(money(v, c)); };
    var th = function (a) { return '<tr>' + a.map(function (x) { return '<th style="background:#0b8a97;color:#fff;padding:6px 8px;border:1px solid #999;text-align:right">' + h(x) + '</th>'; }).join('') + '</tr>'; };
    var td = function (a, st) { return '<tr' + (st ? ' style="' + st + '"' : '') + '>' + a.map(function (x) { return '<td style="padding:5px 8px;border:1px solid #bbb;text-align:right">' + x + '</td>'; }).join('') + '</tr>'; };
    var tbl = function (body) { return '<table style="width:100%;border-collapse:collapse;margin:6px 0;font-size:' + (word ? '11' : '13') + 'pt">' + body + '</table>'; };
    var inRows = td([h(T('رصيد سابق', 'Previous')), h(d.carryLabel), m(d.s.carry), h(T('مرحَّل', 'Carried')), ''], 'background:#e8f5f6;font-weight:bold') +
      d.carryParts.map(function (x) { return td(['', h('↳ ' + x.label + ' (' + T('تراكمي: ', 'running: ') + money(x.cum, c) + ')'), m(x.amt), '', ''], 'background:#f3fafb'); }).join('') +
      d.ins.map(function (x) { return td([h(x.kind), h(x.name), m(x.amt), h(x.done ? T('مستلَم', 'Received') : T('لم يُستلم', 'Pending')), h(x.at)]); }).join('');
    var outRows = d.outs.map(function (x) { return td([h(x.name), m(x.amt), h(x.done ? T('مصروف', 'Paid') : T('لم يُصرف', 'Pending')), h(x.at)]); }).join('');
    var sm = [[T('تعهّدات المساهمين', 'Pledged'), d.s.inT], [T('المستلَم فعلاً', 'Received'), d.s.inD]];
    sm.push([T('الرصيد السابق', 'Previous balance'), d.s.carry], [T('مجموع المدخلات (المستلَم + الرصيد السابق)', 'Total inputs (received + previous)'), d.totalIn]);
    sm.push([T('المخصّص للمستفيدين', 'Allocated'), d.s.outT], [T('المصروف فعلاً', 'Paid out'), d.s.outD], [T('الرصيد النهائي', 'FINAL BALANCE'), d.s.bal]);
    return '<div dir="rtl" style="font-family:Arial,Tahoma,sans-serif;direction:rtl">' +
      '<h2 style="text-align:center;margin:4px 0">' + h(T('تقرير التكافل', 'Takaful report')) + ' — ' + h(r.title) + '</h2><p style="text-align:center;margin:2px 0">' + h(T('التاريخ: ', 'Date: ')) + h(r.round_date) + ' · ' + h(T('العملة: ', 'Currency: ')) + h(c) + '</p>' +
      '<h3>' + h(T('أولاً: المدخلات (المساهمون)', '1. Inputs (contributors)')) + '</h3>' + tbl(th([T('النوع', 'Type'), T('الاسم', 'Name'), T('المبلغ', 'Amount'), T('الحالة', 'Status'), T('تاريخ الاستلام', 'Date')]) + (inRows || td(['—', '', '', '', '']))) +
      '<h3>' + h(T('ثانياً: المخرجات (المستفيدون)', '2. Outputs (beneficiaries)')) + '</h3>' + tbl(th([T('الاسم', 'Name'), T('المبلغ', 'Amount'), T('الحالة', 'Status'), T('تاريخ الصرف', 'Date')]) + (outRows || td(['—', '', '', '']))) +
      '<h3>' + h(T('ثالثاً: الملخص والرصيد النهائي', '3. Summary and final balance')) + '</h3>' + tbl(sm.map(function (x, i) { var last = i === sm.length - 1; return td([h(x[0]), m(x[1])], last ? 'font-weight:bold;background:#e8f5f6' : ''); }).join('')) + '</div>';
  }
  function dlBlob(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  function repName(r, ext) { return 'takaful-report-' + String(r.round_date || '') + '-' + String(r.title || '').slice(0, 30).replace(/[\\/:*?"<>|\s]+/g, '-') + '.' + ext; }
  function sumsRaw(r) { var t = sums0(r); return t; }
  function sums(r) { var s = sums0(r); s.carry = effCarry(r); s.bal = s.carry + s.inD - s.outD; return s; }
  function sums0(r) {
    var it = K.items.filter(function (x) { return x.round_id === r.id; }), s = { inT: 0, inD: 0, outT: 0, outD: 0, nIn: 0, nOut: 0, extT: 0, extD: 0 };
    it.forEach(function (x) { if (x.kind === 'in') { s.nIn++; s.inT += num(x.amount); if (x.done) s.inD += num(x.amount); if (x.ext) { s.extT += num(x.amount); if (x.done) s.extD += num(x.amount); } } else { s.nOut++; s.outT += num(x.amount); if (x.done) s.outD += num(x.amount); } });
    s.carry = 0; s.bal = s.inD - s.outD; return s;
  }
  function box(label, value, cls) { return '<div class="card" style="flex:1;min-width:140px;padding:10px 12px"><div class="sub">' + h(label) + '</div><div style="font-size:18px;font-weight:700" class="' + (cls || '') + '">' + h(value) + '</div></div>'; }
  function summary(r) {
    var s = sums(r), c = r.currency;
    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' + box(T('تعهّدات المساهمين', 'Pledged'), money(s.inT, c)) + box(T('المستلَم فعلاً', 'Received'), money(s.inD, c)) + (s.extT ? box(T('منها مساهمات خارجية', 'of which external'), money(s.extT, c)) : '') + box(T('المخصّص للمستفيدين', 'Allocated'), money(s.outT, c)) + box(T('المصروف فعلاً', 'Paid out'), money(s.outD, c)) +
      box(T('رصيد سابق', 'Previous balance') + (function () { var ms = carryParts(r).months; return ms.length ? ' (' + T('الشهور ', 'months ') + ms.join('، ') + ')' : ''; })(), money(s.carry, c)) + box(T('الرصيد بيدك', 'Balance on hand'), money(s.bal, c), s.bal < 0 ? 'ex-late' : '') + '</div>' +
      (s.outT > s.inT + 0.0001 ? '<p class="pill warn">' + h(T('تنبيه: المخصّص للمستفيدين أكبر من تعهّدات المساهمين.', 'Allocated exceeds pledged.')) + '</p>' : '');
  }
  function itemRow(x, c) {
    var inn = x.kind === 'in';
    return '<div class="row"><div class="main"><div class="t">' + h(x.person) + (x.done ? ' <span class="pill ok">' + h(inn ? T('مستلَم', 'Received') : T('مصروف', 'Paid')) + '</span>' : ' <span class="pill">' + h(inn ? T('لم يُستلم', 'Pending') : T('لم يُصرف', 'Pending')) + '</span>') + (x.ext ? ' <span class="pill">' + h(x.ext === 'course' ? T('رسوم دورة تدريبية', 'Course fees') : T('تبرع خارجي', 'External donation')) + '</span>' : '') + (x.src === 'self' ? ' <span class="pill">' + h(T('تعهّد من الموظف نفسه', 'Pledged by the employee')) + '</span>' : '') + (!inn && x.recv_confirmed ? ' <span class="pill ok">' + h(T('أكّد الاستلام', 'Confirmed receipt')) + '</span>' : '') + '</div></div>' +
      '<div class="act"><input type="number" step="0.01" min="0" inputmode="decimal" style="width:110px" data-tkx="amt" data-id="' + x.id + '" value="' + h(x.amount) + '" title="' + h(T('المبلغ', 'Amount')) + '"> <label class="ck"><input type="checkbox" data-tkx="done" data-id="' + x.id + '"' + (x.done ? ' checked' : '') + '> ' + h(inn ? T('استُلم', 'Received') : T('صُرف', 'Paid')) + '</label> ' +
      '<button class="btn sm bad" data-act="tk-del" data-id="' + x.id + '" data-confirm="1">' + h(T('حذف', 'Delete')) + '</button></div></div>';
  }

  function pubUrl() { try { return new URL('give.html', location.href).href; } catch (e) { return 'give.html'; } }
  function pubBox(r) {
    return '<div class="card" style="margin:8px 0"><div class="tabs"><button class="btn sm' + (r.ext_open ? ' pri' : '') + '" data-act="tk-ext" data-id="' + r.id + '">' + h(r.ext_open ? '🌐 ' + T('صفحة فاعل الخير مفتوحة (اضغط للإغلاق)', 'Public page open (click to close)') : '🔒 ' + T('فتح صفحة فاعل الخير العامة', 'Open public donor page')) + '</button></div>' +
      (r.ext_open ? '<div class="sub" style="margin-top:6px">' + h(T('أرسل هذا الرابط لفاعل الخير (لا يحتاج حساباً):', 'Send this link to donors (no account needed):')) + '</div><div class="tabs"><input readonly dir="ltr" id="tk-url" value="' + h(pubUrl()) + '" style="flex:1;min-width:200px"><button class="btn sm" data-act="tk-copy">' + h(T('نسخ', 'Copy')) + '</button></div>' : '<p class="sub">' + h(T('عند الفتح يدخل فاعل الخير الرابط، يرى بيانات التحويل ويكتب مبلغه، فيظهر لديك «بانتظار الاعتماد» ولا يُحسب في الإجمالي إلا بعد اعتمادك.', 'When open, donors can submit a pledge that waits for your approval.')) + '</p>') + '</div>';
  }
  function pendBox(r) {
    var ps = K.pend.filter(function (x) { return x.round_id === r.id; }), wait = ps.filter(function (x) { return x.status === 'pending'; }), done = ps.filter(function (x) { return x.status !== 'pending'; });
    var row = function (x) {
      var w = x.status === 'pending';
      return '<div class="row"><div class="main"><div class="t">#' + x.id + ' · ' + h(x.donor || T('فاعل خير (بدون اسم)', 'Anonymous donor')) + ' <span class="pill">' + h(x.kind === 'course' ? T('رسوم دورة', 'Course') : T('تبرع', 'Donation')) + '</span>' + (x.status === 'approved' ? ' <span class="pill ok">' + h(T('معتمد', 'Approved')) + '</span>' : x.status === 'rejected' ? ' <span class="pill">' + h(T('مرفوض', 'Rejected')) + '</span>' : '') + '</div>' +
        '<div class="sub">' + h(new Date(x.created_at).toLocaleString(ar() ? 'ar' : 'en')) + (x.note ? ' · ' + h(x.note) : '') + '</div></div>' +
        (w ? '<div class="tabs"><input id="tk-pa-' + x.id + '" type="number" step="0.01" min="0" inputmode="decimal" value="' + h(x.amount) + '" style="width:110px"><button class="btn sm pri" data-act="tk-pok" data-id="' + x.id + '">✔ ' + h(T('اعتماد (وصل المبلغ)', 'Approve (received)')) + '</button><button class="btn sm bad" data-act="tk-prej" data-id="' + x.id + '" data-confirm="1">' + h(T('رفض', 'Reject')) + '</button></div>'
          : '<div class="tabs"><b>' + h(money(x.amount, r.currency)) + '</b><button class="btn sm bad" data-act="tk-pdel" data-id="' + x.id + '" data-confirm="1">' + h(T('حذف', 'Delete')) + '</button></div>') + '</div>';
    };
    if (!ps.length) return '';
    return '<h3>' + h(T('تعهّدات فاعلي الخير', 'Donor pledges')) + ' <span class="pill' + (wait.length ? ' warn' : '') + '">' + h(T('بانتظار الاعتماد ', 'Pending ') + wait.length) + '</span></h3><p class="sub">' + h(T('لا يدخل المبلغ في الإجمالي إلا بعد الضغط على «اعتماد»، فاعتمده بعد التأكد من وصول التحويل (يمكنك تعديل المبلغ قبل الاعتماد).', 'Counted only after you approve.')) + '</p><div class="list">' + wait.map(row).join('') + done.slice(0, 20).map(row).join('') + '</div>';
  }
  function addBox(r, kind) {
    var used = {}; K.items.forEach(function (x) { if (x.round_id === r.id && x.kind === kind) used[(x.emp || '') + '|' + x.person] = 1; });
    var free = function (e) { return !used[(e.employee_number || '') + '|' + e.full_name]; }, wp = K.emps.filter(function (e) { return !!e.has_project && free(e); }), np = K.emps.filter(function (e) { return !e.has_project && free(e); });
    var optH = function (l) { return l.map(function (e) { return '<option value="' + e.id + '">' + h(e.full_name) + '</option>'; }).join(''); };
    return '<div class="form" style="margin-top:8px"><label>' + h(kind === 'in' ? T('موظف (على مشروع أو بلا مشروع)', 'Employee (with or without a project)') : T('زميل بلا مشروع', 'Colleague without a project')) + '<select id="tk-p-' + kind + '"><option value="">—</option>' + (kind === 'in' ? '<optgroup label="' + h(T('على مشروع', 'With a project')) + '">' + optH(wp) + '</optgroup><optgroup label="' + h(T('بلا مشروع', 'Without a project')) + '">' + optH(np) + '</optgroup>' : optH(np)) + '</select></label>' +
      '<label>' + h(T('أو اسم آخر', 'Or other name')) + '<input id="tk-n-' + kind + '"></label>' +
      '<label>' + h(T('المبلغ', 'Amount')) + '<input id="tk-a-' + kind + '" type="number" step="0.01" min="0" inputmode="decimal"></label>' +
      '<div style="align-self:end"><button class="btn pri" data-act="tk-add" data-r="' + r.id + '" data-k="' + kind + '">+ ' + h(T('إضافة', 'Add')) + '</button> <button class="btn sm" data-act="tk-addall" data-r="' + r.id + '" data-k="' + kind + '">' + h(kind === 'in' ? T('إضافة كل أصحاب المشاريع', 'Add all with projects') : T('إضافة كل من بلا مشروع', 'Add all without projects')) + '</button></div></div>';
  }
  /* ───── واجهة التكافل: ملخص عام + جدول الأشهر (الرصيد ينتقل من شهر لآخر) + تبويبات للدورة المختارة ───── */
  function byId(id) { return K.rounds.filter(function (x) { return x.id === id; })[0] || null; }
  function pendN(r) { return K.pend.filter(function (x) { return x.round_id === r.id && x.status === 'pending'; }).length; }
  function negCls(v) { return v < 0 ? 'ex-late' : ''; }
  function overview() {
    var curs = []; K.rounds.forEach(function (r) { if (curs.indexOf(r.currency) < 0) curs.push(r.currency); });
    return curs.map(function (c) {
      var rs = K.rounds.filter(function (r) { return r.currency === c; }), last = rs[0], tin = 0, tout = 0;
      rs.forEach(function (r) { var x = sums0(r); tin += x.inD; tout += x.outD; });
      var cur = sums(last);
      return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' +
        '<div class="card" style="flex:2;min-width:200px;padding:12px 14px;border:2px solid var(--accent,#0b8a97)"><div class="sub">' + h(T('الرصيد الحالي بيدك', 'Balance on hand now')) + ' — ' + h(last.title) + '</div><div style="font-size:26px;font-weight:800" class="' + negCls(cur.bal) + '">' + h(money(cur.bal, c)) + '</div></div>' +
        box(T('إجمالي المستلَم (كل الأشهر)', 'Total received'), money(tin, c)) + box(T('إجمالي المصروف (كل الأشهر)', 'Total paid'), money(tout, c)) + '</div>';
    }).join('');
  }
  function timeline() {
    if (!K.rounds.length) return '';
    var th = function (x) { return '<th style="padding:6px 8px;text-align:start;white-space:nowrap;background:rgba(11,138,151,.12)">' + h(x) + '</th>'; };
    var rows = K.rounds.map(function (r) {
      var s = sums(r), c = r.currency, on = K.sel === r.id, n = pendN(r);
      return '<tr data-act="tk-sel" data-id="' + r.id + '" style="cursor:pointer;' + (on ? 'background:rgba(11,138,151,.16);font-weight:700' : '') + '">' +
        '<td style="padding:7px 8px">' + (on ? '▶ ' : '') + h(r.title) + (r.closed ? ' 🔒' : '') + (n ? ' <span class="pill warn">🔔 ' + n + '</span>' : '') + '<div class="sub">' + h(r.round_date) + '</div></td>' +
        '<td style="padding:7px 8px;white-space:nowrap">' + h(money(s.carry, c)) + '</td><td style="padding:7px 8px;white-space:nowrap">+ ' + h(money(s.inD, c)) + '</td><td style="padding:7px 8px;white-space:nowrap">− ' + h(money(s.outD, c)) + '</td>' +
        '<td style="padding:7px 8px;white-space:nowrap;font-weight:800" class="' + negCls(s.bal) + '">= ' + h(money(s.bal, c)) + '</td></tr>';
    }).join('');
    return '<div class="card" style="margin:8px 0"><b>' + h(T('الأشهر والرصيد المُرحَّل', 'Months and carried balance')) + '</b><div class="sub">' + h(T('الرصيد = الرصيد السابق + المستلَم − المصروف، ثم ينتقل تلقائياً إلى الشهر التالي. اضغط على أي شهر لفتحه.', 'Balance = previous + received − paid, carried automatically to the next month. Tap a month to open it.')) + '</div>' +
      '<div style="overflow-x:auto;margin-top:6px"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr>' + th(T('الشهر', 'Month')) + th(T('السابق', 'Previous')) + th(T('المستلَم', 'Received')) + th(T('المصروف', 'Paid')) + th(T('الرصيد', 'Balance')) + '</tr>' + rows + '</table></div></div>';
  }
  function tabBar(r) {
    var n = pendN(r), tabs = [['sum', '📊 ' + T('الملخص', 'Summary')], ['in', '👥 ' + T('المساهمون', 'Contributors')], ['out', '🎁 ' + T('المستفيدون', 'Beneficiaries')], ['don', '📣 ' + T('التبرع والنشر', 'Pledging') + (n ? ' 🔔' + n : '')], ['rep', '📄 ' + T('التقرير', 'Report')]];
    return '<div class="tabs" style="margin:6px 0;flex-wrap:wrap">' + tabs.map(function (t) { return '<button class="btn sm' + (K.tab === t[0] ? ' pri' : '') + '" data-act="tkx-tab" data-t="' + t[0] + '">' + h(t[1]) + '</button>'; }).join('') + '</div>';
  }
  function stmt(r) {
    var s = sums(r), c = r.currency, cp = carryParts(r);
    var ln = function (label, v, st, sub) { return '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 2px;border-bottom:1px dashed rgba(128,128,128,.3);' + (st || '') + '"><div>' + h(label) + (sub ? '<div class="sub">' + h(sub) + '</div>' : '') + '</div><div style="white-space:nowrap">' + h(v) + '</div></div>'; };
    var prev = ln(carryLabel(r), money(s.carry, c), 'font-weight:700', cp.parts.length ? '' : T('لا رصيد مُرحَّل من شهور سابقة', 'Nothing carried from earlier months')) +
      cp.parts.map(function (x) { return ln('↳ ' + x.label, money(x.amt, c), 'padding-inline-start:16px;font-size:13px;opacity:.9', T('الرصيد التراكمي: ', 'Running balance: ') + money(x.cum, c)); }).join('');
    return '<div class="card" style="margin:8px 0"><b>' + h(T('كيف حُسب الرصيد؟', 'How is the balance calculated?')) + '</b>' + prev +
      ln('+ ' + T('المستلَم فعلاً هذا الشهر', 'Received this month'), money(s.inD, c), '', s.inT > s.inD + 0.0001 ? T('تعهّدات لم تُستلم بعد: ', 'Pledged, not yet received: ') + money(s.inT - s.inD, c) : '') +
      ln('− ' + T('المصروف فعلاً هذا الشهر', 'Paid this month'), money(s.outD, c), '', s.outT > s.outD + 0.0001 ? T('مخصّص ولم يُصرف بعد: ', 'Allocated, not yet paid: ') + money(s.outT - s.outD, c) : '') +
      ln('= ' + T('الرصيد بيدك', 'Balance on hand'), money(s.bal, c), 'font-weight:800;font-size:17px;border-bottom:0') + '</div>' +
      (s.outT > s.inT + 0.0001 ? '<p class="pill warn">' + h(T('تنبيه: المخصّص للمستفيدين أكبر من تعهّدات المساهمين.', 'Allocated exceeds pledged.')) + '</p>' : '');
  }
  function msgs() { return (K.err ? '<p class="pill bad" style="display:block;margin:8px 0">' + h(K.err) + '</p>' : '') + (K.ok ? '<p class="pill ok" style="display:block;margin:8px 0">' + h(K.ok) + '</p>' : ''); }
  function detail(r) {
    var its = K.items.filter(function (x) { return x.round_id === r.id; }), ins = its.filter(function (x) { return x.kind === 'in' && !x.ext; }), exts = its.filter(function (x) { return x.kind === 'in' && x.ext; }), outs = its.filter(function (x) { return x.kind === 'out'; });
    var head = '<div class="card" style="margin:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><div><b style="font-size:17px">' + h(r.title) + '</b> <span class="sub">' + h(r.round_date) + '</span>' + (r.closed ? ' <span class="pill">' + h(T('مغلقة', 'Closed')) + '</span>' : '') + '</div>' +
      '<div class="tabs"><button class="btn sm" data-act="tk-lock" data-id="' + r.id + '">' + h(r.closed ? T('إعادة فتح الدورة', 'Reopen') : T('إغلاق الدورة', 'Close round')) + '</button> <button class="btn sm bad" data-act="tk-delround" data-id="' + r.id + '" data-confirm="1">' + h(T('حذف', 'Delete')) + '</button></div></div>' + (r.note ? '<div class="sub">' + h(r.note) + '</div>' : '') + tabBar(r) + '</div>';
    var body = '';
    head += msgs();
    if (K.tab === 'in') {
      var all = exts.concat(ins), sx = sums0(r);
      body = '<h3>' + h(T('المساهمون (موظفو المشاريع + المساهمات الخارجية)', 'Contributors (staff + external)')) + ' <span class="pill">' + all.length + '</span></h3><div class="list">' + (all.map(function (x) { return itemRow(x, r.currency); }).join('') || '<div class="empty">—</div>') +
        (all.length ? '<div class="row" style="background:rgba(11,138,151,.12)"><div class="main"><div class="t">' + h(T('المجموع', 'Total')) + '</div>' + (sx.inT > sx.inD + 0.0001 ? '<div class="sub">' + h(T('المتعهَّد به: ', 'Pledged: ') + money(sx.inT, r.currency)) + '</div>' : '') + '</div><div class="act"><b style="font-size:17px">' + h(money(sx.inD, r.currency)) + '</b> <span class="sub">' + h(T('مستلَم', 'received')) + '</span></div></div>' : '') + '</div>' +
        (r.closed ? '' : '<h3>' + h(T('إضافة', 'Add')) + '</h3>' + addBox(r, 'in') +
        '<div class="form" style="margin-top:8px"><label>' + h(T('النوع', 'Type')) + '<select id="tk-xt"><option value="donation">' + h(T('تبرع خارجي', 'External donation')) + '</option><option value="course">' + h(T('رسوم دورة تدريبية', 'Training course fees')) + '</option></select></label><label>' + h(T('الجهة أو البيان *', 'Source / description *')) + '<input id="tk-xn" maxlength="120" placeholder="' + h(T('مثال: تبرع فاعل خير، دورة الإسعافات الأولية', 'e.g. donor, first-aid course')) + '"></label><label>' + h(T('المبلغ', 'Amount')) + '<input id="tk-xa" type="number" step="0.01" min="0" inputmode="decimal"></label><div style="align-self:end"><button class="btn pri" data-act="tk-addext" data-r="' + r.id + '">+ ' + h(T('إضافة مساهمة خارجية', 'Add external')) + '</button></div></div>');
    } else if (K.tab === 'out') {
      body = '<h3>' + h(T('المستفيدون (زملاء بلا مشروع)', 'Beneficiaries')) + ' <span class="pill">' + outs.length + '</span></h3><div class="list">' + (outs.map(function (x) { return itemRow(x, r.currency); }).join('') || '<div class="empty">—</div>') + '</div>' + (r.closed ? '' : addBox(r, 'out'));
    } else if (K.tab === 'don') {
      var vis = r.closed ? ['bad', T('❌ غير ظاهرة للموظفين: الدورة مُغلقة. اضغط «إعادة فتح الدورة» في الأعلى.', 'Hidden from staff: the round is closed. Reopen it above.')] : (r.accepting || r.show_status) ? ['ok', T('✅ ظاهرة للموظفين الآن' + (r.accepting ? ' (باب التبرع مفتوح)' : '') + (r.show_status ? ' (التوزيع منشور)' : '') + '. إن لم تظهر عند أحدهم فليفتح تبويب «التكافل» أو يحدّث الصفحة.', 'Visible to staff now.')] : ['warn', T('⚠ غير ظاهرة للموظفين: باب التبرع مغلق والتوزيع غير منشور.', 'Not visible: pledging closed and distribution unpublished.')];
      body = '<p class="pill ' + vis[0] + '" style="display:block;margin:8px 0">' + h(vis[1]) + '</p><div class="tabs" style="margin:8px 0"><button class="btn sm' + (r.accepting ? ' pri' : '') + '" data-act="tk-accept" data-id="' + r.id + '">' + h(r.accepting ? '📣 ' + T('باب التبرع مفتوح للموظفين (اضغط للإغلاق)', 'Pledging open (click to close)') : '🔒 ' + T('فتح باب التبرع للموظفين', 'Open pledging to staff')) + '</button> <button class="btn sm' + (r.show_status ? ' pri' : '') + '" data-act="tk-show" data-id="' + r.id + '">' + h(r.show_status ? '👁 ' + T('التوزيع منشور للمستفيدين (اضغط للإخفاء)', 'Distribution published (click to hide)') : '🙈 ' + T('نشر التوزيع للمستفيدين', 'Publish distribution to beneficiaries')) + '</button></div>' +
        '<p class="sub">' + h(T('عند فتح باب التبرع يظهر زر «التكافل» للموظفين فيتعهّد كل واحد بمبلغه ويرى رسالة الشكر وبيانات التحويل. وعند نشر التوزيع يرى كل مستفيد نصيبه الذي حددته أنت وإجمالي المتبرَّع به ويؤكد استلامه، ولا يرى أحد بيانات غيره.', 'Open pledging so staff can pledge; publish the distribution so beneficiaries see their share and confirm receipt.')) + '</p>' + pubBox(r) + pendBox(r);
    } else if (K.tab === 'rep') {
      body = '<div class="card" style="margin:8px 0;overflow-x:auto"><div class="tabs"><button class="btn sm pri" data-act="tk-repx" data-id="' + r.id + '">⬇ Excel</button> <button class="btn sm pri" data-act="tk-repw" data-id="' + r.id + '">⬇ Word</button> <button class="btn sm" data-act="tk-repp">🖨 ' + h(T('طباعة', 'Print')) + '</button></div>' + repHtml(r, false) + '</div>';
    } else {
      body = stmt(r) + (r.closed ? '<p class="pill">' + h(T('الدورة مغلقة: اضغط «إعادة فتح الدورة» في الأعلى للتعديل', 'Round is closed: reopen it to edit')) + '</p>' : '<div class="tabs" style="margin:8px 0"><button class="btn pri" data-act="tkx-tab" data-t="in">+ ' + h(T('إضافة متبرع / مساهم وتعديل المبالغ', 'Add contributor / edit amounts')) + '</button><button class="btn pri" data-act="tkx-tab" data-t="out">+ ' + h(T('إضافة مستفيد وتعديل المبالغ', 'Add beneficiary / edit amounts')) + '</button></div>') + '<div class="sub" style="margin:4px 2px">' + h(T('مساهمون ', 'Contributors ') + sums0(r).nIn + ' · ' + T('مستفيدون ', 'Beneficiaries ') + sums0(r).nOut + (sums0(r).extT ? ' · ' + T('منها مساهمات خارجية ', 'external ') + money(sums0(r).extD, r.currency) : '')) + '</div>';
    }
    return head + body;
  }
  function payBox() {
    return '<div class="card" style="margin:8px 0"><b>' + h(T('بيانات استلام التبرعات (تظهر للمتبرع)', 'Where donors send money')) + '</b><label>' + h(T('رقم جوال باي أو الآيبان وأي تعليمات', 'Jawwal Pay number or IBAN and instructions')) + '<textarea id="tk-pay" class="cm-ta" maxlength="600" style="direction:rtl;font-family:inherit">' + h(K.pay) + '</textarea></label><div class="tabs"><button class="btn sm pri" data-act="tk-paysave">' + h(T('حفظ', 'Save')) + '</button></div></div>';
  }
  /* ───── كشف الدفعات: كل متبرع (أو كل مستفيد) × كل الدورات + المجموع، مع تصدير Excel لكل فئة ───── */
  function ledCur() { var cs = []; K.rounds.forEach(function (r) { if (cs.indexOf(r.currency) < 0) cs.push(r.currency); }); return { list: cs, cur: cs.indexOf(K.ledCur) >= 0 ? K.ledCur : (cs[0] || 'ILS') }; }
  function ledData(kind) {
    var cur = ledCur().cur, rounds = K.rounds.filter(function (r) { return r.currency === cur; }).slice().reverse(), ids = {}, map = {}, rows = [], colT = {}, det = [], grand = 0;
    rounds.forEach(function (r) { ids[r.id] = r; colT[r.id] = 0; });
    K.items.forEach(function (x) {
      if (x.kind !== kind || !ids[x.round_id]) return; if (!K.ledAll && !x.done) return;
      var key = (x.emp || '') + '|' + x.person, o = map[key]; if (!o) { o = map[key] = { name: x.person, emp: x.emp || '', by: {}, total: 0, ext: false }; rows.push(o); }
      var a = num(x.amount); if (x.ext) o.ext = true; o.by[x.round_id] = (o.by[x.round_id] || 0) + a; o.total += a; colT[x.round_id] += a; grand += a;
      det.push({ r: ids[x.round_id], x: x });
    });
    rows.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });
    return { cur: cur, rounds: rounds, rows: rows, colT: colT, grand: grand, det: det };
  }
  function ledView() {
    var kind = K.ledKind, d = ledData(kind), lc = ledCur(), isIn = kind === 'in', c = d.cur;
    var th = function (x) { return '<th style="padding:6px 8px;text-align:start;white-space:nowrap;background:rgba(11,138,151,.12)">' + h(x) + '</th>'; };
    var td = function (x, st) { return '<td style="padding:6px 8px;white-space:nowrap;' + (st || '') + '">' + x + '</td>'; };
    var body = d.rows.map(function (o) {
      return '<tr>' + td(h(o.name) + (o.ext ? ' <span class="pill">' + h(T('خارجي', 'External')) + '</span>' : '')) + d.rounds.map(function (r) { return td(o.by[r.id] ? h(money(o.by[r.id], c)) : '<span class="sub">—</span>'); }).join('') + td(h(money(o.total, c)), 'font-weight:800') + '</tr>';
    }).join('');
    var foot = '<tr style="background:rgba(11,138,151,.12);font-weight:800">' + td(h(T('المجموع', 'Total'))) + d.rounds.map(function (r) { return td(h(money(d.colT[r.id], c))); }).join('') + td(h(money(d.grand, c))) + '</tr>';
    var lbl = isIn ? T('المتبرعون', 'Donors') : T('المستفيدون', 'Beneficiaries');
    return '<div class="tabs" style="margin:8px 0"><button class="btn" data-act="tk-ledx">← ' + h(T('رجوع للتكافل', 'Back to Takaful')) + '</button></div>' +
      '<div class="card" style="margin:8px 0"><b>📒 ' + h(T('كشف الدفعات لكل الدورات', 'Payments statement across all rounds')) + '</b>' +
      '<div class="tabs" style="margin:8px 0"><button class="btn sm' + (isIn ? ' pri' : '') + '" data-act="tk-ledk" data-k="in">👥 ' + h(T('المتبرعون', 'Donors')) + '</button><button class="btn sm' + (!isIn ? ' pri' : '') + '" data-act="tk-ledk" data-k="out">🎁 ' + h(T('المستفيدون', 'Beneficiaries')) + '</button>' +
      '<button class="btn sm' + (K.ledAll ? ' pri' : '') + '" data-act="tk-ledall">' + h(K.ledAll ? T('يشمل غير المستلَم/غير المصروف (اضغط للاقتصار على الفعلي)', 'Including pending (tap for actual only)') : T('الفعلي فقط: ' + (isIn ? 'المستلَم' : 'المصروف') + ' (اضغط لتضمين المُعلّق)', 'Actual only (tap to include pending)')) + '</button>' +
      (lc.list.length > 1 ? lc.list.map(function (k) { return '<button class="btn sm' + (k === lc.cur ? ' pri' : '') + '" data-act="tk-ledc" data-c="' + k + '">' + h(CUR[k] + ' ' + k) + '</button>'; }).join('') : '') + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' + box(isIn ? T('إجمالي ما استُلم من المتبرعين', 'Total from donors') : T('إجمالي ما صُرف للمستفيدين', 'Total paid to beneficiaries'), money(d.grand, c)) + box(T('عدد الأسماء', 'Names'), String(d.rows.length)) + box(T('عدد الدورات', 'Rounds'), String(d.rounds.length)) + '</div>' +
      (d.rows.length ? '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr>' + th(T('الاسم', 'Name')) + d.rounds.map(function (r) { return th(r.title); }).join('') + th(T('المجموع', 'Total')) + '</tr>' + body + foot + '</table></div>' : '<div class="empty">' + h(T('لا دفعات مسجّلة بعد.', 'No payments yet.')) + '</div>') +
      '<div class="tabs" style="margin-top:10px"><button class="btn pri" data-act="tk-ledxl" data-k="in">⬇ Excel — ' + h(T('المتبرعون', 'Donors')) + '</button><button class="btn pri" data-act="tk-ledxl" data-k="out">⬇ Excel — ' + h(T('المستفيدون', 'Beneficiaries')) + '</button></div>' +
      '<p class="sub">' + h(T('الأعمدة هي الدورات (الأقدم أولاً) وتُحسب الدفعات الفعلية فقط ما لم تختر تضمين المُعلّق. التصدير يحتوي ورقتين: الكشف الإجمالي وتفصيل كل دفعة.', 'Columns are rounds (oldest first). Excel has two sheets: statement and per-payment detail.')) + '</p></div>';
  }
  window.takafulHtml = function () {
    if (K.sel == null || !byId(K.sel)) K.sel = K.rounds[0] ? K.rounds[0].id : null;
    if (K.led && K.loaded) return '<header class="top"><h1>🤝 ' + h(T('التكافل', 'Takaful')) + '</h1></header>' + (K.err ? '<p class="pill bad">' + h(K.err) + '</p>' : '') + ledView();
    var form = K.form ? '<div class="card" style="margin:8px 0"><b>' + h(T('دورة تكافل جديدة', 'New round')) + '</b><div class="form"><label>' + h(T('العنوان *', 'Title *')) + '<input id="tkf-title" placeholder="' + h(T('مثال: تكافل شهر نوفمبر', 'e.g. November')) + '"></label>' +
      '<label>' + h(T('التاريخ', 'Date')) + '<input id="tkf-date" type="date" value="' + today() + '"></label><div class="sub" style="grid-column:1/-1">' + h(T('🔁 يُرحَّل الرصيد السابق تلقائياً من الدورة التي قبلها (بنفس العملة) مع كل ما سبق.', 'Previous balance is carried automatically from the preceding round (same currency).')) + '</div><label>' + h(T('العملة', 'Currency')) + '<select id="tkf-cur">' + Object.keys(CUR).map(function (k) { return '<option value="' + k + '">' + CUR[k] + ' ' + k + '</option>'; }).join('') + '</select></label>' +
      '<label style="grid-column:1/-1">' + h(T('ملاحظة', 'Note')) + '<input id="tkf-note"></label></div><div class="tabs"><button class="btn pri" data-act="tk-save"' + (K.busy ? ' disabled' : '') + '>' + h(T('حفظ', 'Save')) + '</button><button class="btn" data-act="tk-cancel">' + h(T('إلغاء', 'Cancel')) + '</button></div></div>' : '';
    return '<header class="top"><h1>🤝 ' + h(T('التكافل', 'Takaful')) + '</h1></header>' +
      '<p class="sub">' + h(T('تدوين داخلي فقط لتجنب الأخطاء، والتطبيق لا يحوّل أموالاً. المال يُحوَّل خارج التطبيق وتدوّن أنت استلامه وصرفه هنا.', 'Internal record only; the app does not move money.')) + '</p>' +
      (!byId(K.sel) ? msgs() : '') +
      (K.busy && !K.loaded ? '<div class="empty">…</div>' : (K.rounds.length ? overview() + '<div class="tabs" style="margin:8px 0"><button class="btn pri" data-act="tk-new">+ ' + h(T('دورة جديدة (شهر جديد)', 'New round (new month)')) + '</button><button class="btn" data-act="tk-led">📒 ' + h(T('كشف الدفعات (المتبرعون / المستفيدون)', 'Payments statement')) + '</button><button class="btn sm' + (K.setOpen ? ' pri' : '') + '" data-act="tk-set">⚙ ' + h(T('بيانات استلام التبرعات', 'Payment details')) + '</button></div>' + form + (K.setOpen ? payBox() : '') + timeline() + (byId(K.sel) ? detail(byId(K.sel)) : '')
        : '<div class="tabs" style="margin:8px 0"><button class="btn pri" data-act="tk-new">+ ' + h(T('دورة جديدة', 'New round')) + '</button><button class="btn sm" data-act="tk-set">⚙ ' + h(T('بيانات استلام التبرعات', 'Payment details')) + '</button></div>' + form + (K.setOpen ? payBox() : '') + '<div class="card"><div class="empty">' + h(T('لا دورات بعد. أنشئ أول دورة.', 'No rounds yet.')) + '</div></div>'));
  };

  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = res; sc.onerror = function () { rej(new Error(T('تعذّر تحميل مكتبة Excel (تحقق من الاتصال)', 'Could not load Excel library'))); }; document.head.appendChild(sc); });
  }
  var ACTS = {
    'tk-led': function () { K.led = true; redraw(); },
    'tk-ledx': function () { K.led = false; redraw(); },
    'tk-ledk': function (el) { K.ledKind = el.dataset.k === 'out' ? 'out' : 'in'; redraw(); },
    'tk-ledall': function () { K.ledAll = !K.ledAll; redraw(); },
    'tk-ledc': function (el) { K.ledCur = el.dataset.c; redraw(); },
    'tk-ledxl': function (el) {
      var kind = el.dataset.k === 'out' ? 'out' : 'in';
      guard(async function () {
        await loadXlsx(); var d = ledData(kind), isIn = kind === 'in', lbl = isIn ? T('المتبرعون', 'Donors') : T('المستفيدون', 'Beneficiaries');
        var aoa = [[T('كشف دفعات ', 'Payments statement — ') + lbl, d.cur, K.ledAll ? T('يشمل المُعلّق', 'incl. pending') : (isIn ? T('المستلَم فعلاً', 'received only') : T('المصروف فعلاً', 'paid only'))], [], [T('الاسم', 'Name'), T('النوع', 'Type')].concat(d.rounds.map(function (r) { return r.title + ' (' + r.round_date + ')'; }), [T('المجموع', 'Total')])];
        d.rows.forEach(function (o) { aoa.push([o.name, isIn ? (o.ext ? T('خارجي', 'External') : T('مساهم', 'Contributor')) : T('مستفيد', 'Beneficiary')].concat(d.rounds.map(function (r) { return o.by[r.id] || 0; }), [Math.round(o.total * 100) / 100])); });
        aoa.push([T('المجموع', 'Total'), ''].concat(d.rounds.map(function (r) { return Math.round(d.colT[r.id] * 100) / 100; }), [Math.round(d.grand * 100) / 100]));
        var det = [[T('الدورة', 'Round'), T('التاريخ', 'Date'), T('الاسم', 'Name'), T('المبلغ', 'Amount'), T('الحالة', 'Status'), T('النوع', 'Type')]];
        d.det.forEach(function (e) { var x = e.x; det.push([e.r.title, e.r.round_date, x.person, num(x.amount), x.done ? (isIn ? T('مستلَم', 'Received') : T('مصروف', 'Paid')) : (isIn ? T('لم يُستلم', 'Pending') : T('لم يُصرف', 'Pending')), isIn ? (x.ext ? (x.ext === 'course' ? T('رسوم دورة', 'Course fees') : T('تبرع خارجي', 'External donation')) : T('مساهم', 'Contributor')) : T('مستفيد', 'Beneficiary')]); });
        var X = window.XLSX, wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
        X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), isIn ? 'donors' : 'beneficiaries'); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(det), 'detail');
        X.writeFile(wb, 'takaful-' + (isIn ? 'donors' : 'beneficiaries') + '-' + today() + '.xlsx');
      });
    },
    'tk-new': function () { K.form = true; redraw(); },
    'tk-cancel': function () { K.form = false; redraw(); },
    'tk-save': function () {
      var title = val('tkf-title').trim(); if (!title) { K.err = T('اكتب عنوان الدورة', 'Enter a title'); redraw(); return; }
      var cur0 = val('tkf-cur') || 'ILS';
      var ins = { title: title, round_date: val('tkf-date') || today(), currency: cur0, note: val('tkf-note').trim() || null };
      guard(async function () { var r = await sb().from('tk_rounds').insert(ins).select(); if (r.error) throw r.error; K.form = false; await load(); if (K.rounds[0]) K.sel = K.rounds[0].id; });
    },
    'tk-paysave': function () { var v = val('tk-pay').trim() || null; guard(async function () { var r = await sb().from('tk_settings').upsert({ id: 1, pay_info: v }); if (r.error) throw r.error; K.pay = v || ''; K.ok = T('حُفظت بيانات الاستلام', 'Saved'); }); },
    'tk-accept': function (el) { var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return; var nv = !r.accepting; if (nv && !K.pay.trim()) { K.err = T('أدخل أولاً بيانات استلام التبرعات (جوال باي أو الآيبان) واحفظها', 'Enter payment details first'); redraw(); return; } guard(async function () { var u = await sb().from('tk_rounds').update({ accepting: nv }).eq('id', id).select('id'); if (u.error) throw u.error; if (!u.data || !u.data.length) throw new Error(T('لم يُحفظ التغيير في قاعدة البيانات (لا صلاحية على هذه الدورة). حدّث الصفحة وتأكد أنك المدير الرئيسي.', 'Change was not saved (no permission on this round).')); r.accepting = nv; K.ok = nv ? T('فُتح باب التبرع، وسيظهر زر «التكافل» للموظفين', 'Pledging is open') : T('أُغلق باب التبرع', 'Pledging closed'); }); },
    'tk-ext': function (el) { var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return; var nv = !r.ext_open; if (nv && !K.pay.trim()) { K.err = T('أدخل أولاً بيانات استلام التبرعات (جوال باي أو الآيبان) واحفظها', 'Enter payment details first'); redraw(); return; } guard(async function () { var u = await sb().from('tk_rounds').update({ ext_open: nv }).eq('id', id); if (u.error) throw u.error; r.ext_open = nv; K.ok = nv ? T('فُتحت صفحة فاعل الخير، انسخ الرابط وأرسله', 'Public page open') : T('أُغلقت صفحة فاعل الخير', 'Public page closed'); }); },
    'tk-copy': function () { var u = pubUrl(); var done = function () { K.ok = T('نُسخ الرابط', 'Copied'); redraw(); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, function () { var e = $q('#tk-url'); if (e) { e.select(); } }); else { var e = $q('#tk-url'); if (e) e.select(); } },
    'tk-pok': function (el) { var id = Number(el.dataset.id), a = num(val('tk-pa-' + id)); if (!(a > 0)) { K.err = T('مبلغ غير صحيح', 'Invalid amount'); redraw(); return; } guard(async function () { var r = await sb().rpc('tk_pending_approve', { p_id: id, p_amount: a }); if (r.error) throw r.error; await load(); K.ok = T('اعتُمدت المساهمة وأُضيفت إلى الإجمالي', 'Approved'); }); },
    'tk-prej': function (el) { var id = Number(el.dataset.id); guard(async function () { var r = await sb().rpc('tk_pending_reject', { p_id: id }); if (r.error) throw r.error; await load(); }); },
    'tk-pdel': function (el) { var id = Number(el.dataset.id); guard(async function () { var r = await sb().rpc('tk_pending_delete', { p_id: id }); if (r.error) throw r.error; K.pend = K.pend.filter(function (x) { return x.id !== id; }); }); },
    'tk-sel': function (el) { var id = Number(el.dataset.id); if (K.sel !== id) { K.sel = id; K.tab = 'sum'; } redraw(); },
    'tkx-tab': function (el) { K.tab = el.dataset.t || 'sum'; redraw(); },
    'tk-set': function () { K.setOpen = !K.setOpen; redraw(); },
    'tk-show': function (el) { var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return; var nv = !r.show_status; guard(async function () { var u = await sb().from('tk_rounds').update({ show_status: nv }).eq('id', id).select('id'); if (u.error) throw u.error; if (!u.data || !u.data.length) throw new Error(T('لم يُحفظ التغيير في قاعدة البيانات (لا صلاحية على هذه الدورة). حدّث الصفحة وتأكد أنك المدير الرئيسي.', 'Change was not saved (no permission on this round).')); r.show_status = nv; K.ok = r.show_status ? T('نُشر التوزيع: يرى كل مستفيد نصيبه ويؤكد استلامه', 'Distribution published') : T('أُخفي التوزيع عن المستفيدين', 'Hidden'); }); },
    'tk-rep': function (el) { var id = Number(el.dataset.id); K.rep = K.rep === id ? null : id; redraw(); },
    'tk-repp': function () {
      var r = K.rounds.filter(function (x) { return x.id === K.sel; })[0]; if (!r) return;
      var w = window.open('', '_blank'); if (!w) { K.err = T('اسمح بالنوافذ المنبثقة للطباعة', 'Allow pop-ups to print'); redraw(); return; }
      w.document.write('<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>' + h(r.title) + '</title><body style="margin:20px">' + repHtml(r, true) + '<script>setTimeout(function(){print()},300)<\/script></body></html>'); w.document.close();
    },
    'tk-repw': function (el) {
      var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return;
      var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>' + h(r.title) + '</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]--><style>@page{size:A4;margin:2cm}body{font-family:Arial;direction:rtl}</style></head><body dir="rtl">' + repHtml(r, true) + '</body></html>';
      dlBlob(repName(r, 'doc'), new Blob(['﻿', html], { type: 'application/msword;charset=utf-8' }));
    },
    'tk-repx': function (el) {
      var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return;
      guard(async function () {
        await loadXlsx(); var X = window.XLSX, d = repData(r), s = d.s, wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
        var aoa = [[T('تقرير التكافل', 'Takaful report'), r.title], [T('التاريخ', 'Date'), r.round_date], [T('العملة', 'Currency'), r.currency], [],
          [T('أولاً: المدخلات (المساهمون)', '1. Inputs')], [T('النوع', 'Type'), T('الاسم', 'Name'), T('المبلغ', 'Amount'), T('الحالة', 'Status'), T('تاريخ الاستلام', 'Date')]];
        aoa.push([T('رصيد سابق', 'Previous'), d.carryLabel, s.carry, T('مرحَّل', 'Carried'), '']); d.carryParts.forEach(function (x) { aoa.push(['', '   ↳ ' + x.label + ' (' + T('تراكمي: ', 'running: ') + x.cum + ')', x.amt, '', '']); });
        d.ins.forEach(function (x) { aoa.push([x.kind, x.name, x.amt, x.done ? T('مستلَم', 'Received') : T('لم يُستلم', 'Pending'), x.at]); });
        aoa.push([T('مجموع المدخلات (المستلَم + الرصيد السابق)', 'Total inputs'), '', d.totalIn], [],
          [T('ثانياً: المخرجات (المستفيدون)', '2. Outputs')], [T('الاسم', 'Name'), T('المبلغ', 'Amount'), T('الحالة', 'Status'), T('تاريخ الصرف', 'Date')]);
        d.outs.forEach(function (x) { aoa.push([x.name, x.amt, x.done ? T('مصروف', 'Paid') : T('لم يُصرف', 'Pending'), x.at]); });
        aoa.push([T('مجموع المخصّص', 'Total allocated'), s.outT], [T('المصروف فعلاً', 'Paid out'), s.outD], [],
          [T('ثالثاً: الملخص', '3. Summary')], [T('تعهّدات المساهمين', 'Pledged'), s.inT], [T('المستلَم فعلاً', 'Received'), s.inD], [T('الرصيد السابق', 'Previous balance'), s.carry], [T('الرصيد النهائي', 'FINAL BALANCE'), s.bal]);
        var ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 38 }, { wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 16 }]; X.utils.book_append_sheet(wb, ws, T('التقرير', 'Report'));
        dlBlob(repName(r, 'xlsx'), new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/octet-stream' }));
      });
    },
    'tk-lock': function (el) { var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return; var nc = !r.closed; guard(async function () { var u = await sb().from('tk_rounds').update({ closed: nc }).eq('id', id).select('id'); if (u.error) throw u.error; if (!u.data || !u.data.length) throw new Error(T('لم يُحفظ التغيير في قاعدة البيانات (لا صلاحية على هذه الدورة). حدّث الصفحة وتأكد أنك المدير الرئيسي.', 'Change was not saved (no permission on this round).')); r.closed = nc; }); },
    'tk-delround': function (el) { var id = Number(el.dataset.id); guard(async function () { var d = await sb().from('tk_rounds').delete().eq('id', id); if (d.error) throw d.error; K.sel = null; K.rounds = K.rounds.filter(function (x) { return x.id !== id; }); K.items = K.items.filter(function (x) { return x.round_id !== id; }); }); },
    'tk-add': function (el) {
      var rid = Number(el.dataset.r), kind = el.dataset.k, pid = val('tk-p-' + kind), name = val('tk-n-' + kind).trim(), amt = num(val('tk-a-' + kind)), emp = null;
      if (pid) { var e = K.emps.filter(function (x) { return String(x.id) === pid; })[0]; if (e) { name = e.full_name; emp = e.employee_number || null; } }
      if (!name) { K.err = T('اختر موظفاً أو اكتب اسماً', 'Pick or type a name'); redraw(); return; }
      if (K.items.some(function (x) { return x.round_id === rid && x.kind === kind && x.person.replace(/\s+/g, ' ').trim() === name.replace(/\s+/g, ' ')})) { K.err = T('الاسم موجود مسبقاً في هذه الدورة', 'Already added'); redraw(); return; }
      guard(async function () { var r = await sb().from('tk_items').insert({ round_id: rid, kind: kind, person: name, emp: emp, amount: amt }).select(); if (r.error) throw r.error; K.items = K.items.concat(r.data || []); });
    },
    'tk-addext': function (el) {
      var rid = Number(el.dataset.r), ext = val('tk-xt') === 'course' ? 'course' : 'donation', name = val('tk-xn').trim(), amt = num(val('tk-xa'));
      if (!name) { K.err = T('اكتب الجهة أو البيان', 'Enter a description'); redraw(); return; }
      if (!(amt > 0)) { K.err = T('أدخل المبلغ', 'Enter the amount'); redraw(); return; }
      guard(async function () { var r = await sb().from('tk_items').insert({ round_id: rid, kind: 'in', person: name, ext: ext, amount: amt }).select(); if (r.error) throw r.error; K.items = K.items.concat(r.data || []); K.ok = T('أُضيفت المساهمة الخارجية وحُسبت ضمن الإجمالي', 'Added'); });
    },
    'tk-addall': function (el) {
      var rid = Number(el.dataset.r), kind = el.dataset.k, have = {}; K.items.forEach(function (x) { if (x.round_id === rid && x.kind === kind) have[x.person.replace(/\s+/g, ' ').trim()] = 1; });
      var rows = K.emps.filter(function (e) { return (kind === 'in' ? !!e.has_project : !e.has_project) && !have[String(e.full_name).replace(/\s+/g, ' ').trim()]; }).map(function (e) { return { round_id: rid, kind: kind, person: e.full_name, emp: e.employee_number || null, amount: 0 }; });
      if (!rows.length) { K.ok = T('لا أسماء جديدة للإضافة', 'Nothing to add'); redraw(); return; }
      guard(async function () { var r = await sb().from('tk_items').insert(rows).select(); if (r.error) throw r.error; K.items = K.items.concat(r.data || []); K.ok = T('أُضيف ' + rows.length + ' اسم، أدخل مبلغ كل واحد', rows.length + ' added'); });
    },
    'tk-del': function (el) { var id = Number(el.dataset.id); guard(async function () { var d = await sb().from('tk_items').delete().eq('id', id); if (d.error) throw d.error; K.items = K.items.filter(function (x) { return x.id !== id; }); }); },
    'tk-xlsx': function (el) {
      var id = Number(el.dataset.id), r = K.rounds.filter(function (x) { return x.id === id; })[0]; if (!r) return;
      guard(async function () {
        await loadXlsx();
        var its = K.items.filter(function (x) { return x.round_id === id; }), s = sums(r), c = CUR[r.currency] || '';
        var aoa = [[r.title, r.round_date, r.currency], [], [T('النوع', 'Type'), T('الاسم', 'Name'), T('المبلغ', 'Amount'), T('الحالة', 'Status')]];
        its.filter(function (x) { return x.kind === 'in'; }).forEach(function (x) { aoa.push([x.ext ? (x.ext === 'course' ? T('مساهمة خارجية: رسوم دورة', 'External: course') : T('مساهمة خارجية: تبرع', 'External: donation')) : T('مساهم', 'Contributor'), x.person, num(x.amount), x.done ? T('مستلَم', 'Received') : T('لم يُستلم', 'Pending')]); });
        its.filter(function (x) { return x.kind === 'out'; }).forEach(function (x) { aoa.push([T('مستفيد', 'Beneficiary'), x.person, num(x.amount), x.done ? T('مصروف', 'Paid') : T('لم يُصرف', 'Pending')]); });
        carryParts(r).parts.forEach(function (x) { aoa.push([T('رصيد سابق (تفصيل)', 'Previous (detail)'), x.label, x.amt, T('تراكمي: ', 'running: ') + x.cum]); });
        aoa.push([], [T('تعهّدات المساهمين', 'Pledged'), '', s.inT], [T('المستلَم', 'Received'), '', s.inD], [T('المخصّص للمستفيدين', 'Allocated'), '', s.outT], [T('المصروف', 'Paid out'), '', s.outD], [T('رصيد سابق (مرحَّل من دورة سابقة)', 'Previous balance'), '', s.carry], [T('الرصيد', 'Balance'), '', s.bal]);
        var wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(aoa), 'takaful'); window.XLSX.writeFile(wb, 'takaful-' + r.round_date + '.xlsx');
      });
    }
  };
  window.EXTRA_ACT = Object.assign(window.EXTRA_ACT || {}, ACTS);
  document.addEventListener('change', function (e) {
    var t = e.target, k = t && t.dataset && t.dataset.tkx; if (!k) return;
    var id = Number(t.dataset.id), it = K.items.filter(function (x) { return x.id === id; })[0]; if (!it) return;
    if (k === 'amt') { var v = Math.max(0, num(t.value)); guard(async function () { var u = await sb().from('tk_items').update({ amount: v }).eq('id', id); if (u.error) throw u.error; it.amount = v; }); }
    else if (k === 'done') { var on = !!t.checked; guard(async function () { var u = await sb().from('tk_items').update({ done: on, done_at: on ? today() : null }).eq('id', id); if (u.error) throw u.error; it.done = on; it.done_at = on ? today() : null; }); }
  });
})();
