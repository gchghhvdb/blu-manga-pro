
function buildHeroBackdropWall() {
  const host = document.getElementById("lib-backdrop-in");
  if (!host || host.dataset.built === "1") return;
  host.dataset.built = "1";
  const cols = window.innerWidth < 640 ? 4 : 6;
  let html = "";
  for (let c = 0; c < cols; c++) {
    const src = c % 2 === 0 ? "assets/thumbs/wall-a.webp" : "assets/thumbs/wall-b.webp";
    const offset = -(c * 140);
    html += `<div class="lb-strip ${c % 2 ? "is-even" : ""}" style="background-image:url('${src}');background-position:center ${offset}px"></div>`;
  }
  host.innerHTML = html;
}

// Blu Manga — Homepage Controller (Zero-Lag OLED Cinema + Full Studio Sections)
const QUOTES_DATA = [
  { img: "assets/panels/panel_1_1.jpg", char: "گاتس (برسرک)", quote: "«در دل این تاریکی، شمشیرم تنها حقیقت من است.»" },
  { img: "assets/panels/panel_1_2.jpg", char: "توگاوا (REAL)", quote: "«از اعماق وجودم از این وضعیت متنفرم، اما تسلیم نمی‌شوم.»" },
  { img: "assets/panels/panel_1_3.jpg", char: "توجی فوشیگورو (JJK)", quote: "«مردی بدون ذره‌ای انرژی نفرین‌شده، غرورتان را شکست.»" },
  { img: "assets/panels/panel_1_4.jpg", char: "لیوای (حمله به تایتان)", quote: "«راهی را انتخاب کن که کمترین پشیمانی را برایت بگذارد.»" },
  { img: "assets/panels/panel_1_5.jpg", char: "موساشی (واگاباند)", quote: "«قوی بودن یعنی شناختن ضعف‌های خودت بدون ترس.»" },
  { img: "assets/panels/panel_1_6.jpg", char: "سایتاما (وان پانچ من)", quote: "«من فقط نفری هستم که برای سرگرمی قهرمان شده است.»" }
];

const WEEK_DAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

let featuredList = [];
let heroIdx = 0;
let heroTimer = null;
let heroTransitionToken = 0;
let activeGenre = "all";
let bookmarkOnly = false;
let archiveView = "grid";
let activeDay = (new Date().getDay() + 1) % 7;
let REAL_LATEST_CHAPTER = {};
let REAL_UPDATED_TS = {};
let archiveLimit = 12;
const ARCHIVE_STEP = 12;

/* ---------- 1. Cinema Hero (Silky Crossfade + Glide, Swipeable, Hover-Gated 3D Tilt) ---------- */
function decodeHeroCover(src, timeoutMs = 360) {
  return new Promise(resolve => {
    const img = new Image();
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const t = setTimeout(finish, timeoutMs);
    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().catch(() => {}).finally(() => { clearTimeout(t); finish(); });
      } else {
        clearTimeout(t);
        finish();
      }
    };
    img.onerror = () => { clearTimeout(t); finish(); };
    img.src = src;
  });
}

const _heroColorCache = {};

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [h * 360, s * 100, l * 100];
}

function hslToCss(h, s, l, a = 1) {
  const hue = ((h % 360) + 360) % 360;
  return a < 1 ? `hsla(${hue.toFixed(0)}, ${s.toFixed(0)}%, ${l.toFixed(0)}%, ${a})` : `hsl(${hue.toFixed(0)}, ${s.toFixed(0)}%, ${l.toFixed(0)}%)`;
}

function triggerHeroBtnShimmer() {
  const btn = document.getElementById("hero-btn-read");
  if (!btn) return;
  btn.classList.remove("is-shimmer");
  void btn.offsetWidth;
  btn.classList.add("is-shimmer");
}

