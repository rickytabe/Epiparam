/* EpiParam UX layer: tells people what the app is doing while they wait.
 *
 * Added to the first page by Nginx (deploy/nginx/*.conf) and served by the app
 * container (deploy/run_app.R); the app's own .Rmd is not changed. It adds:
 *   - a branded loading screen, with changing messages, in place of
 *     rmarkdown's "Please wait..." while the dashboard is built;
 *   - a thin progress bar at the top whenever Shiny is busy;
 *   - a status pill with messages that match the page in use and rotate,
 *     plus the time elapsed;
 *   - a spinner over any output that is recalculating (styles in the .css).
 * Remove the two tags Nginx adds to switch all of it off.
 */
(function () {
  "use strict";
  var ME = document.currentScript || [].slice.call(document.scripts).filter(function (s) { return /epiparam-ux\.js/.test(s.src); })[0];

  // ---- phones: keep flexdashboard's desktop layout ---------------------------
  // Below 768 px flexdashboard switches to its own phone layout, which breaks
  // this app (the sidebar, and with it the upload, vanishes; the page grows to
  // ~80,000 px wide). It decides with this one media query, so answer it with
  // "wide screen"; epiparam-mobile.css then reshapes the desktop layout for
  // small screens. Every other media query is answered normally.
  var FD_WIDE = "only screen and (min-width: 768px)";
  var realMatchMedia = window.matchMedia ? window.matchMedia.bind(window) : null;
  if (realMatchMedia) {
    window.matchMedia = function (q) {
      if (q === FD_WIDE) {
        return { matches: true, media: q, onchange: null,
                 addListener: function () {}, removeListener: function () {},
                 addEventListener: function () {}, removeEventListener: function () {},
                 dispatchEvent: function () { return false; } };
      }
      return realMatchMedia(q);
    };
  }
  function isPhone() { return !!(realMatchMedia && realMatchMedia("(max-width: 767.98px)").matches); }

  // ---- languages (epiparam-i18n.js, words in translations.csv) ---------------------
  // T: the text in the visitor's language; SRC: the English text behind an element,
  // which is what the code below recognises boxes and pages by.
  function T(s) { var i = window.EpiParamI18n; return i ? i.t(s) : s; }
  function SRC(n) { var i = window.EpiParamI18n; return n ? (i ? i.source(n) : n.textContent) : ""; }

  var LOADER = [
    "Starting your EpiParam session…",
    "Loading the R analysis engine…",
    "Preparing the six analysis pages…",
    "Setting up charts and tables…",
    "Almost ready…"
  ];

  // what each page actually computes (see the .Rmd), in the order it happens
  var STEPS = {
    "incubation-period": [
      "Reading your case data…",
      "Working out exposure-to-onset intervals…",
      "Fitting the distribution by maximum likelihood…",
      "Computing the mean, median and percentiles…",
      "Drawing the distribution plots…"
    ],
    "serial-interval": [
      "Reading the infector–infectee pairs…",
      "Working out onset-to-onset intervals…",
      "Fitting the distribution by maximum likelihood…",
      "Computing the mean, median and percentiles…",
      "Drawing the distribution plots…"
    ],
    // Bayesian pages: the app's own progress box names the real phase
    // ("initializing", "sampling chains", "extracting posteriors"); these follow it
    "bayes-init": [
      "Preparing the data for Stan…",
      "Loading the compiled model…"
    ],
    "bayes-sampling": [
      "Sampling 4 Markov chains…",
      "Exploring the posterior distribution…",
      "Still sampling: more iterations and larger datasets take longer…"
    ],
    "bayes-extract": [
      "Extracting the posterior draws…",
      "Checking convergence (R-hat, effective sample size)…",
      "Summarising medians and 95% credible intervals…"
    ],
    "bayes-draw": [
      "Drawing the posterior and trace plots…",
      "Filling in the results tables…"
    ],
    "r_t": [
      "Building the daily incidence curve…",
      "Estimating Rt with EpiEstim over sliding windows…",
      "Computing credible intervals for Rt…",
      "Drawing Rt over time…"
    ],
    "k": [
      "Reading the transmission chains…",
      "Counting secondary cases per case…",
      "Fitting a negative binomial for k (dispersion)…",
      "Drawing the transmission network…"
    ],
    "default": [
      "Working on it…",
      "Crunching the numbers…",
      "Updating the results…"
    ]
  };

  var ROTATE_MS = 2600, SHOW_AFTER_MS = 450;

  // offsetParent is null for position:fixed elements, so test layout boxes instead
  function visible(e) { return !!(e && e.getClientRects().length); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---- loading screen ------------------------------------------------------
  function enhanceLoader() {
    var box = document.getElementById("rmd_loader");
    if (!box || box.getAttribute("data-epx")) return;
    box.setAttribute("data-epx", "1");
    box.innerHTML = "";
    box.appendChild(el("div", "epx-brand", "EpiParam"));
    box.appendChild(el("div", "epx-spinner"));
    var msg = el("p", "epx-loader-msg", LOADER[0]);
    box.appendChild(msg);
    box.appendChild(el("p", "epx-loader-sub",
      "Epidemiological parameter estimation · usually ready in under 10 seconds"));
    box.style.display = "block"; // rmarkdown otherwise shows it after a delay
    var i = 0;
    var timer = setInterval(function () {
      if (!visible(box)) { clearInterval(timer); return; }
      i = Math.min(i + 1, LOADER.length - 1);
      msg.textContent = LOADER[i];
    }, 1800);
  }

  // ---- which page is in use ------------------------------------------------
  function pageKey() {
    var a = document.querySelector(".navbar a.nav-link.active, .navbar li.active > a");
    var h = ((a && a.getAttribute("href")) || location.hash || "").toLowerCase();
    var progress = document.querySelector(".shiny-progress-notification");
    var ptext = progress ? SRC(progress).toLowerCase() : "";
    if (/bayes/.test(ptext)) {
      if (/extract/.test(ptext)) return "bayes-extract";
      if (/sampling/.test(ptext)) return "bayes-sampling";
      return "bayes-init";
    }
    // a Bayesian page before the app's progress box appears = still preparing;
    // after it has gone = drawing the results
    if (/bayes/.test(h)) return started && Date.now() - started < 2500 ? "bayes-init" : "bayes-draw";
    if (/serial/.test(h)) return "serial-interval";
    if (/incubation/.test(h)) return "incubation-period";
    if (/r_t|section-r-t/.test(h)) return "r_t";
    if (/k-and|r_e/.test(h)) return "k";
    return "default";
  }

  // ---- busy bar and status pill --------------------------------------------
  var bar, pill, pillMsg, pillTime, showTimer, rotTimer, clockTimer, phaseTimer, started, step;

  function build() {
    if (bar) return;
    bar = el("div", "epx-bar");
    pill = el("div", "epx-pill");
    pill.setAttribute("role", "status");
    pill.setAttribute("aria-live", "polite");
    pill.appendChild(el("span", "epx-dot"));
    pillMsg = el("span", "epx-pill-msg");
    pillTime = el("span", "epx-pill-time");
    pill.appendChild(pillMsg);
    pill.appendChild(pillTime);
    document.body.appendChild(bar);
    document.body.appendChild(pill);
  }

  var lastKey;
  function setMessage() {
    var key = pageKey();
    if (key !== lastKey) { lastKey = key; step = 0; } // a new phase starts its own list
    var list = STEPS[key] || STEPS["default"];
    // Bayesian phases cycle until the phase changes; other pages stop on their last step
    var i = /^bayes/.test(key) ? step % list.length : Math.min(step, list.length - 1);
    pillMsg.textContent = list[i];
  }

  function onBusy() {
    build();
    if (started) return;
    started = Date.now();
    step = 0;
    bar.classList.add("epx-on");
    showTimer = setTimeout(function () {
      // the loading screen already speaks while the dashboard is being built
      var loader = document.getElementById("rmd_loader");
      if (visible(loader)) return;
      setMessage();
      pill.classList.add("epx-on");
      rotTimer = setInterval(function () { step++; setMessage(); }, ROTATE_MS);
      // follow phase changes promptly, between rotations
      phaseTimer = setInterval(function () { if (pageKey() !== lastKey) setMessage(); }, 400);
      clockTimer = setInterval(function () {
        var s = Math.round((Date.now() - started) / 1000);
        pillTime.textContent = s >= 3 ? " · " + s + " s" : "";
      }, 500);
    }, SHOW_AFTER_MS);
  }

  function onIdle() {
    if (!bar) return;
    clearTimeout(showTimer); clearInterval(rotTimer); clearInterval(clockTimer); clearInterval(phaseTimer);
    started = null; lastKey = null;
    bar.classList.remove("epx-on");
    pill.classList.remove("epx-on");
    pillTime.textContent = "";
  }

  // ---- empty panels: say what to do next ------------------------------------
  var HINT_NO_DATA_PHONE = "No data yet. Tap “Data & settings” to upload a CSV, " +
    "or to download the mock data and try an example.";
  var HINT_NO_DATA = "No data yet. Upload a CSV with “Choose CSV File” in the sidebar, " +
    "or click “Download Mock Data” to try a ready-made example.";
  var HINT_RUN = "Data loaded. Pick the model and iterations in the sidebar, " +
    "then click “Run Bayesian Model”.";

  function pageOf(node) { return node.closest(".section.level1") || document; }

  function hasFile(page) {
    var t = page.querySelector(".input-group input[type=text][readonly], .input-group input.form-control[type=text]");
    return !!(t && t.value && !/no file/i.test(t.value));
  }

  // empty = no content from the app; our own illustration does not count
  function isEmpty(stage) {
    var own = function (n) { return !n.closest(".epx-hero"); };
    if ([].some.call(stage.querySelectorAll("svg, canvas, img, table, iframe"), own)) return false;
    var text = "";
    [].forEach.call(stage.children, function (c) { if (!c.classList.contains("epx-hero")) text += c.innerText || ""; });
    return text.replace(/\s/g, "") === "";
  }

  // What each box will hold, by its title (or its tab's label). Every empty box
  // shows a skeleton of its kind and this line, so no box is ever blank.
  var BOXES = [
    [/^sample size/i,            "value", "Observations used in the analysis"],
    [/^cases$/i,                 "value", "Total cases in your incidence data"],
    [/^serial interval$/i,       "value", "Serial interval used to estimate Rt"],
    [/^latest r/i,               "value", "Most recent Rt estimate"],
    [/model fit statistics/i,    "table", "Goodness of fit: AIC, BIC, log-likelihood"],
    [/^model parameters/i,       "table", "Fitted parameters with their uncertainty"],
    [/model statistics/i,        "table", "Posterior medians and 95% credible intervals"],
    [/confidence interval/i,     "table", "95% confidence intervals for k and Re"],
    [/distribution plot/i,       "chart", "Fitted distribution drawn over your data"],
    [/posterior distribution/i,  "chart", "Posterior distribution with its median fit"],
    [/trace plot/i,              "chart", "MCMC chains over iterations, to check mixing"],
    [/convergence/i,             "table", "R-hat, effective sample size, divergences"],
    [/dataset preview/i,         "table", "Your data as the app reads it, row by row"],
    [/network|transmission/i,    "network", "Who infected whom, as a network"],
    [/./,                        "chart", "Results appear here"]
  ];

  function boxLabel(stage) {
    var w = stage.closest(".chart-wrapper");
    var t = w && w.querySelector(".chart-title");
    if (t && SRC(t).trim()) return SRC(t).trim();
    var pane = stage.closest(".tab-pane");
    var a = pane && pane.id && document.querySelector('a[href="#' + pane.id + '"]');
    return a ? SRC(a).trim() : "";
  }

  function boxKind(stage, label) {
    var out = stage.querySelector(".html-widget-output, .shiny-html-output");
    var cls = out ? out.className : "";
    for (var i = 0; i < BOXES.length; i++) if (BOXES[i][0].test(label)) {
      var kind = BOXES[i][1];
      // the widget type wins where the title says nothing about it
      if (i === BOXES.length - 1) kind = /datatables/.test(cls) ? "table" : /visNetwork/.test(cls) ? "network" : "chart";
      return { kind: kind, text: BOXES[i][2] };
    }
  }

  function clearBox(s) {
    ["data-epx-hint", "data-epx-kind", "data-epx-ph", "data-epx-label", "data-epx-title", "data-epx-loading"].forEach(function (a) { s.removeAttribute(a); });
    dropHero(s);
  }

  // a Bayesian run is under way: the app disables its Run button meanwhile
  function running(page) {
    var b = page.querySelector("[id^=run_bayes]");
    return !!(b && b.disabled) || !!document.querySelector(".shiny-progress-notification");
  }

  function markNotes() {
    document.querySelectorAll(".section.sidebar span.value-output:not(.epx-note)").forEach(function (n) {
      if (/^\s*note\s*:/i.test(SRC(n)) && !n.querySelector("a, button")) n.classList.add("epx-note");
    });
  }

  // A Bayesian page has run once its results are on screen. The other tabs of
  // that page then hold results too: Shiny only draws a hidden tab when it is
  // opened, so the tab is briefly empty, and must say "loading", never "run".
  // The mark is kept until a different file is uploaded.
  var RESULT_BOX = /model statistics|posterior|trace|convergence/i;

  function fileName(page) {
    var t = page.querySelector(".input-group input[type=text]");
    return t ? t.value : "";
  }

  function hasRun(page) {
    var b = page.querySelector("[id^=run_bayes]");
    if (!b) return false;
    if (page.getAttribute("data-epx-ran") && page.getAttribute("data-epx-ran") !== fileName(page))
      page.removeAttribute("data-epx-ran");
    if (!page.getAttribute("data-epx-ran")) {
      var done = [].some.call(page.querySelectorAll(".chart-stage"), function (s) {
        return RESULT_BOX.test(boxLabel(s)) && !isEmpty(s);
      });
      if (done) page.setAttribute("data-epx-ran", fileName(page));
    }
    return !!page.getAttribute("data-epx-ran");
  }

  function markEmpty() {
    markNotes();
    var pages = [];
    document.querySelectorAll("#__reactivedoc__ .chart-stage").forEach(function (s) {
      if (s.closest(".sidebar") || !visible(s)) return;
      if (!isEmpty(s)) { clearBox(s); return; }
      var page = pageOf(s), label = boxLabel(s), box = boxKind(s, label);
      var ran = hasRun(page);
      var state = !hasFile(page) ? "Waiting for your data"
        : running(page) ? "Being calculated…"
        : ran ? "Loading this view…"
        : page.querySelector("[id^=run_bayes]") ? "Appears after you run the model"
        : "Being calculated…";
      s.setAttribute("data-epx-ph", box.kind);
      s.setAttribute("data-epx-label", T(box.text) + "\n" + T(state));
      // loading a view that already has results: shimmer, as while computing
      if (ran) s.setAttribute("data-epx-loading", ""); else s.removeAttribute("data-epx-loading");
      var r = s.getBoundingClientRect();
      var entry = pages.filter(function (p) { return p.page === page; })[0];
      if (!entry) pages.push(entry = { page: page, best: null, area: 0 });
      if (r.width * r.height > entry.area) { entry.area = r.width * r.height; entry.best = s; }
    });
    // the largest empty box on the page carries the instruction for the next step
    pages.forEach(function (p) {
      document.querySelectorAll("#__reactivedoc__ [data-epx-hint]").forEach(function (s) {
        if (s !== p.best && pageOf(s) === p.page) { s.removeAttribute("data-epx-hint"); s.removeAttribute("data-epx-kind"); dropHero(s); }
      });
      var noData = !hasFile(p.page);
      var text = noData ? (isPhone() ? HINT_NO_DATA_PHONE : HINT_NO_DATA)
        : running(p.page) || hasRun(p.page) ? null
        : p.page.querySelector("[id^=run_bayes]") ? HINT_RUN : null;
      if (text && p.best && p.area > 20000) {
        p.best.setAttribute("data-epx-hint", T(text));
        p.best.setAttribute("data-epx-kind", text === HINT_RUN ? "run" : "upload");
        // the boxes keep only their empty state; the drawings live in the Learn tab
        dropHero(p.best);
      } else if (p.best) { p.best.removeAttribute("data-epx-hint"); p.best.removeAttribute("data-epx-kind"); dropHero(p.best); }
    });
  }

  // which illustration a page shows (epiparam-illustrations.js)
  function artFor(node) {
    var w = node.closest(".dashboard-page-wrapper"), id = w ? w.id : "";
    return /incubation.*bayes/.test(id) ? "incubationBayes" : /incubation/.test(id) ? "incubation"
      : /serial.*bayes/.test(id) ? "serialBayes" : /serial/.test(id) ? "serial"
      : /r_t$|r-t$/.test(id) ? "rt" : /k-and/.test(id) ? "k" : null;
  }
  function dropHero(stage) {
    if (!stage.hasAttribute("data-epx-hero")) return;
    stage.removeAttribute("data-epx-hero");
    if (window.EpiParamIllustrations) window.EpiParamIllustrations.unmount(stage);
  }

  // the illustrations and the languages live in their own files, loaded beside this one
  (function loadIllustrations() {
    if (!ME || !ME.src) return;
    ["epiparam-i18n.js", "epiparam-illustrations.js"].forEach(function (f) {
      var s = document.createElement("script");
      s.src = ME.src.replace("epiparam-ux.js", f);
      s.async = false;
      document.head.appendChild(s);
    });
  })();

  // ---- count-up for headline numbers (Sample Size, Cases, Latest Rt) ----------
  function countUp(root) {
    root.querySelectorAll("*").forEach(function (n) {
      if (n.children.length) return;
      var txt = n.textContent.trim();
      if (!/^-?\d+(\.\d+)?$/.test(txt) || parseFloat(getComputedStyle(n).fontSize) < 24) return;
      var target = parseFloat(txt), dec = (txt.split(".")[1] || "").length, t0 = null;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      function frame(ts) {
        if (!t0) t0 = ts;
        var k = Math.min(1, (ts - t0) / 700), ease = 1 - Math.pow(1 - k, 3);
        n.textContent = (target * ease).toFixed(dec);
        if (k < 1) requestAnimationFrame(frame); else n.textContent = txt;
      }
      requestAnimationFrame(frame);
    });
  }

  // ---- slow downloads: say they are being prepared ---------------------------
  // these three render a high-resolution image in a hidden browser first
  var SLOW_DOWNLOADS = /download_high_quality|download_full_network/;
  var toast, toastTimer, toastClock;

  function notifyDownload(id) {
    if (!toast) {
      toast = el("div", "epx-pill epx-toast");
      toast.setAttribute("role", "status");
      toast.appendChild(el("span", "epx-dot"));
      toast.appendChild(el("span", "epx-pill-msg"));
      toast.appendChild(el("span", "epx-pill-time"));
      document.body.appendChild(toast);
    }
    toast.children[1].textContent = /pdf/.test(id)
      ? "Preparing a high-resolution PDF… your download starts by itself, usually within 10–20 s"
      : "Preparing a high-resolution image… your download starts by itself, usually within 10–20 s";
    toast.children[2].textContent = "";
    toast.classList.add("epx-on");
    var t0 = Date.now();
    clearInterval(toastClock); clearTimeout(toastTimer);
    toastClock = setInterval(function () {
      toast.children[2].textContent = " · " + Math.round((Date.now() - t0) / 1000) + " s";
    }, 1000);
    toastTimer = setTimeout(function () { toast.classList.remove("epx-on"); clearInterval(toastClock); }, 25000);
  }

  // ---- phones: the sidebar becomes a slide-in panel ------------------------------
  // A floating button opens it; it closes on the backdrop, after a file is
  // chosen, after Run, and on a page switch. Wider screens are unaffected.
  var fab, backdrop;
  function drawer(open) {
    document.body.classList.toggle("epx-drawer-open", !!open);
    if (fab) {
      fab.setAttribute("aria-expanded", open ? "true" : "false");
      fab.lastChild.textContent = open ? "Close" : "Data & settings";
    }
  }
  function buildDrawer() {
    if (fab || !document.querySelector("#__reactivedoc__ .section.sidebar")) return;
    backdrop = el("div", "epx-backdrop");
    backdrop.addEventListener("click", function () { drawer(false); });
    fab = el("button", "epx-fab");
    fab.type = "button";
    fab.setAttribute("aria-label", "Data and settings");
    fab.setAttribute("aria-expanded", "false");
    fab.appendChild(el("span", "epx-fab-icon"));
    fab.appendChild(el("span", "epx-fab-text", "Data & settings"));
    fab.addEventListener("click", function () { drawer(!document.body.classList.contains("epx-drawer-open")); });
    document.body.appendChild(backdrop);
    document.body.appendChild(fab);
    document.addEventListener("change", function (e) {
      if (isPhone() && e.target.matches && e.target.matches(".section.sidebar input[type=file]"))
        setTimeout(function () { drawer(false); }, 700);
    }, true);
    document.addEventListener("click", function (e) {
      if (isPhone() && e.target.closest && e.target.closest("[id^=run_bayes]")) drawer(false);
    }, true);
    // widgets size themselves to the new card sizes
    window.dispatchEvent(new Event("resize"));
  }

  // each card says what it holds, so the phone layout can size it
  function tagCards() {
    document.querySelectorAll("#__reactivedoc__ .chart-wrapper:not([data-epx-card])").forEach(function (w) {
      var s = w.querySelector(".chart-stage");
      if (!s) return;
      var b = boxKind(s, boxLabel(s));
      w.setAttribute("data-epx-card", w.closest(".nav-tabs-custom") ? "tabbed" : b.kind);
    });
  }

  // ---- source code link in the top bar --------------------------------------------
  var SOURCE_URL = "https://github.com/ACHANGWA/Epiparam";
  var GITHUB_PATH = "M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z";
  function addSourceLink() {
    if (document.querySelector(".epx-github")) return;
    var nav = document.querySelector(".navbar .navbar-collapse");
    if (!nav) return;
    var lists = nav.querySelectorAll("ul.navbar-nav");
    var ul = lists[lists.length - 1];
    if (!ul) return;
    var li = el("li", "nav-item epx-github");
    var a = el("a", "nav-link");
    a.href = SOURCE_URL; a.target = "_blank"; a.rel = "noopener";
    a.title = "Source code on GitHub"; a.setAttribute("aria-label", "Source code on GitHub");
    a.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><path d="' + GITHUB_PATH + '"/></svg><span class="epx-github-text">Source code</span>';
    li.appendChild(a);
    // before the existing RSS icon when there is one, so the icons sit together
    var rss = ul.querySelector('a[href*="onehealth"]');
    var rssLi = rss && rss.closest("li");
    if (rssLi && rssLi.parentNode === ul) ul.insertBefore(li, rssLi); else ul.appendChild(li);
  }

  // ---- Dataset Preview is the first tab on every page ----------------------------
  // The Bayesian pages already open on it; the others (Incubation Period,
  // Serial Interval, Rt, k and Re) opened on a chart. Move it to the front of
  // each lower tab box and open it, once, as soon as the dashboard is laid out.
  function previewFirst() {
    document.querySelectorAll("#__reactivedoc__ .nav-tabs-custom > .nav-tabs:not([data-epx-ordered])").forEach(function (ul) {
      ul.setAttribute("data-epx-ordered", "");
      var items = [].slice.call(ul.children);
      var preview = items.filter(function (li) { return /dataset preview/i.test(SRC(li)); })[0];
      if (!preview || preview === items[0]) return;
      var wasActive = items[0].classList.contains("active");
      ul.insertBefore(preview, items[0]);
      var link = preview.querySelector("a");
      if (wasActive && link && window.jQuery && window.jQuery.fn.tab) window.jQuery(link).tab("show");
    });
  }

  // ---- a "Learn" tab, last in each page's lower tab box ------------------------------
  // It holds the page's animated drawing and a short write-up of the method
  // (both in epiparam-illustrations.js), so the result boxes stay plain.
  var LEARN_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z"/></svg>';
  function addLearnTabs() {
    var il = window.EpiParamIllustrations;
    if (!il || !il.learn) return;
    document.querySelectorAll("#__reactivedoc__ .dashboard-page-wrapper").forEach(function (page) {
      var boxes = page.querySelectorAll(".nav-tabs-custom");
      var box = boxes[boxes.length - 1];
      if (!box) return;
      var ul = box.querySelector(":scope > .nav-tabs"), content = box.querySelector(":scope > .tab-content");
      if (!ul || !content || ul.querySelector(".epx-learn-tab")) return;
      var key = artFor(page.firstElementChild || page), info = key && il.learn(key);
      if (!info) return;
      var id = "epx-learn-" + page.id;
      var li = el("li", "nav-item epx-learn-tab");
      li.setAttribute("role", "presentation");
      li.innerHTML = '<a role="tab" data-toggle="tab" data-bs-toggle="tab" class="nav-link" href="#' + id + '" aria-controls="' + id + '">' + LEARN_ICON + "<span>Learn</span></a>";
      ul.appendChild(li);
      var pane = el("div", "tab-pane fade epx-learn");
      pane.id = id;
      pane.setAttribute("role", "tabpanel");
      pane.setAttribute("data-epx-art", key);
      var art = el("div", "epx-learn-art"), body = el("div", "epx-learn-text");
      // a text with <sub>…</sub> in it is drawn (and translated) by epiparam-i18n.js
      var put = function (n, t) { if (/</.test(t)) n.setAttribute("data-epx-en", t); n.textContent = t.replace(/<\/?sub>/g, ""); return n; };
      var h = put(el("h3"), info.title); body.appendChild(h);
      info.paras.forEach(function (p) {
        var para = el("p");
        if (Array.isArray(p)) { para.appendChild(put(el("strong"), p[0])); para.appendChild(document.createTextNode(". ")); para.appendChild(put(el("span"), p[1])); }
        else put(para, p);
        body.appendChild(para);
      });
      var tip = el("p", "epx-learn-tip"); tip.textContent = "Click the drawing to replay it."; body.appendChild(tip);
      pane.appendChild(art); pane.appendChild(body);
      content.appendChild(pane);
    });
  }
  // the drawing plays each time its Learn tab opens
  function showLearn(pane) {
    var il = window.EpiParamIllustrations, host = pane.querySelector(".epx-learn-art");
    if (!il || !host) return;
    var box = host.querySelector(":scope > .epx-hero");
    if (box) il.play(box); else il.mount(host, pane.getAttribute("data-epx-art"), "");
  }

  // ---- "Scientific publication" card in every sidebar ------------------------------
  var PUBLICATION_URL = "https://link.springer.com/article/10.1186/s12911-026-04032-9";
  var BOOK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg>';
  var EXTERNAL = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  function addPublicationCard() {
    document.querySelectorAll("#__reactivedoc__ .section.sidebar > form, .section.sidebar > form").forEach(function (form) {
      if (form.querySelector(".epx-pub")) return;
      var links = form.querySelectorAll(".shiny-download-link");
      if (!links.length) return;
      // after the last download button's own block, so it sits right under it
      var last = links[links.length - 1], anchor = last;
      while (anchor.parentElement && anchor.parentElement !== form) anchor = anchor.parentElement;
      var card = el("div", "epx-pub");
      card.innerHTML = '<div class="epx-pub-title">' + BOOK + '<span>Scientific publication</span></div>' +
        '<p class="epx-pub-text">Read the peer-reviewed publication describing EpiParam.</p>' +
        '<a class="epx-pub-link" href="' + PUBLICATION_URL + '" target="_blank" rel="noopener">Read publication ' + EXTERNAL + '</a>';
      anchor.parentNode.insertBefore(card, anchor.nextSibling);
    });
  }

  // ---- "Tutorials" in the top bar ---------------------------------------------------
  // A button before the language switch opens a window with the animated guide, the
  // YouTube tutorial and the guideline slides. Everything it shows is in deploy/ux/tutorials:
  // replace a file there (same name) to update it. chapters.json = the video's chapters.
  var YOUTUBE_URL = "https://youtu.be/-3PUBYOibos";
  var TUTO_BASE = ((ME && ME.src) || "epiparam-ux/epiparam-ux.js").replace(/epiparam-ux\.js.*$/, "tutorials/");
  var TUTO_V = (/\?.*$/.exec((ME && ME.src) || "") || [""])[0];
  var PLAY = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M10 8.5l5.5 3.5-5.5 3.5z" fill="currentColor"/></svg>';
  var BACK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>';
  var DOWN = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/></svg>';
  var tuto, tutoFrom;

  // Keep the page and every side panel right below the header. flexdashboard does this only
  // when the server goes idle, and only for the first page's side panel.
  function fitBelowHeader() {
    var bar = document.querySelector(".navbar");
    if (!bar || window.innerWidth < 768) return;
    var h = bar.getBoundingClientRect().height, changed = false;
    if (Math.abs(parseFloat(getComputedStyle(document.body).paddingTop) - h - 8) > 1) {
      document.body.style.paddingTop = h + 8 + "px"; changed = true;
    }
    [].forEach.call(document.querySelectorAll(".section.sidebar"), function (side) {
      if (Math.abs((parseFloat(side.style.top) || 0) - h) > 1) { side.style.top = h + "px"; changed = true; }
    });
    if (changed) window.dispatchEvent(new Event("resize")); // the charts refit to the new height
  }
  // The symbols in the window titles are drawn by MathJax, which comes from another website:
  // where that is slow or blocked, the titles would read "\\(R_t\\)". Write them as plain text.
  function plainTitleSymbols() {
    [].forEach.call(document.querySelectorAll(".navbar .navbar-left .math"), function (m) {
      var tex = m.querySelector("script[type^='math/tex']");
      var p = /^\s*(?:\\\()?\s*([A-Za-z])(?:_\{?(\w+)\}?)?\s*(?:\\\))?\s*$/.exec(tex ? tex.textContent : m.textContent);
      if (!p) return;
      var sym = el("i", "epx-symbol", p[1]);
      if (p[2]) sym.appendChild(el("sub", null, p[2]));
      m.parentNode.replaceChild(sym, m);
    });
  }
  function watchHeader() {
    var bar = document.querySelector(".navbar");
    if (!bar) return;
    plainTitleSymbols();
    if (!bar.epxWatched && window.ResizeObserver) {
      bar.epxWatched = true;
      new ResizeObserver(function () { requestAnimationFrame(fitBelowHeader); }).observe(bar);
    }
    var head = bar.querySelector(".navbar-header");
    if (head && !bar.querySelector(".epx-tagline")) {
      head.insertAdjacentElement("afterend", el("div", "epx-tagline", "Epidemiological parameter estimation"));
    }
    fitBelowHeader();
  }

  // Skipping ahead needs a server that can send part of a file. Nginx can (the live site);
  // the app on its own (run_with_ux.R) cannot, so there the whole video is loaded first.
  var wantedStart = 0, wholeVideo = false; // the last part chosen; true once the whole video is being loaded
  var guideUrl = ""; // the video chosen now (English or Korean voice)
  function playFrom(video, start) {
    wantedStart = start;
    if (wholeVideo && !video.readyState) return; // still loading: it starts at wantedStart
    var chosen = guideUrl;
    var go = function () {
      if (chosen !== guideUrl) return; // the other voice was chosen while this one was loading
      video.currentTime = wantedStart;
      if (tuto.classList.contains("open")) video.play().catch(function () {}); // not if the page was left while loading
      if (wholeVideo || wantedStart < 1) return;
      // without that support the browser quietly goes back to the beginning
      setTimeout(function () {
        if (wholeVideo || video.currentTime >= wantedStart - 1) return;
        var url = guideUrl;
        wholeVideo = true;
        video.removeAttribute("src"); video.load(); // stop the first download, or the second one waits for it
        fetch(url, { cache: "no-store" }).then(function (r) { return r.blob(); }).then(function (b) {
          if (url !== guideUrl) return;
          video.addEventListener("loadedmetadata", go, { once: true });
          video.src = URL.createObjectURL(b);
        }).catch(function () { if (url === guideUrl) { wholeVideo = false; video.src = url; } });
      }, 1200);
    };
    if (video.readyState > 0) go();
    else { video.addEventListener("loadedmetadata", go, { once: true }); video.load(); video.play().catch(function () {}); }
  }

  function buildTutorials() {
    tuto = el("div", "epx-tuto");
    tuto.setAttribute("role", "dialog");
    tuto.setAttribute("aria-modal", "true");
    tuto.setAttribute("aria-labelledby", "epx-tuto-title");
    tuto.innerHTML = '<div class="epx-tuto-box" tabindex="-1">' +
      '<div class="epx-tuto-head"><button type="button" class="epx-tuto-back">' + BACK + '<span>Back to EpiParam</span></button><h2 id="epx-tuto-title">Tutorials</h2></div>' +
      '<div class="epx-tuto-scroll"><div class="epx-tuto-body">' +
        '<section class="epx-tuto-guide"><div class="epx-tuto-intro"><div><h3>Animated step-by-step guide</h3><p>With subtitles. Choose a part to go straight to it.</p></div>' +
          '<div class="epx-tuto-voices"><button type="button" data-voice="en">English voice</button><button type="button" data-voice="ko">Korean voice</button></div></div>' +
          '<video controls playsinline preload="none"></video>' +
          '<div class="epx-tuto-chapters"></div></section>' +
        '<div class="epx-tuto-side">' +
          '<section><h3>Video tutorial on YouTube</h3><p>A full walk-through of EpiParam, with explanations.</p>' +
            '<a class="epx-tuto-btn" href="' + YOUTUBE_URL + '" target="_blank" rel="noopener">' + PLAY + '<span>Watch on YouTube</span></a></section>' +
          '<section><h3>EpiParam guidelines</h3><p>Step-by-step slides (PowerPoint) to read or print.</p>' +
            '<a class="epx-tuto-btn epx-tuto-alt" download href="' + TUTO_BASE + 'EpiParam_guidelines_English.pptx">' + DOWN + '<span>English version</span></a>' +
            '<a class="epx-tuto-btn epx-tuto-alt" download href="' + TUTO_BASE + 'EpiParam_guidelines_Korean.pptx">' + DOWN + '<span>Korean version</span></a></section>' +
        '</div></div></div></div>';
    document.body.appendChild(tuto);
    var video = tuto.querySelector("video"), list = tuto.querySelector(".epx-tuto-chapters");
    tuto.addEventListener("click", function (e) { if (e.target.closest(".epx-tuto-back")) closeTutorials(); });
    document.addEventListener("keydown", function (e) {
      if (!tuto.classList.contains("open")) return;
      if (e.key === "Escape" && !document.fullscreenElement) closeTutorials();
      if (e.key !== "Tab") return;
      // keep the keyboard on this page while it covers the app
      var f = [].slice.call(tuto.querySelectorAll("button, a[href], video")), a = document.activeElement;
      if (e.shiftKey && (a === f[0] || !tuto.contains(a))) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (a === f[f.length - 1] || !tuto.contains(a))) { e.preventDefault(); f[0].focus(); }
    });
    var chapters = [];
    video.addEventListener("timeupdate", function () {
      [].forEach.call(list.children, function (b, i) {
        b.classList.toggle("active", video.currentTime >= chapters[i].start - .05 && (i === chapters.length - 1 || video.currentTime < chapters[i + 1].start - .05));
      });
    });
    function showChapters(found) {
      chapters = found;
      list.textContent = "";
      chapters.forEach(function (c) {
        var b = el("button"); b.type = "button";
        b.appendChild(el("span", "epx-tuto-time", Math.floor(c.start / 60) + ":" + ("0" + Math.floor(c.start % 60)).slice(-2)));
        b.appendChild(el("span", null, c.title));
        b.addEventListener("click", function () { playFrom(video, c.start); });
        list.appendChild(b);
      });
    }
    // both lists are loaded at once, so a part chosen right after changing the voice never uses the other video's times
    var lists = {};
    function chaptersOf(name) {
      return lists[name] = lists[name] || fetch(TUTO_BASE + "chapters" + name + ".json" + TUTO_V).then(function (r) { return r.json(); })
        .catch(function () { lists[name] = null; return []; });
    }
    chaptersOf(""); chaptersOf("_ko");
    // guide.* is the video with the English voice, guide_ko.* the one with the Korean voice
    function chooseVoice(voice) {
      var name = voice === "ko" ? "_ko" : "", url = TUTO_BASE + "guide" + name + ".mp4" + TUTO_V;
      if (url === guideUrl) return;
      video.pause();
      guideUrl = url; wantedStart = 0; wholeVideo = false;
      video.poster = TUTO_BASE + "guide" + name + ".jpg" + TUTO_V;
      video.src = url;
      [].forEach.call(tuto.querySelectorAll("[data-voice]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-voice") === voice)); });
      showChapters([]);
      chaptersOf(name).then(function (found) { if (url === guideUrl) showChapters(found); });
    }
    tuto.querySelector(".epx-tuto-voices").addEventListener("click", function (e) {
      var b = e.target.closest("[data-voice]");
      if (b) chooseVoice(b.getAttribute("data-voice"));
    });
    // people using the app in Korean get the Korean voice first
    function voiceOfPage() { var i = window.EpiParamI18n; chooseVoice(i && i.lang() === "ko" ? "ko" : "en"); }
    voiceOfPage();
    if (window.jQuery) window.jQuery(document).on("epx:lang", function () { if (!video.currentTime) voiceOfPage(); });
  }
  // Tutorials is a full page over the app, so the data and results stay as they were. It has
  // its own step in the browser history: the browser's Back button returns to the app.
  function inTutoStep() { return !!(history.state && history.state.epxTuto); }
  function openTutorials(e) {
    if (e) e.preventDefault();
    if (!inTutoStep()) history.pushState({ epxTuto: true }, "", location.href);
    showTutorials();
  }
  function closeTutorials() {
    if (inTutoStep()) history.back(); // hideTutorials() follows, from popstate
    else hideTutorials();
  }
  function showTutorials() {
    if (!tuto) buildTutorials();
    if (tuto.classList.contains("open")) return;
    tutoFrom = document.activeElement;
    tuto.classList.add("open");
    document.body.classList.add("epx-tuto-open");
    tuto.querySelector(".epx-tuto-box").focus();
  }
  function hideTutorials() {
    tuto.classList.remove("open");
    document.body.classList.remove("epx-tuto-open");
    tuto.querySelector("video").pause();
    if (tutoFrom && tutoFrom.focus) tutoFrom.focus();
  }
  window.addEventListener("popstate", function (e) {
    var open = !!tuto && tuto.classList.contains("open");
    if (open === inTutoStep()) return;
    e.stopImmediatePropagation(); // flexdashboard would change the app's window
    if (open) hideTutorials(); else showTutorials();
  }, true);
  function addTutorialsLink() {
    var lang = document.querySelector(".navbar .epx-lang");
    if (!lang || document.querySelector(".epx-tuto-link")) return;
    var li = el("li", "nav-item epx-tuto-link");
    li.innerHTML = '<button type="button">' + PLAY + "<span>Tutorials</span></button>";
    li.firstChild.addEventListener("click", openTutorials);
    lang.parentNode.insertBefore(li, lang);
    if (inTutoStep()) showTutorials(); // the page was reloaded while it was open
  }

  function hook() {
    var $ = window.jQuery;
    if (!$) return setTimeout(hook, 50);
    $(document).on("shiny:busy", onBusy).on("shiny:idle", onIdle);
    // a new language: the empty boxes' lines are attributes, so write them again
    $(document).on("epx:lang", function () { markEmpty(); });
    $(document).on("click", "a.shiny-download-link", function () {
      if (SLOW_DOWNLOADS.test(this.id || "")) notifyDownload(this.id);
    });
    // panels change on upload, on runs and on page switches; a light poll is enough
    setInterval(function () { previewFirst(); addLearnTabs(); markEmpty(); tagCards(); buildDrawer(); addSourceLink(); addTutorialsLink(); watchHeader(); addPublicationCard(); }, 1000);
    $(document).on("flexdashboard:layoutcomplete", function () { previewFirst(); addLearnTabs(); addSourceLink(); addTutorialsLink(); watchHeader(); addPublicationCard(); });
    $(document).on("shown.bs.tab", ".epx-learn-tab a", function () {
      var pane = document.getElementById((this.getAttribute("href") || "").slice(1));
      if (pane) showLearn(pane);
    });

    // motion: a result fades in when it arrives, and big numbers count up
    $(document).on("shiny:value", function (e) {
      var out = e.target;
      setTimeout(function () {
        out.classList.remove("epx-fresh"); void out.offsetWidth; out.classList.add("epx-fresh");
        countUp(out);
        var s = out.closest(".chart-stage"); if (s) clearBox(s);
      }, 0);
    });
    // motion: the cards of a page slide in, one after another, when it opens
    $(document).on("shown.bs.tab", ".navbar a", function () {
      var page = document.querySelector(this.getAttribute("href"));
      if (!page) return;
      page.classList.remove("epx-enter"); void page.offsetWidth; page.classList.add("epx-enter");
      drawer(false);
      if (isPhone()) window.scrollTo(0, 0);
      markEmpty();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { enhanceLoader(); hook(); });
  } else { enhanceLoader(); hook(); }
})();
