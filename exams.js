/* الاختبارات: اختيار من متعدد + تبرير نصي يُقيَّم بالذكاء الاصطناعي ثم يعتمده المدرّس.
   تبويب داخل «التواصل» (comm.js يوفّر window.COMM_API). يعتمد على exams.sql ودالة grade-justification. */
(function () {
  'use strict';
  var A = null;
  function api() { return A || (A = window.COMM_API || null); }
  function T(a, e) { var x = api(); return x && !x.ar() ? e : a; }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $q(s) { return document.querySelector(s); }
  function rpc(n, a) { return api().rpc(n, a); }
  /* إعادة المحاولة عند ازدحام الشبكة/الخادم (ليس عند رفض صريح): 3 محاولات بتأخير عشوائي متصاعد */
  async function rpcRetry(n, a) {
    var last;
    for (var i = 0; i < 4; i++) {
      try { return await rpc(n, a); } catch (e) {
        last = e; var m = String((e && e.message) || e);
        if (!/fetch|network|timeout|timed out|503|502|504|429|failed|load/i.test(m) || /not allowed|closed|finished/i.test(m)) throw e;
        await new Promise(function (r) { setTimeout(r, 800 * (i + 1) + Math.random() * 1500); });
      }
    }
    throw last;
  }
  function db() { return api().sb(); }
  function num(x, d) { var n = Number(String(x == null ? '' : x).replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 1632; }).replace('٫', '.').replace(',', '.')); return isFinite(n) && String(x).trim() !== '' ? n : d; }
  function r2(n) { return Math.round(Number(n) * 100) / 100; }
  function dtv(iso) { if (!iso) return ''; var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function fdt(iso) { if (!iso) return '—'; try { return new Date(iso).toLocaleString(api().ar() ? 'ar' : 'en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; } }
  function fdl(iso) { if (!iso) return ''; try { return new Date(iso).toLocaleString(api().ar() ? 'ar' : 'en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return iso; } }
  function ftm(iso) { if (!iso) return ''; try { return new Date(iso).toLocaleTimeString(api().ar() ? 'ar' : 'en', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return iso; } }
  function cdText(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60, p = [];
    var pl = function (n, one, two, few, many) { return n === 1 ? '1 ' + one : n === 2 ? two : n >= 3 && n <= 10 ? n + ' ' + few : n + ' ' + many; };
    if (api().ar()) { if (d) p.push(pl(d, 'يوم', 'يومان', 'أيام', 'يوماً')); if (hh) p.push(pl(hh, 'ساعة', 'ساعتان', 'ساعات', 'ساعة')); if (!d && m) p.push(pl(m, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة')); if (!d && !hh) p.push(pl(x, 'ثانية', 'ثانيتان', 'ثوانٍ', 'ثانية')); return p.join(' و') || 'الآن'; }
    if (d) p.push(d + 'd'); if (hh) p.push(hh + 'h'); if (!d && m) p.push(m + 'm'); if (!d && !hh) p.push(x + 's'); return p.join(' ') || 'now';
  }
  function cdEl(ts, k) { var l = ts - Date.now(); return '<b data-xm-cd="' + ts + '" data-xm-k="' + k + '">' + h(cdText(l)) + '</b>'; }
  /* لافتة الموعد: حسب حالة الاختبار (لم يبدأ / متاح / قيد الحل / انتهى الموعد / سُلّم) */
  function bannerHtml(e) {
    var o = e.opens_at ? Date.parse(e.opens_at) : null, c = e.closes_at ? Date.parse(e.closes_at) : null, st = e.state, when = '';
    if (e.opens_at || e.closes_at) when = '<div style="margin-top:4px">📅 ' + h(T('موعد الاختبار: ', 'Exam time: ')) + '<b>' + h(e.opens_at ? fdl(e.opens_at) : '') + '</b>' + (e.closes_at ? h(T(' · ينتهي ', ' · ends ')) + '<b>' + h(ftm(e.closes_at)) + '</b>' : '') + '</div>';
    var box = function (cls, ic, line) { return '<div class="xm-bn ' + cls + '"><div>' + ic + ' ' + line + '</div>' + when + '</div>'; };
    if (st === 'upcoming' && o) return box('warn', '⏳', '<b>' + h(T('لم يحن موعد الاختبار بعد.', 'The exam has not started yet.')) + '</b> ' + h(T('يبدأ بعد ', 'Starts in ')) + cdEl(o, 'open'));
    if (st === 'open') return box('ok', '✅', '<b>' + h(T('الاختبار متاح الآن.', 'The exam is open now.')) + '</b>' + (c ? ' ' + h(T('ينتهي الموعد بعد ', 'Closes in ')) + cdEl(c, 'close') : ''));
    if (st === 'in_progress') return box('ok', '📝', '<b>' + h(T('لديك محاولة قيد الحل، تابعها الآن.', 'You have an attempt in progress. Continue now.')) + '</b>' + (c ? ' ' + h(T('ينتهي الموعد بعد ', 'Closes in ')) + cdEl(c, 'close') : ''));
    if (st === 'closed') return box('bad', '⛔', '<b>' + h(T('انتهى موعد الاختبار.', 'The exam time is over.')) + '</b> ' + h(e.attempt_id ? T('سُجّلت إجاباتك التي أرسلتها قبل انتهاء الموعد.', 'Answers you submitted before the deadline were saved.') : T('لم يعد بالإمكان الدخول إليه. إن فاتك لعذر قاهر فتواصل مع المدرّس.', 'It can no longer be started. If you missed it for a valid reason, contact the instructor.')));
    if (st === 'finished') return box('ok', '✓', '<b>' + h(T('سلّمت الاختبار.', 'You submitted the exam.')) + '</b> ' + h(e.released ? T('نتيجتك متاحة.', 'Your result is available.') : T('ستظهر نتيجتك بعد مراجعة المدرّس واعتمادها.', 'Your result appears after the instructor reviews it.')));
    return '';
  }
  function mmss(s) { s = Math.max(0, Math.floor(s)); var m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0'); }
  function LET(i) { return String.fromCharCode(65 + i); }

  var css = document.createElement('style');
  css.textContent = '.xm-bn{border-radius:10px;padding:8px 12px;margin-top:8px;line-height:1.8}.xm-bn.warn{background:rgba(217,119,6,.14);border:1px solid #d97706}.xm-bn.ok{background:rgba(21,128,61,.12);border:1px solid #15803d}.xm-bn.bad{background:rgba(185,28,28,.12);border:1px solid #b91c1c}' + '.xm-q{font-size:17px;line-height:1.7;margin:8px 0}.xm-opt{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--bd,#ccc);border-radius:10px;margin:6px 0;cursor:pointer}.xm-opt.on{border-color:var(--accent,#2563eb);background:var(--accent-soft,#dbeafe)}' +
    '.xm-opt input{margin-top:5px}.xm-timer{display:flex;gap:12px;flex-wrap:wrap;font-weight:700}.xm-timer span{background:var(--card-2,rgba(127,127,127,.12));padding:4px 10px;border-radius:99px}.xm-timer .lo{background:var(--bad,#c0392b);color:#fff}' +
    '.xm-just{width:100%;min-height:110px}.xm-bar{height:6px;background:var(--card-2,rgba(127,127,127,.2));border-radius:99px;overflow:hidden;margin:6px 0}.xm-bar i{display:block;height:100%;background:var(--accent,#2563eb)}' +
    '.xm-rv{border:1px solid var(--bd,#ccc);border-radius:12px;padding:12px;margin:10px 0}.xm-rv.nr{border-color:#d97706}.xm-flag{display:inline-block;background:#fde68a;color:#78350f;border-radius:99px;font-size:12px;padding:1px 8px;margin:2px}' +
    '.xm-nav{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.xm-nb{min-width:38px;height:38px;padding:0 6px;border-radius:8px;border:1px solid var(--bd,#999);background:transparent;color:inherit;position:relative;cursor:pointer;font-weight:700}.xm-nb.ok{background:rgba(21,128,61,.22);border-color:#15803d}.xm-nb.part{background:rgba(217,119,6,.22);border-color:#d97706}.xm-nb.cur{outline:3px solid var(--accent,#2563eb);outline-offset:1px}.xm-nb.fl::after{content:"🚩";position:absolute;top:-9px;inset-inline-end:-5px;font-size:12px}.xm-leg{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.xm-leg .xm-nb{min-width:18px;height:18px;display:inline-block;cursor:default}.xm-fq .xm-q{margin:8px 0}' +
    '.xm-ok{color:#15803d}.xm-no{color:#b91c1c}.xm-kv{font-size:13px;color:var(--muted)}.xm-ed .row{align-items:flex-start}.xm-chips{display:flex;flex-wrap:wrap;gap:6px}.xm-chips label{border:1px solid var(--bd,#ccc);border-radius:99px;padding:3px 10px;cursor:pointer}';
  document.head.appendChild(css);

  var css2 = document.createElement('style');
  css2.textContent = '.xm-shell{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:14px;align-items:start}.xm-side{position:sticky;top:8px}' +
    '@media(max-width:820px){.xm-shell{grid-template-columns:1fr}.xm-side{order:-1;position:static}}' +
    '.xm-tbar{display:flex;gap:8px 14px;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:10px 14px;border:1px solid var(--bd,#cfd4da);border-radius:12px;margin-bottom:12px;background:var(--card,#fff);position:sticky;top:0;z-index:6;box-shadow:0 2px 8px rgba(0,0,0,.06)}' +
    '.xm-tbar .tt{font-weight:700;font-size:15px}.xm-tbar .xm-timer{gap:8px}.xm-tbar .xm-timer span{font-variant-numeric:tabular-nums}' +
    '.xm-blk{border:1px solid var(--bd,#cfd4da);border-radius:12px;overflow:hidden;background:var(--card,transparent)}.xm-blk h4{margin:0;padding:10px 14px;font-size:15px;background:rgba(14,116,144,.12);border-bottom:1px solid var(--bd,#cfd4da)}.xm-blk .bd{padding:12px 14px}' +
    '.xm-nav{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:7px;margin:0 0 10px}.xm-nb{min-width:0;height:38px;border-radius:7px;background:var(--card,transparent);font-size:14px;transition:transform .08s}.xm-nb:hover{transform:translateY(-1px)}' +
    '.xm-nb.ok{background:var(--accent,#0f766e);border-color:var(--accent,#0f766e);color:#fff}.xm-nb.part{background:rgba(217,119,6,.28);border-color:#d97706}.xm-nb.done{background:rgba(127,127,127,.28);border-color:rgba(127,127,127,.6)}.xm-nb.cur{outline:3px solid #0ea5e9;outline-offset:1px}' +
    '.xm-nb.fl::after{content:"";font-size:0;width:10px;height:10px;border-radius:50%;background:#dc2626;top:-4px;inset-inline-end:-4px;border:2px solid var(--card,#fff);box-sizing:content-box}' +
    '.xm-leg{font-size:12px;color:var(--muted,#6b7280);line-height:2}.xm-leg .xm-nb{width:14px;min-width:14px;height:14px;border-radius:4px;vertical-align:middle}' +
    '.xm-que{display:grid;grid-template-columns:132px minmax(0,1fr);gap:12px;margin:0 0 14px}@media(max-width:600px){.xm-que{grid-template-columns:1fr}}' +
    '.xm-info{background:var(--card-2,rgba(127,127,127,.10));border:1px solid var(--bd,#cfd4da);border-radius:10px;padding:10px 12px;font-size:13px;align-self:start}.xm-qn{margin:0 0 6px;font-weight:600}.xm-qn b{display:block;font-size:28px;line-height:1.1;color:var(--text,inherit)}' +
    '.xm-stt{color:var(--muted,#6b7280);margin-bottom:8px}.xm-stt.ok{color:#15803d;font-weight:600}.xm-stt.part{color:#b45309;font-weight:600}.xm-info .btn{width:100%}' +
    '.xm-content{background:rgba(14,116,144,.07);border:1px solid rgba(14,116,144,.30);border-radius:10px;padding:14px 16px}.xm-qtext{font-size:17px;line-height:1.9;margin:0 0 10px;white-space:pre-wrap}' +
    '.xm-prompt{font-size:13px;font-weight:700;color:var(--accent,#0f766e);margin:10px 0 4px}.xm-content .xm-opt{border:1px solid transparent;border-radius:8px;padding:7px 9px;margin:3px 0;gap:9px;align-items:flex-start}.xm-content .xm-opt:hover{background:rgba(127,127,127,.13)}.xm-content .xm-opt.on{background:rgba(14,116,144,.18);border-color:rgba(14,116,144,.45)}' +
    '.xm-opt{flex-direction:row!important}.xm-opt input[type=radio],.xm-opt input[type=checkbox]{width:20px!important;height:20px;flex:none;margin:5px 0 0;padding:0;accent-color:#0e7490}.xm-opt>span{flex:1;min-width:0}.xm-qtext,.xm-opt{text-align:start}.xm-let{font-weight:700;min-width:1.5em;display:inline-block}.xm-jbox{margin-top:12px;padding-top:10px;border-top:1px dashed rgba(14,116,144,.35)}.xm-jbox .xm-just{margin-top:4px;border-radius:8px;padding:9px 11px;box-sizing:border-box}' +
    '@media(max-width:820px){.xm-side .xm-leg,.xm-side #xm-prog{display:none}.xm-nav{grid-template-columns:repeat(auto-fill,minmax(34px,1fr));gap:5px}.xm-nb{height:34px}.xm-blk h4{padding:8px 12px}.xm-tbar .xm-timer span{font-size:13px;padding:3px 9px}.xm-tbar{padding:8px 12px}}' +
    '.xm-pager{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px}.xm-sum{width:100%;border-collapse:collapse}.xm-sum th,.xm-sum td{padding:9px 10px;border-bottom:1px solid var(--bd,#e5e7eb);text-align:start}.xm-sum th{background:rgba(14,116,144,.12);font-size:13px}.xm-sum tr.go{cursor:pointer}.xm-sum tr.go:hover{background:rgba(127,127,127,.1)}' +
    '.xm-score{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:14px 16px;border-radius:12px;background:rgba(14,116,144,.10);border:1px solid rgba(14,116,144,.35);margin-bottom:14px}.xm-score .big{font-size:34px;font-weight:800;line-height:1}.xm-score .of{font-size:15px;color:var(--muted,#6b7280)}' +
    '.xm-info.good{background:rgba(21,128,61,.12);border-color:#15803d}.xm-info.bad{background:rgba(185,28,28,.10);border-color:#b91c1c}.xm-info.mid{background:rgba(217,119,6,.12);border-color:#d97706}' +
    '.xm-content .xm-opt.cor{background:rgba(21,128,61,.14);border-color:#15803d}.xm-content .xm-opt.wrong{background:rgba(185,28,28,.12);border-color:#b91c1c}.xm-fb{margin-top:10px;padding:8px 10px;border-radius:8px;background:rgba(127,127,127,.12);font-size:13.5px}' +
    '.xm-ec{border:1px solid var(--bd,#cfd4da);border-radius:12px;padding:14px 16px;margin:10px 0;background:var(--card,transparent)}.xm-ec .t{font-size:16px;font-weight:700}.xm-chip{display:inline-block;background:var(--card-2,rgba(127,127,127,.14));border-radius:99px;padding:2px 10px;font-size:12.5px;margin:2px 0 2px 4px}';
  document.head.appendChild(css2);
  /* ألوان أوضح للسؤال والخيارات والتنقّل + تخطيط معاينة الجوال (لا يعتمد على عرض الشاشة) */
  var css3 = document.createElement('style');
  css3.textContent = '.xm-content{background:var(--card,#fff);border:2px solid #0e7490;border-radius:12px;padding:16px 18px;box-shadow:0 1px 5px rgba(0,0,0,.10)}' +
    '.xm-content,.xm-content .xm-opt,.xm-content .xm-opt span,.xm-qtext{color:#000}:root[data-theme="dark"] .xm-content,:root[data-theme="dark"] .xm-content .xm-opt,:root[data-theme="dark"] .xm-content .xm-opt span,:root[data-theme="dark"] .xm-qtext{color:#f5f5f5}@media(prefers-color-scheme:dark){:root:not([data-theme="light"]) .xm-content,:root:not([data-theme="light"]) .xm-content .xm-opt,:root:not([data-theme="light"]) .xm-content .xm-opt span,:root:not([data-theme="light"]) .xm-qtext{color:#f5f5f5}}' +
    '.xm-qtext{font-size:18px;font-weight:600;line-height:1.9;padding-bottom:10px;margin:0 0 12px;border-bottom:1px solid var(--bd,#cfd4da)}' +
    '.xm-content .xm-opt{border:1.5px solid #6b7280;background:transparent;border-radius:8px;padding:9px 12px;margin:8px 0;font-size:16px;line-height:1.7}' +
    '.xm-content .xm-opt:hover{border-color:#0e7490;background:rgba(14,116,144,.06)}' +
    '.xm-content .xm-opt.on{background:rgba(14,116,144,.10);border:2px solid #0e7490;padding:8.5px 11.5px;font-weight:600}' +
    '.xm-info{background:rgba(14,116,144,.12);border:1.5px solid #0e7490}.xm-qn{color:var(--text,inherit)}' +
    '.xm-nb{border:1.5px solid var(--bd,#8a94a0)}.xm-nb.ok{background:#15803d;border-color:#15803d;color:#fff}.xm-nb.part{background:#f59e0b;border-color:#b45309;color:#1f2937}.xm-nb.cur{outline:3px solid #0ea5e9;outline-offset:2px}' +
    '.xm-blk h4{background:#0e7490;color:#fff}' +
    '@media(max-width:820px){.xm-side{order:2}.xm-que .xm-info{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;padding:8px 12px}.xm-que .xm-qn{margin:0}.xm-que .xm-qn b{display:inline;font-size:22px;margin-inline-start:6px}.xm-que .xm-stt{margin:0;flex:1;min-width:110px}.xm-que .xm-info .btn{width:auto;padding:5px 12px}}' +
    '.pv-m .xm-side{order:2}.pv-m .xm-que .xm-info{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;padding:8px 12px}.pv-m .xm-que .xm-qn{margin:0}.pv-m .xm-que .xm-qn b{display:inline;font-size:22px;margin-inline-start:6px}.pv-m .xm-que .xm-stt{margin:0;flex:1;min-width:110px}.pv-m .xm-que .xm-info .btn{width:auto;padding:5px 12px}' +
    '.pv-m .xm-shell{grid-template-columns:1fr}.pv-m .xm-side{position:static}.pv-m .xm-que{grid-template-columns:1fr}.pv-m .xm-side .xm-leg{display:none}.pv-m .xm-nav{grid-template-columns:repeat(auto-fill,minmax(34px,1fr));gap:5px}.pv-m .xm-nb{height:34px}.pv-m .xm-content{padding:12px 13px}.pv-m .xm-qtext{font-size:16px}';
  document.head.appendChild(css3);

  var css3 = document.createElement('style');
  css3.textContent = '.xq{border:1px solid var(--bd,#cfd4da);border-radius:14px;padding:14px 16px;margin:12px 0;background:var(--card,transparent);box-shadow:0 1px 3px rgba(0,0,0,.05)}' +
    '.xq-h{display:flex;align-items:center;gap:10px;margin-bottom:10px}.xq-sp{flex:1}.xq-n{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;border-radius:50%;background:var(--accent,#0f766e);color:#fff;font-weight:700}' +
    '.xq-stem{width:100%;box-sizing:border-box;font-size:15.5px;line-height:1.7;padding:10px 12px;border-radius:10px;border:1px solid var(--bd,#cfd4da);resize:vertical;min-height:70px}' +
    '.xq-lbl{margin:12px 0 6px;font-weight:700;font-size:14px}.xq-os{display:flex;flex-direction:column;gap:6px}' +
    '.xq-o{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid var(--bd,#cfd4da);border-radius:10px;background:rgba(127,127,127,.05)}.xq-o:has(.xq-c input:checked){background:rgba(21,128,61,.12);border-color:#15803d}' +
    '.xq-o{flex-wrap:wrap}.xq-o .xq-ta{flex:1 1 220px;min-width:0;border:0;background:transparent;font:inherit;line-height:1.7;padding:6px 4px;outline:none;resize:none;overflow:hidden;color:inherit;box-sizing:border-box}.xq-o .xq-ta:focus{box-shadow:0 1px 0 var(--accent,#0f766e)}@media(max-width:600px){.xq-o .xq-ta{flex:1 1 100%;order:5;border-top:1px dashed var(--bd,#cfd4da);padding-top:8px}}' +
    '.xq-l{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:7px;background:rgba(127,127,127,.18);font-weight:700;font-size:13px}' +
    '.xq-c{position:relative;display:inline-flex;cursor:pointer}.xq-c input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}.xq-c span{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;padding:0 12px;border-radius:99px;border:2px solid var(--bd,#9ca3af);color:var(--muted,#6b7280);font-weight:700;font-size:13px;transition:all .12s;white-space:nowrap}.xq-c span::before{content:"○";font-size:15px}.xq-c input:checked+span{background:#15803d;border-color:#15803d;color:#fff}.xq-c input:checked+span::before{content:"✓"}' +
    '.xq-row{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:8px 0}.xq-adv{margin-top:10px;border-top:1px dashed var(--bd,#cfd4da);padding-top:8px}.xq-adv summary{cursor:pointer;font-weight:600;color:var(--accent,#0f766e)}.xq-adv .form{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:8px 0}.xq-adv label{display:block;margin-top:8px}';
  css3.textContent += '.xm-qimg img{max-width:100%;max-height:440px;border-radius:10px;margin:8px 0;display:block;cursor:zoom-in;border:1px solid var(--bd,#cfd4da)}.xq-img{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0}.xq-thumb{max-height:90px;max-width:160px;border-radius:8px;border:1px solid var(--bd,#cfd4da)}' +
    '#xm-lvw{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:99998;max-width:92vw;background:#b45309;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center}#xm-lvw button{background:rgba(255,255,255,.25);color:#fff;border:0;border-radius:6px;padding:2px 8px;cursor:pointer}' +
    '.xia td,.xia th{vertical-align:top}.xia-b{display:flex;align-items:center;gap:6px;font-size:12px}.xia-b i{display:inline-block;height:9px;background:#9ca3af;border-radius:3px}.xia-b.ok i{background:#15803d}.xia-n{font-size:12px;color:#b45309}';
  document.head.appendChild(css3);
  /* أزرار تمرير عائمة (أعلى/أسفل) + تمدّد تلقائي لخانات الخيارات */
  (function () {
    var box = document.createElement('div'); box.id = 'xm-scr'; box.style.cssText = 'position:fixed;left:12px;bottom:16px;z-index:100001;display:none;flex-direction:column;gap:8px';
    var bs = 'width:44px;height:44px;border-radius:50%;border:0;background:#0e7490;color:#fff;font-size:20px;box-shadow:0 2px 10px rgba(0,0,0,.3);cursor:pointer';
    box.innerHTML = '<button type="button" data-d="-1" aria-label="up" style="' + bs + '">▲</button><button type="button" data-d="1" aria-label="down" style="' + bs + '">▼</button>';
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var d = Number(b.dataset.d), sc = document.getElementById('xm-pv'), step = Math.round((sc ? sc.clientHeight : window.innerHeight) * 0.8);
      (sc || window).scrollBy({ top: d * step, behavior: 'smooth' });
    });
    function grow(el) { el.style.height = 'auto'; el.style.height = (el.scrollHeight + 2) + 'px'; }
    document.addEventListener('input', function (e) { if (e.target && e.target.classList && e.target.classList.contains('xq-ta')) grow(e.target); });
    setInterval(function () {
      if (!document.body) return; if (!box.parentNode) document.body.appendChild(box);
      box.style.display = document.querySelector('.xm-ed, .xm-shell, #xm-pv') ? 'flex' : 'none';
      Array.prototype.forEach.call(document.querySelectorAll('.xq-ta'), function (t) { if (t.offsetHeight && (t.scrollHeight > t.clientHeight + 2 || !t.style.height)) grow(t); });
    }, 500);
  })();


  var X = { loaded: false, list: [], view: 'list', busy: false, err: '', msg: '', run: null, res: null, ed: null, rv: null, usage: null, tick: null, cohorts: null };

  function role() { return api().role(); }
  function instr() { var a = api(); return role() === 'professor' || a.CAN('ex'); }
  function student() { return role() === 'student'; }
  function visible() { return student() || instr(); }

  /* ───────── تحميل ───────── */
  async function load() {
    X.err = '';
    if (student()) { X.list = (await rpc('ex_my_exams')) || []; }
    else if (instr()) {
      var r = await db().from('ex_exams').select('*, ex_questions(count)').order('created_at', { ascending: false });
      if (r.error) throw new Error(r.error.message);
      X.list = r.data || [];
      X.cnt = null; try { var cr = await rpc('ex_exam_counts'); X.cnt = {}; (cr || []).forEach(function (c) { X.cnt[c.exam_id] = c; }); } catch (e) { X.cnt = null; }
      try { X.usage = await rpc('ex_ai_usage'); } catch (e) { X.usage = null; }
      if (role() === 'admin') { try { X.ext = (await rpc('ex_external_cohorts')) || []; } catch (e) { X.ext = null; } }
      if (role() === 'admin') { var sr = await db().from('ex_settings').select('*').eq('id', 1).maybeSingle(); X.settings = sr.data || null; }
      if (!X.cohorts) { try { X.cohorts = (await rpc('comm_list_cohorts')) || []; } catch (e) { X.cohorts = []; } }
    }
    X.loaded = true;
  }
  function badge() { return student() ? (X.list || []).filter(function (e) { return e.state === 'open' || e.state === 'in_progress'; }).length : 0; }
  function back() { X.ia = null; stopTick(); X.view = 'list'; X.run = null; X.res = null; X.ed = null; X.rv = null; X.msg = ''; }
  function root() { return $q('#xm-root'); }
  function redraw() { var r = root(); if (r) { r.innerHTML = html(); armTick(); var R = X.run; if (R && X.view === 'run') { if (!R.free && R.st && R.st.question) fetchImgs(R, [R.st.question.id]); fillImgs(R); } } }
  window.exView = function () { return '<div id="xm-root"></div>'; };
  window.exMount = function () { redraw(); if (!X.loaded && !X.busy) go(load); };
  async function go(fn) { X.busy = true; X.err = ''; try { await fn(); } catch (e) { X.err = (e && e.message) || String(e); } X.busy = false; redraw(); }

  /* ───────── العرض ───────── */
  function html() {
    var top = (X.err ? '<p class="pill bad">⚠ ' + h(X.err) + '</p>' : '') + (X.msg ? '<p class="pill ok">' + h(X.msg) + '</p>' : '');
    if (!X.loaded && !X.err) return '<div class="card"><p class="sub">' + h(T('جارٍ التحميل…', 'Loading…')) + '</p></div>';
    if (student()) {
      if (X.view === 'run') return top + runHtml();
      if (X.view === 'res') return top + resHtml();
      return top + stuList();
    }
    if (X.view === 'bank' || X.view === 'bgrp') return top + bankHtml();
    if (X.view === 'edit') return top + editHtml();
    if (X.view === 'ia') return top + iaHtml();
    if (X.view === 'rev') return top + revHtml();
    return top + insList();
  }

  /* ---- الطالب: القائمة ---- */
  var STL = { open: ['متاح', 'Open'], in_progress: ['قيد الحل', 'In progress'], upcoming: ['لم يبدأ', 'Upcoming'], closed: ['أُغلق', 'Closed'], finished: ['سُلّم', 'Submitted'] };
  function stuList() {
    var rows = (X.list || []).map(function (e) {
      var btn = '';
      if (e.state === 'open') btn = '<button class="btn pri" data-act="xm-start" data-id="' + e.id + '">' + h(T('ابدأ الاختبار', 'Start')) + '</button>';
      else if (e.state === 'in_progress') btn = '<button class="btn pri" data-act="xm-start" data-id="' + e.id + '">' + h(T('متابعة', 'Continue')) + '</button>';
      else if (e.state === 'upcoming') btn = '<button class="btn" disabled>' + h(T('يبدأ ', 'Starts ') + ftm(e.opens_at)) + '</button>';
      else if (e.state === 'finished' || (e.state === 'closed' && e.attempt_id)) btn = '<button class="btn" data-act="xm-res" data-id="' + e.id + '">' + h(T('النتيجة', 'Results')) + '</button>';
      var chips = ['❓ ' + e.questions + ' ' + T('سؤال', 'questions')];
      if (e.duration_min) chips.push('⏱ ' + e.duration_min + T(' دقيقة', ' min'));
      if (e.per_question_sec) chips.push('⌛ ' + e.per_question_sec + T(' ثانية لكل سؤال', ' s per question'));
      return '<div class="xm-ec"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><div class="t">' + h(e.title) + '</div><span class="pill">' + h(STL[e.state] ? STL[e.state][api().ar() ? 0 : 1] : e.state) + '</span></div><div>' + btn + '</div></div>' + bannerHtml(e) +
        '<div style="margin-top:8px">' + chips.map(function (c) { return '<span class="xm-chip">' + h(c) + '</span>'; }).join('') + '</div>' + (e.description ? '<div class="sub" style="margin-top:6px">' + h(e.description) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="card"><h2>' + h(T('الاختبارات', 'Exams')) + '</h2>' + (rows || '<div class="empty">' + h(T('لا توجد اختبارات متاحة لك الآن.', 'No exams available to you right now.')) + '<div class="sub" style="margin-top:6px">' + h(T('إن كنت تنتظر اختباراً فتأكد من الإدارة أن الاختبار منشور وأن حسابك مضاف إلى شعبته. وإن ظهرت نافذة تغيير كلمة المرور فأكمل تغييرها أولاً.', 'If you expect an exam, ask the admin to confirm it is published and your account is in its cohort. If a change-password window appears, complete it first.')) + '</div></div>') + '</div>';
  }

  /* ---- الطالب: الحل ---- */
  /* مسودة محلية للسؤال الحالي (الاختيار والنص) تنجو من انقطاع النت وإعادة تحميل الصفحة؛ لا تتجاوز مهلة الخادم */
  function dkey(R) { return 'xm_draft_' + R.st.attempt_id + '_' + R.st.question.id; }
  function saveDraft() { var R = X.run; if (!R || !R.st || !R.st.question) return; try { localStorage.setItem(dkey(R), JSON.stringify({ sel: R.sel, text: R.text, sig: R.sig, t0: R.t0, t: Date.now() })); } catch (e) {} }
  function loadDraft(R) { try { var d = JSON.parse(localStorage.getItem(dkey(R)) || 'null'); if (d && Array.isArray(d.sel) && typeof d.text === 'string') { R.sel = d.sel.filter(function (i) { return i < R.st.question.options.length; }); R.text = d.text.slice(0, 600); if (d.sig) R.sig = { paste: d.sig.paste | 0, blur: d.sig.blur | 0, typed_ms: d.sig.typed_ms | 0, keys: d.sig.keys | 0 }; R.t0 = d.t0 || 0; } } catch (e) {} }
  function clearDraft(R) { try { localStorage.removeItem(dkey(R)); } catch (e) {} }
  function newRun(st, exam) { if (st.mode === 'free') return newFree(st, exam); var R0 = { cEnd: exam && exam.closes_at ? Date.parse(exam.closes_at) : null, exam: exam, st: st, sel: [], text: '', sig: { paste: 0, blur: 0, typed_ms: 0, keys: 0 }, t0: 0, t1: 0, qEnd: st.q_left_s == null ? null : Date.now() + st.q_left_s * 1000, tEnd: st.total_left_s == null ? null : Date.now() + st.total_left_s * 1000, sent: false }; loadDraft(R0); return R0; }
  function resetQ(R, st) { R.st = st; R.sel = []; R.text = ''; R.sig = { paste: 0, blur: 0, typed_ms: 0, keys: 0 }; R.t0 = 0; R.t1 = 0; R.sent = false; R.qEnd = st.q_left_s == null ? null : Date.now() + st.q_left_s * 1000; R.tEnd = st.total_left_s == null ? null : Date.now() + st.total_left_s * 1000; loadDraft(R); }
  function timerHtml(R, seq) {
    return '<div class="xm-timer">' + (seq && R.qEnd ? '<span id="xm-qt">⏱ ' + h(T('السؤال: ', 'Question: ')) + mmss((R.qEnd - Date.now()) / 1000) + '</span>' : '') + (R.tEnd ? '<span id="xm-tt">⌛ ' + h(seq ? T('الكلي: ', 'Total: ') : T('الوقت المتبقي: ', 'Time left: ')) + mmss((R.tEnd - Date.now()) / 1000) + '</span>' : '') + (R.cEnd ? '<span id="xm-ct">⏰ ' + h(T('ينتهي موعد الاختبار بعد: ', 'Exam closes in: ')) + mmss((R.cEnd - Date.now()) / 1000) + '</span>' : '') + '</div>';
  }
  function runHtml() {
    if (X.run.free) return freeHtml();
    var R = X.run, st = R.st, q = st.question;
    var opts = optOrder(R, q).map(function (i, d) {
      var o = q.options[i], on = R.sel.indexOf(i) > -1;
      return '<label dir="auto" class="xm-opt' + (on ? ' on' : '') + '"><input type="' + (q.multi ? 'checkbox' : 'radio') + '" name="xm-o" data-ex="opt" data-i="' + i + '"' + (on ? ' checked' : '') + '><span><span class="xm-let" dir="ltr">' + LET(d) + '.</span> ' + h(o) + '</span></label>';
    }).join('');
    var prompt = q.multi ? T('اشرح باختصار سبب اختيارك لهذه الإجابات.', 'Briefly explain why you chose these answers.') : T('اشرح باختصار سبب اختيارك لهذه الإجابة.', 'Briefly explain why you chose this answer.');
    var nav = '<div class="xm-blk"><h4>' + h(T('تنقل الاختبار', 'Quiz navigation')) + '</h4><div class="bd"><div class="xm-nav">' + Array.apply(null, { length: st.total }).map(function (z, i) { return '<span class="xm-nb ' + (i < st.pos ? 'done' : '') + (i === st.pos ? ' cur' : '') + '" style="display:flex;align-items:center;justify-content:center;cursor:default">' + (i + 1) + '</span>'; }).join('') + '</div>' +
      '<div class="xm-leg"><span class="xm-nb done">&nbsp;</span> ' + h(T('تم الإرسال', 'Submitted')) + ' &nbsp; <span class="xm-nb cur">&nbsp;</span> ' + h(T('الحالي', 'Current')) + '</div><p class="sub" style="margin:8px 0 0">' + h(T('اختبار تسلسلي: لا رجوع للأسئلة السابقة بعد الإرسال.', 'Sequential exam: you cannot go back after submitting.')) + '</p></div></div>';
    return '<div class="xm-tbar"><span class="tt">' + h(R.exam.title) + '</span>' + timerHtml(R, true) + '</div><div class="xm-shell"><div class="xm-main">' +
      '<div class="xm-que"><div class="xm-info"><div class="xm-qn">' + h(T('السؤال', 'Question')) + '<b>' + (st.pos + 1) + '</b></div><div class="xm-stt">' + h(T('من ', 'of ')) + st.total + '</div></div>' +
      '<div class="xm-content"><div class="xm-qtext" dir="auto">' + h(q.stem) + '</div>' + imgBox(R, q) + '<div class="xm-prompt">' + h(q.multi ? T('اختر كل الإجابات الصحيحة:', 'Select all correct answers:') : T('اختر إجابة واحدة:', 'Select one:')) + '</div>' + opts +
      (noJ() ? '' : '<div class="xm-jbox"><b>' + h(prompt) + '</b><textarea id="xm-txt" class="xm-just" dir="auto" maxlength="600" data-ex="txt" placeholder="' + h(T('اكتب تبريرك بكلماتك (5 إلى 600 حرف)', 'Write your reasoning in your own words (5–600 characters)')) + '">' + h(R.text) + '</textarea>' +
      '<div class="sub" style="display:flex;justify-content:space-between"><span>' + h(T('يُقيَّم تبريرك بشكل منفصل عن اختيارك. اللصق غير مسموح.', 'Your justification is graded separately. Pasting is disabled.')) + '</span><span id="xm-cnt">' + R.text.length + ' / 600</span></div></div>') + '</div></div>' +
      '<div class="xm-pager"><span></span><button class="btn pri" data-act="xm-submit"' + (X.busy ? ' disabled' : '') + '>' + h(st.pos + 1 >= st.total ? T('إرسال وإنهاء', 'Submit & finish') : T('إرسال والتالي', 'Submit & next')) + ' ' + (st.pos + 1 >= st.total ? '' : '←') + '</button></div>' +
      '</div><aside class="xm-side">' + nav + '</aside></div>';
  }
  function stopTick() { clearInterval(X.tick); X.tick = null; clearInterval(X.retry); X.retry = null; }
  function armTick() {
    stopTick();
    if (X.view !== 'run' || !X.run) return;
    if (X.run.free) { setSv(X.run); clearInterval(X.retry); X.retry = setInterval(function () { var R = X.run; if (R && R.free) Object.keys(R.dirty).forEach(function (k) { flush(R, Number(k)); }); }, 8000 + Math.floor(Math.random() * 3000)); }
    X.tick = setInterval(function () {
      var R = X.run; if (!R || X.view !== 'run' || X.busy) return;
      var now = Date.now(), a = $q('#xm-qt'), b = $q('#xm-tt');
      if (a && R.qEnd) { var l = (R.qEnd - now) / 1000; a.textContent = '⏱ ' + T('السؤال: ', 'Question: ') + mmss(l); a.className = l <= 10 ? 'lo' : ''; }
      if (b && R.tEnd) { var l2 = (R.tEnd - now) / 1000; b.textContent = '⌛ ' + T('الكلي: ', 'Total: ') + mmss(l2); b.className = l2 <= 60 ? 'lo' : ''; }
      var c2 = $q('#xm-ct'); if (c2 && R.cEnd) { var l3 = (R.cEnd - now) / 1000; c2.textContent = '⏰ ' + T('ينتهي موعد الاختبار بعد: ', 'Exam closes in: ') + mmss(l3); c2.className = l3 <= 120 ? 'lo' : ''; }
      if ((R.qEnd && now >= R.qEnd) || (R.tEnd && now >= R.tEnd) || (R.cEnd && now >= R.cEnd)) expired();
    }, 500);
  }
  /* عند انتهاء الزمن: أرسل ما كُتب إن كان صالحاً (الخادم يمهل 3 ثوانٍ)، وإلا اطلب حالة الخادم لينتقل */
  function expired() {
    var R = X.run; if (!R || R.sent || (R.noAuto && Date.now() < R.noAuto)) return; R.sent = true; stopTick();
    if (R.free) return void expiredFree();
    if (R.sel.length && (noJ() || R.text.trim().length >= 5)) return void submit(true);
    go(async function () { await advance(await rpc('ex_current', { p_attempt: R.st.attempt_id })); });
  }
  async function advance(st) {
    var R = X.run;
    if (st.status === 'finished') { var late = R.exam && R.exam.closes_at && Date.now() >= Date.parse(R.exam.closes_at) - 3000; stopTick(); await load(); X.view = 'res'; X.res = await rpc('ex_my_results', { p_exam: R.exam.id }); X.run = null; X.msg = late ? T('⛔ انتهى موعد الاختبار، وسُلّمت إجاباتك التي أرسلتها تلقائياً.', '⛔ The exam time is over; your submitted answers were handed in automatically.') : ''; return; }
    resetQ(R, st);
  }
  async function submit(auto) {
    var R = X.run; if (!R) return;
    if (!auto) { if (!R.sel.length) { X.err = T('اختر إجابة أولاً', 'Choose an answer first'); return redraw(); } if (!noJ() && R.text.trim().length < 5) { X.err = T('اكتب تبريرك (5 أحرف على الأقل)', 'Write your reasoning (min 5 characters)'); return redraw(); } }
    R.sent = true; stopTick();
    if (!auto) { var sb = $q('.xm-pager .btn.pri'); if (sb) { sb.disabled = true; sb.textContent = T('جارٍ الإرسال…', 'Submitting…'); } }
    var sg = { paste: R.sig.paste, blur: R.sig.blur, typed_ms: R.t0 ? Math.max(0, (R.t1 || Date.now()) - R.t0) : 0, keys: R.sig.keys };
    await go(async function () {
      var r;
      try { r = await rpc('ex_answer', { p_attempt: R.st.attempt_id, p_question: R.st.question.id, p_selected: R.sel.slice().sort(function (a, b) { return a - b; }), p_text: R.text.trim(), p_signals: sg }); }
      catch (e) {
        R.sent = false; R.noAuto = Date.now() + 5000;
        if (auto) { try { await advance(await rpc('ex_current', { p_attempt: R.st.attempt_id })); return; } catch (e2) { /* لا اتصال: تبقى المسودة ويُعاد الإرسال لاحقاً */ } }
        throw e;
      }
      clearDraft(R); if (r.justification_id) grade(r.justification_id);
      await advance(r.next);
    });
  }

  /* ───────── النمط الحر (على طريقة مودل): لوحة أسئلة، تنقل حر، تعليم للمراجعة، حفظ تلقائي، وأكثر من سؤال في الشاشة ───────── */
  function lkey(R) { return 'xmf_' + R.st.attempt_id; }
  function persistFree(R) { try { var o = {}; Object.keys(R.dirty).forEach(function (k) { o[k] = R.ans[k]; }); if (Object.keys(o).length) localStorage.setItem(lkey(R), JSON.stringify(o)); else localStorage.removeItem(lkey(R)); } catch (e) {} }
  function newFree(st, exam) {
    var R = { free: true, exam: exam, st: st, qs: st.questions || [], ans: {}, dirty: {}, sv: {}, page: 0, view: 'q', ps: Math.max(1, Math.min(50, st.page_size || 1)), sent: false,
      cEnd: exam && exam.closes_at ? Date.parse(exam.closes_at) : null, tEnd: st.total_left_s == null ? null : Date.now() + st.total_left_s * 1000 };
    if (st.shuffle_q && R.qs.length > 1) { var pm = shuf(R.qs.length, (Number(st.attempt_id) || 1) * 31 + 7); R.qs = pm.map(function (i) { return R.qs[i]; }); }
    setTimeout(function () { fetchImgs(R, R.qs.map(function (q) { return q.id; })); }, 50);
    R.qs.forEach(function (q) { var d = (st.drafts || {})[q.id]; R.ans[q.id] = { sel: d && d.sel ? d.sel.slice() : [], text: d && d.text ? String(d.text) : '', flag: !!(d && d.flag), sig: { paste: 0, blur: 0, typed_ms: 0, keys: 0 }, t0: 0, t1: 0, v: 0 }; });
    try { var loc = JSON.parse(localStorage.getItem(lkey(R)) || 'null'); if (loc) Object.keys(loc).forEach(function (k) { var o = loc[k]; if (R.ans[k] && o && Array.isArray(o.sel)) { R.ans[k].sel = o.sel.filter(function (i) { return i >= 0; }); R.ans[k].text = String(o.text || '').slice(0, 600); R.ans[k].flag = !!o.flag; if (o.sig) R.ans[k].sig = { paste: o.sig.paste | 0, blur: o.sig.blur | 0, typed_ms: o.sig.typed_ms | 0, keys: o.sig.keys | 0 }; R.ans[k].t0 = o.t0 || 0; R.ans[k].t1 = o.t1 || 0; R.dirty[k] = 1; } }); } catch (e) {}
    setTimeout(function () { Object.keys(R.dirty).forEach(function (k) { flush(R, Number(k)); }); }, 300);
    return R;
  }
  /* ترتيب عشوائي ثابت لكل محاولة (يُحسب من رقم المحاولة فلا يتغيّر عند إعادة التحميل) */
  function prng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuf(n, seed) { var a = [], i, j, t, r = prng(seed); for (i = 0; i < n; i++) a.push(i); for (i = n - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function optOrder(R, q) {
    var n = (q.options || []).length, st = R.st || {}, id = Number(q.id) || 0; if (!st.shuffle_o) return Array.apply(null, { length: n }).map(function (z, i) { return i; });
    R.op = R.op || {}; if (!R.op[id] || R.op[id].length !== n) R.op[id] = shuf(n, (Number(st.attempt_id) || 1) * 7919 + id * 104729); return R.op[id];
  }
  /* صور الأسئلة: تُجلب من الخادم بالخلفية وتُحقن في أماكنها */
  function imgBox(R, q) { var d = R.img && R.img[q.id]; return '<div class="xm-qimg" data-qimg="' + q.id + '">' + (d && /^data:image\//.test(d) ? '<img src="' + h(d) + '" alt="">' : '') + '</div>'; }
  function fillImgs(R) { document.querySelectorAll('.xm-qimg[data-qimg]').forEach(function (el) { var d = R.img && R.img[el.dataset.qimg]; if (d && /^data:image\//.test(d) && !el.firstChild) { var im = document.createElement('img'); im.src = d; im.alt = ''; el.appendChild(im); } }); }
  function fetchImgs(R, ids) {
    if (!R || !R.st || !R.st.attempt_id || R.imgOff) return; R.img = R.img || {}; R.imgReq = R.imgReq || {};
    var need = ids.filter(function (id) { return !R.imgReq[id]; }); need.forEach(function (id) { R.imgReq[id] = 1; });
    for (var i = 0; i < need.length; i += 50) (function (part) { rpc('ex_q_images', { p_attempt: R.st.attempt_id, p_ids: part }).then(function (m) { Object.keys(m || {}).forEach(function (k) { R.img[k] = m[k]; }); fillImgs(R); }).catch(function () { R.imgOff = true; }); })(need.slice(i, i + 50));
  }
  function noJ() { var R = X.run; return !!(R && R.st && R.st.use_just === false); }
  function qState(R, q) { var a = R.ans[q.id] || {}, s = (a.sel || []).length, t = (a.text || '').trim().length; if (noJ()) return s ? 'ok' : ''; return s && t >= 5 ? 'ok' : (s || t) ? 'part' : ''; }
  function pageOf(R) { return [R.page * R.ps, Math.min(R.qs.length, (R.page + 1) * R.ps)]; }
  function pages(R) { return Math.max(1, Math.ceil(R.qs.length / R.ps)); }
  function touch(R, qid) { var a = R.ans[qid]; a.v++; R.dirty[qid] = 1; persistFree(R); clearTimeout(a.tm); a.tm = setTimeout(function () { flush(R, qid); }, 700); setSv(R); }
  function setSv(R) {
    var el = $q('#xm-sv'); if (!el) return; var n = Object.keys(R.dirty).length, bad = Object.keys(R.sv).some(function (k) { return R.sv[k].err && R.dirty[k]; });
    el.textContent = n ? (bad ? '⚠ ' + T('لم تُحفظ بعض الإجابات بعد (سيُعاد المحاولة تلقائياً)', 'Some answers are not saved yet (retrying)') : '⏳ ' + T('جارٍ الحفظ…', 'Saving…')) : '✓ ' + T('كل إجاباتك محفوظة', 'All answers saved'); el.className = 'sub ' + (bad ? 'xm-no' : n ? '' : 'xm-ok');
  }
  async function flush(R, qid) {
    var S = R.sv[qid] = R.sv[qid] || {}; if (S.busy) { S.again = true; return S.p; }
    S.busy = true;
    S.p = (async function () {
      do {
        S.again = false; var a = R.ans[qid]; if (!R.dirty[qid]) break; var ver = a.v;
        try {
          var r = await rpc('ex_free_save', { p_attempt: R.st.attempt_id, p_question: qid, p_selected: a.sel.slice().sort(function (x, y) { return x - y; }), p_text: a.text, p_flag: !!a.flag, p_signals: { paste: a.sig.paste, blur: a.sig.blur, typed_ms: a.t0 ? Math.max(0, (a.t1 || Date.now()) - a.t0) : 0, keys: a.sig.keys } });
          S.err = null; if (a.v === ver) delete R.dirty[qid]; else S.again = true; persistFree(R);
          if (r && r.finished && !R.sent) { R.sent = true; stopTick(); go(async function () { await advance(await rpc('ex_current', { p_attempt: R.st.attempt_id })); }); }
        } catch (e) { S.err = e; break; }
      } while (S.again);
      S.busy = false; setSv(R);
    })();
    return S.p;
  }
  async function flushAll(R) {
    for (var t = 0; t < 3; t++) { var ids = Object.keys(R.dirty); if (!ids.length && !Object.keys(R.sv).some(function (k) { return R.sv[k].busy; })) return true; await Promise.all(ids.map(function (k) { return flush(R, Number(k)); })); await Promise.all(Object.keys(R.sv).map(function (k) { return R.sv[k].p; })); }
    return !Object.keys(R.dirty).length;
  }
  function sttText(R, q) { var c = qState(R, q); return c === 'ok' ? [T('تمت الإجابة', 'Answered'), 'ok'] : c === 'part' ? [T('الإجابة ناقصة', 'Incomplete'), 'part'] : [T('لم تتم الإجابة بعد', 'Not yet answered'), '']; }
  function freeNav(R) {
    var pr = pageOf(R), ok = R.qs.filter(function (q) { return qState(R, q) === 'ok'; }).length;
    return '<div class="xm-blk"><h4>' + h(T('تنقل الاختبار', 'Quiz navigation')) + '</h4><div class="bd"><div class="xm-nav" id="xm-nav">' + R.qs.map(function (q, i) { var a = R.ans[q.id] || {}; return '<button class="xm-nb ' + qState(R, q) + (i >= pr[0] && i < pr[1] && R.view === 'q' ? ' cur' : '') + (a.flag ? ' fl' : '') + '" data-act="xm-goto" data-i="' + i + '" data-q="' + q.id + '">' + (i + 1) + '</button>'; }).join('') + '</div>' +
      '<div class="xm-leg"><span class="xm-nb ok">&nbsp;</span> ' + h(T('مكتمل', 'Complete')) + ' &nbsp; <span class="xm-nb part">&nbsp;</span> ' + h(T('ناقص', 'Incomplete')) + ' &nbsp; <span class="xm-nb">&nbsp;</span> ' + h(T('بلا إجابة', 'Unanswered')) + ' &nbsp; <span class="xm-nb fl" style="position:relative">&nbsp;</span> ' + h(T('معلَّم', 'Flagged')) + '</div>' +
      '<p class="sub" id="xm-prog" style="margin:8px 0">' + h(T('المكتمل: ', 'Complete: ')) + ok + ' / ' + R.qs.length + '</p>' +
      '<button class="btn pri" style="width:100%" data-act="xm-review">' + h(T('إنهاء المحاولة…', 'Finish attempt…')) + '</button></div></div>';
  }
  function updNav(R) {
    var pr = pageOf(R); document.querySelectorAll('#xm-nav .xm-nb').forEach(function (b) { var i = Number(b.dataset.i), q = R.qs[i]; if (!q) return; var a = R.ans[q.id] || {}; b.className = 'xm-nb ' + qState(R, q) + (i >= pr[0] && i < pr[1] && R.view === 'q' ? ' cur' : '') + (a.flag ? ' fl' : ''); });
    R.qs.slice(pr[0], pr[1]).forEach(function (q) { var el = document.getElementById('xm-stt-' + q.id); if (el) { var t = sttText(R, q); el.textContent = t[0]; el.className = 'xm-stt ' + t[1]; } });
    var pg = document.getElementById('xm-prog'); if (pg) pg.textContent = T('المكتمل: ', 'Complete: ') + R.qs.filter(function (q) { return qState(R, q) === 'ok'; }).length + ' / ' + R.qs.length;
  }
  function freeQ(R, q, i) {
    var a = R.ans[q.id], st = sttText(R, q), opts = optOrder(R, q).map(function (k, d) { var o = q.options[k], on = a.sel.indexOf(k) > -1; return '<label dir="auto" class="xm-opt' + (on ? ' on' : '') + '"><input type="' + (q.multi ? 'checkbox' : 'radio') + '" name="xm-o-' + q.id + '" data-ex="fopt" data-q="' + q.id + '" data-i="' + k + '"' + (on ? ' checked' : '') + '><span><span class="xm-let" dir="ltr">' + LET(d) + '.</span> ' + h(o) + '</span></label>'; }).join('');
    return '<div class="xm-que xm-fq" id="xm-q-' + q.id + '"><div class="xm-info"><div class="xm-qn">' + h(T('السؤال', 'Question')) + '<b>' + (i + 1) + '</b></div><div class="xm-stt ' + st[1] + '" id="xm-stt-' + q.id + '">' + h(st[0]) + '</div>' +
      '<button class="btn sm' + (a.flag ? ' pri' : '') + '" data-act="xm-flag" data-q="' + q.id + '">🚩 ' + h(a.flag ? T('إلغاء التعليم', 'Unflag') : T('علّم السؤال', 'Flag question')) + '</button></div>' +
      '<div class="xm-content"><div class="xm-qtext" dir="auto">' + h(q.stem) + '</div>' + imgBox(R, q) + '<div class="xm-prompt">' + h(q.multi ? T('اختر كل الإجابات الصحيحة:', 'Select all correct answers:') : T('اختر إجابة واحدة:', 'Select one:')) + '</div>' + opts +
      (noJ() ? '' : '<div class="xm-jbox"><b>' + h(q.multi ? T('اشرح باختصار سبب اختيارك لهذه الإجابات.', 'Briefly explain why you chose these answers.') : T('اشرح باختصار سبب اختيارك لهذه الإجابة.', 'Briefly explain why you chose this answer.')) + '</b><textarea dir="auto" class="xm-just" dir="auto" maxlength="600" data-ex="ftxt" data-q="' + q.id + '" placeholder="' + h(T('اكتب تبريرك بكلماتك (5 إلى 600 حرف)', 'Write your reasoning in your own words (5–600 characters)')) + '">' + h(a.text) + '</textarea><div class="sub" style="text-align:end"><span id="xm-cnt-' + q.id + '">' + a.text.length + ' / 600</span></div></div>') + '</div></div>';
  }
  function freeHtml() {
    var R = X.run, bar = '<div class="xm-tbar"><span class="tt">' + h(R.exam.title) + '</span><span id="xm-sv" class="sub"></span>' + timerHtml(R, false) + '</div>';
    if (R.view === 'review') {
      var rows = R.qs.map(function (q, i) { var c = qState(R, q), a = R.ans[q.id]; return '<tr class="go" data-act="xm-goto" data-i="' + i + '"><td><b>' + (i + 1) + '</b>' + (a.flag ? ' 🚩' : '') + '</td><td>' + h(c === 'ok' ? T('تم حفظ الإجابة', 'Answer saved') : c === 'part' ? T('ناقصة (يلزم اختيار وتبرير)', 'Incomplete') : T('لم تتم الإجابة بعد', 'Not yet answered')) + '</td><td class="sub">' + h(q.stem.length > 70 ? q.stem.slice(0, 70) + '…' : q.stem) + '</td></tr>'; }).join('');
      var ok = R.qs.filter(function (q) { return qState(R, q) === 'ok'; }).length, fl = R.qs.filter(function (q) { return R.ans[q.id].flag; }).length, left = R.qs.length - ok;
      return bar + '<div class="card"><h3 style="margin-top:0">' + h(T('ملخص المحاولة', 'Summary of attempt')) + '</h3><table class="xm-sum"><thead><tr><th>' + h(T('السؤال', 'Question')) + '</th><th>' + h(T('الحالة', 'Status')) + '</th><th>' + h(T('نص السؤال', 'Text')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="sub">' + h(T('المكتمل: ', 'Complete: ')) + ok + ' / ' + R.qs.length + (fl ? ' · 🚩 ' + fl : '') + (left ? ' · ' + h(T('تبقّى بلا إجابة كاملة: ', 'Remaining: ')) + left : '') + '</p>' +
        '<div class="xm-pager"><button class="btn" data-act="xm-fback">' + h(T('العودة إلى المحاولة', 'Return to attempt')) + '</button><button class="btn pri" data-act="xm-fsubmit"' + (X.busy ? ' disabled' : '') + '>' + h(T('إرسال كل الإجابات وإنهاء', 'Submit all and finish')) + '</button></div><p class="sub">' + h(T('بعد الإرسال لا يمكن تعديل الإجابات.', 'You cannot change answers after submitting.')) + '</p></div>';
    }
    var pr = pageOf(R), last = R.page >= pages(R) - 1, body = R.qs.slice(pr[0], pr[1]).map(function (q, k) { return freeQ(R, q, pr[0] + k); }).join('');
    return bar + '<div class="xm-shell"><div class="xm-main">' + body + '<div class="xm-pager"><button class="btn" data-act="xm-prev"' + (R.page <= 0 ? ' disabled' : '') + '>→ ' + h(T('الصفحة السابقة', 'Previous page')) + '</button><span class="sub">' + h(T('الصفحة ', 'Page ')) + (R.page + 1) + ' / ' + pages(R) + '</span>' + (last ? '<button class="btn pri" data-act="xm-review">' + h(T('إنهاء المحاولة…', 'Finish attempt…')) + '</button>' : '<button class="btn pri" data-act="xm-next">' + h(T('الصفحة التالية', 'Next page')) + ' ←</button>') + '</div>' +
      '<p class="sub">' + h(T('تُحفظ إجاباتك تلقائياً ويمكنك الرجوع وتعديلها قبل الإرسال النهائي. اللصق في خانة التبرير غير مسموح.', 'Answers save automatically and you can go back and change them before the final submit. Pasting into the reasoning box is disabled.')) + '</p></div><aside class="xm-side">' + freeNav(R) + '</aside></div>';
  }
  function gotoPage(R, p, qid) { R.view = 'q'; R.page = Math.max(0, Math.min(pages(R) - 1, p)); X.err = ''; redraw(); setTimeout(function () { var el = qid ? document.getElementById('xm-q-' + qid) : null; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); else { var r = root(); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'start' }); } setSv(R); }, 0); }
  async function expiredFree() {
    var R = X.run; if (!R) return; try { await Promise.race([flushAll(R), new Promise(function (res) { setTimeout(res, 3500); })]); } catch (e) {}
    go(async function () { await advance(await rpc('ex_current', { p_attempt: R.st.attempt_id })); });
  }
  async function submitFree() {
    var R = X.run; if (!R) return;
    var inc = R.qs.filter(function (q) { return qState(R, q) !== 'ok'; }).length;
    if (!window.confirm((inc ? T('لديك ' + inc + ' سؤالاً غير مكتمل. ', 'You have ' + inc + ' incomplete question(s). ') : '') + T('بعد التسليم لا يمكن تعديل الإجابات. تسليم الآن؟', 'You cannot change answers after submitting. Submit now?'))) return;
    R.sent = true; stopTick();
    await go(async function () {
      var ok = await flushAll(R);
      if (!ok) { R.sent = false; armTick(); throw new Error(T('تعذّر حفظ إجاباتك، تحقق من الاتصال ثم أعد المحاولة.', 'Could not save your answers. Check your connection and try again.')); }
      var r = await rpc('ex_free_submit', { p_attempt: R.st.attempt_id }), ids = (r && r.ids) || [];
      try { localStorage.removeItem(lkey(R)); } catch (e) {}
      (async function () { for (var i = 0; i < ids.length; i += 3) await Promise.all(ids.slice(i, i + 3).map(function (id) { return db().functions.invoke('grade-justification', { body: { justification_id: id } }).catch(function () {}); })); })();
      await advance({ status: 'finished' });
    });
  }
  /* التصحيح فور الإرسال، وأي فشل لا يمنع الطالب (يبقى «قيد المراجعة» ويُعاد من لوحة المدرّس) */
  function grade(id) { try { db().functions.invoke('grade-justification', { body: { justification_id: id } }).catch(function () {}); } catch (e) {} }

  /* ---- الطالب: النتيجة ---- */
  function resHtml() {
    var r = X.res;
    if (!r || !r.visible) return '<div class="card"><h2>' + h(T('تم تسليم الاختبار', 'Exam submitted')) + '</h2><p class="sub">' + h(T('ستظهر نتيجتك بعد أن يطلقها المدرّس.', 'Your result will appear after the instructor releases it.')) + '</p><button class="btn" data-act="xm-back">' + h(T('رجوع', 'Back')) + '</button></div>';
    var rows = (r.rows || []).map(function (q, qi) {
      var sel = q.selected || [], cor = q.correct || [], full = sel.slice().sort().join() === cor.slice().sort().join(), sc = Number(q.choice_score) || 0;
      var cls = full ? 'good' : sc > 0 ? 'mid' : 'bad', lab = full ? T('صحيحة ✓', 'Correct ✓') : sc > 0 ? T('صحيحة جزئياً', 'Partially correct') : sel.length ? T('خاطئة ✗', 'Incorrect ✗') : T('بلا إجابة', 'No answer');
      var opts = (q.options || []).map(function (o, i) { var c = cor.indexOf(i) > -1, on = sel.indexOf(i) > -1; return '<div dir="auto" class="xm-opt' + (c ? ' cor' : on ? ' wrong' : '') + '"><span><span class="xm-let" dir="ltr">' + LET(i) + '.</span> ' + h(o) + (on ? ' <b>← ' + h(T('إجابتك', 'your answer')) + '</b>' : '') + (c ? ' ✓' : '') + '</span></div>'; }).join('');
      var showJ = !(r.mode === 'choice' || !q.just_text);
      return '<div class="xm-que"><div class="xm-info ' + cls + '"><div class="xm-qn">' + h(T('السؤال', 'Question')) + '<b>' + (qi + 1) + '</b></div><div style="font-weight:700">' + h(lab) + '</div><div class="xm-stt" style="margin-top:6px">' + h(T('الدرجة: ', 'Mark: ')) + r2(sc) + '</div></div>' +
        '<div class="xm-content"><div class="xm-qtext" dir="auto">' + h(q.stem) + '</div>' + opts +
        (showJ ? '<div class="xm-fb"><b>' + h(T('تبريرك: ', 'Your justification: ')) + '</b>' + h(q.just_text || '—') + (q.pending ? '<div class="sub">' + h(T('قيد المراجعة', 'Under review')) + '</div>' : '<div>' + h(T('درجة التبرير: ', 'Justification mark: ')) + r2(q.just_score) + (q.feedback ? ' — ' + h(q.feedback) : '') + '</div>') + '</div>' : '') + '</div></div>';
    }).join('');
    return '<div class="card"><div class="xm-score"><div><div class="sub">' + h(T('نتيجتك', 'Your result')) + '</div><span class="big">' + r.total + '</span> <span class="of">/ ' + r.max + '</span></div><div class="sub">' + h(T('الاختيار: ', 'Choices: ')) + r.choice_total + (r.mode === 'choice' ? '' : '<br>' + h(T('التبرير: ', 'Justifications: ')) + r.just_total) + (r.mode !== 'choice' && r.unreviewed ? '<br>' + h(T('بعض التبريرات لم تُعتمد بعد', 'some justifications are not approved yet')) : '') + '</div></div>' + rows + '<button class="btn" data-act="xm-back">' + h(T('رجوع', 'Back')) + '</button></div>';
  }

  /* ---- المدرّس: القائمة ---- */
  function insList() {
    var u = X.usage, usage = u ? '<p class="sub">' + h(u.configured ? T('النموذج المجاني: مُفعّل · استدعاءات اليوم ', 'Free LLM: on · calls today ') + u.today_calls + ' / ' + u.daily_limit : T('النموذج المجاني غير مُعدّ: التصحيح بالقواعد فقط، والملتبس يذهب إليك للمراجعة.', 'Free LLM not configured: rules only; ambiguous answers go to you.')) + (u.pending ? ' · ' + h(T('بانتظار إعادة المحاولة: ', 'pending retry: ')) + u.pending : '') + (u.failed_today ? ' · ' + h(T('إخفاقات اليوم: ', 'failures today: ')) + u.failed_today : '') + '</p>' : '';
    var rows = (X.list || []).map(function (e) {
      var nq = e.ex_questions && e.ex_questions[0] ? e.ex_questions[0].count : 0, cc = X.cnt && X.cnt[e.id]; if (cc) nq = Number(cc.fixed) + Number(cc.drawn);
      return '<div class="row" style="align-items:flex-start"><div class="main"><div class="t">' + h(e.title) + ' ' + (e.published ? '<span class="pill ok">' + h(T('منشور', 'Published')) + '</span>' : '<span class="pill">' + h(T('مسودة', 'Draft')) + '</span>') + (e.released ? ' <span class="pill ok">' + h(T('النتائج مُطلقة', 'Results released')) + '</span>' : '') + '</div>' +
        '<div class="sub">' + nq + ' ' + h(T('سؤال', 'questions')) + (cc && Number(cc.drawn) ? ' (' + cc.fixed + h(T(' ثابت + ', ' fixed + ')) + cc.drawn + h(T(' عشوائي من البنك لكل طالب', ' random from bank per student')) + ')' : '') + ' · ' + h(T('الشعب: ', 'Cohorts: ')) + h(cohNames(e.cohort_ids)) + audHtml(e) + '</div>' + warnHtml(e, nq) + '</div>' +
        '<div class="act" style="display:flex;gap:4px;flex-wrap:wrap"><button class="btn sm" data-act="xm-edit" data-id="' + e.id + '">' + h(T('تحرير', 'Edit')) + '</button><button class="btn sm" data-act="xm-dup" data-id="' + e.id + '">' + h(T('نسخ', 'Duplicate')) + '</button><button class="btn sm pri" data-act="xm-rev" data-id="' + e.id + '">' + h(T('المراجعة والنتائج', 'Review & results')) + '</button>' +
        '<button class="btn sm" data-act="xm-pub" data-id="' + e.id + '">' + h(e.published ? T('إلغاء النشر', 'Unpublish') : T('نشر', 'Publish')) + '</button>' + (e.released ? '<button class="btn sm" data-act="xm-rel" data-m="off" data-id="' + e.id + '">' + h(T('إخفاء النتائج', 'Hide results')) + '</button><span class="pill">' + h(e.release_mode === 'choice' ? T('منشورة: الاختيار فقط', 'Released: choices only') : T('منشورة: مع التبرير', 'Released: with justification')) + '</span><button class="btn sm" data-act="xm-rel" data-m="' + (e.release_mode === 'choice' ? 'full' : 'choice') + '" data-id="' + e.id + '">' + h(e.release_mode === 'choice' ? T('تحويل: مع التبرير', 'Switch: with justification') : T('تحويل: الاختيار فقط', 'Switch: choices only')) + '</button>' : '<button class="btn sm" data-act="xm-rel" data-m="full" data-id="' + e.id + '">' + h(T('إطلاق النتائج (مع التبرير)', 'Release (with justification)')) + '</button><button class="btn sm" data-act="xm-rel" data-m="choice" data-id="' + e.id + '">' + h(T('إطلاق الدرجات بدون التبرير', 'Release choices only')) + '</button>') + '' +
        '<button class="btn sm bad" data-act="xm-del" data-id="' + e.id + '" data-confirm="1" data-confirm-text="' + h(T('اضغط لتأكيد الحذف النهائي', 'Click to confirm')) + '">' + h(T('حذف', 'Delete')) + '</button></div></div>';
    }).join('');
    return '<div class="card"><h2>' + h(T('الاختبارات', 'Exams')) + '</h2>' + usage + settingsHtml() + externalHtml() + '<button class="btn pri" data-act="xm-new">+ ' + h(T('اختبار جديد', 'New exam')) + '</button> <button class="btn" data-act="xb-open">🏦 ' + h(T('بنك الأسئلة', 'Question bank')) + '</button> <button class="btn" data-act="xm-tpl">⬇ ' + h(T('قالب استيراد الأسئلة (Excel)', 'Question import template (Excel)')) + '</button><div class="list" style="margin-top:8px">' + (rows || '<div class="empty">' + h(T('لا اختبارات بعد', 'No exams yet')) + '</div>') + '</div>' +
      '<p class="sub">' + h(T('الطلبة الخارجيون: أنشئ لهم حسابات من «إدارة ← إنشاء حسابات» برفع Excel (الرقم الجامعي والاسم) إلى شعبة خارجية، وكلمتهم الافتراضية 12345678، ثم اختر هذه الشعبة في الاختبار.', 'External students: create accounts via Admin → Create accounts with an Excel upload into an "external" cohort (default password 12345678), then pick that cohort in the exam.')) + '</p></div>';
  }
  function settingsHtml() {
    var st = X.settings; if (!st || role() !== 'admin') return '';
    return '<details style="margin:8px 0"><summary class="sub">⚙ ' + h(T('إعدادات النموذج المجاني (اختياري)', 'Free LLM settings (optional)')) + '</summary><div class="form">' +
      '<label>' + h(T('رابط المزوّد (chat/completions المتوافق مع OpenAI، https)', 'Provider URL (OpenAI-compatible chat/completions, https)')) + '<input id="st-url" dir="ltr" value="' + h(st.llm_url || '') + '" placeholder="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"></label>' +
      '<label>' + h(T('اسم النموذج', 'Model name')) + '<input id="st-model" dir="ltr" value="' + h(st.llm_model || '') + '"></label>' +
      '<label>' + h(T('الحد اليومي للاستدعاءات', 'Daily call limit')) + '<input id="st-day" inputmode="numeric" value="' + h(st.daily_call_limit == null ? 1000 : st.daily_call_limit) + '"></label>' +
      '<label>' + h(T('حد الاستدعاءات لكل طالب في الساعة', 'Per-student calls per hour')) + '<input id="st-hr" inputmode="numeric" value="' + h(st.per_student_hour == null ? 60 : st.per_student_hour) + '"></label></div>' +
      '<p class="sub">' + h(T('المفتاح لا يُدخل هنا أبداً: يُضبط من الخادم عبر supabase secrets (LLM_API_KEY). لا يُرسل للمزوّد اسم الطالب ولا رقمه.', 'Never enter the key here: set it server-side via supabase secrets (LLM_API_KEY). No student name or number is sent to the provider.')) + '</p>' +
      '<button class="btn sm pri" data-act="xm-setsave">' + h(T('حفظ الإعدادات', 'Save settings')) + '</button></details>';
  }
  function externalHtml() {
    var L = X.ext; if (!L || role() !== 'admin') return '';
    var rows = L.map(function (c) {
      return '<div class="row"><div class="main"><div class="t">' + h(c.name) + ' <span class="sub">(' + c.members + ')</span> ' + (c.is_external ? '<span class="pill ok">' + h(T('خارجية: معزولة عن بيانات الكلية', 'External: isolated')) + '</span>' : '') + '</div></div><div class="act" style="display:flex;gap:4px;flex-wrap:wrap">' +
        '<button class="btn sm" data-act="xm-extset" data-id="' + c.id + '" data-on="' + (c.is_external ? 0 : 1) + '">' + h(c.is_external ? T('إلغاء كونها خارجية', 'Unmark external') : T('اجعلها شعبة خارجية', 'Mark as external')) + '</button>' +
        (c.is_external && c.members > 0 ? '<button class="btn sm bad" data-act="xm-extdel" data-id="' + c.id + '" data-n="' + h(c.name) + '">' + h(T('حذف حسابات هذه الشعبة', 'Delete this cohort\'s accounts')) + '</button>' : '') + '</div></div>';
    }).join('');
    return '<details style="margin:8px 0"><summary class="sub">🌐 ' + h(T('الطلبة الخارجيون (من جامعة أخرى): عزلهم عن بيانات الكلية', 'External students (other university): isolate from college data')) + '</summary>' +
      '<p class="sub">' + h(T('الشعبة المعلَّمة «خارجية» لا يظهر أعضاؤها في قوائم الطلبة ولا البحث ولا التكرار ولا استبيانات الطلبة، ولا يراسلون أحداً ولا يراسلهم أحد. يرون الاختبارات المنشورة لشعبتهم فقط. احذف حساباتهم بعد انتهاء الاختبار.', 'Members of an external cohort are hidden from student lists, search, duplicates and student polls, and cannot message or be messaged. They only see exams published to their cohort. Delete their accounts after the exam.')) + '</p><div class="list">' + (rows || '<div class="empty">—</div>') + '</div></details>';
  }
  function audCount(e) { if (!X.ext) return null; var m = {}; X.ext.forEach(function (c) { m[c.id] = Number(c.members) || 0; }); return (e.cohort_ids || []).reduce(function (s, i) { return s + (m[i] || 0); }, 0); }
  function audHtml(e) { var n = audCount(e); return n == null ? '' : ' · ' + h(T('الطلبة المستهدفون: ', 'Target students: ')) + n; }
  function warnHtml(e, nq) {
    var w = [], n = audCount(e);
    if (!nq) w.push(T('لا أسئلة بعد', 'no questions yet'));
    if (!(e.cohort_ids || []).length) w.push(T('لم تُختر شعبة', 'no cohort selected'));
    else if (n === 0) w.push(T('لا طلبة في الشعب المختارة: لن يرى أحد الاختبار. انقل الطلبة إلى الشعبة من «التواصل ← إدارة ← الطلبة والشعب».', 'the selected cohorts have no students, so nobody will see the exam. Move students into the cohort from Communication → Admin → Students & cohorts.'));
    if (!e.published) w.push(T('مسودة: لا يراها الطلبة حتى تضغط «نشر»', 'draft: students cannot see it until you press Publish'));
    return w.length ? '<div class="pill warn" style="margin-top:4px;white-space:normal">⚠ ' + h(w.join(' · ')) + '</div>' : '';
  }
  function cohNames(ids) { var m = {}; (X.cohorts || []).forEach(function (c) { m[c.id] = c.name; }); return (ids || []).map(function (i) { return m[i] || i; }).join('، ') || '—'; }

  /* ---- المدرّس: المحرّر ---- */
  function conceptsToText(cs, names) {
    if (Array.isArray(cs) && cs.length) return cs.map(function (c) { return c.k + ((c.syn || []).length ? ' = ' + c.syn.join('، ') : ''); }).join('\n');
    return (names || []).join('\n');
  }
  function parseConcepts(t) {
    return String(t || '').split(/\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var p = l.split('='), k = p[0].trim(), syn = (p.slice(1).join('=') || '').split(/[,،;|]/).map(function (x) { return x.trim(); }).filter(Boolean);
      return { k: k.slice(0, 120), syn: syn.slice(0, 30).map(function (x) { return x.slice(0, 120); }) };
    }).filter(function (c) { return c.k; }).slice(0, 20);
  }
  function blankQ() { return { id: null, stem: '', options: ['', '', '', ''], correct: [], multi: false, category: '', time_sec: '', key: '', concepts: '', img: '' }; }
  function qCardHtml(q, qi) {
    var adv = !!(String(q.category || '').trim() || String(q.time_sec || '').trim() || String(q.key || '').trim() || String(q.concepts || '').trim()), nc = (q.correct || []).length;
    return '<div class="xm-rv xq" data-qi="' + qi + '"><div class="xq-h"><span class="xq-n">' + (qi + 1) + '</span><b>' + h(T('سؤال', 'Question')) + '</b><span class="xq-sp"></span>' +
      '<button class="btn sm bad" data-act="xm-qdel" data-i="' + qi + '" data-confirm="1" data-confirm-text="' + h(T('اضغط لتأكيد حذف السؤال', 'Click to confirm')) + '" title="' + h(T('حذف السؤال', 'Delete question')) + '">🗑 ' + h(T('حذف', 'Delete')) + '</button></div>' +
      '<textarea data-q="stem" rows="2" class="xq-stem" placeholder="' + h(T('اكتب نص السؤال هنا…', 'Type the question here…')) + '">' + h(q.stem) + '</textarea>' +
      '<div class="xq-img">' + (q.img ? '<img class="xq-thumb" src="' + h(q.img) + '" alt=""><button class="btn sm bad" data-act="xm-imgdel" data-i="' + qi + '">✕ ' + h(T('إزالة الصورة', 'Remove image')) + '</button>' : '') + '<label class="btn sm" style="cursor:pointer">🖼 ' + h(q.img ? T('تغيير الصورة', 'Change image') : T('إرفاق صورة (اختياري)', 'Attach image (optional)')) + '<input type="file" hidden accept="image/*" data-xm="qimg" data-i="' + qi + '"></label></div>' +
      '<div class="xq-lbl">' + h(T('الخيارات', 'Options')) + ' <span class="sub">— ' + h(T('ضع علامة ✓ على الإجابة الصحيحة', 'tick ✓ the correct answer')) + '</span></div>' +
      '<div class="xq-os">' + q.options.map(function (o, oi) { return '<div class="xq-o"><label class="xq-c" title="' + h(T('إجابة صحيحة', 'Correct')) + '"><input type="checkbox" data-q="cor" data-o="' + oi + '"' + (q.correct.indexOf(oi) > -1 ? ' checked' : '') + '><span>' + h(T('صحيحة', 'Correct')) + '</span></label><span class="xq-l">' + LET(oi) + '</span><textarea class="xq-ta" dir="auto" rows="1" data-q="opt" data-o="' + oi + '" placeholder="' + h(T('الخيار ', 'Option ')) + LET(oi) + '">' + h(o) + '</textarea>' + (q.options.length > 2 ? '<button class="btn sm" data-act="xm-odel" data-i="' + qi + '" data-o="' + oi + '" title="' + h(T('حذف الخيار', 'Remove option')) + '">✕</button>' : '') + '</div>'; }).join('') + '</div>' +
      '<div class="xq-row">' + (q.options.length < 10 ? '<button class="btn sm" data-act="xm-oadd" data-i="' + qi + '">＋ ' + h(T('خيار', 'Option')) + '</button>' : '') +
      '<label class="ck"><input type="checkbox" data-q="multi"' + (q.multi ? ' checked' : '') + '> ' + h(T('أكثر من إجابة صحيحة (درجة جزئية)', 'Multiple correct answers (partial credit)')) + '</label></div>' +
      '<details class="xq-adv"' + (adv ? ' open' : '') + '><summary>⚙ ' + h(T('خيارات متقدمة: التصنيف، معيار التبرير', 'Advanced: category, justification rubric')) + '</summary>' +
      '<div class="form"><label>' + h(T('التصنيف (اختياري)', 'Category (optional)')) + '<input data-q="category" value="' + h(q.category) + '"></label></div>' +
      '<label>' + h(T('معيار التبرير: الفكرة الصحيحة (للمصحّح الآلي فقط، لا يراه الطالب)', 'Rubric: key reasoning (grader only; hidden from students)')) + '<textarea data-q="key" rows="2" style="width:100%">' + h(q.key) + '</textarea></label>' +
      '<label>' + h(T('المفاهيم المطلوبة مع مرادفاتها (سطر لكل مفهوم: المفهوم = مرادف1، مرادف2 — عربي وإنجليزي). يُصحَّح تلقائياً بالقواعد دون أي استدعاء خارجي حين تتطابق ≥80٪ من المفاهيم.', 'Required concepts with synonyms (one line each: concept = syn1, syn2 — Arabic & English). Auto-graded by rules, no external call, when ≥80% match.')) + '<textarea data-q="concepts" rows="4" dir="auto" style="width:100%" placeholder="انقباض الرحم = انقباضات الرحم، uterine contraction\nوقف النزف = النزف بعد الولادة، postpartum bleeding">' + h(q.concepts) + '</textarea></label></details></div>';
  }
  function editHtml() {
    var E = X.ed, e = E.exam;
    var coh = '<div class="xm-chips">' + (X.cohorts || []).filter(function (c) { return c.is_active !== false; }).map(function (c) { return '<label><input type="checkbox" data-ex="coh" value="' + c.id + '"' + ((e.cohort_ids || []).indexOf(c.id) > -1 ? ' checked' : '') + '> ' + h(c.name) + '</label>'; }).join('') + '</div>';
    var qs = E.qs.map(qCardHtml).join('');
    return '<div class="card xm-ed"><div style="display:flex;gap:8px;align-items:center"><button class="btn sm" data-act="xm-back">' + h(T('رجوع', 'Back')) + '</button><b>' + h(e.id ? T('تحرير الاختبار', 'Edit exam') : T('اختبار جديد', 'New exam')) + '</b></div>' +
      '<div class="form"><label>' + h(T('العنوان', 'Title')) + '<input id="xm-title" value="' + h(e.title || '') + '" maxlength="200"></label>' +
      '<label>' + h(T('يفتح في (اختياري)', 'Opens at (optional)')) + '<input id="xm-open" type="datetime-local" value="' + h(dtv(e.opens_at)) + '"></label>' +
      '<label>' + h(T('يُغلق في (اختياري)', 'Closes at (optional)')) + '<input id="xm-close" type="datetime-local" value="' + h(dtv(e.closes_at)) + '"></label>' +
      '<label>' + h(T('المدة الكلية بالدقائق (اتركها فارغة لعدم التحديد)', 'Total minutes (blank = none)')) + '<input id="xm-dur" inputmode="numeric" value="' + h(e.duration_min || '') + '"></label>' +
      '<label>' + h(T('نمط التنقل بين الأسئلة', 'Question navigation')) + '<select id="xm-nav" data-ex="nav"' + (e.locked ? ' disabled' : '') + '><option value="seq"' + (e.nav_mode !== 'free' ? ' selected' : '') + '>' + h(T('تسلسلي: سؤال بسؤال ولا رجوع للسابق', 'Sequential: one by one, no going back')) + '</option><option value="free"' + (e.nav_mode === 'free' ? ' selected' : '') + '>' + h(T('تنقل حر (مثل مودل): لوحة أسئلة، رجوع وتعديل، تعليم للمراجعة', 'Free navigation (Moodle-style): question panel, go back, flag')) + '</option></select></label>' +
      (e.nav_mode === 'free' ? '<label>' + h(T('عدد الأسئلة في الشاشة الواحدة (1 إلى 50)', 'Questions per screen (1–50)')) + '<input id="xm-ps" inputmode="numeric" value="' + h(e.page_size || 1) + '"></label><div class="sub">' + h(T('في التنقل الحر لا يُطبَّق زمن كل سؤال، ويبقى الزمن الكلي وموعد الإغلاق فقط. لا يمكن تغيير النمط بعد أن يبدأ أي طالب.', 'Free mode ignores per-question time; only total time and the close time apply. The mode cannot be changed once a student has started.')) + '</div>' : '') +
      '<label>' + h(T('أسئلة الاختبار', 'Exam questions')) + '<select id="xm-uj"' + (e.locked ? ' disabled' : '') + '><option value="1"' + (e.use_just === false ? '' : ' selected') + '>' + h(T('بتبرير علمي (يُقيَّم)', 'With justification (graded)')) + '</option><option value="0"' + (e.use_just === false ? ' selected' : '') + '>' + h(T('بدون تبرير (اختيار فقط)', 'No justification (choice only)')) + '</option></select></label>' +
      '<label>' + h(T('وزن الاختيار', 'Choice weight')) + '<input id="xm-wc" inputmode="decimal" value="' + h(e.choice_weight == null ? 1 : e.choice_weight) + '"></label>' +
      '<label>' + h(T('وزن التبرير', 'Justification weight')) + '<input id="xm-wj" inputmode="decimal" value="' + h(e.just_weight == null ? 1 : e.just_weight) + '"></label>' +
      '<label>' + h(T('عرض النتيجة للطالب', 'Result visibility')) + '<select id="xm-fm"><option value="after_release"' + (e.feedback_mode !== 'immediate' ? ' selected' : '') + '>' + h(T('بعد أن أطلقها أنا (موصى به)', 'After I release it (recommended)')) + '</option><option value="immediate"' + (e.feedback_mode === 'immediate' ? ' selected' : '') + '>' + h(T('فور التسليم', 'Right after submitting')) + '</option></select></label></div>' +
      shHtml(e) +
      '<label>' + h(T('الوصف (اختياري)', 'Description (optional)')) + '<textarea id="xm-desc" rows="2" style="width:100%">' + h(e.description || '') + '</textarea></label>' +
      '<div class="sub" style="margin-top:8px">' + h(T('الشعب المستهدفة', 'Target cohorts')) + '</div>' + coh +
      pkHtml(E) + '<h3 style="margin-top:14px">' + h(T('الأسئلة الثابتة (يراها كل الطلبة)', 'Fixed questions (every student sees them)')) + '</h3><p class="sub"><label class="btn sm" style="cursor:pointer">⬆ ' + h(T('استيراد الأسئلة دفعة واحدة من Excel / CSV', 'Import all questions from Excel / CSV')) + '<input type="file" hidden accept=".xlsx,.xls,.csv" data-xm="qimport"></label> <button class="btn sm" data-act="xm-tpl">⬇ ' + h(T('القالب', 'Template')) + '</button> <button class="btn sm" data-act="xm-qexp">⬇ ' + h(T('تصدير أسئلة هذا الاختبار', 'Export this exam\'s questions')) + '</button><br>' + h(T('صف لكل سؤال. تُضاف الأسئلة إلى المحرّر للمراجعة قبل الحفظ.', 'One row per question. Questions are added to the editor for review before saving.')) + '</p>' + qs + '<div class="tabs"><button class="btn" data-act="xm-qadd">+ ' + h(T('سؤال', 'Question')) + '</button><button class="btn" data-act="xm-preview">👁 ' + h(T('معاينة كما يراه الطالب', 'Preview as student')) + '</button><button class="btn pri" data-act="xm-save"' + (X.busy ? ' disabled' : '') + '>' + h(T('حفظ الاختبار', 'Save exam')) + '</button></div></div>';
  }
  function collect() {
    var E = X.ed; if (!E || (X.view !== 'edit' && X.view !== 'bgrp')) return;
    var e = E.exam, v = function (id) { var x = $q('#' + id); return x ? x.value : ''; };
    e.title = v('xm-title'); e.description = v('xm-desc'); e.feedback_mode = v('xm-fm') || 'after_release';
    e.opens_at = v('xm-open') ? new Date(v('xm-open')).toISOString() : null; e.closes_at = v('xm-close') ? new Date(v('xm-close')).toISOString() : null;
    e.duration_min = num(v('xm-dur'), null); if ($q('#xm-shq')) e.shuffle_q = $q('#xm-shq').checked; if ($q('#xm-sho')) e.shuffle_o = $q('#xm-sho').checked; if ($q('#xm-pq')) e.per_question_sec = num(v('xm-pq'), null); if ($q('#xm-nav')) e.nav_mode = v('xm-nav') || 'seq'; if ($q('#xm-ps')) e.page_size = num(v('xm-ps'), 1); if (e.nav_mode === 'free') e.per_question_sec = null; e.choice_weight = num(v('xm-wc'), 1); e.just_weight = num(v('xm-wj'), 1); if ($q('#xm-uj')) { e.use_just = v('xm-uj') !== '0'; if (!e.use_just) e.just_weight = 0; }
    e.cohort_ids = Array.prototype.map.call(document.querySelectorAll('[data-ex="coh"]:checked'), function (c) { return Number(c.value); });
    if (E.pk) { Array.prototype.forEach.call(document.querySelectorAll('[data-pk]'), function (i) { var r = E.pk.rows.filter(function (x) { return String(x.g) === i.dataset.pk; })[0]; if (r) r.n = Math.max(0, Math.floor(num(i.value, 0)) || 0); }); }
    E.qs.forEach(function (q, qi) {
      var box = document.querySelector('.xm-rv[data-qi="' + qi + '"]'); if (!box) return;
      var g = function (k) { var x = box.querySelector('[data-q="' + k + '"]'); return x ? x.value : ''; };
      q.stem = g('stem'); q.category = g('category'); q.time_sec = ''; q.key = g('key'); q.concepts = g('concepts');
      q.multi = !!(box.querySelector('[data-q="multi"]') || {}).checked;
      q.options = Array.prototype.map.call(box.querySelectorAll('[data-q="opt"]'), function (i) { return i.value; });
      q.correct = Array.prototype.map.call(box.querySelectorAll('[data-q="cor"]:checked'), function (i) { return Number(i.dataset.o); });
    });
  }
  async function probeX() { if (X.px !== undefined) return; try { var r = await db().from('ex_questions').select('img').limit(1); if (r && r.error && /img|column|schema/i.test(r.error.message || '')) X.px = false; else if (r && !r.error) X.px = true; } catch (e) {} }
  function shHtml(e) { if (X.px === false) return ''; return '<div class="xq-set" style="display:flex;gap:18px;flex-wrap:wrap;margin:6px 0"><label class="ck"><input type="checkbox" id="xm-shq"' + (e.shuffle_q ? ' checked' : '') + '> ' + h(T('ترتيب الأسئلة عشوائياً لكل طالب', 'Shuffle question order per student')) + '</label><label class="ck"><input type="checkbox" id="xm-sho"' + (e.shuffle_o ? ' checked' : '') + '> ' + h(T('ترتيب الخيارات عشوائياً لكل طالب', 'Shuffle option order per student')) + '</label></div>'; }
  function imgResize(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader(); fr.onerror = function () { rej(new Error(T('تعذّر قراءة الملف', 'Cannot read file'))); };
      fr.onload = function () { var im = new Image(); im.onerror = function () { rej(new Error(T('الملف ليس صورة صالحة', 'Not a valid image'))); };
        im.onload = function () { var sc = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * sc)); c.height = Math.max(1, Math.round(im.height * sc)); var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); var q = 0.82, d; do { d = c.toDataURL('image/jpeg', q); q -= 0.1; } while (d.length > 350000 && q > 0.3); if (d.length > 550000) rej(new Error(T('الصورة كبيرة جداً', 'Image too large'))); else res(d); };
        im.src = fr.result; };
      fr.readAsDataURL(file);
    });
  }
  async function qImg(i, f) {
    if (!f) return; if (X.px === false) { X.err = T('شغّل ملف exams-extras.sql في Supabase أولاً لاستخدام الصور.', 'Run exams-extras.sql in Supabase first to use images.'); redraw(); return; }
    try { var d = await imgResize(f); collect(); if (X.ed && X.ed.qs[i]) X.ed.qs[i].img = d; X.err = ''; } catch (e) { X.err = (e && e.message) || String(e); } redraw();
  }
  async function openEditor(id) {
    await probeX();
    var E = { exam: { cohort_ids: [], choice_weight: 1, just_weight: 1, feedback_mode: 'after_release' }, qs: [] };
    if (id) {
      var r = await db().from('ex_exams').select('*').eq('id', id).single(); if (r.error) throw new Error(r.error.message); E.exam = r.data; E.hadNav = 'nav_mode' in r.data; E.hadUJ = 'use_just' in r.data;
      var q = await db().from('ex_questions').select('*, justification_rubrics(*)').eq('exam_id', id).is('grp', null).order('pos').order('id'); E.hasGrp = !q.error; if (q.error && /grp/.test(q.error.message)) q = await db().from('ex_questions').select('*, justification_rubrics(*)').eq('exam_id', id).order('pos').order('id'); if (q.error) throw new Error(q.error.message);
      E.qs = (q.data || []).map(function (x) { var rb = x.justification_rubrics; rb = Array.isArray(rb) ? rb[0] : rb; rb = rb || {}; return { id: x.id, stem: x.stem, options: x.options, correct: x.correct_options, multi: x.multi_select, category: x.category || '', time_sec: x.time_sec || '', img: x.img || '', key: rb.key_reasoning || '', concepts: conceptsToText(rb.concepts, rb.required_concepts) }; });
    } else E.qs = [blankQ()];
    await pkInit(E);
    X.ed = E; X.view = 'edit'; X.msg = '';
  }
  /* ---- استيراد الأسئلة من Excel/CSV: صف لكل سؤال. أي خطأ في أي صف يمنع الاستيراد كله ويُعرض بالتفصيل ---- */
  var LMAP = { '1': 0, 'ا': 0, 'a': 0, '2': 1, 'ب': 1, 'b': 1, '3': 2, 'ج': 2, 'c': 2, '4': 3, 'د': 3, 'd': 3, '5': 4, 'ه': 4, 'e': 4, '6': 5, 'و': 5, 'f': 5, '7': 6, 'g': 6, '8': 7, 'h': 7, '9': 8, 'i': 8, '10': 9, 'j': 9 };
  function nk(x) { return String(x == null ? '' : x).replace(/[​-‏‪-‮﻿ـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function optIdx(h) { var k = nk(h).replace(/^(خيار|الخيار|option|choice)\s*/, '').replace(/[\s.:)]+$/, ''); return Object.prototype.hasOwnProperty.call(LMAP, k) ? LMAP[k] : -1; }
  function colKind(h) {
    var k = nk(h); if (!k) return '';
    if (/^(السؤال|نص السؤال|سؤال|question|stem|q)$/.test(k)) return 'stem';
    if (/^(الاجابه الصحيحه|الاجابه|الصحيح|الجواب|الاجابات الصحيحه|correct|answer|correct answer)$/.test(k) || /^(الاجابه الصحيحه|correct)/.test(k)) return 'cor';
    if (/^(التصنيف|الفئه|category)$/.test(k)) return 'cat';
    if (/(زمن|ثواني|ثانيه|seconds|time)/.test(k)) return 'sec';
    if (/(معيار|الفكره|rubric|key reasoning|key)/.test(k)) return 'key';
    if (/(المفاهيم|مفاهيم|concepts)/.test(k)) return 'con';
    return optIdx(h) >= 0 ? 'opt' : '';
  }
  function parseAoa(aoa) {
    var hr = -1, kinds = [], r, c;
    for (r = 0; r < Math.min(aoa.length, 5) && hr < 0; r++) { var ks = (aoa[r] || []).map(colKind); if (ks.indexOf('stem') > -1 && ks.indexOf('cor') > -1 && ks.filter(function (k) { return k === 'opt'; }).length >= 2) { hr = r; kinds = ks; } }
    if (hr < 0) return { qs: [], errors: [T('لم أجد صف العناوين. يجب أن يحوي: السؤال، خيارين على الأقل (أ، ب…)، الإجابة الصحيحة. حمّل القالب.', 'Header row not found. Needs: Question, at least two options (A, B…), Correct answer. Download the template.')] };
    var cols = { stem: -1, cor: -1, cat: -1, sec: -1, key: -1, con: -1 }, optCols = [];
    kinds.forEach(function (k, i) { if (k === 'opt') optCols.push({ i: i, n: optIdx(aoa[hr][i]) }); else if (k && cols[k] === -1) cols[k] = i; });
    optCols.sort(function (a, b) { return a.n - b.n; });
    var qs = [], errors = [], cell = function (row, i) { return i < 0 || row[i] == null ? '' : String(row[i]).replace(/\r/g, '').trim(); };
    for (r = hr + 1; r < aoa.length; r++) {
      var row = aoa[r] || [], stem = cell(row, cols.stem), n = r + 1;
      if (!row.some(function (x) { return String(x == null ? '' : x).trim(); })) continue;
      if (!stem) { errors.push(T('الصف ' + n + ': نص السؤال فارغ', 'Row ' + n + ': empty question')); continue; }
      var opts = [], map = {};
      optCols.forEach(function (oc) { var t = cell(row, oc.i); if (t) { map[oc.n] = opts.length; opts.push(t); } });
      if (opts.length < 2) { errors.push(T('الصف ' + n + ': يلزم خياران على الأقل', 'Row ' + n + ': at least two options')); continue; }
      var raw = cell(row, cols.cor), toks = raw.split(/[,،;|+\s\/&]+/).filter(Boolean), cor = [], bad = false;
      toks.forEach(function (t) {
        var k = nk(t), parts = (!Object.prototype.hasOwnProperty.call(LMAP, k) && /^[a-j]{2,}$/.test(k)) ? k.split('') : [k];
        parts.forEach(function (p) { if (!Object.prototype.hasOwnProperty.call(LMAP, p) || map[LMAP[p]] == null) bad = true; else if (cor.indexOf(map[LMAP[p]]) < 0) cor.push(map[LMAP[p]]); });
      });
      if (!raw || bad || !cor.length) { errors.push(T('الصف ' + n + ': الإجابة الصحيحة «' + raw + '» غير مفهومة أو تشير لخيار غير موجود (استخدم الحرف مثل B أو ب، وللمتعدد: A,C)', 'Row ' + n + ': correct answer "' + raw + '" is invalid or points to a missing option (use a letter like B; multiple: A,C)')); continue; }
      var secN = '';
      qs.push({ id: null, stem: stem.slice(0, 4000), options: opts, correct: cor.sort(function (a, b) { return a - b; }), multi: cor.length > 1, category: cell(row, cols.cat).slice(0, 100), time_sec: secN === '' ? '' : String(Math.floor(secN)), key: cell(row, cols.key), concepts: cell(row, cols.con).split(/\n|;|؛/).map(function (l) { return l.trim(); }).filter(Boolean).join('\n') });
    }
    if (!qs.length && !errors.length) errors.push(T('لا أسئلة في الملف', 'No questions in the file'));
    return { qs: qs, errors: errors };
  }
  function applyExamSheet(aoa, e) {
    (aoa || []).forEach(function (row) {
      var k = nk(row[0]), v = row[1] == null ? '' : String(row[1]).trim(); if (!k || v === '') return;
      if (/^(العنوان|عنوان الاختبار|title)$/.test(k)) e.title = v.slice(0, 200);
      else if (/^(الوصف|description)$/.test(k)) e.description = v.slice(0, 2000);
      else if (/(ترتيب الاسئله|shuffle q)/.test(k)) { if (X.px !== false) e.shuffle_q = /^(نعم|yes|y|1|true)$/i.test(v); }
      else if (/(ترتيب الخيارات|shuffle o)/.test(k)) { if (X.px !== false) e.shuffle_o = /^(نعم|yes|y|1|true)$/i.test(v); }
      else if (/(المده|duration|total)/.test(k)) { var d = num(v, NaN); if (!isNaN(d) && d >= 1 && d <= 1440) e.duration_min = Math.floor(d); }
    });
  }
  var QH = ['السؤال', 'أ', 'ب', 'ج', 'د', 'هـ', 'و', 'الإجابة الصحيحة', 'التصنيف', 'معيار التبرير', 'المفاهيم ومرادفاتها'];
  function xlsxBook(qrows, erows, withHelp) {
    var X_ = window.XLSX, wb = X_.utils.book_new(), w1 = X_.utils.aoa_to_sheet([QH].concat(qrows));
    w1['!cols'] = [46, 18, 18, 18, 18, 18, 18, 16, 14, 40, 50].map(function (w) { return { wch: w }; });
    X_.utils.book_append_sheet(wb, w1, 'الأسئلة');
    X_.utils.book_append_sheet(wb, X_.utils.aoa_to_sheet(erows), 'الاختبار');
    if (withHelp) X_.utils.book_append_sheet(wb, X_.utils.aoa_to_sheet([
      ['صف واحد لكل سؤال. لا تغيّر عناوين الأعمدة.'], ['الخيارات: من 2 إلى 6 (أ إلى هـ…)، ويمكن ترك الزائد فارغاً.'],
      ['الإجابة الصحيحة: حرف الخيار (ب أو B). لأكثر من إجابة افصل بفاصلة: A,C (يصبح متعدد الإجابات بدرجة جزئية).'],
      ['التصنيف ومعيار التبرير والمفاهيم: اختيارية. صور الأسئلة تُرفق من محرر الأسئلة بعد الاستيراد (زر «إرفاق صورة»).'],
      ['المفاهيم: سطر لكل مفهوم داخل الخلية (Alt+Enter) بصيغة: المفهوم = مرادف1، مرادف2 (عربي وإنجليزي). بها يصحّح النظام التبريرات تلقائياً.'],
      ['ورقة «الاختبار» اختيارية (العنوان والوصف والمدة وترتيب الأسئلة والخيارات العشوائي: نعم/لا)، والقيمة الفارغة تُتجاهل.'], ['احذف صفّي المثالين قبل الاستخدام.']]), 'تعليمات');
    wb.Workbook = { Views: [{ RTL: true }] };
    return wb;
  }
  async function exportTemplate() {
    await loadXlsx();
    var wb = xlsxBook([
      ['أي دواء يستخدم للسيطرة على النزف بعد الولادة؟', 'خافض ضغط', 'أوكسيتوسين', 'مضاد حيوي', '', '', '', 'ب', 'التوليد', 'الأوكسيتوسين يسبب انقباض الرحم فيقلل النزف بعد الولادة.', 'انقباض الرحم = انقباضات الرحم، تقلص الرحم، uterine contraction\nوقف النزف = النزف بعد الولادة، postpartum bleeding، PPH'],
      ['Select ALL correct signs of preeclampsia', 'High blood pressure', 'Proteinuria', 'Low-grade fever', 'Headache', '', '', 'A,B,D', 'Obstetrics', 'Hypertension with protein in urine and neurological symptoms.', 'hypertension = high blood pressure، ارتفاع الضغط\nproteinuria = بروتين في البول']
    ], [['العنوان', 'اختبار الوحدة الأولى'], ['الوصف', 'اختياري'], ['المدة الكلية بالدقائق', 30], ['ترتيب الأسئلة عشوائياً', 'نعم'], ['ترتيب الخيارات عشوائياً', 'نعم']], true);
    window.XLSX.writeFile(wb, 'Exam_Import_Template.xlsx');
  }
  async function exportQuestions() {
    collect(); var E = X.ed; if (!E || !E.qs.length) throw new Error(T('لا أسئلة للتصدير', 'No questions to export'));
    await loadXlsx();
    var big = E.qs.filter(function (q) { return q.options.length > 6; }).length; if (big) throw new Error(T('يوجد ' + big + ' سؤال فيه أكثر من 6 خيارات ولا يدعمها ملف Excel', big + ' question(s) have more than 6 options, which the Excel format does not support'));
    var rows = E.qs.map(function (q) { var o = q.options.slice(0, 6); while (o.length < 6) o.push(''); return [q.stem].concat(o, [q.correct.map(function (i) { return LET(i); }).join(','), q.category, q.key, q.concepts]); });
    var e = E.exam;
    window.XLSX.writeFile(xlsxBook(rows, [['العنوان', e.title || ''], ['الوصف', e.description || ''], ['المدة الكلية بالدقائق', e.duration_min || ''], ['ترتيب الأسئلة عشوائياً', e.shuffle_q ? 'نعم' : 'لا'], ['ترتيب الخيارات عشوائياً', e.shuffle_o ? 'نعم' : 'لا']], false), 'exam-questions.xlsx');
  }
  async function importFile(file) {
    if (!file || !X.ed) return;
    collect(); X.err = ''; X.msg = '';
    try {
      var res, en, wb;
      if (/\.(csv|txt|tsv)$/i.test(file.name) && window.parseCsvText) res = parseAoa(window.parseCsvText(await file.arrayBuffer()));
      else {
        await loadXlsx();
        wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        var names = wb.SheetNames, qn = names.filter(function (n) { return /^(الاسئله|الأسئلة|questions)$/i.test(nk(n)) || /^(الاسئله|questions)$/i.test(n); })[0] || names[0];
        en = names.filter(function (n) { return /^(الاختبار|exam|settings|الاعدادات)$/i.test(nk(n)); })[0];
        res = parseAoa(window.XLSX.utils.sheet_to_json(wb.Sheets[qn], { header: 1, defval: '', raw: false }));
      }
      if (res.errors.length) { X.err = res.errors.slice(0, 8).join(' | ') + (res.errors.length > 8 ? ' …(+' + (res.errors.length - 8) + ')' : '') + T(' — لم يُستورد شيء، صحّح الملف وأعد المحاولة.', ' — nothing imported; fix the file and retry.'); return redraw(); }
      var E = X.ed; if (E.qs.length === 1 && !E.qs[0].id && !E.qs[0].stem.trim()) E.qs = [];
      E.qs = E.qs.concat(res.qs);
      if (en && wb) applyExamSheet(window.XLSX.utils.sheet_to_json(wb.Sheets[en], { header: 1, defval: '', raw: false }), E.exam);
      X.msg = X.view === 'bgrp' ? T('أُضيف ' + res.qs.length + ' سؤالاً. راجعها ثم اضغط «حفظ أسئلة المجموعة» (لم يُحفظ شيء بعد).', res.qs.length + ' questions added. Review them, then press Save group (nothing is saved yet).') : T('أُضيف ' + res.qs.length + ' سؤالاً. راجعها ثم اضغط «حفظ الاختبار» (لم يُحفظ شيء بعد).', res.qs.length + ' questions added. Review them, then press Save (nothing is saved yet).');
    } catch (e) { X.err = (e && e.message) || String(e); }
    redraw();
  }

  /* ───────── معاينة المحاضر: كيف تظهر الأسئلة عند الطالب (محلية بلا أي اتصال أو حفظ) ───────── */
  function preview() {
    collect(); var E = X.ed, e = E.exam || {}, qs = [], pvImg = {};
    E.qs.forEach(function (q) { var o = (q.options || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean); if (String(q.stem || '').trim() && o.length >= 2) qs.push({ id: qs.length + 1, stem: q.stem, options: o, multi: !!q.multi || (q.correct || []).length > 1 }); if (q.img) pvImg[qs.length] = q.img; });
    if (!qs.length) { X.err = T('أضف سؤالاً واحداً على الأقل (نص وخياران) للمعاينة', 'Add at least one question (text + two options) to preview'); redraw(); return; }
    var useJ = e.use_just !== false, ps = e.nav_mode === 'free' ? Math.max(1, Math.min(50, Number(e.page_size) || 1)) : 1, pg = 0, wide = true, ans = {}, flag = {};
    var fakeR = { free: true, ans: {}, qs: qs, img: pvImg, st: { use_just: useJ } }; qs.forEach(function (q) { fakeR.ans[q.id] = { sel: [], text: '', flag: false }; });
    var ov = document.createElement('div'); ov.id = 'xm-pv'; ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:var(--bg,#f4f6f8);overflow:auto;padding:12px';
    document.body.appendChild(ov);
    function np() { return Math.ceil(qs.length / ps); }
    function draw() {
      var keep = X.run; X.run = fakeR; var body = '';
      try {
        qs.forEach(function (q) { var a = ans[q.id] || { sel: [], text: '' }; fakeR.ans[q.id] = { sel: a.sel, text: a.text, flag: !!flag[q.id] }; });
        body = qs.slice(pg * ps, (pg + 1) * ps).map(function (q, k) { return freeQ(fakeR, q, pg * ps + k).replace(/data-ex="fopt"/g, 'data-pv="opt"').replace(/data-act="xm-flag"/g, 'data-pv="flag"').replace(/data-ex="ftxt"/g, 'data-pv="txt"'); }).join('');
      } finally { X.run = keep; }
      var nav = qs.map(function (q, i) { var a = ans[q.id]; var ok = a && a.sel.length && (!useJ || (a.text || '').trim().length >= 5); return '<button class="xm-nb ' + (ok ? 'ok' : a && (a.sel.length || a.text) ? 'part' : '') + (i >= pg * ps && i < (pg + 1) * ps ? ' cur' : '') + (flag[q.id] ? ' fl' : '') + '" data-pv="go" data-i="' + i + '">' + (i + 1) + '</button>'; }).join('');
      ov.innerHTML = '<div class="' + (wide ? '' : 'pv-m') + '" style="max-width:' + (wide ? '1100px' : '390px') + ';margin:0 auto"><div class="xm-tbar" style="position:static"><span class="tt">👁 ' + h(T('معاينة كما يراه الطالب', 'Student preview')) + ' — ' + h(e.title || T('اختبار', 'Exam')) + '</span><span class="sub">' + h(T('عرض تجريبي: لا يُحفظ شيء', 'Demo: nothing is saved')) + '</span><button class="btn sm" data-pv="w">' + (wide ? '📱 ' + h(T('عرض الجوال', 'Phone')) : '🖥 ' + h(T('عرض الحاسوب', 'Desktop'))) + '</button><button class="btn sm bad" data-pv="x">✕ ' + h(T('إغلاق', 'Close')) + '</button></div>' +
        '<div class="xm-shell"><div class="xm-main">' + body + '<div class="xm-pager"><button class="btn" data-pv="prev"' + (pg <= 0 ? ' disabled' : '') + '>→ ' + h(T('السابق', 'Previous')) + '</button><span class="sub">' + (pg + 1) + ' / ' + np() + '</span><button class="btn pri" data-pv="next"' + (pg >= np() - 1 ? ' disabled' : '') + '>' + h(T('التالي', 'Next')) + ' ←</button></div></div>' +
        '<aside class="xm-side"><div class="xm-blk"><h4>' + h(T('تنقل الاختبار', 'Quiz navigation')) + '</h4><div class="bd"><div class="xm-nav">' + nav + '</div></div></div></aside></div></div>';
    }
    ov.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-pv]'); if (!t) return; var k = t.dataset.pv;
      if (k === 'x') { ov.remove(); return; } if (k === 'w') { wide = !wide; draw(); return; }
      if (k === 'prev') pg = Math.max(0, pg - 1); else if (k === 'next') pg = Math.min(np() - 1, pg + 1); else if (k === 'go') pg = Math.floor(Number(t.dataset.i) / ps);
      else if (k === 'flag') { var id = Number(t.dataset.q); flag[id] = !flag[id]; } else return;
      draw(); ov.scrollTop = 0;
    });
    ov.addEventListener('change', function (ev) {
      var t = ev.target; if (t.dataset.pv !== 'opt') return; var id = Number(t.dataset.q), i = Number(t.dataset.i), q = qs[id - 1], a = ans[id] = ans[id] || { sel: [], text: '' };
      if (q.multi) { var p = a.sel.indexOf(i); if (p > -1) a.sel.splice(p, 1); else a.sel.push(i); } else a.sel = [i];
      var y = ov.scrollTop; draw(); ov.scrollTop = y;
    });
    ov.addEventListener('input', function (ev) { var t = ev.target; if (t.dataset.pv !== 'txt') return; var id = Number(t.dataset.q); (ans[id] = ans[id] || { sel: [], text: '' }).text = t.value; });
    draw();
  }
  async function saveExam() {
    collect(); var E = X.ed, e = E.exam; e.per_question_sec = null;
    if (!String(e.title || '').trim()) throw new Error(T('اكتب عنوان الاختبار', 'Enter a title'));
    if (!(e.cohort_ids || []).length) throw new Error(T('اختر شعبة واحدة على الأقل', 'Pick at least one cohort'));
    if (e.opens_at && e.closes_at && e.closes_at <= e.opens_at) throw new Error(T('وقت الإغلاق قبل وقت الفتح', 'Close time is before open time'));
    if (e.duration_min != null && (e.duration_min < 1 || e.duration_min > 1440)) throw new Error(T('المدة الكلية من 1 إلى 1440 دقيقة', 'Total minutes must be 1–1440'));
    if (e.per_question_sec != null && (e.per_question_sec < 10 || e.per_question_sec > 7200)) throw new Error(T('زمن السؤال من 10 إلى 7200 ثانية', 'Per-question seconds must be 10–7200'));
    E.qs.forEach(function (q, i) {
      var n = i + 1; if (!q.stem.trim()) throw new Error(T('نص السؤال ' + n + ' فارغ', 'Question ' + n + ' is empty'));
      if (q.options.some(function (o) { return !o.trim(); })) throw new Error(T('السؤال ' + n + ': خيار فارغ', 'Question ' + n + ': empty option'));
      if (!q.correct.length) throw new Error(T('السؤال ' + n + ': علّم الإجابة الصحيحة', 'Question ' + n + ': mark the correct answer'));
      if (!q.multi && q.correct.length > 1) throw new Error(T('السؤال ' + n + ': فعّل «أكثر من إجابة» أو اترك إجابة واحدة', 'Question ' + n + ': enable multi-select or keep one answer'));
      var ts = num(q.time_sec, null); if (ts != null && (ts < 10 || ts > 7200)) throw new Error(T('السؤال ' + n + ': الزمن من 10 إلى 7200 ثانية', 'Question ' + n + ': seconds must be 10–7200'));
    });
    if (E.pk) E.pk.rows.forEach(function (r) { if (r.n > r.cnt) throw new Error(T('المجموعة «' + r.title + '» فيها ' + r.cnt + ' سؤالاً فقط', 'Group "' + r.title + '" has only ' + r.cnt + ' questions')); });
    if (e.nav_mode === 'free' && (!(e.page_size >= 1 && e.page_size <= 50) || Math.floor(e.page_size) !== e.page_size)) throw new Error(T('عدد الأسئلة في الشاشة من 1 إلى 50', 'Questions per screen must be 1–50'));
    var body = { title: e.title.trim(), description: (e.description || '').trim() || null, cohort_ids: e.cohort_ids, opens_at: e.opens_at, closes_at: e.closes_at, duration_min: e.duration_min, per_question_sec: e.per_question_sec, choice_weight: e.choice_weight, just_weight: e.just_weight, feedback_mode: e.feedback_mode };
    if (e.use_just === false || E.hadUJ) body.use_just = e.use_just !== false;
    if (X.px) { body.shuffle_q = !!e.shuffle_q; body.shuffle_o = !!e.shuffle_o; }
    if (e.nav_mode === 'free' || E.hadNav) { body.nav_mode = e.nav_mode === 'free' ? 'free' : 'seq'; body.page_size = e.nav_mode === 'free' ? e.page_size : 1; }
    var r = e.id ? await db().from('ex_exams').update(body).eq('id', e.id).select('id').single() : await db().from('ex_exams').insert(body).select('id').single();
    if (r.error) throw new Error(r.error.message); e.id = r.data.id;
    var keep = [];
    for (var i = 0; i < E.qs.length; i++) {
      var q = E.qs[i], row = { exam_id: e.id, pos: i + 1, stem: q.stem.trim(), options: q.options.map(function (o) { return o.trim(); }), correct_options: q.correct.slice().sort(function (a, b) { return a - b; }), multi_select: !!q.multi, category: q.category.trim() || null, time_sec: num(q.time_sec, null) }; if (X.px) row.img = q.img || null;
      var w = q.id ? await db().from('ex_questions').update(row).eq('id', q.id).select('id').single() : await db().from('ex_questions').insert(row).select('id').single();
      if (w.error) throw new Error(w.error.message); q.id = w.data.id; keep.push(q.id);
      var rb = await db().from('justification_rubrics').upsert({ question_id: q.id, key_reasoning: q.key.trim(), required_concepts: parseConcepts(q.concepts).map(function (c) { return c.k; }), concepts: parseConcepts(q.concepts) });
      if (rb.error) throw new Error(rb.error.message);
    }
    var all = E.hasGrp ? await db().from('ex_questions').select('id').eq('exam_id', e.id).is('grp', null) : await db().from('ex_questions').select('id').eq('exam_id', e.id);
    var gone = (all.data || []).map(function (x) { return x.id; }).filter(function (id) { return keep.indexOf(id) < 0; });
    if (gone.length) { var d = await db().from('ex_questions').delete().in('id', gone); if (d.error) throw new Error(d.error.message); }
    if (E.pk && pkSig(E) !== E.pk.orig) await rpc('ex_bank_apply', { p_exam: e.id, p_picks: E.pk.rows.filter(function (r) { return r.n > 0; }).map(function (r) { return { g: r.g, n: r.n }; }) });
    await load(); X.view = 'list'; X.ed = null; X.msg = T('تم حفظ الاختبار', 'Exam saved');
  }

  /* ---- المدرّس: المراجعة والنتائج ---- */
  function revHtml() {
    var V = X.rv, e = V.exam;
    var qopts = '<option value="">' + h(T('كل الأسئلة', 'All questions')) + '</option>' + V.qlist.map(function (q) { return '<option value="' + q.id + '"' + (String(V.fq) === String(q.id) ? ' selected' : '') + '>' + q.pos + '. ' + h(q.stem.slice(0, 40)) + '</option>'; }).join('');
    var st = '<option value="">' + h(T('كل الحالات', 'All statuses')) + '</option>' + [['needs_review', T('تحتاج مراجعة', 'Needs review')], ['pending', T('بانتظار التصحيح', 'Pending')], ['graded', T('مُصحَّح', 'Graded')]].map(function (s) { return '<option value="' + s[0] + '"' + (V.fs === s[0] ? ' selected' : '') + '>' + h(s[1]) + '</option>'; }).join('');
    var tbl = (V.table || []).map(function (r) { return '<tr><td>' + h(r.student) + '</td><td dir="ltr">' + h(r.student_no || '') + '</td><td>' + r.choice + '</td><td>' + r.just + '</td><td><b>' + r2(r.choice + r.just) + '</b> / ' + r.max + '</td><td>' + (r.review ? '<span class="xm-flag">' + r.review + '</span>' : '✓') + '</td><td>' + (r.leaves ? '<span' + (r.leaves >= 3 ? ' class="xm-flag"' : '') + '>' + (r.leaves >= 3 ? '⚠ ' : '') + r.leaves + ' (' + (r.leave_s || 0) + h(T(' ث', 's')) + ')</span>' : '—') + '</td></tr>'; }).join('');
    var susp = (V.table || []).filter(function (r) { return (r.leaves || 0) >= 3; }).length;
    var items = (V.rows || []).map(itemHtml).join('');
    return '<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn sm" data-act="xm-back">' + h(T('رجوع', 'Back')) + '</button><b>' + h(e.title) + '</b></div>' +
      (V.prog ? '<p class="pill">' + h(V.prog) + '</p>' : '') +
      '<div class="tabs" style="margin:8px 0"><button class="btn sm" data-act="xm-regrade">' + h(T('إعادة تصحيح غير المصحَّح', 'Re-grade pending')) + '</button><button class="btn sm" data-act="xm-bulk" data-confirm="1" data-confirm-text="' + h(T('اضغط لاعتماد كل المصحَّح بلا ملاحظات', 'Click to approve all clean graded')) + '">' + h(T('اعتماد المصحَّح بلا ملاحظات', 'Approve all clean')) + '</button><button class="btn sm" data-act="xm-xl">⬇ Excel</button><button class="btn sm" data-act="xm-csv">⬇ CSV</button><button class="btn sm pri" data-act="xm-ia">📊 ' + h(T('تحليل جودة الأسئلة', 'Question analysis')) + '</button></div>' +
      (susp ? '<p class="pill bad">⚠ ' + h(T(susp + ' طالباً غادر صفحة الاختبار 3 مرات أو أكثر (مشتبه به). راجع عمود «خروج من الصفحة».', susp + ' student(s) left the exam page 3+ times (suspicious).')) + '</p>' : '') +
      '<h3>' + h(T('درجات الطلبة', 'Student scores')) + '</h3><div style="overflow-x:auto"><table class="tbl" style="width:100%"><thead><tr><th>' + h(T('الطالب', 'Student')) + '</th><th>' + h(T('الرقم', 'No.')) + '</th><th>' + h(T('الاختيار', 'Choice')) + '</th><th>' + h(T('التبرير', 'Justif.')) + '</th><th>' + h(T('المجموع', 'Total')) + '</th><th>' + h(T('للمراجعة', 'To review')) + '</th><th>' + h(T('خروج من الصفحة', 'Left page')) + '</th></tr></thead><tbody>' + (tbl || '<tr><td colspan="7">' + h(T('لا محاولات بعد', 'No attempts yet')) + '</td></tr>') + '</tbody></table></div>' +
      '<h3 style="margin-top:14px">' + h(T('مراجعة التبريرات', 'Justification review')) + '</h3><div class="form"><label>' + h(T('الحالة', 'Status')) + '<select id="rv-st" data-ex="rvf">' + st + '</select></label><label>' + h(T('السؤال', 'Question')) + '<select id="rv-q" data-ex="rvf">' + qopts + '</select></label>' +
      '<label>' + h(T('طالب (اسم أو رقم)', 'Student (name/no.)')) + '<input id="rv-s" value="' + h(V.fst || '') + '"></label><div style="align-self:end"><button class="btn" data-act="xm-rvgo">' + h(T('بحث', 'Search')) + '</button></div></div>' +
      '<p class="sub">' + (V.rows || []).length + ' ' + h(T('تبرير', 'items')) + '</p>' + items + '</div>';
  }
  function itemHtml(j) {
    var ok = (j.selected || []).slice().sort().join() === (j.correct || []).slice().sort().join(), sg = j.signals || {};
    var fl = (j.flags || []).map(function (f) { return '<span class="xm-flag">' + h(f) + '</span>'; }).join('');
    var sigs = [sg.paste ? T('لصق ', 'paste ') + sg.paste : '', sg.blur ? T('خروج من الصفحة ', 'left page ') + sg.blur : '', sg.typed_ms ? T('زمن الكتابة ', 'typing ') + Math.round(sg.typed_ms / 1000) + 's' : '', j.similar != null && j.similar >= 0.6 ? T('تشابه مع طالب آخر ', 'similar to another ') + j.similar : ''].filter(Boolean).join(' · ');
    var cur = j.instructor_score != null ? j.instructor_score : j.ai_score;
    return '<div class="xm-rv' + (j.status === 'needs_review' ? ' nr' : '') + '"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>' + h(j.student || '—') + ' <span dir="ltr" class="sub">' + h(j.student_no || '') + '</span></b><span>' +
      '<span class="pill">' + h(j.status) + '</span> ' + (j.approved ? '<span class="pill ok">' + h(T('معتمد', 'Approved')) + '</span>' : '') + '</span></div>' +
      '<div class="sub">' + j.pos + '. ' + h(j.stem) + '</div>' +
      '<div class="xm-kv">' + h(T('اختياره: ', 'Chosen: ')) + ((j.selected || []).map(LET).join('، ') || '—') + ' <b class="' + (ok ? 'xm-ok' : 'xm-no') + '">' + (ok ? '✓' : '✗') + '</b> · ' + h(T('الصحيح: ', 'Correct: ')) + (j.correct || []).map(LET).join('، ') + '</div>' +
      '<div style="margin:6px 0;padding:8px;background:var(--card-2,rgba(127,127,127,.1));border-radius:8px;white-space:pre-wrap">' + h(j.text || '—') + '</div>' +
      '<div class="xm-kv">' + h(T('مساهمة التصحيح الآلي: ', 'Auto-grade contribution: ')) + (j.ai_score == null ? '—' : j.ai_score) + (j.ai_raw && j.ai_raw.source ? ' · ' + h(({ rules: T('بالقواعد', 'rules'), llm: T('بنموذج مجاني', 'free LLM'), rules_ambiguous: T('قواعد (ملتبس)', 'rules (ambiguous)'), pending: T('بانتظار إعادة المحاولة', 'pending retry') })[j.ai_raw.source] || j.ai_raw.source) + (j.ai_raw.ratio != null ? ' ' + Math.round(j.ai_raw.ratio * 100) + '%' : '') : '') + (j.ai_confidence != null ? ' · ' + h(T('الثقة ', 'confidence ')) + j.ai_confidence : '') + '</div>' +
      (j.ai_feedback ? '<div class="xm-kv">' + h(j.ai_feedback) + '</div>' : '') +
      ((j.matched || []).length ? '<div class="xm-kv">' + h(T('مفاهيم مطابقة: ', 'Matched: ')) + h(j.matched.join('، ')) + '</div>' : '') + (fl ? '<div>' + fl + '</div>' : '') + (sigs ? '<div class="xm-kv">' + h(sigs) + '</div>' : '') +
      '<details><summary class="sub">' + h(T('معيار التصحيح', 'Rubric')) + '</summary><div class="xm-kv">' + h((j.rubric || {}).key || '') + ' · ' + h(((j.rubric || {}).concepts || []).join('، ')) + '</div></details>' +
      '<div class="tabs" style="margin-top:8px;align-items:flex-end"><label>' + h(T('درجتك (0 إلى 1)', 'Your score (0–1)')) + '<input id="sc-' + j.id + '" inputmode="decimal" style="width:90px" value="' + (cur == null ? '' : h(cur)) + '"></label><label style="flex:1">' + h(T('ملاحظة للطالب (اختياري)', 'Note to student')) + '<input id="nt-' + j.id + '" value="' + h(j.instructor_note || '') + '" style="width:100%"></label>' +
      '<button class="btn sm pri" data-act="xm-score" data-id="' + j.id + '">' + h(T('اعتماد بدرجتي', 'Approve with my score')) + '</button>' + (j.status !== 'pending' && !j.approved ? '<button class="btn sm" data-act="xm-appr" data-id="' + j.id + '">' + h(T('اعتماد درجة الذكاء', 'Approve AI score')) + '</button>' : '') + '</div></div>';
  }
  async function loadReview() {
    var V = X.rv;
    try { await rpc('ex_free_sweep', { p_exam: V.exam.id }); } catch (e) {}   // ينهي محاولات النمط الحر المنتهية دون تسليم (إن كان ملف exams-free.sql مُشغَّلاً)
    V.rows = (await rpc('ex_review_list', { p_exam: V.exam.id, p_status: V.fs || null, p_q: V.fq ? Number(V.fq) : null, p_student: V.fst || null })) || [];
    V.table = (await rpc('ex_results_table', { p_exam: V.exam.id })) || [];
  }
  async function openReview(id) {
    var ex = (X.list || []).filter(function (e) { return e.id === id; })[0];
    var q = await db().from('ex_questions').select('id,pos,stem').eq('exam_id', id).order('pos');
    X.rv = { exam: ex, qlist: q.data || [], fs: 'needs_review', fq: '', fst: '', rows: [], table: [], prog: '' }; X.view = 'rev'; X.msg = ''; await loadReview();
  }
  function readFilters() { var V = X.rv; if (!V) return; var s = $q('#rv-st'), q = $q('#rv-q'), n = $q('#rv-s'); if (s) V.fs = s.value; if (q) V.fq = q.value; if (n) V.fst = n.value.trim(); }
  async function regrade() {
    var V = X.rv, ids = (await rpc('ex_pending_ids', { p_exam: V.exam.id })) || [], done = 0, bad = 0;
    if (!ids.length) { V.prog = T('لا يوجد تبرير بانتظار التصحيح', 'Nothing pending'); return; }
    for (var i = 0; i < ids.length; i += 3) {
      await Promise.all(ids.slice(i, i + 3).map(function (id) { return db().functions.invoke('grade-justification', { body: { justification_id: id } }).then(function (r) { if (r.error || (r.data && r.data.error)) bad++; else done++; }).catch(function () { bad++; }); }));
      V.prog = T('جارٍ التصحيح… ', 'Grading… ') + Math.min(i + 3, ids.length) + ' / ' + ids.length;
    }
    V.prog = T('اكتملت إعادة التصحيح: نجح ' + done + (bad ? '، وتعذّر ' + bad + ' (قد يكون السقف الشهري أو إعدادات الدالة)' : ''), 'Done: ' + done + ' ok' + (bad ? ', ' + bad + ' failed' : ''));
    await loadReview();
  }
  function iaNotes(r) {
    var n = [], ans = r.answered || 0, zero = [];
    if (r.p != null && r.p < 0.3) n.push(T('صعب جداً: راجع صحة مفتاح الإجابة أو وضوح الصياغة', 'Very hard: check the key / wording'));
    if (r.p != null && r.p > 0.9) n.push(T('سهل جداً: قليل التمييز بين الطلبة', 'Very easy'));
    if (r.disc != null && r.disc < 0) n.push(T('تمييز سالب: الطلبة الأقوى أخطؤوا فيه أكثر، راجع مفتاح الإجابة', 'Negative discrimination: check the key'));
    else if (r.disc != null && r.disc < 0.2) n.push(T('تمييز ضعيف', 'Weak discrimination'));
    (r.options || []).forEach(function (o, j) { if ((r.correct || []).indexOf(j) < 0 && ans >= 10 && !(r.dist || [])[j]) zero.push(LET(j)); });
    if (zero.length) n.push(T('خيار مشتّت لم يختره أحد: ' + zero.join('، '), 'Distractor never chosen: ' + zero.join(', ')));
    return n;
  }
  function iaHtml() {
    var A = X.ia || { rows: [], finished: 0 };
    var rows = (A.rows || []).map(function (r, i) {
      var tot = r.answered || 0, bars = (r.options || []).map(function (o, j) { var c = (r.dist || [])[j] || 0, pc = tot ? Math.round(c * 100 / tot) : 0; return '<div class="xia-b' + ((r.correct || []).indexOf(j) > -1 ? ' ok' : '') + '"><b>' + LET(j) + '</b><i style="width:' + Math.max(2, pc * 0.9) + 'px"></i> ' + c + ' (' + pc + '%)</div>'; }).join('');
      var notes = iaNotes(r), pc = r.p == null ? null : Math.round(r.p * 100);
      return '<tr><td>' + (i + 1) + '</td><td>' + (r.grp ? '<span class="sub">' + h(r.grp) + '</span><br>' : '') + h(String(r.stem).slice(0, 110)) + '</td><td>' + tot + ' / ' + r.n + '</td><td><b style="color:' + (pc != null && (pc < 30 || pc > 90) ? '#b45309' : 'inherit') + '">' + (pc == null ? '—' : pc + '%') + '</b></td><td>' + (r.disc == null ? '—' : r.disc) + '</td><td>' + bars + '</td><td>' + notes.map(function (x) { return '<div class="xia-n">⚠ ' + h(x) + '</div>'; }).join('') + '</td></tr>';
    }).join('');
    return '<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn sm" data-act="xm-iaback">' + h(T('رجوع للنتائج', 'Back to results')) + '</button><b>' + h(T('تحليل جودة الأسئلة', 'Question analysis')) + ' — ' + h((X.rv && X.rv.exam && X.rv.exam.title) || '') + '</b><button class="btn sm" data-act="xm-iaxl">⬇ Excel</button></div>' +
      '<p class="sub">' + h(T('يعتمد على المحاولات المسلَّمة (' + A.finished + '). «الصعوبة» = نسبة الإجابة الصحيحة (الأقل = أصعب). «التمييز» = الفرق بين أعلى 27٪ وأدنى 27٪ من الطلبة (يظهر عند 8 محاولات فأكثر؛ المرغوب 0.3 فأكثر). الأخضر = الإجابة الصحيحة.', 'Based on submitted attempts (' + A.finished + ').')) + '</p>' +
      '<div style="overflow-x:auto"><table class="tbl xia" style="width:100%"><thead><tr><th>#</th><th>' + h(T('السؤال', 'Question')) + '</th><th>' + h(T('أجاب/معروض', 'Answered/shown')) + '</th><th>' + h(T('الصعوبة (% صحيح)', 'Correct %')) + '</th><th>' + h(T('التمييز', 'Discrim.')) + '</th><th>' + h(T('توزيع الخيارات', 'Option distribution')) + '</th><th>' + h(T('ملاحظات', 'Notes')) + '</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7">' + h(T('لا محاولات مسلَّمة بعد', 'No submitted attempts yet')) + '</td></tr>') + '</tbody></table></div></div>';
  }
  async function iaXlsx() {
    var A = X.ia; if (!A || !(A.rows || []).length) return; await loadXlsx();
    var rows = A.rows.map(function (r, i) { var o = { '#': i + 1, 'المجموعة': r.grp || '', 'السؤال': r.stem, 'عدد من أجاب': r.answered, 'المعروض': r.n, 'نسبة الصحيح %': r.p == null ? '' : Math.round(r.p * 100), 'التمييز': r.disc == null ? '' : r.disc, 'الإجابة الصحيحة': (r.correct || []).map(function (i2) { return LET(i2); }).join(',') }; (r.options || []).forEach(function (x, j) { o['اختيار ' + LET(j)] = (r.dist || [])[j] || 0; }); o['ملاحظات'] = iaNotes(r).join(' | '); return o; });
    var ws = window.XLSX.utils.json_to_sheet(rows), wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, 'Analysis'); window.XLSX.writeFile(wb, 'analysis-' + X.rv.exam.id + '.xlsx');
  }
  function exportRows() { return (X.rv.table || []).map(function (r) { return { 'الطالب': r.student, 'الرقم الجامعي': r.student_no || '', 'الحالة': r.status, 'أُجيب': r.answered, 'درجة الاختيار': r.choice, 'درجة التبرير': r.just, 'المجموع': r2(r.choice + r.just), 'العظمى': r.max, 'للمراجعة': r.review, 'مرات الخروج من الصفحة': r.leaves || 0, 'ثواني الخروج': r.leave_s || 0 }; }); }
  function saveBlob(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  function exportCsv() {
    var rows = exportRows(); if (!rows.length) return; var k = Object.keys(rows[0]);
    var esc = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    saveBlob('exam-' + X.rv.exam.id + '.csv', new Blob(['﻿' + [k.map(esc).join(',')].concat(rows.map(function (r) { return k.map(function (c) { return esc(r[c]); }).join(','); })).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  }
  function loadXlsx() { if (window.XLSX) return Promise.resolve(); if (window.__xlsxP) return window.__xlsxP; var L = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js']; window.__xlsxP = L.reduce(function (p, src) { return p.catch(function () { return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = src; sc.onload = function () { window.XLSX ? res() : rej(); }; sc.onerror = function () { sc.remove(); rej(); }; document.head.appendChild(sc); }); }); }, Promise.reject()).catch(function () { window.__xlsxP = null; throw new Error(T('تعذّر تحميل مكتبة Excel من الإنترنت. للاستيراد احفظ الملف بصيغة CSV. (التصدير يحتاج المكتبة.)', 'Could not load the Excel library. For import, save the file as CSV. (Export needs the library.)')); }); return window.__xlsxP; }
  async function exportXlsx() {
    var rows = exportRows(); if (!rows.length) return; await loadXlsx();
    var ws = window.XLSX.utils.json_to_sheet(rows), wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, 'Results'); window.XLSX.writeFile(wb, 'exam-' + X.rv.exam.id + '.xlsx');
  }

  var ACTS_BK;
  /* ───────── بنك الأسئلة: بنك ← مجموعات (شباتر) ← أسئلة، والسحب العشوائي في الاختبار ───────── */
  function bkMissing(m) { return /ex_banks|ex_bank_groups|ex_bank_qs|ex_exam_picks|schema cache|does not exist/i.test(String(m || '')); }
  function bkErr(r) { if (r.error) { if (bkMissing(r.error.message)) throw new Error(T('لم يُفعَّل البنك بعد: شغّل ملف exams-bank.sql في Supabase (خارج أوقات الاختبارات).', 'Bank not enabled: run exams-bank.sql in Supabase (outside exam hours).')); throw new Error(r.error.message); } return r.data; }
  function cnt1(x, k) { return x && x[k] && x[k][0] ? x[k][0].count : 0; }
  async function bkBanks() { var B = X.bk; B.banks = bkErr(await db().from('ex_banks').select('*, ex_bank_groups(count)').order('created_at', { ascending: false })) || []; }
  async function bkGroups() { var B = X.bk; B.groups = bkErr(await db().from('ex_bank_groups').select('*, ex_bank_qs(count)').eq('bank_id', B.bankId).order('pos').order('id')) || []; }
  async function bkQs() {
    await probeX(); var B = X.bk, d = bkErr(await db().from('ex_bank_qs').select('*').eq('group_id', B.gid).order('pos').order('id')) || [];
    X.ed = { exam: {}, qs: d.map(function (x) { return { id: x.id, stem: x.stem, options: x.options, correct: x.correct_options, multi: x.multi_select, category: '', time_sec: x.time_sec || '', img: x.img || '', key: x.key_reasoning || '', concepts: conceptsToText(x.concepts, x.required_concepts) }; }) };
    if (!X.ed.qs.length) X.ed.qs = [blankQ()];
  }
  function bankHtml() {
    var B = X.bk || (X.bk = { level: 'banks' }), top = '';
    var up = '<button class="btn sm" data-act="xb-up">← ' + h(B.level === 'banks' ? T('الاختبارات', 'Exams') : T('رجوع', 'Back')) + '</button>';
    var bank = (B.banks || []).filter(function (b) { return b.id === B.bankId; })[0], grp = (B.groups || []).filter(function (g) { return g.id === B.gid; })[0];
    var crumbs = '<b>🏦 ' + h(T('بنك الأسئلة', 'Question bank')) + '</b>' + (bank ? ' › <b>' + h(bank.title) + '</b>' : '') + (B.level === 'qs' && grp ? ' › <b>' + h(grp.title) + '</b>' : '');
    var head = '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' + up + crumbs + '</div>';
    if (B.level === 'banks') {
      var rows = (B.banks || []).map(function (b) { return '<div class="row"><div class="main"><div class="t">' + h(b.title) + '</div><div class="sub">' + cnt1(b, 'ex_bank_groups') + ' ' + h(T('مجموعة (شباتر)', 'groups')) + '</div></div><div class="act" style="display:flex;gap:4px;flex-wrap:wrap"><button class="btn sm pri" data-act="xb-bank" data-id="' + b.id + '">' + h(T('فتح', 'Open')) + '</button><button class="btn sm" data-act="xb-ren" data-k="bank" data-id="' + b.id + '">' + h(T('إعادة تسمية', 'Rename')) + '</button><button class="btn sm bad" data-act="xb-del" data-k="bank" data-id="' + b.id + '" data-confirm="1" data-confirm-text="' + h(T('اضغط لتأكيد حذف البنك وكل أسئلته', 'Click to confirm deleting the bank and all its questions')) + '">' + h(T('حذف', 'Delete')) + '</button></div></div>'; }).join('');
      return '<div class="card xm-ed">' + head + '<p class="sub">' + h(T('أنشئ بنكاً لكل مساق، وقسّمه إلى مجموعات تمثل شباتر المساق، وأضف الأسئلة لكل مجموعة. ثم في أي اختبار حدّد كم سؤالاً يُسحب عشوائياً من كل مجموعة، فيحصل كل طالب على أسئلة مختلفة.', 'Create a bank per course, split it into groups (chapters), add questions to each group. Then in any exam choose how many random questions to draw from each group, so each student gets different questions.')) + '</p>' +
        '<div class="form" style="align-items:end"><label>' + h(T('بنك جديد (اسم المساق)', 'New bank (course name)')) + '<input id="xb-nb" maxlength="150"></label><button class="btn pri" data-act="xb-addbank">+ ' + h(T('إنشاء', 'Create')) + '</button></div><div class="list" style="margin-top:8px">' + (rows || '<div class="empty">' + h(T('لا بنوك بعد', 'No banks yet')) + '</div>') + '</div></div>';
    }
    if (B.level === 'groups') {
      var gr = (B.groups || []).map(function (g) { return '<div class="row"><div class="main"><div class="t">' + h(g.title) + '</div><div class="sub">' + cnt1(g, 'ex_bank_qs') + ' ' + h(T('سؤال', 'questions')) + '</div></div><div class="act" style="display:flex;gap:4px;flex-wrap:wrap"><button class="btn sm pri" data-act="xb-grp" data-id="' + g.id + '">' + h(T('الأسئلة', 'Questions')) + '</button><button class="btn sm" data-act="xb-ren" data-k="grp" data-id="' + g.id + '">' + h(T('إعادة تسمية', 'Rename')) + '</button><button class="btn sm bad" data-act="xb-del" data-k="grp" data-id="' + g.id + '" data-confirm="1" data-confirm-text="' + h(T('اضغط لتأكيد حذف المجموعة وأسئلتها', 'Click to confirm deleting the group and its questions')) + '">' + h(T('حذف', 'Delete')) + '</button></div></div>'; }).join('');
      return '<div class="card xm-ed">' + head + '<p class="sub">' + h(T('كل مجموعة تمثل شباتر أو وحدة من المساق (مثل: الفصل الأول). الاختبارات الجارية لا تتأثر بتعديل البنك، فنسخة الأسئلة تُؤخذ عند حفظ الاختبار.', 'Each group is a chapter or unit. Running exams are not affected by bank edits: questions are copied when you save the exam.')) + '</p>' +
        '<div class="form" style="align-items:end"><label>' + h(T('مجموعة جديدة (اسم الفصل/الشباتر)', 'New group (chapter name)')) + '<input id="xb-ng" maxlength="100"></label><button class="btn pri" data-act="xb-addgrp">+ ' + h(T('إضافة', 'Add')) + '</button></div><div class="list" style="margin-top:8px">' + (gr || '<div class="empty">' + h(T('لا مجموعات بعد', 'No groups yet')) + '</div>') + '</div></div>';
    }
    var E = X.ed;
    return '<div class="card xm-ed">' + head + '<p class="sub">' + h(T('أسئلة هذه المجموعة. يمكنك إضافتها يدوياً أو استيرادها دفعة واحدة من Excel/CSV (نفس قالب الاختبارات).', 'Questions of this group. Add manually or import from Excel/CSV (same template as exams).')) + '</p>' +
      '<p class="sub"><label class="btn sm" style="cursor:pointer">⬆ ' + h(T('استيراد من Excel / CSV', 'Import from Excel / CSV')) + '<input type="file" hidden accept=".xlsx,.xls,.csv" data-xm="qimport"></label> <button class="btn sm" data-act="xm-tpl">⬇ ' + h(T('القالب', 'Template')) + '</button> <button class="btn sm" data-act="xm-qexp">⬇ ' + h(T('تصدير', 'Export')) + '</button></p>' +
      E.qs.map(qCardHtml).join('') + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-act="xm-qadd">+ ' + h(T('سؤال', 'Question')) + '</button><button class="btn" data-act="xm-preview">👁 ' + h(T('معاينة كما يراه الطالب', 'Preview as student')) + '</button><button class="btn pri" data-act="xb-qsave"' + (X.busy ? ' disabled' : '') + '>' + h(T('حفظ أسئلة المجموعة', 'Save group questions')) + '</button></div></div>';
  }
  async function bkSaveGroup() {
    collect(); var E = X.ed, B = X.bk;
    E.qs.forEach(function (q, i) {
      var n = i + 1; if (!q.stem.trim()) throw new Error(T('نص السؤال ' + n + ' فارغ', 'Question ' + n + ' is empty'));
      if (q.options.some(function (o) { return !o.trim(); })) throw new Error(T('السؤال ' + n + ': خيار فارغ', 'Question ' + n + ': empty option'));
      if (!q.correct.length) throw new Error(T('السؤال ' + n + ': علّم الإجابة الصحيحة', 'Question ' + n + ': mark the correct answer'));
      if (!q.multi && q.correct.length > 1) throw new Error(T('السؤال ' + n + ': فعّل «أكثر من إجابة» أو اترك إجابة واحدة', 'Question ' + n + ': enable multi-select or keep one answer'));
      var ts = num(q.time_sec, null); if (ts != null && (ts < 10 || ts > 7200)) throw new Error(T('السؤال ' + n + ': الزمن من 10 إلى 7200 ثانية', 'Question ' + n + ': seconds must be 10–7200'));
    });
    var keep = [];
    for (var i = 0; i < E.qs.length; i++) {
      var q = E.qs[i], cs = parseConcepts(q.concepts), row = { group_id: B.gid, pos: i + 1, stem: q.stem.trim(), options: q.options.map(function (o) { return o.trim(); }), correct_options: q.correct.slice().sort(function (a, b) { return a - b; }), multi_select: !!q.multi, time_sec: num(q.time_sec, null), key_reasoning: q.key.trim(), concepts: cs, required_concepts: cs.map(function (c) { return c.k; }) }; if (X.px) row.img = q.img || null;
      var w = q.id ? await db().from('ex_bank_qs').update(row).eq('id', q.id).select('id').single() : await db().from('ex_bank_qs').insert(row).select('id').single();
      bkErr(w); q.id = w.data.id; keep.push(q.id);
    }
    var all = bkErr(await db().from('ex_bank_qs').select('id').eq('group_id', B.gid)) || [];
    var gone = all.map(function (x) { return x.id; }).filter(function (id) { return keep.indexOf(id) < 0; });
    if (gone.length) bkErr(await db().from('ex_bank_qs').delete().in('id', gone));
    await bkQs(); X.msg = T('حُفظت أسئلة المجموعة (' + keep.length + ')', 'Group saved (' + keep.length + ')');
  }
  /* قسم السحب داخل محرر الاختبار */
  function pkSig(E) { return JSON.stringify((E.pk.rows || []).filter(function (r) { return r.n > 0; }).map(function (r) { return [r.g, r.n]; })); }
  async function pkRows(E, picks) {
    var m = {}; (picks || []).forEach(function (x) { m[x.group_id] = x.n; });
    var g = bkErr(await db().from('ex_bank_groups').select('id,title,pos,ex_bank_qs(count)').eq('bank_id', Number(E.pk.bankId)).order('pos').order('id')) || [];
    E.pk.rows = g.map(function (r) { return { g: r.id, title: r.title, cnt: cnt1(r, 'ex_bank_qs'), n: m[r.id] || 0 }; });
  }
  async function pkInit(E) {
    E.pk = null;
    try {
      var b = await db().from('ex_banks').select('id,title').order('created_at', { ascending: false }); if (b.error) return;
      E.pk = { banks: b.data || [], bankId: '', rows: [], orig: '[]' };
      if (E.exam.id) {
        var p = await db().from('ex_exam_picks').select('group_id,n').eq('exam_id', E.exam.id);
        if (!p.error && p.data && p.data.length) {
          var g = await db().from('ex_bank_groups').select('id,bank_id').in('id', p.data.map(function (x) { return x.group_id; }));
          if (g.data && g.data.length) { E.pk.bankId = String(g.data[0].bank_id); await pkRows(E, p.data); }
        }
      }
      E.pk.orig = pkSig(E);
    } catch (e) { E.pk = null; }
  }
  function pkHtml(E) {
    if (!E.pk) return '<div class="sub" style="margin-top:12px">' + h(T('السحب العشوائي من بنك الأسئلة غير مفعّل (شغّل exams-bank.sql).', 'Random draw from the question bank is not enabled (run exams-bank.sql).')) + '</div>';
    var P = E.pk, tot = P.rows.reduce(function (s0, r) { return s0 + (r.n || 0); }, 0);
    var sel = '<select id="xm-pbank" data-ex="pbank"><option value="">' + h(T('— بلا سحب من بنك —', '— no bank draw —')) + '</option>' + P.banks.map(function (b) { return '<option value="' + b.id + '"' + (String(b.id) === String(P.bankId) ? ' selected' : '') + '>' + h(b.title) + '</option>'; }).join('') + '</select>';
    var rows = P.bankId ? (P.rows.length ? P.rows.map(function (r) { return '<div class="row"><div class="main"><div class="t">' + h(r.title) + '</div><div class="sub">' + h(T('المتاح في المجموعة: ', 'Available: ')) + r.cnt + '</div></div><div class="act"><label class="sub">' + h(T('اسحب عشوائياً', 'Draw')) + ' <input type="number" min="0" max="' + r.cnt + '" inputmode="numeric" style="width:80px" data-pk="' + r.g + '" value="' + (r.n || 0) + '"></label></div></div>'; }).join('') : '<div class="empty">' + h(T('هذا البنك بلا مجموعات', 'This bank has no groups')) + '</div>') : '';
    return '<div class="card" style="margin-top:14px;border:1px solid var(--accent,#0b8a97)"><h3 style="margin:0 0 4px">🏦 ' + h(T('السحب العشوائي من بنك الأسئلة', 'Random draw from the question bank')) + '</h3>' +
      '<p class="sub">' + h(T('اختر بنكاً ثم حدّد كم سؤالاً يُسحب من كل مجموعة. يحصل كل طالب على مجموعة أسئلة مختلفة تُسحب عند بدئه الاختبار وتبقى ثابتة له. لا يمكن تغيير السحب بعد أن يبدأ أي طالب.', 'Pick a bank and how many questions to draw from each group. Each student gets a different set, drawn when they start and fixed for them. The draw cannot be changed once a student has started.')) + '</p>' +
      '<label>' + h(T('البنك', 'Bank')) + sel + '</label>' + rows + (P.bankId ? '<div class="sub" style="margin-top:6px">' + h(T('إجمالي المسحوب لكل طالب: ', 'Drawn per student: ')) + '<b>' + tot + '</b> ' + h(T('+ الأسئلة الثابتة أدناه', '+ the fixed questions below')) + '</div>' : '') + '</div>';
  }
  Object.assign(ACTS_BK = {}, {
    'xb-open': function () { X.bk = { level: 'banks' }; X.view = 'bank'; go(bkBanks); },
    'xb-up': function () { var B = X.bk; X.msg = ''; if (B.level === 'qs') { B.level = 'groups'; X.ed = null; X.view = 'bank'; go(bkGroups); } else if (B.level === 'groups') { B.level = 'banks'; go(bkBanks); } else { back(); go(load); } },
    'xb-addbank': function () { var t = (($q('#xb-nb') || {}).value || '').trim(); if (!t) { X.err = T('اكتب اسم البنك', 'Enter a bank name'); return redraw(); } go(async function () { bkErr(await db().from('ex_banks').insert({ title: t })); await bkBanks(); }); },
    'xb-bank': function (el) { var B = X.bk; B.bankId = Number(el.dataset.id); B.level = 'groups'; go(bkGroups); },
    'xb-addgrp': function () { var t = (($q('#xb-ng') || {}).value || '').trim(), B = X.bk; if (!t) { X.err = T('اكتب اسم المجموعة', 'Enter a group name'); return redraw(); } go(async function () { bkErr(await db().from('ex_bank_groups').insert({ bank_id: B.bankId, title: t, pos: (B.groups || []).length + 1 })); await bkGroups(); }); },
    'xb-grp': function (el) { var B = X.bk; B.gid = Number(el.dataset.id); B.level = 'qs'; X.view = 'bgrp'; go(bkQs); },
    'xb-ren': function (el) {
      var B = X.bk, isB = el.dataset.k === 'bank', id = Number(el.dataset.id), cur = ((isB ? B.banks : B.groups) || []).filter(function (x) { return x.id === id; })[0], t = window.prompt(T('الاسم الجديد:', 'New name:'), cur ? cur.title : ''); if (t == null || !t.trim()) return;
      go(async function () { bkErr(await db().from(isB ? 'ex_banks' : 'ex_bank_groups').update({ title: t.trim() }).eq('id', id)); if (isB) await bkBanks(); else await bkGroups(); });
    },
    'xb-del': function (el) { var B = X.bk, isB = el.dataset.k === 'bank', id = Number(el.dataset.id); go(async function () { bkErr(await db().from(isB ? 'ex_banks' : 'ex_bank_groups').delete().eq('id', id)); if (isB) await bkBanks(); else await bkGroups(); }); },
    'xb-qsave': function () { go(bkSaveGroup); }
  });

  /* ───────── الأحداث ───────── */
  var ACTS = {
    'xm-back': function () { back(); go(load); },
    'xm-start': function (el) { go(async function () {
      var id = Number(el.dataset.id), exam = X.list.filter(function (e) { return e.id === id; })[0], st = await rpcRetry('ex_start', { p_exam: id });
      if (st.status === 'finished') { await load(); X.view = 'res'; X.res = await rpc('ex_my_results', { p_exam: id }); return; }
      X.run = newRun(st, exam); X.view = 'run';
    }); },
    'xm-submit': function () { submit(false); },
    'xm-goto': function (el) { var R = X.run; if (!R || !R.free) return; var i = Number(el.dataset.i); gotoPage(R, Math.floor(i / R.ps), R.qs[i] && R.qs[i].id); },
    'xm-prev': function () { var R = X.run; if (R && R.free) gotoPage(R, R.page - 1); },
    'xm-next': function () { var R = X.run; if (R && R.free) gotoPage(R, R.page + 1); },
    'xm-flag': function (el) { var R = X.run; if (!R || !R.free) return; var q = Number(el.dataset.q), a = R.ans[q]; a.flag = !a.flag; touch(R, q); el.className = 'btn sm' + (a.flag ? ' pri' : ''); el.textContent = '🚩 ' + (a.flag ? T('إلغاء التعليم', 'Unflag') : T('علّم السؤال', 'Flag question')); updNav(R); },
    'xm-review': function () { var R = X.run; if (!R || !R.free) return; R.view = 'review'; flushAll(R); redraw(); var r = root(); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'start' }); setTimeout(function () { setSv(R); }, 0); },
    'xm-fback': function () { var R = X.run; if (R && R.free) gotoPage(R, R.page); },
    'xm-fsubmit': function () { submitFree(); },
    'xm-res': function (el) { go(async function () { X.res = await rpc('ex_my_results', { p_exam: Number(el.dataset.id) }); X.view = 'res'; }); },
    'xm-new': function () { go(function () { return openEditor(null); }); },
    'xm-edit': function (el) { go(function () { return openEditor(Number(el.dataset.id)); }); },
    'xm-preview': function () { preview(); },
    'xm-imgdel': function (el) { collect(); if (X.ed && X.ed.qs[Number(el.dataset.i)]) X.ed.qs[Number(el.dataset.i)].img = ''; redraw(); },
    'xm-dup': function (el) { go(async function () { await openEditor(Number(el.dataset.id)); var E = X.ed, e = E.exam; e.id = null; e.title = (e.title || '') + T(' (نسخة)', ' (copy)'); e.opens_at = null; e.closes_at = null; e.published = false; e.released = false; e.locked = false; E.qs.forEach(function (q) { q.id = null; }); if (E.pk) E.pk.orig = '[]'; X.msg = T('نسخة جاهزة للتعديل: لم يُنشأ شيء بعد، عدّل ما يلزم (الشعب والمواعيد) ثم اضغط حفظ.', 'Copy ready: nothing is created yet. Adjust cohorts/dates, then press Save.'); }); },
    'xm-ia': function () { go(async function () { try { X.ia = await rpc('ex_item_analysis', { p_exam: X.rv.exam.id }); } catch (e) { throw new Error(/function|exist|schema/i.test((e && e.message) || '') ? T('شغّل ملف exams-extras.sql في Supabase أولاً.', 'Run exams-extras.sql in Supabase first.') : e); } X.view = 'ia'; }); },
    'xm-iaback': function () { X.view = 'rev'; redraw(); },
    'xm-iaxl': function () { go(iaXlsx); },
    'xm-qadd': function () { collect(); X.ed.qs.push(blankQ()); redraw(); },
    'xm-qdel': function (el) { collect(); X.ed.qs.splice(Number(el.dataset.i), 1); redraw(); },
    'xm-oadd': function (el) { collect(); X.ed.qs[Number(el.dataset.i)].options.push(''); redraw(); },
    'xm-odel': function (el) { collect(); var q = X.ed.qs[Number(el.dataset.i)], o = Number(el.dataset.o); q.options.splice(o, 1); q.correct = q.correct.filter(function (c) { return c !== o; }).map(function (c) { return c > o ? c - 1 : c; }); redraw(); },
    'xm-save': function () { go(saveExam); },
    'xm-pub': function (el) { go(async function () { var id = Number(el.dataset.id), e = X.list.filter(function (x) { return x.id === id; })[0]; var r = await db().from('ex_exams').update({ published: !e.published }).eq('id', id); if (r.error) throw new Error(r.error.message); await load(); }); },
    'xm-rel': function (el) { go(async function () { var id = Number(el.dataset.id), e = X.list.filter(function (x) { return x.id === id; })[0]; var m = el.dataset.m || (e.released ? 'off' : 'full'), body = { released: m !== 'off' }; if (m === 'choice' || (m === 'full' && 'release_mode' in e)) body.release_mode = m; var r = await db().from('ex_exams').update(body).eq('id', id); if (r.error && /release_mode/.test(r.error.message || '')) throw new Error(T('شغّل ملف exams-release.sql في Supabase أولاً', 'Run exams-release.sql in Supabase first')); if (r.error) throw new Error(r.error.message); await load(); }); },
    'xm-del': function (el) { go(async function () { var r = await db().from('ex_exams').delete().eq('id', Number(el.dataset.id)); if (r.error) throw new Error(r.error.message); await load(); }); },
    'xm-rev': function (el) { go(function () { return openReview(Number(el.dataset.id)); }); },
    'xm-rvgo': function () { readFilters(); go(loadReview); },
    'xm-score': function (el) { go(async function () {
      var id = Number(el.dataset.id), s = num(($q('#sc-' + id) || {}).value, NaN); if (isNaN(s) || s < 0 || s > 1) throw new Error(T('الدرجة رقم من 0 إلى 1', 'Score must be 0–1'));
      readFilters(); await rpc('ex_set_score', { p_just: id, p_score: s, p_note: ($q('#nt-' + id) || {}).value || null }); await loadReview();
    }); },
    'xm-appr': function (el) { go(async function () { readFilters(); await rpc('ex_approve', { p_ids: [Number(el.dataset.id)] }); await loadReview(); }); },
    'xm-bulk': function () { go(async function () { readFilters(); var n = await rpc('ex_bulk_approve', { p_exam: X.rv.exam.id }); X.rv.prog = T('اعتُمد ' + n + ' تبريراً', n + ' approved'); await loadReview(); }); },
    'xm-regrade': function () { readFilters(); go(regrade); },
    'xm-setsave': function () { go(async function () {
      var d = num(($q('#st-day') || {}).value, NaN), hr = num(($q('#st-hr') || {}).value, NaN), url = (($q('#st-url') || {}).value || '').trim();
      if (isNaN(d) || d < 0 || isNaN(hr) || hr < 1) throw new Error(T('الحدّان رقمان صحيحان', 'Limits must be numbers'));
      if (url && !/^https:\/\//.test(url)) throw new Error(T('الرابط يجب أن يبدأ بـ https://', 'URL must start with https://'));
      var r = await db().from('ex_settings').update({ llm_url: url, llm_model: (($q('#st-model') || {}).value || '').trim(), daily_call_limit: Math.floor(d), per_student_hour: Math.floor(hr) }).eq('id', 1);
      if (r.error) throw new Error(r.error.message); await load(); X.msg = T('حُفظت الإعدادات', 'Settings saved');
    }); },
    'xm-tpl': function () { go(exportTemplate); },
    'xm-qexp': function () { go(exportQuestions); },
    'xm-extset': function (el) { go(async function () { await rpc('ex_set_external', { p_cohort: Number(el.dataset.id), p_on: el.dataset.on === '1' }); await load(); }); },
    'xm-extdel': function (el) { go(async function () {
      var id = Number(el.dataset.id), m = (await rpc('comm_list_students', { p_cohort: id, p_search: '', p_unassigned: false })) || [], ids = m.map(function (x) { return x.id; });
      if (!ids.length) { X.msg = T('لا أعضاء', 'No members'); return; }
      var w = window.prompt(T('سيُحذف ' + ids.length + ' حساب في «' + el.dataset.n + '» نهائياً مع محاولاتهم ونتائجهم.\n\nصدّر النتائج أولاً إن أردت الاحتفاظ بها.\nللتأكيد اكتب كلمة: حذف', 'This permanently deletes ' + ids.length + ' accounts in "' + el.dataset.n + '" with their attempts and results.\nExport results first if you need them.\nType: delete'));
      if (!w || ['حذف', 'delete'].indexOf(w.trim().toLowerCase()) < 0) return;
      var del = 0, errs = [];
      for (var i = 0; i < ids.length; i += 100) {
        var r = await db().functions.invoke((window.PLANNER_CONFIG || {}).ADMIN_FN || 'admin-accounts', { body: { action: 'delete', ids: ids.slice(i, i + 100) } });
        if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || (r.error && r.error.message) || 'delete failed');
        (r.data.results || []).forEach(function (x) { if (x.status === 'deleted') del++; else if (x.status === 'error') errs.push(x.message); });
      }
      X.msg = T('تم حذف ' + del + ' حساب' + (errs.length ? ' · تعذّر ' + errs.length + ': ' + errs[0] : ''), 'Deleted ' + del + (errs.length ? ' · failed ' + errs.length : '')); await load();
    }); },
    'xm-csv': function () { exportCsv(); },
    'xm-xl': function () { go(exportXlsx); }
  };
  Object.assign(ACTS, ACTS_BK);
  window.EXTRA_ACT = Object.assign(window.EXTRA_ACT || {}, ACTS);

  document.addEventListener('change', function (e) {
    var t = e.target, k = t.dataset && t.dataset.ex; if (!k) return;
    if (k === 'nav' && X.view === 'edit') { collect(); redraw(); return; }
    if (k === 'pbank' && X.view === 'edit' && X.ed && X.ed.pk) { collect(); var P = X.ed.pk; P.bankId = t.value; P.rows = []; (async function () { try { if (P.bankId) await pkRows(X.ed, []); } catch (er) { X.err = er.message; } redraw(); })(); return; }
    if (k === 'fopt' && X.run && X.run.free) {
      var R2 = X.run, qid = Number(t.dataset.q), i2 = Number(t.dataset.i), a2 = R2.ans[qid], q2 = R2.qs.filter(function (x) { return x.id === qid; })[0];
      if (!a2 || !q2) return;
      if (q2.multi) { var p2 = a2.sel.indexOf(i2); if (t.checked && p2 < 0) a2.sel.push(i2); else if (!t.checked && p2 > -1) a2.sel.splice(p2, 1); } else a2.sel = [i2];
      var card = document.getElementById('xm-q-' + qid); if (card) card.querySelectorAll('.xm-opt').forEach(function (l) { var c = l.querySelector('input'); l.classList.toggle('on', !!(c && c.checked)); });
      touch(R2, qid); updNav(R2); return;
    }
    if (k === 'opt' && X.run) {
      var R = X.run, i = Number(t.dataset.i);
      if (R.st.question.multi) { var p = R.sel.indexOf(i); if (t.checked && p < 0) R.sel.push(i); else if (!t.checked && p > -1) R.sel.splice(p, 1); } else R.sel = [i];
      saveDraft();
      document.querySelectorAll('.xm-opt').forEach(function (l) { var c = l.querySelector('input'); l.classList.toggle('on', !!(c && c.checked)); });
    }
  });
  document.addEventListener('change', function (e) { var t = e.target; if (t && t.dataset && t.dataset.xm === 'qimport') { var f = t.files && t.files[0]; t.value = ''; importFile(f); } else if (t && t.dataset && t.dataset.xm === 'qimg') { var f2 = t.files && t.files[0], ii = Number(t.dataset.i); t.value = ''; qImg(ii, f2); } });
  document.addEventListener('input', function (e) {
    var t0 = e.target;
    if (t0 && t0.dataset && t0.dataset.ex === 'ftxt' && X.run && X.run.free) {
      var R3 = X.run, q3 = Number(t0.dataset.q), a3 = R3.ans[q3], n3 = Date.now(); if (!a3) return; a3.text = t0.value.slice(0, 600); if (!a3.t0) a3.t0 = n3; a3.t1 = n3; a3.sig.keys++;
      touch(R3, q3); var c3 = document.getElementById('xm-cnt-' + q3); if (c3) c3.textContent = a3.text.length + ' / 600'; updNav(R3); return;
    }
    var t = e.target; if (!t.dataset || t.dataset.ex !== 'txt' || !X.run) return;
    var R = X.run, now = Date.now(); R.text = t.value; if (!R.t0) R.t0 = now; R.t1 = now; R.sig.keys++;
    saveDraft();
    var c = $q('#xm-cnt'); if (c) c.textContent = t.value.length + ' / 600';
  });
  function noPaste(e) { var t = e.target; if (t && t.dataset && t.dataset.ex === 'ftxt' && X.run && X.run.free) { e.preventDefault(); var a = X.run.ans[Number(t.dataset.q)]; if (a) { a.sig.paste++; touch(X.run, Number(t.dataset.q)); } return; } if (t && t.id === 'xm-txt' && X.run) { e.preventDefault(); X.run.sig.paste++; } }
  document.addEventListener('paste', noPaste); document.addEventListener('drop', noPaste);
  function netBanner(on) {
    var r = root(), b = $q('#xm-net'); if (!r || X.view !== 'run') return;
    if (!on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('p'); b.id = 'xm-net'; b.className = 'pill bad'; b.textContent = T('انقطع الاتصال. إجابتك محفوظة على جهازك، لكن الوقت لا يتوقف. أرسلها فور عودة الاتصال.', 'You are offline. Your answer is saved on this device, but the clock keeps running. Submit as soon as you are back online.'); r.insertBefore(b, r.firstChild); }
  }
  window.addEventListener('offline', function () { netBanner(true); });
  window.addEventListener('online', function () { netBanner(false); });
  /* تشخيص: أي خطأ جافاسكربت أثناء صفحة الاختبار يظهر نصّه للطالب (لا أدوات مطوّر على الآيفون) دون مسح إجابته */
  function showJsErr(msg, where) {
    var r = root(); if (!r) return;
    var b = $q('#xm-jserr'); if (!b) { b = document.createElement('p'); b.id = 'xm-jserr'; b.className = 'pill bad'; b.style.cssText = 'display:block;direction:ltr;text-align:left;word-break:break-all;white-space:pre-wrap'; r.insertBefore(b, r.firstChild); }
    b.textContent = '⚠ ' + String(msg).slice(0, 300) + (where ? ' @ ' + String(where).slice(-60) : '');
  }
  window.addEventListener('error', function (e) { try { if (root()) showJsErr(e.message, (e.filename || '') + ':' + (e.lineno || '') + ':' + (e.colno || '')); } catch (x) {} });
  window.addEventListener('unhandledrejection', function (e) { try { if (root()) showJsErr((e.reason && e.reason.message) || e.reason, 'promise'); } catch (x) {} });
  function lost() { var R = X.run; if (X.view !== 'run' || !R) return; if (R.free) { var pr = pageOf(R); R.qs.slice(pr[0], pr[1]).forEach(function (q) { R.ans[q.id].sig.blur++; R.dirty[q.id] = R.dirty[q.id] || 1; }); persistFree(R); } else R.sig.blur++; }
  function flushNow() { var R = X.run; if (X.view === 'run' && R && R.free) { Object.keys(R.dirty).forEach(function (k) { flush(R, Number(k)); }); } }
  /* رصد الخروج من صفحة الاختبار: تنبيه للطالب (بلا قفل) وتسجيل عند المدرس */
  var LV = { out: 0 };
  function leaveStart() { var R = X.run; if (X.view !== 'run' || !R || R.sent || LV.out) return; LV.out = Date.now(); }
  function leaveEnd() {
    if (!LV.out) return; var s = (Date.now() - LV.out) / 1000; LV.out = 0; var R = X.run; if (X.view !== 'run' || !R || R.sent || s <= 3) return;
    R.lv = (R.lv || 0) + 1; var sec = Math.round(s), old = document.getElementById('xm-lvw'); if (old) old.remove();
    var b = document.createElement('div'); b.id = 'xm-lvw'; b.innerHTML = '<span>⚠ ' + h(T('تنبيه: غادرتَ صفحة الاختبار (' + sec + ' ث). تُسجَّل مرات الخروج ويطّلع عليها المدرس، فالرجاء البقاء في الصفحة حتى تنتهي.', 'Warning: you left the exam page (' + sec + 's). Leaving is recorded and visible to your instructor — please stay on this page.')) + '</span><button type="button">✕</button>';
    b.querySelector('button').onclick = function () { b.remove(); }; document.body.appendChild(b); setTimeout(function () { if (b.parentNode) b.remove(); }, 15000);
    if (R.st && R.st.attempt_id) rpc('ex_leave', { p_attempt: R.st.attempt_id, p_n: 1, p_s: sec }).catch(function () {});
  }
  window.addEventListener('blur', function () { lost(); leaveStart(); });
  window.addEventListener('focus', leaveEnd);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { lost(); leaveStart(); flushNow(); } else { leaveEnd(); flushNow(); } });
  document.addEventListener('click', function (e) { var im = e.target; if (!(im && im.tagName === 'IMG' && im.closest && im.closest('.xm-qimg'))) return; var o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;cursor:zoom-out;padding:10px'; var z = document.createElement('img'); z.src = im.src; z.style.cssText = 'max-width:100%;max-height:100%;border-radius:8px;background:#fff'; o.appendChild(z); o.onclick = function () { o.remove(); }; document.body.appendChild(o); });
  window.addEventListener('pagehide', flushNow); window.addEventListener('online', flushNow);

  var cdBusy = false;
  setInterval(function () {
    var els = document.querySelectorAll('[data-xm-cd]'); if (!els.length) return;
    var zero = false;
    els.forEach(function (el) { var l = Number(el.getAttribute('data-xm-cd')) - Date.now(); el.textContent = cdText(l); if (l <= 0) zero = true; else if (el.getAttribute('data-xm-k') === 'close' && l < 600000) el.style.color = '#b91c1c'; });
    if (zero && !cdBusy && !X.busy && X.view !== 'run') { cdBusy = true; setTimeout(async function () { try { await load(); if (root() && X.view === 'list') redraw(); else if (api() && api().draw) api().draw(); } catch (e) {} cdBusy = false; }, 1200 + Math.floor(Math.random() * 5000)); }
  }, 1000);
  /* شريط تنبيه للطالب أعلى صفحة التواصل: الاختبارات القادمة/المتاحة/المنتهية حديثاً */
  function noticeHtml() {
    if (!student() || !X.loaded) return '';
    var now = Date.now(), L = (X.list || []).filter(function (e) {
      if (e.state === 'upcoming' || e.state === 'open' || e.state === 'in_progress') return true;
      return e.state === 'closed' && !e.attempt_id && e.closes_at && now - Date.parse(e.closes_at) < 3 * 86400000;
    }).slice(0, 3);
    if (!L.length) return '';
    return '<div class="card" style="margin:0 0 10px;border-color:var(--accent,#0b8a97)"><b>📝 ' + h(T('اختباراتك', 'Your exams')) + '</b>' + L.map(function (e) { return '<div style="margin-top:6px"><b>' + h(e.title) + '</b>' + bannerHtml(e) + '</div>'; }).join('') + '<button class="btn sm pri" style="margin-top:8px" data-act="go" data-v="ex">' + h(T('فتح الاختبارات', 'Open exams')) + '</button></div>';
  }
  window.EXAMS = { noticeHtml: noticeHtml, parseAoa: parseAoa, visible: visible, instr: instr, html: html, load: load, badge: badge, arm: armTick, active: function () { return X.view === 'run'; }, loaded: function () { return X.loaded; } };
})();