function extractFaithfulPaletteFromImg(img) {
  const c = document.createElement("canvas");
  c.width = 36; c.height = 36;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 36, 36);
  const data = ctx.getImageData(0, 0, 36, 36).data;

  const BUCKETS = 18;
  const weights = new Float64Array(BUCKETS);
  const hueSin = new Float64Array(BUCKETS);
  const hueCos = new Float64Array(BUCKETS);
  const satSum = new Float64Array(BUCKETS);
  const lumSum = new Float64Array(BUCKETS);

  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (l < 12 || l > 88 || s < 16) continue;
    const b = Math.floor((((h % 360) + 360) % 360) / (360 / BUCKETS)) % BUCKETS;
    // De-emphasize pale skin tones & harsh pure yellow unless truly dominant
    const skinPenalty = (h >= 18 && h <= 46 && s < 58 && l > 52) ? 0.3 : 1.0;
    const yellowPenalty = (h >= 46 && h <= 72 && l > 52) ? 0.55 : 1.0;
    const w = (s * 0.9 + 12) * (1 - Math.abs(l - 50) / 100) * skinPenalty * yellowPenalty;
    const rad = (h * Math.PI) / 180;
    weights[b] += w;
    hueSin[b] += Math.sin(rad) * w;
    hueCos[b] += Math.cos(rad) * w;
    satSum[b] += s * w;
    lumSum[b] += l * w;
  }

  let winB = -1, maxW = 0;
  for (let b = 0; b < BUCKETS; b++) {
    if (weights[b] > maxW) { maxW = weights[b]; winB = b; }
  }

  let bestH = 217, bestS = 72, bestL = 46;
  if (winB >= 0 && maxW > 0) {
    bestH = (Math.atan2(hueSin[winB], hueCos[winB]) * 180) / Math.PI;
    if (bestH < 0) bestH += 360;
    bestS = satSum[winB] / maxW;
    bestL = lumSum[winB] / maxW;
  }

  // Keep faithful to the real cover pigment (natural saturation, NO artificial hue jump into green!)
  // If yellow-gold wins, warm it slightly toward rich amber-gold instead of lime-green
  const h1 = (bestH >= 48 && bestH <= 68) ? Math.min(46, bestH - 6) : bestH;
  const h2 = (h1 >= 30 && h1 <= 65) ? h1 - 12 : h1 - 8;
  const s1 = Math.min(82, Math.max(54, bestS * 0.95));
  const l1 = Math.min(49, Math.max(38, bestL * 0.92));
  const l2 = Math.max(26, l1 - 13);

  return {
    c1: hslToCss(h1, s1, l1),
    c2: hslToCss(h2, Math.min(88, s1 + 6), l2),
    glow: hslToCss(h1, s1, l1, 0.52)
  };
}

function preloadHeroPalette(coverFile) {
  const key = String(coverFile || "");
  if (!key || _heroColorCache[key]) return Promise.resolve(_heroColorCache[key] || null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        _heroColorCache[key] = extractFaithfulPaletteFromImg(img);
        resolve(_heroColorCache[key]);
      } catch (e) { resolve(null); }
    };
    img.onerror = () => resolve(null);
    // Use tiny 8KB thumbnail for instant extraction!
    img.src = thumbUrl(coverFile);
  });
}

function applyHeroAccentFromCover(coverFile) {
  const stage = document.getElementById("hero-stage");
  const key = String(coverFile || "");
  if (!stage || !key) return;

  const paint = (p) => {
    if (!p) return;
    stage.style.setProperty("--hero-c1", p.c1);
    stage.style.setProperty("--hero-c2", p.c2);
    stage.style.setProperty("--hero-glow", p.glow);
    triggerHeroBtnShimmer();
  };

  if (_heroColorCache[key]) {
    paint(_heroColorCache[key]);
    return;
  }
  preloadHeroPalette(coverFile).then(p => { if (p) paint(p); });
}

function syncStaticHeroButtons(m) {
  if (!m) return;
  const readBtn = document.getElementById("hero-btn-read");
  const infoBtn = document.getElementById("hero-btn-info");
  const bmBtn = document.getElementById("hero-btn-bm");
  if (readBtn) readBtn.href = mangaUrl(m, { tab: "chapters" });
  if (infoBtn) infoBtn.href = mangaUrl(m);
  if (bmBtn) {
    const isSaved = bookmarkedIds.includes(m.id);
    bmBtn.setAttribute("aria-label", isSaved ? "حذف از لیست من" : "افزودن به لیست من");
    bmBtn.innerHTML = `<i class="${isSaved ? "fa-solid" : "fa-regular"} fa-bookmark" style="color:${isSaved ? "#60a5fa" : "inherit"}" aria-hidden="true"></i>`;
  }
}

