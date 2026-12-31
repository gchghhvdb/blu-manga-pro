// Blu Manga — Modular 2-Stage Opening Intro (Stage 1: 0->100% Manga Loader -> Stage 2: Opening Video -> Silky Dissolve)
// Plays ONCE per browser session + Skip button + desktop autoplay & slow-internet reliability.
(function () {
  if (sessionStorage.getItem("bluIntroDone_v37") === "1") return;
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
    sessionStorage.setItem("bluIntroDone_v37", "1");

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
        <video id="mm-vid" muted playsinline webkit-playsinline preload="auto" src="intro/opening.mp4"></video>
      </div>

      <button type="button" class="mm-skip" onclick="closeMmIntro()">رد کردن</button>`;

    document.body.prepend(wrap);
    document.body.style.overflow = "hidden";

    const fill = document.getElementById("mm-fill");
    const pctEl = document.getElementById("mm-pct");
    const statusEl = document.getElementById("mm-status");
    const vid = document.getElementById("mm-vid");

    // Desktop browsers ignore the HTML `muted` attribute on innerHTML-created <video>
    // unless JS properties are explicitly set before play().
    let vidReady = false;
    let vidFailed = false;
    if (vid) {
      vid.muted = true;
      vid.defaultMuted = true;
      vid.volume = 0;
      vid.playsInline = true;
      vid.setAttribute("muted", "");
      vid.setAttribute("playsinline", "");
      vid.setAttribute("webkit-playsinline", "");
      vid.preload = "auto";

      const markReady = () => { vidReady = true; };
      if (vid.readyState >= 2) vidReady = true;
      vid.addEventListener("loadeddata", markReady, { once: true });
      vid.addEventListener("canplay", markReady, { once: true });
      vid.addEventListener("error", () => { vidFailed = true; }, { once: true });
      try { vid.load(); } catch (e) {}
    }

    // Stage 1: Smooth 2.2s 0% -> 100% loader (while opening.mp4 preloads in background)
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

    let stage2Started = false;
    function startStage2() {
      if (closed || stage2Started) return;
      stage2Started = true;
      if (!vid || vidFailed) { closeMmIntro(); return; }

      vid.muted = true;
      vid.defaultMuted = true;
      vid.volume = 0;
      wrap.classList.add("is-stage-2");

      let started = false;
      const stallGuard = setTimeout(() => { if (!started) closeMmIntro(); }, 6500);
      timers.push(stallGuard);

      const markStarted = () => {
        if (started) return;
        started = true;
        clearTimeout(stallGuard);
      };

      vid.addEventListener("playing", markStarted, { once: true });
      vid.addEventListener("timeupdate", () => {
        if (vid.currentTime > 0.05) markStarted();
        if (vid.currentTime >= 5.15 && !closed) closeMmIntro();
      });
      vid.addEventListener("ended", closeMmIntro, { once: true });
      vid.addEventListener("error", closeMmIntro, { once: true });

      const attemptPlay = (canRetry) => {
        if (closed) return;
        vid.muted = true;
        vid.volume = 0;
        const p = vid.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            if (canRetry && !closed) {
              timers.push(setTimeout(() => attemptPlay(false), 220));
            } else {
              closeMmIntro();
            }
          });
        }
      };
      attemptPlay(true);
    }

    // Stage 2: Start video right after 100% beat (2.42s), waiting briefly if still buffering on desktop
    timers.push(setTimeout(() => {
      if (closed) return;
      if (vidFailed) { closeMmIntro(); return; }
      if (vidReady || (vid && vid.readyState >= 2)) {
        startStage2();
      } else if (vid) {
        vid.addEventListener("canplay", startStage2, { once: true });
        vid.addEventListener("loadeddata", startStage2, { once: true });
        timers.push(setTimeout(startStage2, 2800));
      } else {
        closeMmIntro();
      }
    }, 2420));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAndPlay);
  } else {
    mountAndPlay();
  }
})();
