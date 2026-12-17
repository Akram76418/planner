/* sales.js: «المبيعات» — حسابات يومية لمندوب توصيل خضار وفواكه (خاصة بصاحب الحساب). تعتمد على supabase/sales.sql */
(function () {
  'use strict';
  var PA = function () { return window.PLANNER_AUTH || null; };
  function sb() { return PA() && PA().sb(); }
  function ar() { return PA() ? PA().lang() === 'ar' : true; }
  function T(a, e) { return ar() ? a : e; }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function can() { return !!(window.CAN && window.CAN('sales')); }
  function toast_(m) { if (typeof toast === 'function') toast(m); }
  function $q(s) { return document.querySelector(s); }
  function num(n) { return Number(n) || 0; }
  function r2(n) { return Math.round(num(n) * 100) / 100; }
  function money(n) { return r2(n).toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ₪'; }
  function qtyS(n) { return (Math.round(num(n) * 1000) / 1000).toLocaleString('en', { maximumFractionDigits: 3 }); }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return ymd(new Date()); }
  function addDays(ds, n) { var d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
  function dayName(ds) { try { return new Date(ds + 'T00:00:00').toLocaleDateString(ar() ? 'ar' : 'en', { weekday: 'long' }); } catch (e) { return ''; } }
  function monthStart() { var d = new Date(); d.setDate(1); return ymd(d); }
  var DEF = ['طماطم', 'خيار', 'بصل', 'بطاطا', 'جزر', 'كوسا', 'باذنجان', 'فلفل', 'ثوم', 'ليمون', 'خس', 'بقدونس', 'زهرة', 'ملفوف', 'فاصولياء', 'تفاح', 'موز', 'برتقال', 'عنب', 'بطيخ', 'فراولة', 'تمر', 'جوافة', 'رمان'];
  var UNITS = ['كغم', 'قطعة', 'حزمة', 'صندوق', 'عبوة'];
  var S = { tab: 'day', day: today(), orders: [], loaded: false, busy: false, err: '', form: null, from: monthStart(), to: today(), q: '', open: {}, msg: '' };
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  window.salesView = function () { return '<div id="sl-root"></div>'; };
  window.salesMount = function () { draw(); if (!S.loaded) load(); };

  async function load() {
    if (!can() || !sb()) return;
    S.busy = true; S.err = ''; draw();
    try { await fetchAll(); S.loaded = true; }
    catch (e) { S.err = (e && e.message) || String(e); if (/sales_|schema cache|does not exist|relation/i.test(S.err)) S.err += ' — ' + T('شغّل sales.sql في Supabase أولاً.', 'Run sales.sql in Supabase first.'); }
    S.busy = false; draw();
  }
  async function fetchAll() {
    var r = await sb().from('sales_orders').select('*, sales_lines(*)').order('day', { ascending: false }).order('id', { ascending: false }).limit(5000);
    if (r.error) throw r.error;
    S.orders = (r.data || []).map(function (o) { o.lines = (o.sales_lines || []).sort(function (a, b) { return a.id - b.id; }); delete o.sales_lines; return o; });
  }

  /* ---------- حسابات ---------- */
  function goods(o) { return o.lines.reduce(function (s, l) { return s + num(l.qty) * num(l.price); }, 0); }
  function total(o) { return goods(o) + num(o.fee); }
  function rem(o) { return Math.max(0, r2(total(o) - num(o.paid))); }
  function sum(list) {
    var t = { n: list.length, goods: 0, fee: 0, total: 0, paid: 0, rem: 0 };
    list.forEach(function (o) { t.goods += goods(o); t.fee += num(o.fee); t.total += total(o); t.paid += num(o.paid); t.rem += rem(o); });
    return t;
  }
  function dayOrders(d) { return S.orders.filter(function (o) { return o.day === d; }); }
  function names(key) {
    var c = {}; S.orders.forEach(function (o) { if (key === 'customer') c[o.customer] = (c[o.customer] || 0) + 1; else o.lines.forEach(function (l) { c[l.item] = (c[l.item] || 0) + 1; }); });
    var a = Object.keys(c).sort(function (x, y) { return c[y] - c[x]; });
    if (key === 'item') DEF.forEach(function (d) { if (a.indexOf(d) < 0) a.push(d); });
    return a;
  }
  function box(title, val, cls) { return '<div class="card" style="flex:1;min-width:130px;padding:10px"><div class="sub">' + h(title) + '</div><div style="font-size:19px;font-weight:700" class="' + (cls || '') + '">' + h(val) + '</div></div>'; }
  function summaryHtml(t) {
    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' + box(T('الطلبات', 'Orders'), String(t.n)) + box(T('ثمن البضاعة', 'Goods'), money(t.goods)) + box(T('أجور التوصيل (ربحي)', 'Delivery fees (profit)'), money(t.fee), 'ok') + box(T('الإجمالي', 'Total'), money(t.total)) + box(T('المقبوض', 'Received'), money(t.paid)) + box(T('المتبقي عند الزبائن', 'Outstanding'), money(t.rem), t.rem > 0 ? 'bad' : '') + '</div>';
  }

  /* ---------- العرض ---------- */
  function draw() {
    var el = document.getElementById('sl-root'); if (!el) return;
    if (!can()) { el.innerHTML = '<div class="card"><div class="empty">' + h(T('غير مصرّح', 'Not allowed')) + '</div></div>'; return; }
    var tabs = [['day', T('اليوم', 'Day')], ['cust', T('الزبائن والديون', 'Customers')], ['rep', T('تقرير', 'Report')]];
    var head = '<div class="card"><h2>🥬 ' + h(T('المبيعات', 'Sales')) + '</h2><div class="tabs">' + tabs.map(function (t) { return '<button class="btn sm' + (S.tab === t[0] ? ' pri' : '') + '" data-act="sl-tab" data-t="' + t[0] + '">' + h(t[1]) + '</button>'; }).join('') + '<button class="btn sm" data-act="sl-refresh">⟳</button></div>' +
      (S.err ? '<p class="pill bad">' + h(S.err) + '</p>' : '') + (S.msg ? '<p class="pill ok">' + h(S.msg) + '</p>' : '') + (S.busy ? '<p class="sub">…</p>' : '') + '</div>';
    var body = S.form ? formHtml() : S.tab === 'day' ? dayHtml() : S.tab === 'cust' ? custHtml() : repHtml();
    el.innerHTML = head + body + dl();
  }
  function dl() { return '<datalist id="sl-dl-c">' + names('customer').map(function (n) { return '<option value="' + h(n) + '">'; }).join('') + '</datalist><datalist id="sl-dl-i">' + names('item').map(function (n) { return '<option value="' + h(n) + '">'; }).join('') + '</datalist>'; }

  function orderCard(o, showDay) {
    var r = rem(o), op = !!S.open[o.id];
    return '<div class="card" style="margin:8px 0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1;min-width:120px">' + h(o.customer) + '</b>' + (showDay ? '<span class="sub">' + h(o.day) + '</span>' : '') +
      '<span class="pill">' + h(money(total(o))) + '</span>' + (r > 0 ? '<span class="pill bad">' + h(T('متبقي ', 'Due ')) + h(money(r)) + '</span>' : '<span class="pill ok">✔ ' + h(T('مدفوع', 'Paid')) + '</span>') + '<button class="btn sm" data-act="sl-toggle" data-id="' + o.id + '">' + (op ? '▲' : '▼') + '</button></div>' +
      (op ? '<div style="margin-top:6px">' + o.lines.map(function (l) { return '<div class="sub" style="display:flex;justify-content:space-between;gap:8px"><span>' + h(l.item) + ' · ' + h(qtyS(l.qty)) + ' ' + h(l.unit) + ' × ' + h(money(l.price)) + '</span><b>' + h(money(num(l.qty) * num(l.price))) + '</b></div>'; }).join('') +
        '<div class="sub" style="display:flex;justify-content:space-between"><span>' + h(T('التوصيل', 'Delivery')) + '</span><b>' + h(money(o.fee)) + '</b></div>' +
        '<div class="sub" style="display:flex;justify-content:space-between"><span>' + h(T('المقبوض', 'Received')) + '</span><b>' + h(money(o.paid)) + '</b></div>' + (o.note ? '<div class="sub">📝 ' + h(o.note) + '</div>' : '') +
        '<div class="tabs" style="margin-top:8px">' + (r > 0 ? '<button class="btn sm pri" data-act="sl-payall" data-id="' + o.id + '">' + h(T('سدّد كامل المتبقي', 'Mark fully paid')) + '</button>' : '') +
        '<button class="btn sm" data-act="sl-edit" data-id="' + o.id + '">' + h(T('تعديل', 'Edit')) + '</button><button class="btn sm" data-act="sl-copy" data-id="' + o.id + '">' + h(T('نسخ الفاتورة', 'Copy invoice')) + '</button><button class="btn sm" data-act="sl-wa" data-id="' + o.id + '">WhatsApp</button><button class="btn sm bad" data-act="sl-del" data-id="' + o.id + '" data-confirm="1" data-confirm-text="اضغط لتأكيد الحذف">' + h(T('حذف', 'Delete')) + '</button></div></div>' : '') + '</div>';
  }
  function dayHtml() {
    var list = dayOrders(S.day), t = sum(list), isT = S.day === today();
    return '<div class="card"><div class="tabs"><button class="btn sm" data-act="sl-day" data-n="-1">‹ ' + h(T('السابق', 'Prev')) + '</button><input type="date" id="sl-date" data-sl="date" value="' + h(S.day) + '" style="width:auto"><button class="btn sm" data-act="sl-day" data-n="1">' + h(T('التالي', 'Next')) + ' ›</button>' + (isT ? '' : '<button class="btn sm" data-act="sl-day" data-n="0">' + h(T('اليوم', 'Today')) + '</button>') + '</div>' +
      '<div class="sub">' + h(dayName(S.day)) + '</div>' + summaryHtml(t) + '<button class="btn pri" data-act="sl-new">+ ' + h(T('طلب جديد', 'New order')) + '</button></div>' +
      (list.length ? list.map(function (o) { return orderCard(o, false); }).join('') : '<div class="card"><div class="empty">' + h(T('لا طلبات في هذا اليوم', 'No orders this day')) + '</div></div>');
  }
  function custGroups() {
    var g = {}; S.orders.forEach(function (o) { var k = o.customer.trim(); (g[k] = g[k] || []).push(o); });
    var q = S.q.trim().toLowerCase();
    return Object.keys(g).filter(function (k) { return !q || k.toLowerCase().indexOf(q) > -1; }).map(function (k) { var t = sum(g[k]); return { name: k, list: g[k], t: t }; }).sort(function (a, b) { return b.t.rem - a.t.rem || b.t.total - a.t.total; });
  }
  function custHtml() {
    var gs = custGroups(), all = sum(S.orders);
    return '<div class="card"><div class="sub">' + h(T('إجمالي ما بذمّة الزبائن: ', 'Total outstanding: ')) + '</div><div style="font-size:22px;font-weight:700" class="' + (all.rem > 0 ? 'bad' : '') + '">' + h(money(all.rem)) + '</div>' +
      '<label>' + h(T('بحث عن زبون', 'Find customer')) + '<input id="sl-q" data-sl="q" value="' + h(S.q) + '"></label></div>' +
      (gs.map(function (c) {
        var op = !!S.open['c:' + c.name], unpaid = c.list.filter(function (o) { return rem(o) > 0; }).sort(function (a, b) { return a.day < b.day ? -1 : 1; });
        return '<div class="card" style="margin:8px 0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1;min-width:120px">' + h(c.name) + '</b><span class="sub">' + c.t.n + h(T(' طلب', ' orders')) + ' · ' + h(money(c.t.total)) + '</span>' + (c.t.rem > 0 ? '<span class="pill bad">' + h(T('عليه ', 'Owes ')) + h(money(c.t.rem)) + '</span>' : '<span class="pill ok">✔</span>') + '<button class="btn sm" data-act="sl-ctoggle" data-n="' + h(c.name) + '">' + (op ? '▲' : '▼') + '</button></div>' +
          (op ? '<div style="margin-top:6px">' + (c.t.rem > 0 ? '<div class="tabs"><input type="number" inputmode="decimal" step="0.01" id="sl-pay-' + h(c.name) + '" placeholder="' + h(T('مبلغ الدفعة', 'Payment amount')) + '" style="width:130px"><button class="btn sm pri" data-act="sl-cpay" data-n="' + h(c.name) + '">' + h(T('تسجيل دفعة (تُوزَّع على الأقدم)', 'Record payment (oldest first)')) + '</button></div>' : '') +
            (unpaid.length ? unpaid.map(function (o) { return '<div class="sub" style="display:flex;justify-content:space-between"><span>' + h(o.day) + '</span><b>' + h(money(rem(o))) + '</b></div>'; }).join('') : '<div class="sub">' + h(T('لا ديون', 'No debts')) + '</div>') + '</div>' : '') + '</div>';
      }).join('') || '<div class="card"><div class="empty">' + h(T('لا زبائن بعد', 'No customers yet')) + '</div></div>');
  }
  function inRange() { return S.orders.filter(function (o) { return o.day >= S.from && o.day <= S.to; }); }
  function repHtml() {
    var list = inRange(), t = sum(list), by = {}, items = {};
    list.forEach(function (o) { var d = by[o.day] = by[o.day] || []; d.push(o); o.lines.forEach(function (l) { var k = l.item + '|' + l.unit; var x = items[k] = items[k] || { item: l.item, unit: l.unit, q: 0, v: 0 }; x.q += num(l.qty); x.v += num(l.qty) * num(l.price); }); });
    var days = Object.keys(by).sort().reverse(), its = Object.keys(items).map(function (k) { return items[k]; }).sort(function (a, b) { return b.v - a.v; });
    return '<div class="card"><div class="form"><label>' + h(T('من', 'From')) + '<input type="date" id="sl-from" data-sl="from" value="' + h(S.from) + '"></label><label>' + h(T('إلى', 'To')) + '<input type="date" id="sl-to" data-sl="to" value="' + h(S.to) + '"></label></div>' +
      '<div class="tabs"><button class="btn sm" data-act="sl-range" data-r="month">' + h(T('هذا الشهر', 'This month')) + '</button><button class="btn sm" data-act="sl-range" data-r="week">' + h(T('آخر 7 أيام', 'Last 7 days')) + '</button><button class="btn sm" data-act="sl-csv">' + h(T('تصدير Excel/CSV', 'Export CSV')) + '</button></div>' + summaryHtml(t) + '</div>' +
      '<div class="card"><b>' + h(T('حسب اليوم', 'By day')) + '</b>' + (days.map(function (d) { var x = sum(by[d]); return '<div class="sub" style="display:flex;justify-content:space-between;gap:6px;border-top:1px solid var(--bd);padding:4px 0"><span>' + h(d) + ' ' + h(dayName(d)) + ' · ' + x.n + '</span><span>' + h(T('بضاعة ', 'Goods ')) + h(money(x.goods)) + ' · <b class="ok">' + h(T('ربح ', 'Profit ')) + h(money(x.fee)) + '</b></span></div>'; }).join('') || '<div class="empty">—</div>') + '</div>' +
      '<div class="card"><b>' + h(T('الأصناف الأكثر مبيعاً', 'Top items')) + '</b>' + (its.slice(0, 15).map(function (x) { return '<div class="sub" style="display:flex;justify-content:space-between"><span>' + h(x.item) + ' · ' + h(qtyS(x.q)) + ' ' + h(x.unit) + '</span><b>' + h(money(x.v)) + '</b></div>'; }).join('') || '<div class="empty">—</div>') + '</div>';
  }

  /* ---------- نموذج الطلب ---------- */
  function newForm() { return { id: null, day: S.day, customer: '', fee: lsGet('sales_fee', '0'), paid: '', note: '', lines: [{ item: '', qty: '', unit: 'كغم', price: '' }] }; }
  function formTotals() { var f = S.form, g = f.lines.reduce(function (s, l) { return s + num(l.qty) * num(l.price); }, 0), t = g + num(f.fee); return { g: g, t: t, r: Math.max(0, t - num(f.paid)) }; }
  function totHtml() { var x = formTotals(); return h(T('البضاعة ', 'Goods ')) + '<b>' + h(money(x.g)) + '</b> + ' + h(T('توصيل ', 'Delivery ')) + '<b>' + h(money(S.form.fee)) + '</b> = ' + h(T('الإجمالي ', 'Total ')) + '<b style="font-size:18px">' + h(money(x.t)) + '</b> · ' + h(T('المتبقي ', 'Due ')) + '<b class="' + (x.r > 0 ? 'bad' : 'ok') + '">' + h(money(x.r)) + '</b>'; }
  function formHtml() {
    var f = S.form, fav = names('item').slice(0, 14);
    return '<div class="card"><h3>' + h(f.id ? T('تعديل طلب', 'Edit order') : T('طلب جديد', 'New order')) + '</h3><div class="form">' +
      '<label>' + h(T('اسم الزبون', 'Customer')) + '<input data-sf="customer" list="sl-dl-c" value="' + h(f.customer) + '" autocomplete="off"></label>' +
      '<label>' + h(T('التاريخ', 'Date')) + '<input type="date" data-sf="day" value="' + h(f.day) + '"></label></div>' +
      '<div class="sub" style="margin:8px 0 2px">' + h(T('الأصناف', 'Items')) + '</div>' +
      f.lines.map(function (l, i) {
        return '<div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr auto;gap:4px;align-items:center;margin:4px 0"><input placeholder="' + h(T('الصنف', 'Item')) + '" list="sl-dl-i" data-sl-l="' + i + ':item" value="' + h(l.item) + '" autocomplete="off">' +
          '<input type="number" inputmode="decimal" step="0.001" placeholder="' + h(T('الكمية', 'Qty')) + '" data-sl-l="' + i + ':qty" value="' + h(l.qty) + '">' +
          '<select data-sl-l="' + i + ':unit">' + UNITS.map(function (u) { return '<option' + (u === l.unit ? ' selected' : '') + '>' + h(u) + '</option>'; }).join('') + '</select>' +
          '<input type="number" inputmode="decimal" step="0.01" placeholder="' + h(T('سعر الوحدة', 'Unit price')) + '" data-sl-l="' + i + ':price" value="' + h(l.price) + '">' +
          '<button class="btn sm bad" data-act="sl-lrm" data-i="' + i + '" title="' + h(T('حذف السطر', 'Remove')) + '">✕</button></div>';
      }).join('') +
      '<div class="tabs"><button class="btn sm" data-act="sl-ladd">+ ' + h(T('صنف آخر', 'Add item')) + '</button></div>' +
      '<div class="sub" style="margin-top:6px">' + h(T('أصناف سريعة:', 'Quick items:')) + '</div><div class="tabs">' + fav.map(function (n) { return '<button class="btn sm" data-act="sl-quick" data-n="' + h(n) + '">' + h(n) + '</button>'; }).join('') + '</div>' +
      '<div class="form" style="margin-top:8px"><label>' + h(T('أجرة التوصيل / الزيادة (₪)', 'Delivery fee (₪)')) + '<input type="number" inputmode="decimal" step="0.01" data-sf="fee" value="' + h(f.fee) + '"></label>' +
      '<label>' + h(T('المقبوض الآن (₪)', 'Received now (₪)')) + '<input type="number" inputmode="decimal" step="0.01" data-sf="paid" value="' + h(f.paid) + '"></label>' +
      '<label style="grid-column:1/-1">' + h(T('ملاحظة', 'Note')) + '<input data-sf="note" value="' + h(f.note) + '"></label></div>' +
      '<div id="sl-tot" class="card" style="margin:8px 0">' + totHtml() + '</div>' +
      '<div class="tabs"><button class="btn pri" data-act="sl-save">' + h(T('حفظ', 'Save')) + '</button><button class="btn" data-act="sl-cancel">' + h(T('إلغاء', 'Cancel')) + '</button><button class="btn" data-act="sl-full">' + h(T('حفظ + مدفوع بالكامل', 'Save as fully paid')) + '</button></div></div>';
  }
  function updTot() { var e = $q('#sl-tot'); if (e && S.form) e.innerHTML = totHtml(); }
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t || !t.dataset) return;
    if (t.dataset.sf && S.form) { S.form[t.dataset.sf] = t.value; updTot(); }
    else if (t.dataset.slL && S.form) { var p = t.dataset.slL.split(':'); S.form.lines[Number(p[0])][p[1]] = t.value; updTot(); }
    else if (t.dataset.sl === 'q') { S.q = t.value; var pos = t.selectionStart; draw(); var q = document.getElementById('sl-q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) {} } }
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.dataset) return;
    if (t.dataset.slL && S.form) { var p = t.dataset.slL.split(':'); S.form.lines[Number(p[0])][p[1]] = t.value; updTot(); }
    else if (t.dataset.sl === 'date' && t.value) { S.day = t.value; draw(); }
    else if (t.dataset.sl === 'from' && t.value) { S.from = t.value; draw(); }
    else if (t.dataset.sl === 'to' && t.value) { S.to = t.value; draw(); }
  });

  /* ---------- حفظ ---------- */
  function guard(fn) { S.busy = true; S.err = ''; S.msg = ''; draw(); return Promise.resolve().then(fn).catch(function (e) { S.err = (e && e.message) || String(e); }).then(function () { S.busy = false; draw(); }); }
  function find(id) { return S.orders.filter(function (o) { return String(o.id) === String(id); })[0]; }
  function invoice(o) {
    return T('فاتورة', 'Invoice') + ' — ' + o.customer + ' — ' + o.day + '\n' + o.lines.map(function (l) { return '• ' + l.item + ' ' + qtyS(l.qty) + ' ' + l.unit + ' × ' + r2(l.price) + ' = ' + r2(num(l.qty) * num(l.price)) + ' ₪'; }).join('\n') +
      '\n' + T('التوصيل: ', 'Delivery: ') + r2(o.fee) + ' ₪\n' + T('الإجمالي: ', 'Total: ') + r2(total(o)) + ' ₪' + (num(o.paid) > 0 ? '\n' + T('المقبوض: ', 'Received: ') + r2(o.paid) + ' ₪' : '') + (rem(o) > 0 ? '\n' + T('المتبقي: ', 'Due: ') + r2(rem(o)) + ' ₪' : '\n' + T('مدفوع بالكامل ✔', 'Paid in full ✔'));
  }
  async function saveForm(full) {
    var f = S.form, cust = (f.customer || '').trim(); if (!cust) throw new Error(T('اكتب اسم الزبون', 'Enter the customer name'));
    var lines = f.lines.filter(function (l) { return (l.item || '').trim() || num(l.qty) || num(l.price); });
    if (!lines.length) throw new Error(T('أضف صنفاً واحداً على الأقل', 'Add at least one item'));
    for (var i = 0; i < lines.length; i++) { if (!(lines[i].item || '').trim() || !(num(lines[i].qty) > 0)) throw new Error(T('أكمل اسم الصنف والكمية في كل سطر', 'Each line needs an item and quantity')); }
    var ft = formTotals(), row = { day: f.day || today(), customer: cust, fee: Math.max(0, r2(f.fee)), paid: full ? r2(ft.t) : Math.max(0, r2(f.paid)), note: (f.note || '').trim() || null };
    var id = f.id;
    if (id) { var u = await sb().from('sales_orders').update(row).eq('id', id); if (u.error) throw u.error; var d = await sb().from('sales_lines').delete().eq('order_id', id); if (d.error) throw d.error; }
    else { var ins = await sb().from('sales_orders').insert(row).select('id').single(); if (ins.error) throw ins.error; id = ins.data.id; }
    var li = await sb().from('sales_lines').insert(lines.map(function (l) { return { order_id: id, item: l.item.trim(), qty: num(l.qty), unit: l.unit || 'كغم', price: Math.max(0, r2(l.price)) }; }));
    if (li.error) throw li.error;
    lsSet('sales_fee', String(row.fee)); S.day = row.day; S.form = null; S.tab = 'day'; S.open[id] = true; await fetchAll(); S.msg = T('✅ حُفظ الطلب', '✅ Order saved');
  }
  var ACTS = {
    'sl-tab': function (el) { S.tab = el.dataset.t; S.form = null; draw(); },
    'sl-refresh': function () { S.loaded = false; load(); },
    'sl-day': function (el) { var n = Number(el.dataset.n); S.day = n === 0 ? today() : addDays(S.day, n); draw(); },
    'sl-toggle': function (el) { S.open[el.dataset.id] = !S.open[el.dataset.id]; draw(); },
    'sl-ctoggle': function (el) { S.open['c:' + el.dataset.n] = !S.open['c:' + el.dataset.n]; draw(); },
    'sl-new': function () { S.form = newForm(); draw(); },
    'sl-cancel': function () { S.form = null; draw(); },
    'sl-ladd': function () { S.form.lines.push({ item: '', qty: '', unit: 'كغم', price: '' }); draw(); },
    'sl-lrm': function (el) { S.form.lines.splice(Number(el.dataset.i), 1); if (!S.form.lines.length) S.form.lines.push({ item: '', qty: '', unit: 'كغم', price: '' }); draw(); },
    'sl-quick': function (el) { var ls = S.form.lines, last = ls[ls.length - 1]; if (last && !last.item && !last.qty) last.item = el.dataset.n; else ls.push({ item: el.dataset.n, qty: '', unit: 'كغم', price: '' }); draw(); },
    'sl-edit': function (el) { var o = find(el.dataset.id); if (!o) return; S.form = { id: o.id, day: o.day, customer: o.customer, fee: String(o.fee), paid: String(o.paid), note: o.note || '', lines: o.lines.map(function (l) { return { item: l.item, qty: String(l.qty), unit: l.unit, price: String(l.price) }; }) }; draw(); window.scrollTo(0, 0); },
    'sl-save': function () { guard(function () { return saveForm(false); }); },
    'sl-full': function () { guard(function () { return saveForm(true); }); },
    'sl-del': function (el) { guard(async function () { var r = await sb().from('sales_orders').delete().eq('id', el.dataset.id); if (r.error) throw r.error; await fetchAll(); }); },
    'sl-payall': function (el) { var o = find(el.dataset.id); if (!o) return; guard(async function () { var r = await sb().from('sales_orders').update({ paid: r2(total(o)) }).eq('id', o.id); if (r.error) throw r.error; await fetchAll(); }); },
    'sl-copy': function (el) { var o = find(el.dataset.id); if (!o) return; var t = invoice(o); try { navigator.clipboard.writeText(t).then(function () { toast_(T('نُسخت الفاتورة', 'Copied')); }, function () { window.prompt(T('انسخ الفاتورة', 'Copy'), t); }); } catch (e) { window.prompt(T('انسخ الفاتورة', 'Copy'), t); } },
    'sl-wa': function (el) { var o = find(el.dataset.id); if (o) window.open('https://wa.me/?text=' + encodeURIComponent(invoice(o)), '_blank', 'noopener'); },
    'sl-cpay': function (el) {
      var name = el.dataset.n, inp = document.getElementById('sl-pay-' + name), amt = r2(inp && inp.value); if (!(amt > 0)) { S.err = T('اكتب مبلغ الدفعة', 'Enter the amount'); return draw(); }
      var unpaid = S.orders.filter(function (o) { return o.customer.trim() === name && rem(o) > 0; }).sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.id - b.id; });
      guard(async function () { var left = amt; for (var i = 0; i < unpaid.length && left > 0; i++) { var o = unpaid[i], take = Math.min(left, rem(o)); var r = await sb().from('sales_orders').update({ paid: r2(num(o.paid) + take) }).eq('id', o.id); if (r.error) throw r.error; left = r2(left - take); }
        await fetchAll(); S.msg = T('✅ سُجّلت الدفعة', '✅ Payment recorded') + (left > 0 ? T(' (زاد ' + money(left) + ' عن الديون)', ' (' + money(left) + ' exceeded debts)') : ''); });
    },
    'sl-range': function (el) { var r = el.dataset.r; S.to = today(); S.from = r === 'week' ? addDays(today(), -6) : monthStart(); draw(); },
    'sl-csv': function () {
      var rows = [[T('التاريخ', 'Date'), T('الزبون', 'Customer'), T('الأصناف', 'Items'), T('ثمن البضاعة', 'Goods'), T('التوصيل', 'Delivery'), T('الإجمالي', 'Total'), T('المقبوض', 'Received'), T('المتبقي', 'Due')]];
      inRange().slice().reverse().forEach(function (o) { rows.push([o.day, o.customer, o.lines.map(function (l) { return l.item + ' ' + qtyS(l.qty) + ' ' + l.unit; }).join(' + '), r2(goods(o)), r2(o.fee), r2(total(o)), r2(o.paid), rem(o)]); });
      var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })); a.download = 'sales-' + S.from + '_' + S.to + '.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  };
  window.EXTRA_ACT = window.EXTRA_ACT || {};
  Object.keys(ACTS).forEach(function (k) { window.EXTRA_ACT[k] = ACTS[k]; });
})();