function toggleCurrentHeroBookmark() {
  if (!featuredList.length) return;
  const m = featuredList[heroIdx % featuredList.length];
  if (!m) return;
  toggleBookmark(m.id);
  syncStaticHeroButtons(m);
}

function buildHeroMarkup(m) {
  return `
    <div class="hero-info">
      <div class="hero-meta-row">
        <span class="pill pill-accent">پیشنهاد ویژه</span>
        <span class="pill pill-gold">★ ${m.rating}</span>
        <span class="pill">${m.year}</span>
        ${workTypePillHtml(m)}
        <span class="pill pill-brand">${m.mainGenre}</span>
      </div>
      <div>
        <h1 class="hero-title">${m.titleFa}</h1>
        <p class="hero-en" dir="ltr">${m.titleEn} · ${m.jpTitle || ""}</p>
      </div>
      <p class="hero-synopsis">${m.synopsis || ""}</p>
    </div>
    <div class="hero-poster-col">
      <div class="hero-aura" aria-hidden="true"></div>
      <div id="hero-poster-card" class="hero-poster" onclick="location.href='${mangaUrl(m)}'">
        <img src="${cv(m.cover)}" alt="${m.titleFa}" decoding="async" />
        <div class="foil" aria-hidden="true"></div>
        <div class="glare" aria-hidden="true"></div>
      </div>
    </div>`;
}

function bindHeroPosterTilt() {
  const poster = document.getElementById("hero-poster-card");
  if (poster && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    poster.addEventListener("pointermove", e => {
      const r = poster.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      poster.style.transform = `perspective(900px) rotateY(${(x * 14).toFixed(1)}deg) rotateX(${(-y * 12).toFixed(1)}deg)`;
    });
    poster.addEventListener("pointerleave", () => { poster.style.transform = ""; });
  }
}

function renderHeroDots() {
  const dots = document.getElementById("hero-dots");
  if (!dots) return;
  dots.innerHTML = featuredList.map((item, i) => `
    <button type="button" onclick="setHeroSlide(${i})" class="hero-dot ${i === heroIdx ? "is-active" : ""}" role="tab" aria-selected="${i === heroIdx}" aria-label="اسلاید ${i + 1}: ${item.titleFa}"></button>
  `).join("");
}

function renderHero(opts = {}) {
  if (!featuredList.length) return;
  const { animate = false, dir = 1 } = opts;
  const m = featuredList[heroIdx % featuredList.length];
  const content = document.getElementById("hero-content");
  const bg = document.getElementById("hero-backdrop");
  const jp = document.getElementById("hero-jp-mark");
  if (!content) return;

  const token = ++heroTransitionToken;

  const applySlide = () => {
    if (bg) bg.style.backgroundImage = `url('${thumbUrl(m.cover)}')`;
    if (jp) jp.textContent = m.jpTitle || "";
    content.innerHTML = buildHeroMarkup(m);
    syncStaticHeroButtons(m);
    applyHeroAccentFromCover(m.cover);
    bindHeroPosterTilt();
    renderHeroDots();
    restartHeroTimer();
  };

  if (!animate || !content.children.length) {
    content.classList.remove("is-exiting", "is-entering");
    applySlide();
    return;
  }

  // Directional RTL glide: forward slides exit right (+22px) and enter from left (-22px)
  const exitX = dir >= 0 ? "22px" : "-22px";
  const enterX = dir >= 0 ? "-22px" : "22px";
  content.style.setProperty("--hero-exit-x", exitX);
  content.style.setProperty("--hero-enter-x", enterX);

  // Start morphing button color immediately in sync with slide transition!
  applyHeroAccentFromCover(m.cover);
  content.classList.remove("is-entering");
  content.classList.add("is-exiting");
  if (jp) jp.style.opacity = "0";

  const waitExit = new Promise(r => setTimeout(r, 240));
  const waitDecode = decodeHeroCover(cv(m.cover), 360);

  Promise.all([waitExit, waitDecode]).then(() => {
    if (token !== heroTransitionToken) return;
    content.classList.remove("is-exiting");
    content.classList.add("is-entering");
    applySlide();
    void content.offsetWidth;
    requestAnimationFrame(() => {
      if (token !== heroTransitionToken) return;
      content.classList.remove("is-entering");
      if (jp) jp.style.opacity = "";
    });
  });
}

