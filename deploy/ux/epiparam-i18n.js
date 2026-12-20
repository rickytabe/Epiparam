/* EpiParam languages: English (main), French, Korean.
 *
 * The words live in translations.csv, beside this file: one row per sentence,
 * with the English text and its French and Korean translations. Edit them in
 * Excel and save as "CSV UTF-8". A text on screen is translated when it matches
 * an English cell exactly (spaces and line breaks aside); anything not in the
 * table stays in English, so a missing row never breaks the app.
 *
 * A text with numbers or names in it is written with {1}, {2} … in the English
 * cell, for example "{1} rows: {2}", and the same {1}, {2} in the translations,
 * in whatever order the language needs. What stands in for {1}, {2} is itself
 * translated when the table has it ("Gamma", "All", a reason for leaving a row out).
 *
 * Inside tables (the results and the dataset previews) only the rows whose "where"
 * starts with "Table cells" are used, so the visitor's own data is never changed.
 * Charts (Highcharts, Plotly, the network drawings) are translated through their
 * own titles, axis names and series names, from the same table.
 *
 * The language comes from ?lang=fr / ?lang=ko / ?lang=en in the address, else
 * from the visitor's last choice, else English. The switcher sits in the top bar.
 * Loaded by epiparam-ux.js, which asks it for translations (t) and for the
 * English text behind a translated element (source).
 */
