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
  var S = { tab: 'day', day: today(), orders: [], pays: [], loaded: false, busy: false, err: '', form: null, from: monthStart(), to: today(), q: '', open: {}, msg: '' };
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
    var pr = await sb().from('sales_pays').select('*').order('day', { ascending: true }).order('id', { ascending: true }).limit(20000);
    if (pr.error) throw pr.error; S.pays = pr.data || [];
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

  /* ---------- الدفعات وكشف الحساب ---------- */
  function find(id) { return S.orders.filter(function (o) { return String(o.id) === String(id); })[0]; }
  function payList() {
    var by = {}, out = [];
    S.pays.forEach(function (p) { by[p.order_id] = (by[p.order_id] || 0) + num(p.amount); var o = find(p.order_id); out.push({ id: p.id, order_id: p.order_id, customer: o ? o.customer.trim() : p.customer, amount: num(p.amount), day: p.day, note: p.note }); });
    S.orders.forEach(function (o) { var d = r2(num(o.paid) - (by[o.id] || 0)); if (Math.abs(d) > 0.004) out.push({ id: 's' + o.id, order_id: o.id, customer: o.customer.trim(), amount: d, day: o.day, note: T('مقبوض عند الطلب', 'Received with the order') }); });
    return out.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : String(a.id) < String(b.id) ? -1 : 1; });
  }
  async function logPay(o, amount, day, note) {
    if (Math.abs(amount) < 0.005) return;
    var r = await sb().from('sales_pays').insert({ order_id: o, customer: (find(o) || {}).customer || '-', amount: r2(amount), day: day || today(), note: note || null });
    if (r.error) throw r.error;
  }
  function stmt(name) {
    var os = S.orders.filter(function (o) { return o.customer.trim() === name; }), ids = os.map(function (o) { return o.id; }), ev = [];
    os.forEach(function (o) { ev.push({ day: o.day, k: 0, id: o.id, desc: T('طلب: ', 'Order: ') + o.lines.map(function (l) { return l.item + ' ' + qtyS(l.qty) + ' ' + l.unit; }).join('، ') + (num(o.fee) ? T(' + توصيل ', ' + delivery ') + r2(o.fee) : ''), debit: r2(total(o)), credit: 0 }); });
    payList().filter(function (p) { return ids.indexOf(p.order_id) > -1; }).forEach(function (p) { ev.push({ day: p.day, k: 1, id: p.id, desc: (p.amount < 0 ? T('تصحيح: ', 'Correction: ') : T('دفعة: ', 'Payment: ')) + (p.note || ''), debit: p.amount < 0 ? -p.amount : 0, credit: p.amount > 0 ? p.amount : 0 }); });
    ev.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.k - b.k; });
    var bal = 0; ev.forEach(function (e) { bal = r2(bal + e.debit - e.credit); e.bal = bal; });
    return { name: name, rows: ev, bal: bal, debit: r2(ev.reduce(function (s, e) { return s + e.debit; }, 0)), credit: r2(ev.reduce(function (s, e) { return s + e.credit; }, 0)) };
  }
  function debtors() {
    var g = {}; S.orders.forEach(function (o) { var k = o.customer.trim(); var x = g[k] = g[k] || { name: k, n: 0, total: 0, paid: 0, rem: 0, since: '' }; x.n++; x.total += total(o); x.paid += num(o.paid); var r = rem(o); x.rem += r; if (r > 0 && (!x.since || o.day < x.since)) x.since = o.day; });
    return Object.keys(g).map(function (k) { return g[k]; }).filter(function (x) { return x.rem > 0.004; }).sort(function (a, b) { return b.rem - a.rem; });
  }

  /* ---------- التصدير: Word / Excel ---------- */
  function saveBlob(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    var srcs = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'];
    return srcs.reduce(function (prev, src) { return prev.catch(function () { return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = src; sc.onload = function () { window.XLSX ? res() : rej(); }; sc.onerror = rej; document.head.appendChild(sc); }); }); }, Promise.reject());
  }
  function tbl(head, rows, foot) {
    var td = function (c, tag) { return '<' + tag + ' style="border:1px solid #888;padding:4px 8px;' + (tag === 'th' ? 'background:#e6f2ee;' : '') + '">' + h(c) + '</' + tag + '>'; };
    return '<table style="border-collapse:collapse;width:100%;margin:6px 0 14px"><tr>' + head.map(function (c) { return td(c, 'th'); }).join('') + '</tr>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return td(c, 'td'); }).join('') + '</tr>'; }).join('') + (foot ? '<tr>' + foot.map(function (c) { return td(c, 'th'); }).join('') + '</tr>' : '') + '</table>';
  }
  function docHtml(title, body) { return '<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>' + h(title) + '</title></head><body style="font-family:Arial,Tahoma,sans-serif;direction:rtl"><h1 style="color:#0b6b73">' + h(title) + '</h1>' + body + '</body></html>'; }
  function repData() {
    var list = inRange(), t = sum(list), all = sum(S.orders), by = {}, items = {}, cu = {};
    list.forEach(function (o) {
      (by[o.day] = by[o.day] || []).push(o);
      var c = cu[o.customer.trim()] = cu[o.customer.trim()] || []; c.push(o);
      o.lines.forEach(function (l) { var k = l.item + '|' + l.unit, x = items[k] = items[k] || { item: l.item, unit: l.unit, q: 0, v: 0 }; x.q += num(l.qty); x.v += num(l.qty) * num(l.price); });
    });
    var dueAll = {}; debtors().forEach(function (d) { dueAll[d.name] = d; });
    var days = Object.keys(by).sort().map(function (d) { var x = sum(by[d]); return [d, dayName(d), x.n, r2(x.goods), r2(x.fee), r2(x.total), r2(x.paid), r2(x.rem)]; });
    var orders = list.slice().sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.id - b.id; }).map(function (o) { return [o.day, o.customer, o.lines.map(function (l) { return l.item + ' ' + qtyS(l.qty) + ' ' + l.unit + ' × ' + r2(l.price); }).join(' + '), r2(goods(o)), r2(o.fee), r2(total(o)), r2(o.paid), rem(o), o.note || '']; });
    var custs = Object.keys(cu).sort().map(function (k) { var x = sum(cu[k]); return [k, x.n, r2(x.goods), r2(x.fee), r2(x.total), r2(x.paid), r2(x.rem), r2((dueAll[k] || { rem: 0 }).rem)]; });
    var debts = debtors().map(function (d) { return [d.name, d.n, r2(d.total), r2(d.paid), r2(d.rem), d.since]; });
    var pays = payList().filter(function (p) { return p.day >= S.from && p.day <= S.to; }).map(function (p) { return [p.day, p.customer, r2(p.amount), p.note || '']; });
    var its = Object.keys(items).map(function (k) { return items[k]; }).sort(function (a, b) { return b.v - a.v; }).map(function (x) { return [x.item, x.unit, r2(x.q), r2(x.v)]; });
    var summary = [[T('الفترة', 'Period'), S.from + ' → ' + S.to], [T('عدد الطلبات', 'Orders'), t.n], [T('ثمن البضاعة', 'Goods'), r2(t.goods)], [T('أجور التوصيل (الربح)', 'Delivery fees (profit)'), r2(t.fee)], [T('الإجمالي', 'Total'), r2(t.total)], [T('المقبوض', 'Received'), r2(t.paid)], [T('المتبقي من طلبات الفترة', 'Outstanding from this period'), r2(t.rem)], [T('إجمالي الديون القائمة على الزبائن حتى اليوم', 'All outstanding debts to date'), r2(all.rem)], [T('عدد الزبائن المدينين', 'Customers with debt'), debts.length]];
    return { summary: summary, days: days, orders: orders, custs: custs, debts: debts, pays: pays, its: its, t: t, all: all };
  }
  var H = {
    days: function () { return [T('التاريخ', 'Date'), T('اليوم', 'Day'), T('الطلبات', 'Orders'), T('البضاعة', 'Goods'), T('التوصيل (ربح)', 'Delivery'), T('الإجمالي', 'Total'), T('المقبوض', 'Received'), T('المتبقي', 'Due')]; },
    orders: function () { return [T('التاريخ', 'Date'), T('الزبون', 'Customer'), T('الأصناف', 'Items'), T('البضاعة', 'Goods'), T('التوصيل', 'Delivery'), T('الإجمالي', 'Total'), T('المقبوض', 'Received'), T('المتبقي', 'Due'), T('ملاحظة', 'Note')]; },
    custs: function () { return [T('الزبون', 'Customer'), T('الطلبات', 'Orders'), T('البضاعة', 'Goods'), T('التوصيل', 'Delivery'), T('الإجمالي', 'Total'), T('المقبوض', 'Received'), T('المتبقي من الفترة', 'Due (period)'), T('إجمالي دينه الحالي', 'Current total debt')]; },
    debts: function () { return [T('الزبون', 'Customer'), T('الطلبات', 'Orders'), T('إجمالي الطلبات', 'Total orders'), T('المدفوع', 'Paid'), T('الدين المتبقي', 'Debt'), T('أقدم دين منذ', 'Oldest debt since')]; },
    pays: function () { return [T('التاريخ', 'Date'), T('الزبون', 'Customer'), T('المبلغ', 'Amount'), T('ملاحظة', 'Note')]; },
    its: function () { return [T('الصنف', 'Item'), T('الوحدة', 'Unit'), T('الكمية', 'Qty'), T('القيمة', 'Value')]; }
  };
  async function reportXlsx() {
    var D = repData(); await loadXlsx(); var X = window.XLSX, wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    function add(name, aoa, w) { var ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = (w || []).map(function (x) { return { wch: x }; }); X.utils.book_append_sheet(wb, ws, name); }
    add(T('ملخص', 'Summary'), [[T('تقرير المبيعات', 'Sales report'), '']].concat(D.summary), [42, 28]);
    add(T('حسب اليوم', 'By day'), [H.days()].concat(D.days), [12, 10, 8, 10, 12, 10, 10, 10]);
    add(T('الطلبات', 'Orders'), [H.orders()].concat(D.orders), [12, 18, 46, 10, 10, 10, 10, 10, 20]);
    add(T('الزبائن', 'Customers'), [H.custs()].concat(D.custs), [20, 8, 10, 10, 10, 10, 14, 16]);
    add(T('الديون القائمة', 'Debts'), [H.debts()].concat(D.debts, [[T('الإجمالي', 'Total'), '', '', '', r2(D.all.rem), '']]), [20, 8, 14, 12, 14, 14]);
    add(T('الدفعات', 'Payments'), [H.pays()].concat(D.pays), [12, 20, 10, 28]);
    add(T('الأصناف', 'Items'), [H.its()].concat(D.its), [20, 10, 10, 12]);
    X.writeFile(wb, 'sales-report-' + S.from + '_' + S.to + '.xlsx');
  }
  function reportWord() {
    var D = repData();
    var body = '<h2>' + h(T('الملخص', 'Summary')) + '</h2>' + tbl([T('البند', 'Item'), T('القيمة', 'Value')], D.summary) +
      '<h2>' + h(T('الديون القائمة على الزبائن', 'Outstanding customer debts')) + '</h2>' + (D.debts.length ? tbl(H.debts(), D.debts, [T('الإجمالي', 'Total'), '', '', '', r2(D.all.rem), '']) : '<p>' + h(T('لا ديون', 'No debts')) + '</p>') +
      '<h2>' + h(T('حسب اليوم', 'By day')) + '</h2>' + tbl(H.days(), D.days, [T('المجموع', 'Total'), '', D.t.n, r2(D.t.goods), r2(D.t.fee), r2(D.t.total), r2(D.t.paid), r2(D.t.rem)]) +
      '<h2>' + h(T('تفاصيل الطلبات', 'Order details')) + '</h2>' + tbl(H.orders(), D.orders) +
      '<h2>' + h(T('الزبائن', 'Customers')) + '</h2>' + tbl(H.custs(), D.custs) +
      '<h2>' + h(T('الدفعات المستلمة', 'Payments received')) + '</h2>' + (D.pays.length ? tbl(H.pays(), D.pays) : '<p>—</p>') +
      '<h2>' + h(T('الأصناف', 'Items')) + '</h2>' + tbl(H.its(), D.its);
    saveBlob('sales-report-' + S.from + '_' + S.to + '.doc', new Blob(['\uFEFF', docHtml(T('تقرير المبيعات: ', 'Sales report: ') + S.from + ' → ' + S.to, body)], { type: 'application/msword;charset=utf-8' }));
  }
  function stmtHead() { return [T('التاريخ', 'Date'), T('البيان', 'Description'), T('عليه (مدين)', 'Debit'), T('له (دفعة)', 'Credit'), T('الرصيد', 'Balance')]; }
  function stmtRows(st) { return st.rows.map(function (e) { return [e.day, e.desc, e.debit ? r2(e.debit) : '', e.credit ? r2(e.credit) : '', e.bal]; }); }
  function stmtWord(name) {
    var st = stmt(name);
    var body = '<p>' + h(T('تاريخ الكشف: ', 'Statement date: ')) + h(today()) + '</p>' + tbl(stmtHead(), stmtRows(st), [T('الإجمالي', 'Total'), '', r2(st.debit), r2(st.credit), st.bal]) +
      '<p style="font-size:18px"><b>' + h(st.bal > 0 ? T('المتبقي في ذمّته: ', 'Balance due: ') + r2(st.bal) + ' ₪' : T('لا ديون — الحساب مسدَّد', 'No debt — settled')) + '</b></p>' +
      '<table style="width:100%;margin-top:40px"><tr><td>' + h(T('توقيع الزبون: ____________', 'Customer signature: ________')) + '</td><td>' + h(T('توقيع المندوب: ____________', 'Salesperson signature: ________')) + '</td></tr></table>';
    saveBlob('statement-' + name.replace(/[^\w\u0600-\u06FF]+/g, '_') + '-' + today() + '.doc', new Blob(['\uFEFF', docHtml(T('كشف حساب الزبون: ', 'Customer statement: ') + name, body)], { type: 'application/msword;charset=utf-8' }));
  }
  async function stmtXlsx(name) {
    var st = stmt(name); await loadXlsx(); var X = window.XLSX, wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    var ws = X.utils.aoa_to_sheet([[T('كشف حساب: ', 'Statement: ') + name], [stmtHead()[0], stmtHead()[1], stmtHead()[2], stmtHead()[3], stmtHead()[4]]].concat(stmtRows(st), [[T('الإجمالي', 'Total'), '', r2(st.debit), r2(st.credit), st.bal]]));
    ws['!cols'] = [{ wch: 12 }, { wch: 60 }, { wch: 12 }, { wch: 12 }, { wch: 12 }]; X.utils.book_append_sheet(wb, ws, T('كشف الحساب', 'Statement'));
    X.writeFile(wb, 'statement-' + name.replace(/[^\w\u0600-\u06FF]+/g, '_') + '-' + today() + '.xlsx');
  }
  function stmtText(name) { var st = stmt(name); return T('كشف حساب: ', 'Statement: ') + name + '\n' + st.rows.map(function (e) { return e.day + ' | ' + e.desc + ' | ' + (e.debit ? '+' + r2(e.debit) : '-' + r2(e.credit)) + ' | ' + e.bal; }).join('\n') + '\n' + (st.bal > 0 ? T('المتبقي: ', 'Due: ') + r2(st.bal) + ' ₪' : T('الحساب مسدَّد ✔', 'Settled ✔')); }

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
          (op ? '<div style="margin-top:6px">' + (c.t.rem > 0 ? '<div class="tabs"><input type="number" inputmode="decimal" step="0.01" id="sl-pay-' + h(c.name) + '" placeholder="' + h(T('مبلغ الدفعة', 'Payment amount')) + '" style="width:120px"><input type="date" id="sl-pd-' + h(c.name) + '" value="' + h(today()) + '" style="width:auto"><input id="sl-pn-' + h(c.name) + '" placeholder="' + h(T('ملاحظة (اختياري)', 'Note (optional)')) + '" style="width:150px"><button class="btn sm pri" data-act="sl-cpay" data-n="' + h(c.name) + '">' + h(T('تسجيل دفعة (تُوزَّع على الأقدم)', 'Record payment (oldest first)')) + '</button></div>' : '') +
            stmtHtml(c.name) + '</div>' : '') + '</div>';
      }).join('') || '<div class="card"><div class="empty">' + h(T('لا زبائن بعد', 'No customers yet')) + '</div></div>');
  }
  function stmtHtml(name) {
    var st = stmt(name);
    return '<div class="sub" style="margin-top:8px"><b>' + h(T('كشف الحساب', 'Statement')) + '</b></div><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:var(--bg2,#eef5f3)">' + stmtHead().map(function (c) { return '<th style="padding:3px 6px;text-align:start">' + h(c) + '</th>'; }).join('') + '</tr>' +
      stmtRows(st).map(function (r) { return '<tr style="border-top:1px solid var(--bd)">' + r.map(function (c, i) { return '<td style="padding:3px 6px;' + (i === 4 ? 'font-weight:700' : '') + '">' + h(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
      '<div style="margin:6px 0"><b class="' + (st.bal > 0 ? 'bad' : 'ok') + '">' + h(st.bal > 0 ? T('المتبقي: ', 'Due: ') + money(st.bal) : T('الحساب مسدَّد ✔', 'Settled ✔')) + '</b></div>' +
      '<div class="tabs"><button class="btn sm" data-act="sl-sw" data-n="' + h(name) + '">📄 Word</button><button class="btn sm" data-act="sl-sx" data-n="' + h(name) + '">📊 Excel</button><button class="btn sm" data-act="sl-scopy" data-n="' + h(name) + '">' + h(T('نسخ', 'Copy')) + '</button><button class="btn sm" data-act="sl-swa" data-n="' + h(name) + '">WhatsApp</button></div>';
  }
  function inRange() { return S.orders.filter(function (o) { return o.day >= S.from && o.day <= S.to; }); }
  function repHtml() {
    var list = inRange(), t = sum(list), by = {}, items = {};
    list.forEach(function (o) { var d = by[o.day] = by[o.day] || []; d.push(o); o.lines.forEach(function (l) { var k = l.item + '|' + l.unit; var x = items[k] = items[k] || { item: l.item, unit: l.unit, q: 0, v: 0 }; x.q += num(l.qty); x.v += num(l.qty) * num(l.price); }); });
    var days = Object.keys(by).sort().reverse(), its = Object.keys(items).map(function (k) { return items[k]; }).sort(function (a, b) { return b.v - a.v; });
    return '<div class="card"><div class="form"><label>' + h(T('من', 'From')) + '<input type="date" id="sl-from" data-sl="from" value="' + h(S.from) + '"></label><label>' + h(T('إلى', 'To')) + '<input type="date" id="sl-to" data-sl="to" value="' + h(S.to) + '"></label></div>' +
      '<div class="tabs"><button class="btn sm" data-act="sl-range" data-r="month">' + h(T('هذا الشهر', 'This month')) + '</button><button class="btn sm" data-act="sl-range" data-r="week">' + h(T('آخر 7 أيام', 'Last 7 days')) + '</button><button class="btn sm pri" data-act="sl-xlsx">📊 Excel</button><button class="btn sm pri" data-act="sl-word">📄 Word</button><button class="btn sm" data-act="sl-csv">CSV</button></div>' + summaryHtml(t) + '</div>' +
      '<div class="card"><b>' + h(T('الديون القائمة على الزبائن (حتى اليوم)', 'Outstanding debts (to date)')) + '</b>' + (debtors().map(function (d) { return '<div class="sub" style="display:flex;justify-content:space-between;border-top:1px solid var(--bd);padding:4px 0"><span>' + h(d.name) + ' · ' + h(T('منذ ', 'since ')) + h(d.since) + '</span><b class="bad">' + h(money(d.rem)) + '</b></div>'; }).join('') || '<div class="empty">' + h(T('لا ديون 🎉', 'No debts 🎉')) + '</div>') + '</div>' +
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
    var id = f.id, oldPaid = f.id ? num((find(f.id) || {}).paid) : 0;
    if (id) { var u = await sb().from('sales_orders').update(row).eq('id', id); if (u.error) throw u.error; var d = await sb().from('sales_lines').delete().eq('order_id', id); if (d.error) throw d.error; }
    else { var ins = await sb().from('sales_orders').insert(row).select('id').single(); if (ins.error) throw ins.error; id = ins.data.id; }
    var li = await sb().from('sales_lines').insert(lines.map(function (l) { return { order_id: id, item: l.item.trim(), qty: num(l.qty), unit: l.unit || 'كغم', price: Math.max(0, r2(l.price)) }; }));
    if (li.error) throw li.error;
    S.orders.push({ id: id, customer: cust, paid: 0, lines: [] });
    if (!f.id && row.paid > 0) await logPay(id, row.paid, row.day, T('مقبوض عند الطلب', 'Received with the order'));
    else if (f.id && Math.abs(row.paid - oldPaid) > 0.004) await logPay(id, row.paid - oldPaid, today(), row.paid > oldPaid ? T('دفعة (تعديل الطلب)', 'Payment (order edit)') : T('تصحيح المقبوض', 'Paid correction'));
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
    'sl-payall': function (el) { var o = find(el.dataset.id); if (!o) return; guard(async function () { var d = r2(total(o) - num(o.paid)); var r = await sb().from('sales_orders').update({ paid: r2(total(o)) }).eq('id', o.id); if (r.error) throw r.error; await logPay(o.id, d, today(), T('سداد كامل المتبقي', 'Settled in full')); await fetchAll(); }); },
    'sl-copy': function (el) { var o = find(el.dataset.id); if (!o) return; var t = invoice(o); try { navigator.clipboard.writeText(t).then(function () { toast_(T('نُسخت الفاتورة', 'Copied')); }, function () { window.prompt(T('انسخ الفاتورة', 'Copy'), t); }); } catch (e) { window.prompt(T('انسخ الفاتورة', 'Copy'), t); } },
    'sl-wa': function (el) { var o = find(el.dataset.id); if (o) window.open('https://wa.me/?text=' + encodeURIComponent(invoice(o)), '_blank', 'noopener'); },
    'sl-cpay': function (el) {
      var name = el.dataset.n, inp = document.getElementById('sl-pay-' + name), amt = r2(inp && inp.value), pdi = document.getElementById('sl-pd-' + name), pni = document.getElementById('sl-pn-' + name), pday = (pdi && pdi.value) || today(), pnote = ((pni && pni.value) || '').trim(); if (!(amt > 0)) { S.err = T('اكتب مبلغ الدفعة', 'Enter the amount'); return draw(); }
      var unpaid = S.orders.filter(function (o) { return o.customer.trim() === name && rem(o) > 0; }).sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.id - b.id; });
      guard(async function () { var left = amt; for (var i = 0; i < unpaid.length && left > 0; i++) { var o = unpaid[i], take = Math.min(left, rem(o)); var r = await sb().from('sales_orders').update({ paid: r2(num(o.paid) + take) }).eq('id', o.id); if (r.error) throw r.error; await logPay(o.id, take, pday, pnote || T('دفعة', 'Payment')); left = r2(left - take); }
        await fetchAll(); S.msg = T('✅ سُجّلت الدفعة', '✅ Payment recorded') + (left > 0 ? T(' (زاد ' + money(left) + ' عن الديون)', ' (' + money(left) + ' exceeded debts)') : ''); });
    },
    'sl-range': function (el) { var r = el.dataset.r; S.to = today(); S.from = r === 'week' ? addDays(today(), -6) : monthStart(); draw(); },
    'sl-xlsx': function () { guard(function () { return reportXlsx().catch(function (e) { throw new Error(T('تعذّر تحميل مكتبة Excel (تحتاج إنترنت). استخدم Word أو CSV.', 'Could not load the Excel library (needs internet). Use Word or CSV.')); }); }); },
    'sl-word': function () { reportWord(); },
    'sl-sw': function (el) { stmtWord(el.dataset.n); },
    'sl-sx': function (el) { guard(function () { return stmtXlsx(el.dataset.n).catch(function () { throw new Error(T('تعذّر تحميل مكتبة Excel. استخدم Word.', 'Excel library unavailable. Use Word.')); }); }); },
    'sl-scopy': function (el) { var t = stmtText(el.dataset.n); try { navigator.clipboard.writeText(t).then(function () { toast_(T('نُسخ كشف الحساب', 'Copied')); }, function () { window.prompt(T('انسخ', 'Copy'), t); }); } catch (e) { window.prompt(T('انسخ', 'Copy'), t); } },
    'sl-swa': function (el) { window.open('https://wa.me/?text=' + encodeURIComponent(stmtText(el.dataset.n)), '_blank', 'noopener'); },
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