function restartHeroTimer() {
  clearInterval(heroTimer);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;
  heroTimer = setInterval(() => { if (!document.hidden) changeHeroSlide(1); }, 7000);
}

function changeHeroSlide(dir) {
  if (!featuredList.length) return;
  heroIdx = (heroIdx + dir + featuredList.length) % featuredList.length;
  renderHero({ animate: true, dir });
}

function setHeroSlide(i) {
  if (!featuredList.length || i === heroIdx) return;
  const dir = i > heroIdx ? 1 : -1;
  heroIdx = i;
  renderHero({ animate: true, dir });
}

/* ---------- 2. Continue Reading Shelf ---------- */
function renderContinueReading() {
  const sec = document.getElementById("continue-sec");
  const rail = document.getElementById("continue-rail");
  if (!sec || !rail) return;
  if (typeof isBluUserLoggedIn === "function" && !isBluUserLoggedIn()) { sec.hidden = true; return; }
  const hist = getReadingHistory();
  if (!hist.length) { sec.hidden = true; return; }
  sec.hidden = false;
  rail.innerHTML = hist.map(item => {
    const m = mangaDatabase.find(x => x.id === item.mangaId);
    if (!m) return "";
    return `
      <article class="continue-card" onclick="location.href='${mangaUrl(m, { tab: 'chapters', resume: item.chapterNum, page: item.pageIdx || 0 })}'">
        <img src="${cv(m.cover)}" alt="${m.titleFa}" class="continue-thumb" loading="lazy" />
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <strong style="font-size:.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.titleFa}</strong>
            <button type="button" onclick="removeHistoryItem(${m.id}, event)" aria-label="حذف" style="color:var(--text-secondary);padding:4px;"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div style="font-size:.74rem;color:#60a5fa;margin-top:2px;">چپتر ${item.chapterNum} · ${item.pct}%</div>
          <div class="progress-track"><div class="progress-fill" style="width:${item.pct}%"></div></div>
        </div>
      </article>`;
  }).join("");
}

/* ---------- 3. Top Rated Rail ---------- */
function renderRankedRail() {
  const rail = document.getElementById("ranked-rail");
  if (!rail) return;
  const top = [...mangaDatabase].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 8);
  rail.innerHTML = top.map((m, i) => `
    <article class="rank-card" onclick="location.href='${mangaUrl(m)}'">
      <div class="poster-frame">
        <img src="${cv(m.cover)}" alt="${m.titleFa}" loading="lazy" decoding="async" />
        <div class="poster-fade"></div>
        ${workType(m) !== "manga" ? `<span class="card-type-badge is-${workType(m)}">${workTypeLabel(m)}</span>` : ""}
        <span class="card-badge-top">★ ${m.rating}</span>
        <span class="rank-num ${i === 0 ? "is-gold" : i === 1 ? "is-silver" : i === 2 ? "is-bronze" : ""}">${String(i + 1).padStart(2, "0")}</span>
      </div>
      <h3 class="card-title">${m.titleFa}</h3>
      <p class="card-meta">${m.mainGenre} · ${m.year}</p>
    </article>`).join("");
}

/* ---------- 4. Latest Updates Feed (100% Real from data/chapters.json) ---------- */
function formatRelativeFa(ts) {
  if (!ts) return "به‌تازگی";
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
  if (diffSec < 60) return "لحظاتی پیش";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} دقیقه پیش`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ساعت پیش`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "دیروز";
  if (days < 30) return `${days} روز پیش`;
  const months = Math.floor(days / 30);
  return `${months} ماه پیش`;
}

