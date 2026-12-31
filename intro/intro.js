// Blu Manga — Modular 2-Stage Opening Intro (Stage 1: 0->100% Manga Loader -> Stage 2: Opening Video -> Silky Dissolve)
// Plays ONCE per browser session + Skip button + slow-internet failsafe.
(function () {
  if (sessionStorage.getItem("bluIntroDone_v36") === "1") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let closed = false;
  let timers = [];

  function closeMmIntro() {
    if (closed) return;
    closed = true;
    timers.forEach(clearTimeout);
    timers = [];
    const wrap = document.getElementById("mm-intro");
    const vid = document.getElementById("mm-vid");
    if (!wrap) return;
    wrap.classList.add("is-closing");
    document.body.style.overflow = "";
    setTimeout(() => {
      if (vid) { try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch (e) {} }
      wrap.remove();
    }, 800);
  }
  window.closeMmIntro = closeMmIntro;

  function mountAndPlay() {
    sessionStorage.setItem("bluIntroDone_v36", "1");

    const wrap = document.createElement("div");
    wrap.id = "mm-intro";
    wrap.className = "mm-intro";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = `
      <div class="mm-stage-1">
        <div class="mm-paper-tone" aria-hidden="true"></div>
        <div class="mm-page-frame" aria-hidden="true"></div>
        <div class="mm-top-bar">
          <div class="mm-top-logo">BLU<span>MANGA</span></div>
          <div class="mm-top-tag">BLUEMANGA.IR</div>
        </div>

        <div class="mm-speech-top">مطالعه مانگا و مانهوا!</div>
        <div class="mm-wordmark">
          <div class="mm-wordmark-en">BLU<span>MANGA</span></div>
          <div class="mm-wordmark-fa">بلو مانگا</div>
        </div>
        <div class="mm-loader">
          <div class="mm-bar"><div id="mm-fill" class="mm-bar-fill"></div></div>
          <div class="mm-loader-meta">
            <span id="mm-status">در حال آماده‌سازی کتابخانه...</span>
            <span id="mm-pct" class="mm-pct">0%</span>
          </div>
        </div>
        <div class="mm-presented">PRESENTED BY <strong>BLUEMANGA.IR</strong></div>
      </div>

      <div class="mm-stage-2">
        <video id="mm-vid" muted playsinline preload="auto" src="intro/opening.mp4"></video>
      </div>

      <button type="button" class="mm-skip" onclick="closeMmIntro()">رد کردن</button>`;

    document.body.prepend(wrap);
    document.body.style.overflow = "hidden";

    const fill = document.getElementById("mm-fill");
    const pctEl = document.getElementById("mm-pct");
    const statusEl = document.getElementById("mm-status");
    const vid = document.getElementById("mm-vid");

    // Stage 1: Smooth 2.2s 0% -> 100% loader (while opening.mp4 preloads in background!)
    const s1Dur = 2200;
    const t0 = performance.now();
    function tick(now) {
      if (closed) return;
      const p = Math.min(1, (now - t0) / s1Dur);
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const val = Math.round(eased * 100);
      if (fill) fill.style.width = val + "%";
      if (pctEl) pctEl.textContent = val + "%";
      if (statusEl) {
        if (val >= 98) statusEl.textContent = "آماده برای شروع!";
        else if (val >= 55) statusEl.textContent = "بارگذاری چپترها و پنل‌ها...";
      }
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    // Stage 2: Start video right after 100% beat (2.42s)
    timers.push(setTimeout(() => {
      if (closed) return;
      wrap.classList.add("is-stage-2");

      let started = false;
      const stallGuard = setTimeout(() => { if (!started) closeMmIntro(); }, 2200);
      timers.push(stallGuard);

      vid.addEventListener("playing", () => {
        started = true;
        clearTimeout(stallGuard);
      }, { once: true });

      vid.addEventListener("timeupdate", () => {
        if (vid.currentTime >= 5.15 && !closed) closeMmIntro();
      });
      vid.addEventListener("ended", closeMmIntro, { once: true });
      vid.addEventListener("error", closeMmIntro, { once: true });

      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(closeMmIntro);
      }
    }, 2420));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAndPlay);
  } else {
    mountAndPlay();
  }
})();
