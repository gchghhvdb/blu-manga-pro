// Blu Manga — Standalone Shueisha MANGA MILLION-Inspired 2-Stage Opening Animation
// Lives cleanly in intro/ — remove the 2 lines in index.html anytime to disable completely!
(function () {
  if (sessionStorage.getItem("bluMmIntro_v1") === "1") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let closed = false;
  let timers = [];
  let cycleInt = null;

  function closeMmIntro() {
    if (closed) return;
    closed = true;
    timers.forEach(clearTimeout);
    timers = [];
    if (cycleInt) { clearInterval(cycleInt); cycleInt = null; }
    const wrap = document.getElementById("mm-intro");
    if (!wrap) return;
    wrap.classList.add("is-closing");
    document.body.style.overflow = "";
    setTimeout(() => { wrap.remove(); }, 460);
  }
  window.closeMmIntro = closeMmIntro;

  function mountAndPlay() {
    sessionStorage.setItem("bluMmIntro_v1", "1");

    const wrap = document.createElement("div");
    wrap.id = "mm-intro";
    wrap.className = "mm-intro is-active";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = `
      <div id="mm-stage-1" class="mm-stage-1">
        <div class="mm-paper-dots" aria-hidden="true"></div>
        <div class="mm-bubble-top">مطالعه رایگان مانگا و مانهوا!</div>
        <div class="mm-logo-stack">
          <div class="mm-logo-en" dir="ltr">BLU<span>MANGA</span></div>
          <div class="mm-logo-fa">بلو مانگا</div>
        </div>
        <div class="mm-bar-wrap">
          <div class="mm-bar-track"><div id="mm-bar-fill" class="mm-bar-fill"></div></div>
          <div id="mm-counter" class="mm-counter" dir="ltr">000,000 PAGES</div>
        </div>
        <div class="mm-presented" dir="ltr">PRESENTED BY <strong>BLUEMANGA.IR</strong></div>
      </div>

      <div id="mm-stage-2" class="mm-stage-2">
        <div class="mm-panels-bg" aria-hidden="true">
          <div class="mm-panel-strip s1"></div>
          <div class="mm-panel-strip s2"></div>
          <div class="mm-panel-strip s3"></div>
          <div class="mm-panel-strip s4"></div>
        </div>
        <div class="mm-speedlines" aria-hidden="true"></div>

        <div class="mm-burst-center">
          <div class="mm-shout mm-shout-left">
            <svg viewBox="0 0 220 130" class="mm-shout-svg" aria-hidden="true">
              <polygon points="110,6 132,30 168,14 166,44 208,42 184,68 214,94 172,96 176,124 136,104 110,126 84,104 44,124 48,96 6,94 36,68 12,42 54,44 52,14 88,30" fill="#ffffff" stroke="#090b10" stroke-width="5" stroke-linejoin="miter"/>
            </svg>
            <span id="mm-shout-txt-l" class="mm-shout-text">مانگا!</span>
          </div>

          <div class="mm-emblem-sticker">
            <div class="mm-emblem-inner">
              <span class="mm-kanji">青</span>
              <span class="mm-emblem-title">بلو مانگا</span>
            </div>
          </div>

          <div class="mm-shout mm-shout-right">
            <svg viewBox="0 0 220 130" class="mm-shout-svg" aria-hidden="true">
              <polygon points="110,6 132,30 168,14 166,44 208,42 184,68 214,94 172,96 176,124 136,104 110,126 84,104 44,124 48,96 6,94 36,68 12,42 54,44 52,14 88,30" fill="#ffffff" stroke="#090b10" stroke-width="5" stroke-linejoin="miter"/>
            </svg>
            <span id="mm-shout-txt-r" class="mm-shout-text">مانهوا!</span>
          </div>
        </div>
      </div>

      <button type="button" class="mm-skip-btn" onclick="closeMmIntro()">
        <span>رد کردن</span>
        <i class="fa-solid fa-forward-step" aria-hidden="true"></i>
      </button>`;

    document.body.prepend(wrap);
    document.body.style.overflow = "hidden";

    const bar = document.getElementById("mm-bar-fill");
    const counter = document.getElementById("mm-counter");
    const txtL = document.getElementById("mm-shout-txt-l");
    const txtR = document.getElementById("mm-shout-txt-r");

    // Stage 1 (0ms -> 1000ms): Brisk manga progress bar + fast page odometer
    const targetPages = 100000;
    const s1Dur = 1000;
    const t0 = performance.now();
    function tickCounter(now) {
      if (closed) return;
      const p = Math.min(1, (now - t0) / s1Dur);
      const eased = 1 - Math.pow(1 - p, 3);
      if (bar) bar.style.width = (eased * 100).toFixed(1) + "%";
      if (counter) counter.textContent = Math.round(eased * targetPages).toLocaleString("en-US").padStart(7, "0") + " PAGES";
      if (p < 1) requestAnimationFrame(tickCounter);
    }
    requestAnimationFrame(tickCounter);

    // Stage 2 (1080ms -> 2650ms): B&W manga panel grid + sticker crest + cycling shout bubbles
    timers.push(setTimeout(() => {
      if (closed) return;
      wrap.classList.add("is-stage-2");
      const wordsL = ["مانگا!", "マンガ!", "ACTION!", "بلو مانگا!"];
      const wordsR = ["مانهوا!", "만화!", "FREE!", "شروع کن!"];
      let step = 0;
      cycleInt = setInterval(() => {
        if (closed) return;
        step++;
        if (txtL && txtR) {
          txtL.classList.add("is-blur");
          txtR.classList.add("is-blur");
          setTimeout(() => {
            txtL.textContent = wordsL[step % wordsL.length];
            txtR.textContent = wordsR[step % wordsR.length];
            txtL.classList.remove("is-blur");
            txtR.classList.remove("is-blur");
          }, 70);
        }
      }, 320);
    }, 1080));

    // Stage 3 (2650ms): Smooth dissolve into homepage
    timers.push(setTimeout(closeMmIntro, 2650));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAndPlay);
  } else {
    mountAndPlay();
  }
})();