async function renderLatestUpdates() {
  const box = document.getElementById("latest-grid");
  if (!box) return;

  let chData = {};
  try {
    const res = await fetch("data/chapters.json?t=" + Date.now(), { cache: "no-store" });
    if (res.ok) chData = (await res.json()) || {};
  } catch (e) {}

  const entries = [];
  Object.entries(chData).forEach(([idStr, cfg]) => {
    const m = mangaDatabase.find(x => String(x.id) === String(idStr));
    if (!m || !cfg || !cfg.chapters) return;
    const chKeys = Object.keys(cfg.chapters).filter(k => {
      const v = cfg.chapters[k];
      return Array.isArray(v) ? v.length > 0 : Number(v) > 0;
    });
    if (!chKeys.length) return;

    // Detect if this work has real uploaded chapters (under chapters/...) vs old sample panels
    const hasRealUpload = chKeys.some(k => {
      const v = cfg.chapters[k];
      return !Array.isArray(v) || v.some(p => (String(p).startsWith("chapters/") || String(p).includes("/chapters/") || String(p).startsWith("https://")));
    });

    // Pick the newest chapter (by timestamp if available, else highest chapter number)
    const dates = cfg.dates || {};
    let latestKey = chKeys[0];
    let latestTs = Number(dates[latestKey] || 0);
    chKeys.forEach(k => {
      const ts = Number(dates[k] || 0);
      if (ts > latestTs || (ts === latestTs && Number(k) > Number(latestKey))) {
        latestKey = k;
        latestTs = ts;
      }
    });
    if (hasRealUpload) {
      const realKeys = chKeys.filter(k => {
        const v = cfg.chapters[k];
        return !Array.isArray(v) || v.some(p => (String(p).startsWith("chapters/") || String(p).includes("/chapters/") || String(p).startsWith("https://")));
      });
      if (realKeys.length) {
        const maxReal = realKeys.reduce((a, b) => (Number(b) > Number(a) ? b : a), realKeys[0]);
        REAL_LATEST_CHAPTER[String(m.id)] = maxReal;
        REAL_UPDATED_TS[String(m.id)] = Math.max(latestTs, Number(cfg.updatedAt || 0), 1);
      }
    }
    const sortTs = Math.max(latestTs, Number(cfg.updatedAt || 0));
    entries.push({
      manga: m,
      latestCh: latestKey,
      totalCh: chKeys.length,
      ts: sortTs,
      hasRealUpload
    });
  });

  // Sort: real uploads with newest timestamps first, then real uploads without timestamp, then samples
  entries.sort((a, b) => {
    if (a.hasRealUpload !== b.hasRealUpload) return a.hasRealUpload ? -1 : 1;
    if (a.ts !== b.ts) return b.ts - a.ts;
    return Number(b.latestCh) - Number(a.latestCh);
  });

  // If real uploads exist, show real uploads first (up to 8); otherwise show whatever is in chapters.json
  const realOnly = entries.filter(e => e.hasRealUpload);
  const shown = (realOnly.length ? realOnly : entries).slice(0, 8);

  renderArchive();

  if (!shown.length) {
    box.innerHTML = `<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--text-secondary);font-size:.86rem;">هنوز چپتری آپلود نشده است.</div>`;
    return;
  }

  box.innerHTML = shown.map(({ manga: m, latestCh, totalCh, ts }) => `
    <article class="update-card" onclick="location.href='${mangaUrl(m, { tab: 'chapters' })}'">
      <img src="${cv(m.cover)}" alt="${m.titleFa}" class="update-cover" loading="lazy" />
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <h3 style="font-size:.9rem;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.titleFa}</h3>
          <span style="font-size:.7rem;color:var(--text-secondary);flex:none;">${formatRelativeFa(ts)}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
          <span class="pill pill-accent" style="font-size:.68rem;padding:2px 8px;">چپتر ${latestCh}</span>
          ${workTypePillHtml(m)}
        </div>
        <p style="font-size:.74rem;color:var(--text-secondary);margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.author}</p>
      </div>
    </article>`).join("");
}

/* ---------- 5. Weekly Release Schedule ---------- */
function renderSchedule() {
  const tabs = document.getElementById("schedule-tabs");
  const grid = document.getElementById("schedule-grid");
  if (!tabs || !grid) return;
  tabs.innerHTML = WEEK_DAYS.map((d, i) => `
    <button type="button" role="tab" aria-selected="${i === activeDay}" onclick="activeDay=${i};renderSchedule()" class="day-pill ${i === activeDay ? "is-active" : ""}">${d}</button>
  `).join("");
  const picks = mangaDatabase.filter((_, idx) => idx % 7 === activeDay || (idx + 3) % 7 === activeDay).slice(0, 4);
  grid.innerHTML = picks.map(m => `
    <article class="update-card" style="padding:10px;" onclick="location.href='${mangaUrl(m, { tab: 'chapters' })}'">
      <img src="${cv(m.cover)}" alt="${m.titleFa}" style="width:46px;height:66px;border-radius:8px;object-fit:cover;flex:none;" loading="lazy" />
      <div style="min-width:0;">
        <div style="font-size:.82rem;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.titleFa}</div>
        <div style="font-size:.7rem;color:#60a5fa;margin-top:2px;">${m.mainGenre}</div>
        <div style="font-size:.7rem;color:#fcd34d;font-weight:700;margin-top:2px;">★ ${m.rating}</div>
      </div>
    </article>`).join("");
}