(function () {
  "use strict";

  var LANGS = [["en", "EN", "English"], ["ko", "한국어", "한국어"], ["fr", "FR", "Français"]];
  var CODES = LANGS.map(function (l) { return l[0]; });

  var STORE = "epx-lang", CACHE = "epx-i18n-cache2";

  // never translate: code, formulas, charts (done through their own settings), the switcher
  var SKIP = "script,style,textarea,pre,code,.MathJax,.MathJax_Preview,.MathJax_Display,.math," +
    "mjx-container,.plotly,.vis-network,.shiny-text-output,.epx-lang,[data-epx-notr]";
  var ATTRS = ["placeholder", "title", "aria-label"];

  function norm(s) { return String(s).replace(/\s+/g, " ").trim(); }

  function pick() {
    var m = /[?&]lang=([a-z]{2})/i.exec(location.search);
    var q = m && m[1].toLowerCase();
    if (q && CODES.indexOf(q) >= 0) { try { localStorage.setItem(STORE, q); } catch (e) {} return q; }
    try { var s = localStorage.getItem(STORE); if (CODES.indexOf(s) >= 0) return s; } catch (e) {}
    return "en";
  }

  var lang = pick();
  var dict = {};                  // normalised English -> { fr, ko, cell }
  var lower = {};                 // the same, by lower-case English
  var rev = {};                   // a translation -> its English (for text copied after translating)
  var pats = [];                  // texts with {1}, {2} …: { re, fr, ko, cell }
  var orig = new WeakMap();       // text node -> its English text
  var mine = new WeakMap();       // text node -> the text we last wrote into it
  var attrs = new WeakMap();      // element -> { attr: [English, what we wrote] }

  // ---- the table ------------------------------------------------------------------
  // a CSV reader that understands quotes, commas and line breaks inside cells
  function parseCSV(text) {
    text = text.replace(/^﻿/, "");
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // the table as rows of [English, French, Korean, for table cells too]
  function load(rows) {
    var head = (rows[0] || []).map(function (h) { return norm(h).toLowerCase(); });
    var col = function (names) { for (var i = 0; i < names.length; i++) { var k = head.indexOf(names[i]); if (k >= 0) return k; } return -1; };
    var en = col(["english", "en"]), fr = col(["french", "français", "francais", "fr"]),
        ko = col(["korean", "한국어", "ko"]), wh = col(["where"]);
    if (en < 0) return [];
    var out = [];
    rows.slice(1).forEach(function (r) {
      var k = norm(r[en] || "");
      if (!k) return;
      out.push([k, fr >= 0 ? norm(r[fr] || "") : "", ko >= 0 ? norm(r[ko] || "") : "",
                wh >= 0 && /^table cells/i.test(norm(r[wh] || "")) ? 1 : 0]);
    });
    return out;
  }

  function use(list) {
    dict = {}; lower = {}; pats = []; rev = {};
    (list || []).forEach(function (r) {
      var e = { fr: r[1], ko: r[2], cell: !!r[3] };
      if (/\{\d\}/.test(r[0])) {
        // "{1} rows: {2}" -> /^(.+?) rows: (.+?)$/, numbered in the order they appear
        var order = [], parts = r[0].split(/\{(\d)\}/), src = "";
        parts.forEach(function (x, j) {
          if (j % 2) { order.push(+x); src += "(.+?)"; }
          else src += x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        });
        e.re = new RegExp("^" + src + "$");
        e.order = order;
        e.lit = r[0].replace(/\{\d\}/g, "").length;
        pats.push(e);
      } else {
        dict[r[0]] = e;
        [r[1], r[2]].forEach(function (x) { if (x && x !== r[0] && !rev[x]) rev[x] = r[0]; });
        if (!lower[r[0].toLowerCase()]) lower[r[0].toLowerCase()] = e;
      }
    });
    // the most specific first: "1 row: {1}" before "{1} rows: {2}"
    pats.sort(function (a, b) { return b.lit - a.lit; });
  }

  // ---- translating ----------------------------------------------------------------
  // the text in the current language; cell = only what the table allows inside tables
  function t(s, cell) {
    if (lang === "en" || s == null) return s;
    var k = norm(s);
    if (!k) return s;
    var e = dict[k] || lower[k.toLowerCase()];
    if (e && e[lang] && (!cell || e.cell)) return e[lang];
    for (var i = 0; i < pats.length; i++) {
      var p = pats[i];
      if (cell && !p.cell) continue;
      if (!p[lang]) continue;
      var m = p.re.exec(k);
      if (!m) continue;
      var val = {};
      p.order.forEach(function (n, j) { val[n] = t(m[j + 1]); });
      return p[lang].replace(/\{(\d)\}/g, function (all, n) { return val[n] != null ? val[n] : all; });
    }
    return s;
  }

  function skipped(e) {
    if (!e || !e.closest) return false;
    if (e.closest(SKIP) || e.closest("[data-epx-en]")) return true;
    var s = e.closest("svg");
    return !!(s && !s.closest(".epx-il"));
  }

  function doText(n) {
    var cur = n.nodeValue, src;
    if (mine.has(n) && mine.get(n) === cur) src = orig.get(n);
    else {
      // a new text; if it is already a translation (a table header DataTables copied), use its English
      var back = rev[norm(cur)];
      src = back && !dict[norm(cur)] ? back : cur;
      orig.set(n, src);
    }
    if (!norm(src)) return;
    var p = n.parentElement;
    var out = t(src, !!(p && p.closest("tbody")));
    if (out !== src) {
      // keep the spaces around the text, so it still sits apart from its neighbours
      var lead = /^\s*/.exec(src)[0], trail = /\s*$/.exec(src)[0];
      out = lead + norm(out) + trail;
    }
    if (out !== cur) n.nodeValue = out;
    mine.set(n, out);
  }

  // an element whose English is in data-epx-en, with <sub>…</sub> in it (R<sub>t</sub>):
  // translated as a whole, then drawn with a real subscript, in HTML or in SVG
  function paint(e) {
    var out = t(e.getAttribute("data-epx-en"));
    var sub = e instanceof SVGElement ? '<tspan baseline-shift="sub" font-size="75%">$1</tspan>' : "<sub>$1</sub>";
    var html = String(out).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/&lt;sub&gt;(.*?)&lt;\/sub&gt;/g, sub);
    if (e.__epxHtml !== html) { e.innerHTML = html; e.__epxHtml = html; }
  }

  function doAttrs(e) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], cur = e.getAttribute(a);
      if (cur == null) continue;
      var rec = attrs.get(e) || {};
      if (!rec[a] || rec[a][1] !== cur) rec[a] = [cur, cur];
      var out = t(rec[a][0]);
      if (out !== cur) e.setAttribute(a, out);
      rec[a][1] = out;
      attrs.set(e, rec);
    }
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skipped(root.parentElement)) doText(root); return; }
    if (root.nodeType === 1 && root.hasAttribute("data-epx-en")) { paint(root); return; }
    if (root.nodeType !== 1 || skipped(root)) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
        if (n.hasAttribute("data-epx-en")) { paint(n); return NodeFilter.FILTER_REJECT; }
        if (n.matches(SKIP) || (n.tagName.toLowerCase() === "svg" && !n.closest(".epx-il"))) return NodeFilter.FILTER_REJECT;
        doAttrs(n);
        return NodeFilter.FILTER_SKIP;
      }
    });
    doAttrs(root);
    var n;
    while ((n = w.nextNode())) doText(n);
  }

  // ---- follow the page as Shiny and epiparam-ux.js change it -----------------------
  var queue = [], scheduled = false;
  function flush() {
    scheduled = false;
    var q = queue; queue = [];
    for (var i = 0; i < q.length; i++) {
      var n = q[i];
      if (!n.isConnected) continue;
      if (n.nodeType === 3) { if (!skipped(n.parentElement)) doText(n); }
      else if (n.nodeType === 1) { if (n.__attrOnly) { n.__attrOnly = false; if (!skipped(n)) doAttrs(n); } else walk(n); }
    }
  }
  function later(n) { queue.push(n); if (!scheduled) { scheduled = true; requestAnimationFrame(flush); } }

  var observer = new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === "characterData") later(m.target);
      else if (m.type === "attributes") { m.target.__attrOnly = true; later(m.target); }
      else m.addedNodes.forEach(later);
    });
  });

  function start() {
    walk(document.body);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true,
                                      attributes: true, attributeFilter: ATTRS });
    addSwitcher();
    setInterval(addSwitcher, 1000);
    charts(false);
    setInterval(function () { charts(false); }, 700);
  }

  // ---- charts: their titles, axis names, series names and tooltips -----------------
  var MONTHS = {
    fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    ko: ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"]
  };
  var SHORT = {
    fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
    ko: MONTHS.ko
  };
  var hcLangEn = null, hcHooked = false;

  function arr(x) { return x == null ? [] : (Array.isArray(x) ? x : [x]); }

  // the English of a Highcharts chart, from the options it was made with
  function hcRead(o) {
    var tt = function (a) { return a && a.title ? a.title.text : null; };
    return {
      title: o.title ? o.title.text : null, subtitle: o.subtitle ? o.subtitle.text : null,
      x: arr(o.xAxis).map(tt), y: arr(o.yAxis).map(tt),
      xdt: arr(o.xAxis).map(function (a) { return !!(a && a.type === "datetime"); }),
      s: arr(o.series).map(function (x) { return x ? x.name : null; }),
      hf: o.tooltip ? o.tooltip.headerFormat : null, pf: o.tooltip ? o.tooltip.pointFormat : null,
      xf: o.tooltip ? o.tooltip.xDateFormat : null
    };
  }

  // a Highcharts format ("<b>Offspring: {point.x}</b>") with its words translated
  function hcFormat(f) {
    if (f == null) return f;
    // every run of plain text outside tags and {placeholders}: "Offspring: ", "Density"
    return f.replace(/<[^>]*>|\{[^}]*\}|[^<{]+/g, function (part) {
      if (/^[<{]/.test(part) || !norm(part)) return part;
      var o = t(part);
      if (o === part) return part;
      return /^\s*/.exec(part)[0] + o + (/\s$/.test(part) ? " " : "");
    });
  }

  function hcWant(en) {
    var o = {}, tr = function (v) { return v == null ? v : t(v); };
    if (en.title != null) o.title = { text: tr(en.title) };
    if (en.subtitle != null) o.subtitle = { text: tr(en.subtitle) };
    var ko = lang === "ko";
    o.xAxis = en.x.map(function (v, i) {
      var a = v == null ? {} : { title: { text: tr(v) } };
      if (en.xdt[i] && ko) a.dateTimeLabelFormats = { day: "%b %e일", week: "%b %e일", month: "%Y년 %b", year: "%Y년" };
      return a;
    });
    o.yAxis = en.y.map(function (v) { return v == null ? {} : { title: { text: tr(v) } }; });
    o.series = en.s.map(function (v) { return v == null ? {} : { name: tr(v) }; });
    if (en.hf != null || en.pf != null || en.xf != null) {
      o.tooltip = {};
      if (en.hf != null) o.tooltip.headerFormat = hcFormat(en.hf);
      if (en.pf != null) o.tooltip.pointFormat = hcFormat(en.pf);
      if (en.xf != null) o.tooltip.xDateFormat = ko && en.xf === "%d %b %Y" ? "%Y년 %b %e일" : en.xf;
    }
    return o;
  }

  function hcSetLang(H) {
    if (!hcLangEn) {
      var L = H.getOptions().lang || {};
      hcLangEn = { months: L.months, shortMonths: L.shortMonths };
    }
    H.setOptions({ lang: lang === "en" ? hcLangEn : { months: MONTHS[lang], shortMonths: SHORT[lang] } });
  }

  function hcHook(H) {
    if (hcHooked || !H || !H.addEvent || !H.Chart) return;
    hcHooked = true;
    hcSetLang(H);
    // a new chart is made in the current language, so its layout fits the words
    H.addEvent(H.Chart, "init", function (e) {
      try {
        var uo = e && e.args && e.args[0];
        if (!uo) return;
        var en = hcRead(uo);
        this.__epxEn = en;
        this.__epxLang = lang;
        if (lang === "en") return;
        var w = hcWant(en);
        if (w.title && uo.title) uo.title.text = w.title.text;
        if (w.subtitle && uo.subtitle) uo.subtitle.text = w.subtitle.text;
        [["xAxis", w.xAxis], ["yAxis", w.yAxis]].forEach(function (p) {
          arr(uo[p[0]]).forEach(function (a, i) {
            if (!a) return;
            if (a.title && p[1][i].title) a.title.text = p[1][i].title.text;
            if (p[1][i].dateTimeLabelFormats) a.dateTimeLabelFormats = p[1][i].dateTimeLabelFormats;
          });
        });
        arr(uo.series).forEach(function (x, i) { if (x && w.series[i].name != null) x.name = w.series[i].name; });
        if (w.tooltip && uo.tooltip) for (var k in w.tooltip) uo.tooltip[k] = w.tooltip[k];
      } catch (err) { /* the chart stays in English */ }
    });
  }

  function hcCharts(all) {
    var H = window.Highcharts;
    if (!H || !H.charts) return;
    hcHook(H);
    if (all) hcSetLang(H);
    H.charts.forEach(function (c) {
      if (!c || !c.options || c.__epxLang === lang) return;
      try {
        if (!c.__epxEn) c.__epxEn = hcRead(c.userOptions || {});
        var w = hcWant(c.__epxEn);
        if (lang === "en") {
          // back to the chart's own date formats
          w.xAxis.forEach(function (a, i) {
            if (c.__epxEn.xdt[i]) a.dateTimeLabelFormats = (c.__epxDtf && c.__epxDtf[i]) || {};
          });
        } else if (lang === "ko" && !c.__epxDtf) {
          c.__epxDtf = c.xAxis.map(function (a) { return JSON.parse(JSON.stringify(a.options.dateTimeLabelFormats || {})); });
        }
        c.__epxLang = lang;
        c.update(w, true, false, false);
      } catch (err) { /* leave it as it is */ }
    });
  }

  // Plotly (the trace plots): the title, legend title and axis titles
  var PL_KEYS = ["title.text", "legend.title.text"];
  function get(o, path) { return path.split(".").reduce(function (x, k) { return x == null ? x : x[k]; }, o); }
  function plCharts() {
    if (!window.Plotly) return;
    document.querySelectorAll(".js-plotly-plot").forEach(function (gd) {
      var L = gd.layout;
      if (!L) return;
      var st = gd.__epx || (gd.__epx = {});
      var keys = PL_KEYS.slice();
      Object.keys(L).forEach(function (k) { if (/^[xy]axis\d*$/.test(k)) keys.push(k + ".title.text"); });
      var upd = {}, any = false;
      keys.forEach(function (k) {
        var cur = get(L, k);
        if (typeof cur !== "string" || !cur) return;
        var rec = st[k];
        if (!rec || rec[1] !== cur) rec = st[k] = [cur, cur];   // a new drawing: its text is English
        // keep any <b>…</b> around the words
        var m = /^((?:<[^>]+>)*)([^<>]*)((?:<[^>]+>)*)$/.exec(rec[0]);
        var want = m ? m[1] + t(m[2]) + m[3] : t(rec[0]);
        if (want !== cur) { upd[k] = want; any = true; }
        rec[1] = want;
      });
      if (any) { try { window.Plotly.relayout(gd, upd); } catch (e) {} }
    });
  }

  // vis-network (the transmission networks): the words in the boxes and their tooltips
  function visCharts() {
    document.querySelectorAll(".visNetwork").forEach(function (el) {
      var w = el.id && window.HTMLWidgets && window.HTMLWidgets.find ? window.HTMLWidgets.find("#" + el.id) : null;
      var net = el.chart || (w && w.network);
      if (!net || !net.body || !net.body.data || !net.body.data.nodes) return;
      var ds = net.body.data.nodes, st = el.__epx || (el.__epx = {}), upd = [];
      ds.forEach(function (n) {
        var rec = st[n.id] || {}, u = { id: n.id }, any = false;
        ["label", "title"].forEach(function (k) {
          var cur = n[k];
          if (typeof cur !== "string") return;
          if (!rec[k] || rec[k][1] !== cur) rec[k] = [cur, cur];
          var want = k === "title" ? cur.indexOf("<br>") >= 0
            ? rec[k][0].split("<br>").map(function (x) { return t(x); }).join("<br>") : t(rec[k][0])
            : t(rec[k][0]);
          if (want !== cur) { u[k] = want; any = true; }
          rec[k][1] = want;
        });
        st[n.id] = rec;
        if (any) upd.push(u);
      });
      if (upd.length) { try { ds.update(upd); } catch (e) {} }
    });
  }

  function charts(all) {
    try { hcCharts(all); } catch (e) {}
    try { plCharts(); } catch (e) {}
    try { visCharts(); } catch (e) {}
  }

  // ---- the switcher in the top bar: a small button that opens a list ---------------
  var GLOBE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20z"/></svg>';
  var CARET = '<svg class="epx-lang-caret" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

  function mark() {
    document.documentElement.setAttribute("lang", lang);
    var cur = LANGS.filter(function (l) { return l[0] === lang; })[0];
    document.querySelectorAll(".epx-lang-current").forEach(function (s) { s.textContent = cur[0].toUpperCase(); });
    document.querySelectorAll(".epx-lang-menu button").forEach(function (b) {
      var on = b.getAttribute("data-lang") === lang;
      b.classList.toggle("active", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
  }

  function openMenu(li, open) {
    li.classList.toggle("open", open);
    li.querySelector(".epx-lang-btn").setAttribute("aria-expanded", open ? "true" : "false");
  }

  function setLang(l) {
    if (CODES.indexOf(l) < 0 || l === lang) return;
    lang = l;
    try { localStorage.setItem(STORE, l); } catch (e) {}
    // keep a shared ?lang= link in step with the choice
    if (/[?&]lang=/.test(location.search) && history.replaceState) {
      history.replaceState(null, "", location.href.replace(/([?&]lang=)[a-z]{2}/i, "$1" + l));
    }
    mark();
    walk(document.body);
    charts(true);
    document.dispatchEvent(new CustomEvent("epx:lang", { detail: l }));
  }

  function addSwitcher() {
    if (document.querySelector(".epx-lang")) return;
    var nav = document.querySelector(".navbar .navbar-collapse");
    if (!nav) return;
    var lists = nav.querySelectorAll("ul.navbar-nav");
    var ul = lists[lists.length - 1];
    if (!ul) return;
    var li = document.createElement("li");
    li.className = "nav-item epx-lang";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "epx-lang-btn";
    btn.setAttribute("aria-haspopup", "true");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Language / Langue / 언어");
    btn.title = "Language / Langue / 언어";
    btn.innerHTML = GLOBE + '<span class="epx-lang-current"></span>' + CARET;
    var menu = document.createElement("div");
    menu.className = "epx-lang-menu";
    menu.setAttribute("role", "menu");
    LANGS.forEach(function (l) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitemradio");
      b.setAttribute("data-lang", l[0]);
      b.setAttribute("lang", l[0]);
      b.innerHTML = '<span class="epx-lang-code">' + l[0].toUpperCase() + "</span><span>" + l[2] + "</span>";
      b.addEventListener("click", function () { setLang(l[0]); openMenu(li, false); btn.focus(); });
      menu.appendChild(b);
    });
    btn.addEventListener("click", function (e) { e.stopPropagation(); openMenu(li, !li.classList.contains("open")); });
    document.addEventListener("click", function (e) { if (!li.contains(e.target)) openMenu(li, false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && li.classList.contains("open")) { openMenu(li, false); btn.focus(); } });
    li.appendChild(btn);
    li.appendChild(menu);
    ul.insertBefore(li, ul.firstChild);
    mark();
  }

  // ---- start: the last table at once (if any), then the current one ---------------------
  try { var c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c) use(c); } catch (e) {}

  var me = document.currentScript || [].slice.call(document.scripts).filter(function (s) { return /epiparam-i18n\.js/.test(s.src); })[0];
  var csv = me ? me.src.replace("epiparam-i18n.js", "translations.csv") : "epiparam-ux/translations.csv";
  fetch(csv, { cache: "no-cache" }).then(function (r) { return r.ok ? r.text() : Promise.reject(r.status); })
    .then(function (text) {
      var rows = load(parseCSV(text));
      use(rows);
      try { localStorage.setItem(CACHE, JSON.stringify(rows)); } catch (e) {}
      if (lang !== "en") walk(document.body);
      charts(true);
      document.dispatchEvent(new CustomEvent("epx:lang", { detail: lang }));
    })
    .catch(function () { /* no table: the app stays in English */ });

  window.EpiParamI18n = {
    t: t,
    lang: function () { return lang; },
    set: setLang,
    // the English text of an element, whatever language it is shown in
    source: function (e) {
      if (!e) return "";
      if (e.nodeType === 3) return orig.get(e) != null && mine.get(e) === e.nodeValue ? orig.get(e) : e.nodeValue;
      var out = "", w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode())) out += (mine.has(n) && mine.get(n) === n.nodeValue) ? orig.get(n) : n.nodeValue;
      return out;
    }
  };

  document.documentElement.setAttribute("lang", lang);
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
