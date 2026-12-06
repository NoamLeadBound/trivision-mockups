/* TriVision landing v3 (29.11): the LIVE track.js (repo NoamLeadBound/trivision-mockups, 26.11 send gate) with
 * the WhatsApp form replaced by a call-back form. New events: callback (+ name, phone, company, day, window, offer)
 * and video_sound. The n8n workflow must know them first (landing-v3/patch_n8n_callback.py).
 * The offer is the employee coupon code (data-offer="benefit"); "?o=demo" shows the old demo wording.
 * Configure on <html>: data-page="<root|hitech|welfare|pro|eng>", data-endpoint="<n8n webhook>".
 * The link carries ?t=<opaque token> (never a name or an email).
 * The page does NOT decide who is human (17.11, the Corz lesson: Microsoft / Oracle / AWS link scanners open
 * every link in a real browser, scroll to the bottom and click buttons). Every event carries the facts and n8n
 * decides with the visitor's IP owner (skill client-landing-pages, references/tracking-alerts.md §2b):
 *   tz/lang  browser time zone + language      wd  navigator.webdriver      inp  first REAL input
 *   (trusted pointer move / wheel / touch / key; scroll alone is not input)    jump  scripted scroll-to-bottom
 * Active seconds count only after real input.
 * Every event carries the visit's running totals (active seconds, deepest scroll %), so the last event
 * of a visit is its summary. Events:
 *   visit · scroll_30/60/90 · time_20/60/180 (active seconds) · video_play/50/90 · form_seen ·
 *   form_started · form_step (+ question and answer) · contact_view · callback (+ the phone and the answers) ·
 *   video_sound · tel_click · leave (tab hidden; at most every 30 s)
 * Tracking never breaks the page: every send is a fire-and-forget beacon inside try/catch.
 */