/* ---------- 6. Editorial Collections ---------- */
function renderCollections() {
  const grid = document.getElementById("collections-grid");
  if (!grid) return;
  const cols = [
    { title: "شاهکارهای سینن و فلسفی", sub: "داستان‌های عمیق، بالغ و ماندگار", genre: "سینن" },
    { title: "نبردهای حماسی شونن", sub: "هیجان خالص، رقابت و ماجراجویی", genre: "شونن" },
    { title: "تاریک و روانشناختی", sub: "تعلیق، رازآلودگی و نبردهای ذهنی", genre: "تاریک و روانشناختی" }
  ];
  grid.innerHTML = cols.map(c => {
    const picks = mangaDatabase.filter(m => m.mainGenre === c.genre || (m.genres || []).includes(c.genre)).slice(0, 4);
    return `
      <article class="collection-card" onclick="jumpToGenre('${c.genre}')">
        <div class="stack-covers">${picks.map(m => `<img src="${cv(m.cover)}" alt="" loading="lazy" />`).join("")}</div>
        <h3 style="font-size:1rem;font-weight:900;">${c.title}</h3>
        <p style="font-size:.78rem;color:var(--text-secondary);margin-top:4px;">${c.sub}</p>
        <div style="margin-top:12px;font-size:.76rem;font-weight:700;color:#60a5fa;">مشاهده ${picks.length} اثر ←</div>
      </article>`;
  }).join("");
}

/* ---------- 7. Full Filterable Archive ---------- */
const GENRES = ["all", "سینن", "شونن", "تاریک و روانشناختی", "اکشن و رزمی", "ورزشی و درام"];

function renderGenreChips() {
  const box = document.getElementById("genre-chips");
  if (!box) return;
  box.innerHTML = GENRES.map(g => `
    <button type="button" role="tab" aria-selected="${!bookmarkOnly && activeGenre === g}" onclick="bookmarkOnly=false;archiveLimit=ARCHIVE_STEP;activeGenre='${g}';renderGenreChips();renderArchive()" class="filter-chip ${!bookmarkOnly && activeGenre === g ? "is-active" : ""}">${g === "all" ? "همه ژانرها" : g}</button>
  `).join("");
}

function toggleArchiveView() {
  archiveView = archiveView === "grid" ? "list" : "grid";
  const grid = document.getElementById("archive-grid");
  const btn = document.getElementById("view-toggle-btn");
  if (grid) grid.classList.toggle("is-list", archiveView === "list");
  if (btn) btn.innerHTML = archiveView === "list" ? '<i class="fa-solid fa-table-cells-large" aria-hidden="true"></i>' : '<i class="fa-solid fa-list" aria-hidden="true"></i>';
  renderArchive();
}

