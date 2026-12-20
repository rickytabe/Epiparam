/* EpiParam illustrations: small animated drawings of how an infection spreads,
 * one per page, shown in the page's main box until there is data.
 *
 * Plain SVG; only positions, a bar's length, colours and fades change (cheap on
 * phones). Each plays twice, then rests on its last frame; a click or tap
 * replays it. With "reduce motion" on, the last frame shows as a still image.
 * Used by epiparam-ux.js (window.EpiParamIllustrations.mount / .play).
 */
(function () {
  "use strict";

  // a person: head and shoulders, centred on (x, y); `on` = ms when it turns red
  function person(x, y, s, cls, on) {
    return '<g transform="translate(' + x + ',' + y + ') scale(' + s + ')">' +
      '<circle class="' + cls + '"' + (on ? ' data-at="' + on + '"' : '') + ' cx="0" cy="-24" r="14"/>' +
      '<path class="' + cls + '"' + (on ? ' data-at="' + on + '"' : '') + ' d="M-22 22C-22-16 22-16 22 22Z"/></g>';
  }
  // three short marks around a head = symptoms
  function symptoms(x, y, s, at) {
    return '<g class="fx" data-at="' + at + '" transform="translate(' + x + ',' + y + ') scale(' + s + ')" fill="none" stroke-width="2.4" stroke-linecap="round">' +
      '<path class="mk" d="M-24-34q-6-6 0-12"/><path class="mk" d="M24-34q6-6 0-12"/><path class="mk" d="M-6-48q6-7 12 0"/></g>';
  }
  function particles(x, y, dx, at, gone) {
    var o = "";
    [[0, 0, 5], [0, 12, 4], [0, -8, 3.5]].forEach(function (p, i) {
      o += '<circle class="pt" style="--dx:' + dx + 'px;transition-delay:' + (i * 0.25) + 's" data-at="' + at + '" data-gone="' + gone + '" cx="' + (x + p[0]) + '" cy="' + (y + p[1]) + '" r="' + p[2] + '"/>';
    });
    return o;
  }
  // a pathogen (a virus particle, red), centred near (x, y) like a person's head
  // and shoulders; from `at` to `gone` (ms) particles of it travel to the right
  function pathogen(x, y, s, at, gone) {
    var sp = "";
    for (var i = 0; i < 8; i++) {
      var c = Math.cos(i * Math.PI / 4), d = Math.sin(i * Math.PI / 4), f = function (v) { return v.toFixed(1); };
      sp += '<line x1="' + f(16 * c) + '" y1="' + f(16 * d) + '" x2="' + f(23 * c) + '" y2="' + f(23 * d) + '"/>' +
            '<circle cx="' + f(25 * c) + '" cy="' + f(25 * d) + '" r="3.4"/>';
    }
    return '<g class="vir" transform="translate(' + x + ',' + (y - 10) + ') scale(' + s + ')">' +
      '<g class="vir-sp">' + sp + '</g><circle class="vir-body" r="16"/>' +
      '<circle class="vir-in" cx="-5" cy="-4" r="3"/><circle class="vir-in" cx="5" cy="5" r="2.4"/></g>' +
      particles(x + 35, y - 5, 230, at, gone);
  }
  function link(x1, y1, x2, y2, at) {
    return '<line class="ln" pathLength="1" data-at="' + at + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>';
  }
  // a label; one with <sub>…</sub> in it is drawn (and translated) by epiparam-i18n.js
  function attr(t) { return t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function text(x, y, t, cls, at, gone) {
    var rich = /</.test(t);
    return '<text class="' + (cls || "") + '" x="' + x + '" y="' + y + '" text-anchor="middle"' +
      (at ? ' data-at="' + at + '"' : '') + (gone ? ' data-gone="' + gone + '"' : '') +
      (rich ? ' data-epx-en="' + attr(t) + '">' + attr(t).replace(/&lt;\/?sub&gt;/g, "") : '>' + t) + '</text>';
  }
  function timeline(title, left, right, at, dur) {
    return '<rect class="track" x="150" y="230" width="380" height="8" rx="4"/>' +
      '<rect class="bar" style="--dur:' + dur + 'ms" data-at="' + at + '" x="150" y="230" width="380" height="8" rx="4"/>' +
      '<circle class="dot" cx="150" cy="234" r="6"/><circle class="dot" cx="530" cy="234" r="6"/>' +
      text(340, 214, title, "ttl") + text(150, 266, left) + text(530, 266, right);
  }
  function svg(h, label, body) {
    return '<svg viewBox="0 0 680 ' + h + '" role="img" aria-label="' + label + '">' + body + '</svg>';
  }

  var ART = {
    // exposure to a pathogen, then a clock runs through the incubation period, then symptoms
    incubation: { total: 9000, html: svg(282, "Animation of the incubation period: exposure to a pathogen, then symptoms days later",
      pathogen(170, 95, 1.4, 600, 2400) +
      person(470, 95, 1.4, "host", 6200) + symptoms(470, 95, 1.4, 6800) +
      '<circle class="clock" cx="340" cy="150" r="13"/><line class="hand" style="--dur:3600ms" data-at="2600" x1="340" y1="150" x2="340" y2="141"/>' +
      text(170, 180, "Exposure to pathogen") +
      text(470, 180, "Infected, no symptoms yet", "", null, 6200) + text(470, 180, "Symptoms appear", "fx", 6400) +
      timeline("Incubation period", "Exposure", "Symptom onset", 2600, 3600)) },

    // the Bayesian version: the exposure time is not known exactly, only a
    // window (e.g. 20 or 21 February). The model tries every time inside it,
    // so several possible incubation periods run to the same symptom onset.
    incubationBayes: { total: 10000, html: svg(320, "Animation of the Bayesian incubation period: the exposure time is only known to lie in a window, so every possible time in it is weighed",
      pathogen(170, 95, 1.4, 600, 2400) +
      person(470, 95, 1.4, "host", 6400) + symptoms(470, 95, 1.4, 7000) +
      '<circle class="clock" cx="340" cy="150" r="13"/><line class="hand" style="--dur:3400ms" data-at="3000" x1="340" y1="150" x2="340" y2="141"/>' +
      text(170, 180, "Exposure to pathogen") +
      text(470, 180, "Infected, no symptoms yet", "", null, 6400) + text(470, 180, "Date of symptom onset", "fx", 6600) +
      '<rect class="track" x="150" y="239" width="380" height="6" rx="3"/>' +
      '<rect class="win fx" data-at="300" x="148" y="223" width="124" height="38" rx="10"/>' +
      '<circle class="probe" data-at="900" data-gone="2500" cx="162" cy="242" r="6"/>' +
      '<circle class="cand fx" data-at="2500" cx="165" cy="232" r="4"/>' +
      '<circle class="cand fx" data-at="2650" cx="210" cy="242" r="4"/>' +
      '<circle class="cand fx" data-at="2800" cx="255" cy="252" r="4"/>' +
      // the possible exposure times converge where the window ends, then one
      // incubation period runs on to symptom onset
      '<line class="ln mg" pathLength="1" data-at="3000" x1="165" y1="232" x2="280" y2="242"/>' +
      '<line class="ln mg" pathLength="1" data-at="3000" x1="210" y1="242" x2="280" y2="242"/>' +
      '<line class="ln mg" pathLength="1" data-at="3000" x1="255" y1="252" x2="280" y2="242"/>' +
      '<rect class="bar" style="--dur:2600ms" data-at="3800" x="280" y="238" width="250" height="8" rx="4"/>' +
      '<circle class="dot" cx="530" cy="242" r="6"/>' +
      text(340, 212, "Incubation period, exposure time uncertain", "ttl", null, 7600) +
      text(340, 212, "Every possible exposure time is weighed", "ttl fx", 7800) +
      text(210, 288, "Exposure window") + text(210, 312, "exact time unknown", "sub") +
      text(530, 288, "Symptom onset")) },

    // the infector's onset, transmission, the infectee's onset: onset to onset
    serial: { total: 9000, html: svg(282, "Animation of the serial interval: from the infector's symptoms to the infectee's symptoms",
      person(170, 95, 1.4, "inf") + symptoms(170, 95, 1.4, 500) + particles(205, 90, 230, 1500, 3200) +
      person(470, 95, 1.4, "host", 6400) + symptoms(470, 95, 1.4, 6700) +
      text(170, 180, "Infector (primary case)") +
      text(470, 180, "Infectee, infected", "", null, 6400) + text(470, 180, "Infectee (secondary case)", "fx", 6500) +
      timeline("Serial interval", "Infector onset date", "Infectee onset date", 700, 5800)) },

    // the Bayesian version: neither onset is known exactly, only a window for
    // each. The possible first onsets merge into one serial interval, which
    // then fans out to the possible second onsets.
    serialBayes: { total: 10500, html: svg(320, "Animation of the Bayesian serial interval: both symptom onsets are only known to lie in a window, so every possible pair of times is weighed",
      person(170, 95, 1.4, "inf") + symptoms(170, 95, 1.4, 500) + particles(205, 90, 230, 1500, 3200) +
      person(470, 95, 1.4, "host", 6400) + symptoms(470, 95, 1.4, 6700) +
      '<circle class="clock" cx="340" cy="150" r="13"/><line class="hand" style="--dur:3400ms" data-at="3000" x1="340" y1="150" x2="340" y2="141"/>' +
      text(170, 180, "Infector (primary case)") +
      text(470, 180, "Infectee, infected", "", null, 6400) + text(470, 180, "Infectee (secondary case)", "fx", 6500) +
      '<rect class="track" x="150" y="239" width="380" height="6" rx="3"/>' +
      '<rect class="win fx" data-at="300" x="148" y="223" width="124" height="38" rx="10"/>' +
      '<rect class="win fx" data-at="300" x="408" y="223" width="124" height="38" rx="10"/>' +
      '<circle class="probe" data-at="900" data-gone="2500" cx="162" cy="242" r="6"/>' +
      '<circle class="cand fx" data-at="2500" cx="165" cy="232" r="4"/>' +
      '<circle class="cand fx" data-at="2650" cx="210" cy="242" r="4"/>' +
      '<circle class="cand fx" data-at="2800" cx="255" cy="252" r="4"/>' +
      '<line class="ln mg" pathLength="1" data-at="3000" x1="165" y1="232" x2="280" y2="242"/>' +
      '<line class="ln mg" pathLength="1" data-at="3000" x1="210" y1="242" x2="280" y2="242"/>' +
      '<line class="ln mg" pathLength="1" data-at="3000" x1="255" y1="252" x2="280" y2="242"/>' +
      '<rect class="bar" style="--dur:1600ms" data-at="3800" x="280" y="238" width="120" height="8" rx="4"/>' +
      '<line class="ln mg" pathLength="1" data-at="5400" x1="400" y1="242" x2="425" y2="232"/>' +
      '<line class="ln mg" pathLength="1" data-at="5400" x1="400" y1="242" x2="470" y2="242"/>' +
      '<line class="ln mg" pathLength="1" data-at="5400" x1="400" y1="242" x2="515" y2="252"/>' +
      '<circle class="cand fx" data-at="6000" cx="425" cy="232" r="4"/>' +
      '<circle class="cand fx" data-at="6150" cx="470" cy="242" r="4"/>' +
      '<circle class="cand fx" data-at="6300" cx="515" cy="252" r="4"/>' +
      text(340, 212, "Serial interval, both onset times uncertain", "ttl", null, 7600) +
      text(340, 212, "Every possible pair of onset times is weighed", "ttl fx", 7800) +
      text(210, 288, "Infector onset window") + text(210, 312, "exact time unknown", "sub") +
      text(470, 288, "Infectee onset window") + text(470, 312, "exact time unknown", "sub")) },

    // a transmission tree: each case infects about two more
    rt: { total: 7000, html: svg(296, "Animation of the reproduction number: each case infects about two others",
      link(146, 140, 312, 86, 800) + link(146, 140, 312, 194, 800) +
      link(346, 86, 512, 52, 3000) + link(346, 86, 512, 114, 3000) +
      link(346, 194, 512, 168, 3000) + link(346, 194, 512, 230, 3000) +
      person(130, 140, 0.75, "inf") +
      person(330, 86, 0.75, "host", 1700) + person(330, 194, 0.75, "host", 1700) +
      person(530, 52, 0.75, "host", 3900) + person(530, 114, 0.75, "host", 3900) +
      person(530, 168, 0.75, "host", 3900) + person(530, 230, 0.75, "host", 3900) +
      text(130, 272, "Generation 1 (index case)") + text(330, 272, "Generation 2") + text(530, 272, "Generation 3") +
      text(340, 22, "Each case infects about 2 others (R<sub>t</sub> ≈ 2)", "ttl")) },

    // superspreading: most cases infect 0 or 1; one infects many
    k: { total: 7000, html: svg(300, "Animation of superspreading: most cases infect few people, one infects many",
      text(130, 24, "Typical transmission", "ttl") + text(470, 24, "Superspreading event", "ttl") +
      link(98, 78, 162, 78, 800) + link(98, 238, 162, 238, 800) + link(98, 158, 180, 158, 800) +
      person(80, 78, 0.7, "inf") + person(180, 78, 0.7, "host", 1600) +
      person(80, 158, 0.7, "inf") + person(180, 158, 0.7, "host") +
      person(80, 238, 0.7, "inf") + person(180, 238, 0.7, "host", 1600) +
      link(402, 160, 548, 62, 1200) + link(402, 160, 586, 112, 1450) + link(402, 160, 598, 168, 1700) +
      link(402, 160, 586, 224, 1950) + link(402, 160, 548, 270, 2200) + link(402, 160, 470, 268, 2450) +
      person(380, 160, 1, "inf") +
      person(560, 62, 0.65, "host", 2000) + person(600, 112, 0.65, "host", 2250) + person(612, 168, 0.65, "host", 2500) +
      person(600, 224, 0.65, "host", 2750) + person(560, 270, 0.65, "host", 3000) + person(476, 278, 0.65, "host", 3250)) }
  };

  // the write-up beside each drawing in a page's "Learn" tab; plain text, one
  // string per paragraph ([label, text] = a paragraph that starts with a bold label)
  var LEARN = {
    incubation: { title: "The incubation period", paras: [
      "The incubation period is defined as the time interval between exposure to an infectious pathogen and the onset of the first clinical signs or symptoms of disease. For incubation-period estimation using maximum likelihood estimation (MLE), the time of exposure and the time of symptom onset are used to derive the duration of incubation. When a single, precisely known exposure date or time is available for an individual, the observed incubation period is calculated as the interval between the exposure time and the symptom-onset time.",
      ["How EpiParam estimates it", "Across multiple cases with known exposure and symptom-onset times, these observed incubation periods are used to estimate the parameters of a specified probability distribution, such as the log-normal, Weibull, or gamma distribution. MLE identifies the parameter values that maximize the likelihood of observing the incubation periods recorded in the dataset. The fitted distribution can then be used to estimate epidemiologically relevant quantities, including the mean, median, selected percentiles (e.g., the 2.5th and 97.5th percentiles), and the corresponding confidence intervals of the incubation-period distribution. The model statistics (AIC, BIC, log-likelihood) show which distribution describes the data best."],
      ["Why it matters", "It sets how long contacts should be followed up or quarantined, and how far back to look for the source of an infection."]] },
    incubationBayes: { title: "The incubation period, when the time of exposure is uncertain", paras: [
      "In many outbreak investigations, however, the exact time of infection is unknown. Instead, only an exposure window can be identified. For example, a case may have attended an event on 20 and 21 February and subsequently developed symptoms, but it may be impossible to determine exactly when during this period infection occurred. Simply assigning the midpoint of the exposure window as the infection time would ignore this uncertainty and could introduce bias into the estimated incubation period. A Bayesian approach explicitly incorporates this uncertainty by treating the actual infection time as an unknown (latent) quantity within the reported exposure window. Prior assumptions about the incubation-period distribution and, where appropriate, the probability of infection at different times within the exposure window are combined with the observed exposure and symptom-onset data. Bayesian inference then produces a posterior distribution for the incubation-period parameters. The resulting posterior distribution can be summarized using measures such as the posterior median or mean, credible intervals, and relevant percentiles of the incubation-period distribution.",
      ["How EpiParam estimates it", "A Bayesian model (Stan, MCMC sampling) treats each case's true exposure time as unknown and lets it lie anywhere inside that case's window, every position being equally likely beforehand. The exposure times and the incubation distribution are estimated simultaneously, so the width of each window is considered and reflected in the result."],
      ["Reading the result", "Estimates are posterior medians with 95% credible intervals. The trace plots and the convergence check (Rhat, n_eff, divergences) show whether the sampling worked."]] },
    serial: { title: "The serial interval", paras: [
      "The serial interval is the time between the onset of symptoms in an infector (primary case) and the onset of symptoms in the person they infect (secondary case). The serial interval may occasionally be negative (the infectee falls ill first), particularly when pre-symptomatic transmission occurs and the secondary case develops symptoms before the infector.",
      ["How EpiParam estimates it", "Normal, Weibull, Gamma and Lognormal distributions are fitted by maximum likelihood to the intervals of all infector–infectee pairs. When a serial interval is zero or negative, only the Normal distribution is fitted, as the other distributions allow positive values only."],
      ["Why it matters", "The serial interval is needed to estimate the reproduction number, R<sub>t</sub>, from daily case counts; the R<sub>t</sub> page of the application uses it for this."]] },
    serialBayes: { title: "The serial interval, when onset dates are uncertain", paras: [
      "The exact symptom onset dates of the infector and the infectee may not always be known: a person may only remember that they fell ill \"over the weekend\". Then both ends of the serial interval, the infector's onset and the infectee's onset, are known only as a window.",
      ["How EpiParam estimates it", "A Bayesian model (Stan, MCMC sampling) lets each onset lie anywhere inside its window and estimates the serial interval distribution (Normal, Weibull, Gamma or Lognormal) together with them. Pairs are linked by matching each case's 'Source of infection' to the infector's ID."],
      ["Reading the result", "Estimates are posterior medians with 95% credible intervals. The trace plots and the convergence check (Rhat, n_eff, divergences) show whether the sampling worked."]] },
    rt: { title: "The time-varying reproduction number, R<sub>t</sub>", paras: [
      "R<sub>t</sub> is the average number of people that one case infects at a given time. Above 1, each case leads to more than one new case and the epidemic grows; below 1, it shrinks.",
      ["How EpiParam estimates it", "With the method of Cori et al. (2013), using the EpiEstim package, over sliding windows of the length you choose. Cases are counted by date of symptom onset, and the serial interval comes from the Serial Interval page or is entered by hand."],
      ["Reading the result", "Follow how R<sub>t</sub> moves over time, and above all when it crosses 1: that is when control measures start, or stop, working."]] },
    k: { title: "Superspreading: the dispersion parameter k", paras: [
      "Not every case spreads an infection equally. Many cases infect nobody, while a few infect many: these are superspreaders. The dispersion parameter k measures how uneven transmission is; the smaller k (below about 1), the more the spread depends on a few cases.",
      ["How EpiParam estimates it", "EpiParam counts how many people each case infected and fits a negative binomial distribution to these counts. Its mean is the reproduction number, and its dispersion is k."],
      ["Why it matters", "When k is small, finding and preventing the few superspreading events, such as crowded gatherings, controls an outbreak far more efficiently than measures spread evenly over everyone."]] }
  };

  var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // run the timeline: each [data-at] element gets .on at its time, each
  // [data-gone] gets .gone at its time; twice, then rest on the last frame
  function play(root) {
    var key = root.getAttribute("data-art"), art = ART[key];
    if (!art) return;
    (root._timers || []).forEach(clearTimeout);
    root._timers = [];
    var steps = root.querySelectorAll("[data-at],[data-gone]");
    function reset() {
      root.classList.add("epx-il-reset");
      steps.forEach(function (n) { n.classList.remove("on", "gone"); });
      void root.offsetWidth;
      root.classList.remove("epx-il-reset");
    }
    function run(rest) {
      reset();
      steps.forEach(function (n) {
        var at = n.getAttribute("data-at"), gone = n.getAttribute("data-gone");
        if (at) root._timers.push(setTimeout(function () { n.classList.add("on"); }, +at));
        if (gone) root._timers.push(setTimeout(function () { n.classList.add("gone"); }, +gone));
      });
      if (rest) root._timers.push(setTimeout(function () { run(rest - 1); }, art.total + 1200));
    }
    if (REDUCED) {
      root.classList.add("epx-il-reset");
      steps.forEach(function (n) { if (n.getAttribute("data-at")) n.classList.add("on"); if (n.getAttribute("data-gone")) n.classList.add("gone"); });
      return;
    }
    run(1);
  }

  // put the drawing for `key` into `host` (once), with an optional line under it
  function mount(host, key, caption) {
    if (!ART[key]) return null;
    var box = host.querySelector(":scope > .epx-hero");
    if (box && box.getAttribute("data-art") === key) {
      var p = box.querySelector(".epx-hero-text");
      if (p && p.textContent !== caption) p.textContent = caption || "";
      return box;
    }
    if (box) box.remove();
    box = document.createElement("div");
    box.className = "epx-hero epx-il";
    box.setAttribute("data-art", key);
    box.title = "Replay";
    box.innerHTML = ART[key].html + '<p class="epx-hero-text"></p>';
    box.querySelector(".epx-hero-text").textContent = caption || "";
    box.addEventListener("click", function () { play(box); });
    host.appendChild(box);
    play(box);
    return box;
  }

  function unmount(host) {
    var box = host.querySelector(":scope > .epx-hero");
    if (box) { (box._timers || []).forEach(clearTimeout); box.remove(); }
  }

  window.EpiParamIllustrations = { mount: mount, unmount: unmount, play: play, has: function (k) { return !!ART[k]; },
    learn: function (k) { return LEARN[k] || null; } };
})();