(function () {
  var H = document.documentElement;
  var ENDPOINT = H.getAttribute('data-endpoint') || null;
  var PAGE = H.getAttribute('data-page') || 'root';
  var qs = new URLSearchParams(location.search);
  var token = (qs.get('t') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || null;
  var o = qs.get('o');   // 29.11: the coupon is the offer; ?o=demo only for a link sent by hand
  var OFFER = 'benefit';   // 30.11 (Noam): the coupon is the only offer, ?o=demo is gone
  H.setAttribute('data-offer', OFFER);
  var sid = Math.random().toString(36).slice(2, 10);   // one page load = one visit
  var sent = {};
  var human = false;
  var active = 0;            // seconds visible with an interaction in the last 60 s
  var lastMove = 0;
  var maxScroll = 0;         // deepest point reached, % of the page
  var lastLeave = 0;
  var ctx = { tz: '', lang: navigator.language || '', wd: !!navigator.webdriver, inp: '', jump: false };
  try { ctx.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* old browser */ }
  var firstScroll = 0;

  // Send gate (26.11.2026): an n8n execution is spent only on a page load that could be a person.
  // Mail-link scanners (Microsoft Defender / Safe Links above all) fake a mouse move and even scroll, so input
  // proves nothing, but they run in the time zone America/Los_Angeles and the browser knows its own zone.
  // Measured 12-26.11 on Trivision + Corz: this gate holds back 185 of 194 scanner loads and 0 of 31 people.
  // A load outside the zone still goes through once it reaches the alert's own bar (20 active seconds, 30%
  // scroll), and then everything it held back is sent with the visit's current totals. A load without a token
  // sends only wa_click, tel_click (n8n drops the rest anyway). n8n still classifies whatever arrives:
  // the gate saves executions, it is not the verdict. data-human-tz="off" turns it off (a campaign abroad).
  var gateTz = ctx.tz;
  var ALWAYS = { wa_click: 1, tel_click: 1, callback: 1 };
  var ZONES = H.getAttribute('data-human-tz') || 'Asia/Jerusalem,Asia/Tel_Aviv';
  var open = ZONES === 'off' || ZONES.split(',').indexOf(gateTz) >= 0;
  var held = [];
  var lastLeaveState = '';
  function beacon(body) {
    try { return navigator.sendBeacon(ENDPOINT, new URLSearchParams({ d: JSON.stringify(body) })); } catch (e) { return false; }
  }
  function gate() {
    if (open || active < 20 || maxScroll < 30) return;
    open = true;
    held.splice(0).forEach(function (b) { b.active_s = active; b.scroll = maxScroll; beacon(b); });
  }

  function post(name, extra) {
    var x = {};
    for (var k in ctx) x[k] = ctx[k];
    for (var j in (extra || {})) x[j] = extra[j];
    var body = { event: name, t: token, page: PAGE, sid: sid, active_s: active, scroll: maxScroll, extra: x };
    if (!ENDPOINT) { console.info('[lp-track]', body); return true; }
    if (!token && !ALWAYS[name]) return true;
    if (!open && !ALWAYS[name]) { if (name !== 'leave') held.push(body); return true; }
    return beacon(body);
  }
  function once(name, extra) {
    if (sent[name]) return;
    sent[name] = true;
    post(name, extra);
  }

  function scrollPct() {
    var h = document.documentElement;
    return Math.min(100, Math.round((h.scrollTop + innerHeight) / h.scrollHeight * 100));
  }
  // Every load says so at once; whether it was a person is decided in n8n.
  once('visit');
  function moved(e) {
    if (e && e.isTrusted === false) return;
    if (e && e.type === 'pointermove' && !(e.movementX || e.movementY)) return;
    lastMove = Date.now();
    if (!human) { human = true; ctx.inp = e ? e.type : 'click'; maxScroll = scrollPct(); once('engaged'); }
  }
  ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'keydown'].forEach(function (ev) {
    addEventListener(ev, moved, { passive: true });
  });

  addEventListener('scroll', function () {
    var p = scrollPct();
    if (!firstScroll) firstScroll = Date.now();
    if (p > maxScroll) maxScroll = p;
    if (p >= 90 && !human && Date.now() - firstScroll < 800) ctx.jump = true;
    if (maxScroll >= 30) once('scroll_30');
    if (maxScroll >= 60) once('scroll_60');
    if (maxScroll >= 90) once('scroll_90');
    gate();
  }, { passive: true });

  setInterval(function () {
    if (!human || document.visibilityState !== 'visible' || Date.now() - lastMove > 60000) return;
    active += 1;
    if (active === 20) once('time_20');
    if (active === 60) once('time_60');
    if (active === 180) once('time_180');
    gate();
  }, 1000);

  addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'hidden' || !human || Date.now() - lastLeave < 30000) return;
    if (lastLeaveState === active + ':' + maxScroll) return;   // nothing new since the last leave
    lastLeaveState = active + ':' + maxScroll;
    lastLeave = Date.now();
    post('leave');
  });

  // The pitch video (and any other tracked video).
  document.querySelectorAll('[data-pitch] video, video[data-track]').forEach(function (v) {
    v.addEventListener('play', function () { once('video_play'); });
    v.addEventListener('timeupdate', function () {
      var p = v.currentTime / (v.duration || 1);
      if (p > 0.5) once('video_50');
      if (p > 0.9) once('video_90');
    });
    var b = document.querySelector('[data-sound]');
    if (b) b.addEventListener('click', function (e) {
      moved(e); v.muted = !v.muted; if (!v.muted) { v.currentTime = 0; v.play(); once('video_sound'); }
      b.textContent = v.muted ? b.getAttribute('data-on') : b.getAttribute('data-off');
    });
  });

  // The questionnaire (1.12, skill client-landing-pages stage 2): one question per screen, a tap moves on, the phone last.
  // Events: form_started (first answer) · form_step {step, answer, q, a, qa} with the words the visitor saw ·
  // contact_view (reached the phone step: the warmest 🟠 if they stop there) · callback {name, phone, day_label, offer, qa}.
  (function () {   // own scope: the gallery below has its own `show`, a shared one broke the questionnaire (1.12)
  var card = document.querySelector('[data-callback]');
  if (card) {
    var f = card.querySelector('form'), err = card.querySelector('.cb__err');
    var steps = [].slice.call(f.querySelectorAll('.qz__step')), at = 0, answers = {}, said = {};
    var count = card.querySelector('[data-count]'), back = card.querySelector('[data-back]'), art = card.querySelector('[data-art]');
    var QN = steps.length - 1;   // the questions; the last step is the phone
    if (!token) card.classList.add('no-token');   // no personal link: ask for the name too
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en, io) {
        if (en.some(function (x) { return x.isIntersecting; })) { once('form_seen'); if (sent.form_seen) io.disconnect(); }
      }, { threshold: 0.4 }).observe(card);
    }
    var qa = function () {
      return steps.filter(function (st) { return said[st.getAttribute('data-step')]; })
        .map(function (st) { var w = said[st.getAttribute('data-step')]; return w[0] + ' ' + w[1]; }).join(' · ');
    };
    var show = function (i) {
      at = Math.max(0, Math.min(steps.length - 1, i));
      steps.forEach(function (st, j) { st.hidden = j !== at; });
      card.style.setProperty('--p', (at / QN).toFixed(3));
      if (art) art.setAttribute('data-at', String(Math.min(at, QN)));
      if (count) count.textContent = at < QN ? 'שאלה ' + (at + 1) + ' מתוך ' + QN : 'שלב אחרון';
      if (back) back.hidden = at === 0;
      err.textContent = '';
      if (steps[at].getAttribute('data-step') === 'contact') {
        once('contact_view', { qa: qa() });
        var ph = f.elements.phone; if (ph && !matchMedia('(max-width: 860px)').matches) { try { ph.focus({ preventScroll: true }); } catch (e2) { /* old browser */ } }
      }
    };
    f.querySelectorAll('[data-opt]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        moved(e);
        var st = b.closest('.qz__step'), key = st.getAttribute('data-step');
        st.querySelectorAll('[data-opt]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        answers[key] = b.getAttribute('data-opt'); said[key] = [st.getAttribute('data-q'), b.textContent.trim()];
        once('form_started');
        post('form_step', { step: key, answer: answers[key], q: said[key][0], a: said[key][1], qa: qa() });
        setTimeout(function () { show(steps.indexOf(st) + 1); }, 240);
      });
    });
    if (back) back.addEventListener('click', function () { show(at - 1); });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); moved(e);
      if (steps[at].getAttribute('data-step') !== 'contact') return;
      var phone = (f.elements.phone.value || '').trim(), digits = phone.replace(/\D/g, '');
      var okPhone = /^(0\d{8,9}|972\d{8,9})$/.test(digits);
      f.elements.phone.setAttribute('aria-invalid', okPhone ? 'false' : 'true');
      if (!okPhone) { err.textContent = 'צריך מספר טלפון כדי שנוכל לחזור עם הקוד.'; f.elements.phone.focus(); return; }
      var name = (f.elements.name.value || '').trim().slice(0, 80);
      if (!token && !name) { err.textContent = 'ומה השם? כדי שאביעד ידע למי הוא חוזר.'; f.elements.name.focus(); return; }
      err.textContent = '';
      var when = said.when ? said.when[1] : 'כמה שיותר מהר';
      var data = { name: name, phone: phone.slice(0, 20), company: '', day: answers.when || 'asap', day_label: when, window: '', offer: OFFER, qa: qa() };
      var btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      if (sent.callback || post('callback', data)) {
        sent.callback = true;
        card.querySelector('[data-when]').textContent = answers.when === 'asap' || !answers.when ? 'בהקדם' : when;
        card.style.setProperty('--p', '1'); if (art) art.setAttribute('data-at', String(QN + 1));
        card.classList.add('is-done');
      } else {
        btn.disabled = false;
        err.textContent = 'משהו לא עבד בשליחה. אפשר להתקשר ישר: 052-204-7906';
      }
    });
    show(0);
  }
  })();

  // The model gallery in the video's place (29.11): auto-advance with a progress line on the active thumbnail,
  // thumbnails jump, hover pauses, swipe / arrow keys move. No events are sent for it (n8n does not know them).
  var stage = document.querySelector('[data-stage]');
  if (stage) {
    var slides = stage.querySelectorAll('[data-slide]'), thumbs = stage.querySelectorAll('[data-thumb]');
    var cur = 0, DUR = 3600, timer = null, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    stage.style.setProperty('--dur', DUR + 'ms');
    var show = function (n) {
      n = (n + slides.length) % slides.length;
      slides[cur].classList.remove('is-on'); thumbs[cur].classList.remove('is-on');
      cur = n; void thumbs[cur].offsetWidth;            // restart the progress line
      slides[cur].classList.add('is-on'); thumbs[cur].classList.add('is-on');
    };
    var play = function () { clearInterval(timer); if (!still) timer = setInterval(function () { show(cur + 1); }, DUR); };
    thumbs.forEach(function (b, k) { b.addEventListener('click', function (e) { moved(e); show(k); play(); }); });
    stage.addEventListener('mouseenter', function () { clearInterval(timer); stage.classList.add('is-paused'); });
    stage.addEventListener('mouseleave', function () { stage.classList.remove('is-paused'); show(cur); play(); });
    var view = stage.querySelector('.stage__view'), x0 = null;
    view.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
    view.addEventListener('pointerup', function (e) {
      if (x0 === null) return; var dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { show(cur + (dx < 0 ? 1 : -1)); play(); }   // swipe left = the next image (RTL too)
      else { show(cur + 1); play(); }                                   // a tap moves on as well
    });
    stage.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { show(cur + 1); play(); } else if (e.key === 'ArrowRight') { show(cur - 1); play(); }
    });
    play();
  }

  document.querySelectorAll('a[href^="tel:"]').forEach(function (a) {
    a.addEventListener('click', function (e) { moved(e); once('tel_click'); });
  });
  // 6.12: WhatsApp to Aviad. n8n sends the 🟢 alert at once for a wa_click (the v2 WhatsApp path).
  document.querySelectorAll('a[href^="https://wa.me/"]').forEach(function (a) {
    a.addEventListener('click', function (e) { moved(e); once('wa_click'); });
  });
})();