function renderArchive() {
  const grid = document.getElementById("archive-grid");
  const sub = document.getElementById("archive-count-sub");
  if (!grid) return;

  const typeVal = document.getElementById("type-select")?.value || "all";
  const statusVal = document.getElementById("status-select")?.value || "all";
  const sortVal = document.getElementById("sort-select")?.value || "rating";

  let list = mangaDatabase.filter(m => {
    if (typeVal !== "all" && workType(m) !== typeVal) return false;
    if (bookmarkOnly && !bookmarkedIds.includes(m.id)) return false;
    if (!bookmarkOnly && activeGenre !== "all" && m.mainGenre !== activeGenre && !(m.genres || []).includes(activeGenre)) return false;
    if (statusVal === "ongoing" && !(m.status || "").includes("در حال")) return false;
    if (statusVal === "completed" && !((m.status || "").includes("پایان") || (m.status || "").includes("تکمیل"))) return false;
    return true;
  });

  if (sortVal === "updated") {
    list.sort((a, b) => {
      const ta = REAL_UPDATED_TS[String(a.id)] || 0;
      const tb = REAL_UPDATED_TS[String(b.id)] || 0;
      if (ta !== tb) return tb - ta;
      const ca = Number(REAL_LATEST_CHAPTER[String(a.id)] || 0);
      const cb = Number(REAL_LATEST_CHAPTER[String(b.id)] || 0);
      if (ca !== cb) return cb - ca;
      return (b.rating || 0) - (a.rating || 0);
    });
  }
  else if (sortVal === "rating") list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else if (sortVal === "newest") list.sort((a, b) => (b.year || 0) - (a.year || 0));
  else if (sortVal === "chapters") list.sort((a, b) => (b.chaptersCount || 0) - (a.chaptersCount || 0));

  if (sub) sub.textContent = bookmarkOnly ? `لیست مطالعه شما (${list.length} مانگا)` : `نمایش ${list.length} مانگا`;

  const moreWrap = document.getElementById("archive-more-wrap");
  if (!list.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;padding:40px 16px;text-align:center;color:var(--text-secondary);">اثری با این فیلتر پیدا نشد.</div>`;
    if (moreWrap) moreWrap.innerHTML = "";
    return;
  }
  const totalFiltered = list.length;
  const visibleList = list.slice(0, archiveLimit);
  if (moreWrap) {
    const rem = totalFiltered - visibleList.length;
    moreWrap.innerHTML = rem > 0
      ? `<button type="button" onclick="archiveLimit+=ARCHIVE_STEP;renderArchive()" class="btn-secondary" style="min-width:210px;justify-content:center;"><span>نمایش بیشتر (${rem} اثر باقی‌مانده)</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>`
      : "";
  }
  list = visibleList;

  if (archiveView === "list") {
    grid.innerHTML = list.map(m => {
      const saved = bookmarkedIds.includes(m.id);
      return `
        <article class="update-card" onclick="location.href='${mangaUrl(m)}'">
          <img src="${cv(m.cover)}" alt="${m.titleFa}" class="update-cover" loading="lazy" />
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <h3 style="font-size:.92rem;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.titleFa}</h3>
              <span class="pill pill-gold" style="font-size:.68rem;">★ ${m.rating}</span>
            </div>
            <p style="font-size:.74rem;color:var(--text-secondary);margin-top:2px;" dir="ltr">${m.titleEn} · ${m.year}</p>
            <p style="font-size:.76rem;color:#cbd5e1;margin-top:6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${m.synopsis || ""}</p>
          </div>
          <button type="button" onclick="toggleBookmark(${m.id}, event)" class="icon-square" aria-label="ذخیره"><i class="${saved ? "fa-solid" : "fa-regular"} fa-bookmark" style="color:${saved ? "#60a5fa" : "inherit"}"></i></button>
        </article>`;
    }).join("");
    return;
  }

  grid.innerHTML = list.map(m => {
    const latestCh = REAL_LATEST_CHAPTER[String(m.id)];
    return `
      <article class="manga-card" onclick="location.href='${mangaUrl(m)}'">
        <div class="poster-frame">
          <img src="${cv(m.cover)}" alt="${m.titleFa}" loading="lazy" decoding="async" />
          <div class="poster-fade"></div>
          <span class="card-type-badge is-${workType(m)}">${workTypeLabel(m)}</span>
          ${latestCh ? `<span class="card-ch-badge">چپتر ${latestCh}</span>` : ""}
        </div>
        <h3 class="card-title">${m.titleFa}</h3>
        <p class="card-meta">${m.mainGenre} · ${m.year}</p>
      </article>`;
  }).join("");
}

function jumpToGenre(g) {
  bookmarkOnly = false;
  activeGenre = g;
  renderGenreChips();
  renderArchive();
  document.getElementById("archive-sec")?.scrollIntoView({ behavior: "smooth" });
}

function filterByBookmarks() {
  bookmarkOnly = !bookmarkOnly;
  renderGenreChips();
  renderArchive();
  document.getElementById("archive-sec")?.scrollIntoView({ behavior: "smooth" });
  showToast(bookmarkOnly ? "نمایش لیست مطالعه شما" : "نمایش همه مانگاها");
}

function clearBookmarkMode() {
  if (!bookmarkOnly) return;
  bookmarkOnly = false;
  renderGenreChips();
  renderArchive();
}

/* ---------- 8. Quotes Rail & Add Manga Modal ---------- */
function renderQuotes() {
  const rail = document.getElementById("quotes-rail");
  if (!rail) return;
  rail.innerHTML = QUOTES_DATA.map(q => `
    <article class="quote-card">
      <img src="${q.img}" alt="" class="quote-img" loading="lazy" />
      <div>
        <p style="font-size:.82rem;color:var(--text-primary);line-height:1.55;">${q.quote}</p>
        <div style="font-size:.72rem;color:#60a5fa;font-weight:700;margin-top:6px;">${q.char}</div>
      </div>
    </article>`).join("");
}

function openAddMangaModal() {
  document.getElementById("add-manga-modal")?.classList.add("is-open");
}
function closeAddMangaModal() {
  document.getElementById("add-manga-modal")?.classList.remove("is-open");
}
function saveCustomManga() {
  const titleFa = document.getElementById("nm-fa").value.trim();
  if (!titleFa) { showToast("نام فارسی مانگا الزامی است"); return; }
  const nextId = Math.max(1000, ...mangaDatabase.map(m => Number(m.id) || 0)) + 1;
  mangaDatabase.unshift({
    id: nextId,
    cover: document.getElementById("nm-cover").value.trim() || "446996.jpg",
    titleFa,
    titleEn: document.getElementById("nm-en").value.trim() || titleFa,
    jpTitle: "",
    author: document.getElementById("nm-author").value.trim() || "نامشخص",
    magazine: "کتابخانه شخصی",
    year: new Date().getFullYear(),
    status: "در حال انتشار",
    rating: 9.0,
    chaptersCount: 1,
    mainGenre: document.getElementById("nm-genre").value,
    genres: [document.getElementById("nm-genre").value],
    synopsis: document.getElementById("nm-syn").value.trim() || "اضافه‌شده توسط کاربر.",
    quote: "«شروع یک داستان تازه...»",
    samplePages: ["assets/panels/panel_1_1.jpg", "assets/panels/panel_1_2.jpg", "assets/panels/panel_1_3.jpg"]
  });
  persistDatabase();
  closeAddMangaModal();
  renderArchive();
  renderLatestUpdates();
  showToast("مانگای جدید به کتابخانه اضافه شد");
}

/* ---------- Boot ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initDatabase();
  const shuffled = [...mangaDatabase];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  featuredList = shuffled.slice(0, Math.min(6, shuffled.length));
  featuredList.forEach(m => { const pre = new Image(); pre.src = cv(m.cover); preloadHeroPalette(m.cover); });
  buildHeroBackdropWall();
  renderHero();
  renderContinueReading();
  renderRankedRail();
  renderLatestUpdates();
  renderSchedule();
  renderCollections();
  renderGenreChips();
  renderArchive();
  renderQuotes();

  const stage = document.getElementById("hero-stage");
  if (stage) {
    let sx = 0;
    stage.addEventListener("touchstart", e => { sx = e.changedTouches[0].clientX; }, { passive: true });
    stage.addEventListener("touchend", e => {
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 50) changeHeroSlide(dx > 0 ? -1 : 1);
    }, { passive: true });
  }
});

/* ---------- v48: Live View Counts on Homepage ---------- */
async function hydrateHomeViews() {
  try {
    const res = await fetch(
      "https://heozduhefvdrbqutcigx.supabase.co/rest/v1/manga_views?select=manga_id,views&order=views.desc&limit=50",
      { headers: { apikey: "sb_publishable_lgKxpuF3aYr-WeBQAYLPGA_k7axljBm" }, cache: "no-store" }
    );
    if (!res.ok) return;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return;
    const map = {};
    rows.forEach(r => { map[String(r.manga_id)] = Number(r.views) || 0; });
    document.querySelectorAll('#ranked-rail .rank-card').forEach(card => {
      const oc = card.getAttribute("onclick") || "";
      const m = oc.match(/id=(\d+)/);
      if (!m) return;
      const v = map[m[1]] || 0;
      if (v <= 0) return;
      const meta = card.querySelector(".card-meta");
      if (meta && !meta.dataset.viewsAdded) {
        meta.dataset.viewsAdded = "1";
        meta.textContent = `${meta.textContent} · ${fmtViewsCount(v)} بازدید`;
      }
    });
  } catch (e) {}
}
document.addEventListener("DOMContentLoaded", () => setTimeout(hydrateHomeViews, 400));
