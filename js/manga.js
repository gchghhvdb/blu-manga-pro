// Blu Manga — Detail Page, Pro 3-Mode Reader, Comments & Similar Manga
let activeMangaId = 0;
let currentManga = null;
let MANGA_CHAPTERS = {};
let chapterDesc = true;
let chapterSearch = "";

let crMode = localStorage.getItem("crMode") || "page"; // page | scroll | spread
let prBrightness = Number(localStorage.getItem("prBrightness") || "100");
let crPages = [];
let crIdx = 0;
let crBuilt = false;
let activeChapterLabel = 1;
let prHudHidden = false;
let prAutoSpeed = 0;
let prAutoRaf = null;



/* ---------- v26: Pro Reader Width & Night Eye-Care Warm Filter ---------- */
let prWidthMode = localStorage.getItem("prWidthMode") || "full"; // full | med | narrow
let prWarmEye = localStorage.getItem("prWarmEye") === "1";

const PR_WIDTH_MAP = {
  full: { css: "48rem", label: "عرض ۱۰۰٪" },
  med: { css: "38rem", label: "عرض ۸۵٪" },
  narrow: { css: "30rem", label: "عرض ۷۰٪" }
};

function prApplyWidthAndWarm() {
  const pages = document.getElementById("reader-pages");
  const wCfg = PR_WIDTH_MAP[prWidthMode] || PR_WIDTH_MAP.full;
  if (pages) pages.style.maxWidth = wCfg.css;
  const wBtn = document.getElementById("pr-width-btn");
  if (wBtn) wBtn.innerHTML = `<i class="fa-solid fa-arrows-left-right"></i> ${wCfg.label}`;

  const o = document.getElementById("reader-overlay");
  if (o) o.classList.toggle("pr-warm-on", prWarmEye);
  const eBtn = document.getElementById("pr-warm-btn");
  if (eBtn) {
    eBtn.style.background = prWarmEye ? "rgba(245, 158, 11, 0.28)" : "";
    eBtn.style.color = prWarmEye ? "#fde68a" : "#fff";
  }
}

function prCycleWidth() {
  const order = ["full", "med", "narrow"];
  prWidthMode = order[(order.indexOf(prWidthMode) + 1) % order.length];
  try { localStorage.setItem("prWidthMode", prWidthMode); } catch (e) {}
  prApplyWidthAndWarm();
}

function prToggleWarmEye() {
  prWarmEye = !prWarmEye;
  try { localStorage.setItem("prWarmEye", prWarmEye ? "1" : "0"); } catch (e) {}
  prApplyWidthAndWarm();
}

/* ---------- v26: Adaptive Accent Color from Cover Art ---------- */
function applyAdaptiveAccentColor(imgEl) {
  const hero = document.getElementById("detail-hero");
  if (!hero || !imgEl) return;
  const extract = () => {
    try {
      const c = document.createElement("canvas");
      c.width = 36; c.height = 36;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgEl, 0, 0, 36, 36);
      const data = ctx.getImageData(0, 0, 36, 36).data;
      const BUCKETS = 18;
      const weights = new Float64Array(BUCKETS);
      const hueSin = new Float64Array(BUCKETS);
      const hueCos = new Float64Array(BUCKETS);
      const satSum = new Float64Array(BUCKETS);
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const l = ((max + min) / 2) * 100;
        let h = 0, s = 0;
        if (max !== min) {
          const d = max - min;
          s = (l > 50 ? d / (2 - max - min) : d / (max + min)) * 100;
          if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
          else if (max === g) h = ((b - r) / d + 2) * 60;
          else h = ((r - g) / d + 4) * 60;
        }
        if (l < 12 || l > 90 || s < 14) continue;
        const bk = Math.floor(((h % 360) + 360) % 360 / (360 / BUCKETS)) % BUCKETS;
        const skinPenalty = (h >= 16 && h <= 44 && s < 55 && l > 52) ? 0.35 : 1.0;
        const w = (s * 0.85 + 15) * (1 - Math.abs(l - 55) / 110) * skinPenalty;
        const rad = (h * Math.PI) / 180;
        weights[bk] += w;
        hueSin[bk] += Math.sin(rad) * w;
        hueCos[bk] += Math.cos(rad) * w;
        satSum[bk] += s * w;
      }
      let winB = -1, maxW = 0;
      for (let bk = 0; bk < BUCKETS; bk++) {
        if (weights[bk] > maxW) { maxW = weights[bk]; winB = bk; }
      }
      let bestH = 217, bestS = 84;
      if (winB >= 0 && maxW > 0) {
        bestH = (Math.atan2(hueSin[winB], hueCos[winB]) * 180) / Math.PI;
        if (bestH < 0) bestH += 360;
        bestS = satSum[winB] / maxW;
      }
      const h1 = (bestH >= 48 && bestH <= 68) ? Math.min(46, bestH - 6) : bestH;
      const h2 = (((h1 >= 30 && h1 <= 65) ? h1 - 12 : h1 - 8) + 360) % 360;
      const sat = Math.min(82, Math.max(54, bestS * 0.95));
      hero.style.setProperty("--work-accent", `hsl(${h1.toFixed(0)}, ${sat.toFixed(0)}%, 47%)`);
      hero.style.setProperty("--work-accent-deep", `hsl(${h2.toFixed(0)}, ${Math.min(88, sat + 6).toFixed(0)}%, 34%)`);
      hero.style.setProperty("--work-accent-soft", `hsl(${h1.toFixed(0)}, ${sat.toFixed(0)}%, 74%)`);
      hero.style.setProperty("--work-accent-glow", `hsla(${h1.toFixed(0)}, ${sat.toFixed(0)}%, 48%, 0.52)`);
      hero.style.setProperty("--work-accent-border", `hsla(${h1.toFixed(0)}, ${sat.toFixed(0)}%, 54%, 0.42)`);
      hero.classList.add("has-adaptive-accent");
      const ro = document.getElementById("reader-overlay");
      if (ro) {
        ["--work-accent","--work-accent-deep","--work-accent-soft","--work-accent-glow","--work-accent-border"].forEach(k => {
          ro.style.setProperty(k, hero.style.getPropertyValue(k));
        });
      }
    } catch (e) {}
  };
  if (imgEl.complete && imgEl.naturalWidth > 0) extract();
  else imgEl.addEventListener("load", extract, { once: true });
}

let prBgTheme = localStorage.getItem("prBgTheme") || "oled"; // oled | dark | sepia
const PR_BG_MAP = {
  oled: { bg: "#000000", label: "مشکی OLED" },
  dark: { bg: "#14161f", label: "خاکستری" },
  sepia: { bg: "#181512", label: "گرم" }
};

function prApplyBgTheme() {
  const o = document.getElementById("reader-overlay");
  const cfg = PR_BG_MAP[prBgTheme] || PR_BG_MAP.oled;
  if (o) o.style.background = cfg.bg;
  const btn = document.getElementById("pr-bg-btn");
  if (btn) btn.innerHTML = `<i class="fa-solid fa-circle-half-stroke"></i> ${cfg.label}`;
}

function prCycleBgTheme() {
  const order = ["oled", "dark", "sepia"];
  prBgTheme = order[(order.indexOf(prBgTheme) + 1) % order.length];
  try { localStorage.setItem("prBgTheme", prBgTheme); } catch (e) {}
  prApplyBgTheme();
  prApplyWidthAndWarm();
}

function shareCurrentWork() {
  if (!currentManga) return;
  const url = location.href;
  const title = `${currentManga.titleFa} | بلو مانگا`;
  if (navigator.share) {
    navigator.share({ title, url }).catch(() => {});
    return;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => showToast("لینک اثر کپی شد!")).catch(() => showToast(url));
  } else {
    showToast("لینک از نوار آدرس قابل کپی است");
  }
}

function chapterPages(mangaId, num) {
  const cfg = MANGA_CHAPTERS[String(mangaId)];
  if (!cfg || !cfg.chapters || !cfg.chapters[String(num)]) return null;
  const v = cfg.chapters[String(num)];
  if (Array.isArray(v)) return v;
  const ext = cfg.ext || "webp";
  return Array.from({ length: v }, (_, i) => `chapters/${cfg.slug}/${num}/${String(i + 1).padStart(3, "0")}.${ext}`);
}

function updateDetailBookmarkUI() {
  if (!currentManga) return;
  const saved = bookmarkedIds.includes(currentManga.id);
  const lbl = document.getElementById("d-bm-label");
  const btn = document.getElementById("d-bm-btn");
  if (lbl) lbl.textContent = saved ? "در لیست مطالعه ✓" : "افزودن به لیست من";
  if (btn) btn.querySelector("i").className = saved ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark";
}

function toggleDetailBookmark() {
  if (currentManga) toggleBookmark(currentManga.id);
}

function updateQuickReadUI() {
  const lbl = document.getElementById("d-read-label");
  if (!lbl || !currentManga) return;
  const hist = getReadingHistory().find(x => x.mangaId === currentManga.id);
  if (hist) {
    lbl.textContent = `ادامه از چپتر ${hist.chapterNum} (${hist.pct}%)`;
  } else {
    const cfg = MANGA_CHAPTERS[String(currentManga.id)];
    const hasCh = cfg && cfg.chapters && Object.keys(cfg.chapters).length > 0;
    lbl.textContent = hasCh ? "شروع مطالعه" : "پیش‌نمایش در چپترخوان";
  }
}

function quickStartReading() {
  if (!currentManga) return;
  const hist = getReadingHistory().find(x => x.mangaId === currentManga.id);
  if (hist && chapterPages(currentManga.id, hist.chapterNum)) {
    openProReader(currentManga.id, hist.chapterNum, hist.pageIdx || 0);
    return;
  }
  const cfg = MANGA_CHAPTERS[String(currentManga.id)];
  if (cfg && cfg.chapters && Object.keys(cfg.chapters).length) {
    const first = Math.min(...Object.keys(cfg.chapters).map(Number));
    openProReader(currentManga.id, first, 0);
  } else {
    openSamplePreview();
  }
}

function openSamplePreview() {
  if (!currentManga) return;
  const raw = (currentManga.samplePages && currentManga.samplePages.length) ? currentManga.samplePages : defaultReadingPages;
  openProReaderWithPages(currentManga, "نمونه", raw.map(f => cv(f)), 0);
}

function switchTab(name) {
  ["info", "chapters", "comments", "source"].forEach(t => {
    document.getElementById("tab-" + t)?.classList.toggle("is-active", t === name);
    const panel = document.getElementById("panel-" + t);
    if (panel) panel.hidden = t !== name;
  });
}

function renderChaptersList() {
  const box = document.getElementById("chapters-box");
  if (!box || !currentManga) return;
  updateQuickReadUI();
  renderShelfStatusPills();
  trackAndShowMangaViews(currentManga.id);
  const cfg = MANGA_CHAPTERS[String(currentManga.id)];
  const readList = getReadChaptersMap()[currentManga.id] || [];

  if (!cfg || !cfg.chapters || !Object.keys(cfg.chapters).length) {
    box.innerHTML = `
      <div style="padding:36px 20px;border-radius:var(--radius-lg);background:var(--bg-surface);border:1px solid var(--border-subtle);text-align:center;">
        <p style="font-weight:800;margin-bottom:6px;">هنوز چپتری برای این اثر ثبت نشده</p>
        <p style="font-size:.82rem;color:var(--text-secondary);margin-bottom:16px;">می‌توانید چپترخوان ۳ حالته را همین الان با صفحات نمونه امتحان کنید.</p>
        <button type="button" onclick="openSamplePreview()" class="btn-cta">باز کردن پیش‌نمایش در چپترخوان</button>
      </div>`;
    return;
  }

  const allNums = Object.keys(cfg.chapters).map(Number);
  const maxChNum = allNums.length ? Math.max(...allNums) : null;
  const chCountEl = document.getElementById("d-ch-count");
  if (chCountEl) chCountEl.textContent = `${allNums.length} چپتر`;

  if (!isBluLoggedIn()) {
    const nextPath = encodeURIComponent(location.pathname.split("/").pop() + location.search);
    box.innerHTML = `
      <div style="max-width:340px;aspect-ratio:1/1;margin:14px auto 6px;padding:28px 22px;border-radius:26px;background:linear-gradient(155deg,rgba(255,255,255,0.08),rgba(37,99,235,0.11) 55%,rgba(15,23,42,0.58));border:1px solid rgba(148,163,184,0.28);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 20px 50px rgba(0,0,0,0.45),inset 0 1px 0 rgba(255,255,255,0.22);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:14px;">
        <div style="width:62px;height:62px;border-radius:18px;background:rgba(37,99,235,0.22);border:1px solid rgba(96,165,250,0.42);display:flex;align-items:center;justify-content:center;color:#93c5fd;font-size:1.55rem;box-shadow:0 10px 26px rgba(37,99,235,0.3);">
          <i class="fa-solid fa-lock"></i>
        </div>
        <h3 style="font-size:1.08rem;font-weight:900;color:#f8fafc;">برای مطالعه وارد حسابت شو</h3>
        <p style="font-size:.84rem;color:#cbd5e1;line-height:1.75;max-width:260px;">برای مشاهده و خواندن چپترهای این اثر، ابتدا وارد حساب کاربری خود شوید یا ثبت‌نام کنید.</p>
        <a href="profile.html?next=${nextPath}" style="margin-top:4px;padding:11px 28px;border-radius:14px;background:linear-gradient(135deg,rgba(37,99,235,0.92),rgba(59,130,246,0.88));border:1px solid rgba(147,197,253,0.45);color:#fff;font-size:.86rem;font-weight:900;box-shadow:0 10px 26px rgba(37,99,235,0.4);text-decoration:none;">ورود / ثبت‌نام</a>
      </div>`;
    return;
  }
  let nums = allNums.slice().sort((a, b) => chapterDesc ? b - a : a - b);
  if (chapterSearch.trim()) nums = nums.filter(n => String(n).includes(chapterSearch.trim()));

  box.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-size:.82rem;color:var(--text-secondary);">${nums.length} چپتر</span>
        <input type="search" value="${chapterSearch}" oninput="chapterSearch=this.value;renderChaptersList()" placeholder="جستجوی چپتر..." class="input-field" style="min-height:38px;width:150px;padding:6px 10px;font-size:.8rem;" />
      </div>
      <button type="button" onclick="chapterDesc=!chapterDesc;renderChaptersList()" class="btn-secondary" style="min-height:38px;padding:0 12px;font-size:.78rem;">
        ${chapterDesc ? "جدیدترین" : "قدیمی‌ترین"}
      </button>
    </div>
    <div style="display:grid;gap:8px;">
      ${nums.map(n => {
        const isRead = readList.includes(n);
        const title = cfg.titles && cfg.titles[String(n)] ? " — " + cfg.titles[String(n)] : "";
        return `
          <button type="button" onclick="openProReader(${currentManga.id}, ${n}, 0)" class="update-card" style="justify-content:space-between;padding:14px 16px;opacity:${isRead ? ".75" : "1"};">
            <span style="font-size:.9rem;font-weight:800;display:flex;align-items:center;gap:8px;">
              <span>چپتر ${n}${title}</span>
              ${n === maxChNum ? '<span class="pill pill-new">جدید</span>' : ""}
              ${isRead ? '<span class="pill pill-read">خوانده‌شده ✓</span>' : ""}
            </span>
            <span style="padding:6px 15px;border-radius:11px;background:rgba(96,165,250,0.13);border:1px solid rgba(147,197,253,0.34);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:inset 0 1px 0 rgba(255,255,255,0.18),0 4px 12px rgba(0,0,0,0.22);font-size:.78rem;color:#e0f2fe;font-weight:800;flex-shrink:0;">مطالعه</span>
          </button>`;
      }).join("")}
    </div>`;
}

/* ---------- Comments (Supabase Live Shared — No Login Required) ---------- */
const SB_URL = "https://heozduhefvdrbqutcigx.supabase.co";
const SB_KEY = "sb_publishable_lgKxpuF3aYr-WeBQAYLPGA_k7axljBm";
let _cachedComments = [];
let _lastCommentAt = 0;

function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtCommentAgo(iso) {
  if (!iso) return "";
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return "همین الان";
  if (diff < 3600) return `${Math.floor(diff / 60)} دقیقه پیش`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ساعت پیش`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} روز پیش`;
  try { return new Date(iso).toLocaleDateString("fa-IR"); } catch (e) { return ""; }
}

function paintCommentsList(list) {
  const cnt = document.getElementById("tab-comments-count");
  if (cnt) cnt.textContent = String(list.length);
  const box = document.getElementById("comments-list");
  if (!box) return;
  if (!list.length) {
    box.innerHTML = '<div style="padding:28px;text-align:center;color:var(--text-secondary);font-size:.84rem;">اولین نفری باشید که درباره این اثر دیدگاه می‌نویسد.</div>';
    return;
  }
  box.innerHTML = list.map(c => {
    const safeAuthor = escHtml(c.author || c.name || "خواننده بلو مانگا");
    const safeBody = escHtml(c.body || c.text || "");
    const rate = Number(c.rate) || 5;
    const ago = fmtCommentAgo(c.created_at || c.date);
    return `
    <article style="padding:16px;border-radius:var(--radius-lg);background:var(--bg-surface);border:1px solid var(--border-subtle);">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <strong style="font-size:.88rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${safeAuthor}</strong>
          ${ago ? `<span style="font-size:.72rem;color:var(--text-secondary);flex-shrink:0;">${ago}</span>` : ""}
        </div>
        <span class="pill pill-gold" style="font-size:.7rem;flex-shrink:0;">★ ${rate}/5</span>
      </div>
      ${c.spoiler
        ? `<button type="button" onclick="this.nextElementSibling.hidden=false;this.hidden=true" class="pill pill-accent">حاوی اسپویل — برای نمایش کلیک کنید</button><p hidden style="font-size:.86rem;color:#cbd5e1;line-height:1.75;white-space:pre-wrap;word-break:break-word;margin-top:6px;">${safeBody}</p>`
        : `<p style="font-size:.86rem;color:#cbd5e1;line-height:1.75;white-space:pre-wrap;word-break:break-word;">${safeBody}</p>`}
    </article>`;
  }).join("");
}

async function renderComments() {
  const nameInput = document.getElementById("c-name");
  if (nameInput && !nameInput.value) {
    try {
      const savedName = localStorage.getItem("blu_comment_name");
      if (savedName) nameInput.value = savedName;
    } catch (e) {}
  }
  const box = document.getElementById("comments-list");
  if (box && !_cachedComments.length) {
    box.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-secondary);font-size:.82rem;">در حال بارگذاری دیدگاه‌ها...</div>';
  }
  try {
    const res = await fetch(
      `${SB_URL}/rest/v1/comments?manga_id=eq.${encodeURIComponent(activeMangaId)}&select=id,manga_id,author,rate,body,spoiler,created_at&order=created_at.desc&limit=100`,
      { headers: { apikey: SB_KEY }, cache: "no-store" }
    );
    if (!res.ok) throw new Error("HTTP " + res.status);
    const rows = await res.json();
    _cachedComments = Array.isArray(rows) ? rows : [];
    paintCommentsList(_cachedComments);
  } catch (e) {
    paintCommentsList(_cachedComments);
  }
}

async function submitComment() {
  const now = Date.now();
  if (now - _lastCommentAt < 12000) {
    showToast("لطفاً چند ثانیه صبر کنید و دوباره ارسال کنید");
    return;
  }
  const nameEl = document.getElementById("c-name");
  const rateEl = document.getElementById("c-rate");
  const textEl = document.getElementById("c-text");
  const spEl = document.getElementById("c-spoiler");
  const author = (nameEl ? nameEl.value.trim() : "").slice(0, 60) || "خواننده بلو مانگا";
  const body = (textEl ? textEl.value.trim() : "").slice(0, 1000);
  const rate = Math.min(5, Math.max(1, Number(rateEl ? rateEl.value : 5) || 5));
  const spoiler = Boolean(spEl && spEl.checked);
  if (!body) { showToast("متن دیدگاه را بنویسید"); return; }

  const btn = document.querySelector('#panel-comments button[onclick="submitComment()"]');
  const oldLabel = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "در حال ارسال..."; }

  try {
    const res = await fetch(`${SB_URL}/rest/v1/comments`, {
      method: "POST",
      headers: {
        apikey: SB_KEY,
        "Content-Type": "application/json",
        Prefer: "return=representation"
      },
      body: JSON.stringify({
        manga_id: Number(activeMangaId),
        author,
        rate,
        body,
        spoiler
      })
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const created = await res.json();
    const row = Array.isArray(created) && created[0]
      ? created[0]
      : { manga_id: Number(activeMangaId), author, rate, body, spoiler, created_at: new Date().toISOString() };
    _lastCommentAt = Date.now();
    _cachedComments.unshift(row);
    try { if (nameEl && nameEl.value.trim()) localStorage.setItem("blu_comment_name", nameEl.value.trim()); } catch (e) {}
    if (textEl) textEl.value = "";
    if (spEl) spEl.checked = false;
    paintCommentsList(_cachedComments);
    showToast("دیدگاه شما ثبت شد ✓");
  } catch (e) {
    showToast("خطا در ثبت دیدگاه؛ دوباره تلاش کنید");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldLabel || "ارسال دیدگاه"; }
  }
}

/* ---------- Similar Manga ---------- */
function renderSimilar() {
  const rail = document.getElementById("similar-rail");
  if (!rail || !currentManga) return;
  const picks = mangaDatabase
    .filter(m => m.id !== currentManga.id)
    .map(m => {
      const shared = (m.genres || []).filter(g => (currentManga.genres || []).includes(g)).length;
      return { m, score: shared + (m.mainGenre === currentManga.mainGenre ? 2 : 0) + (m.rating || 0) * 0.1 };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  rail.innerHTML = picks.map(({ m }) => `
    <a href="manga.html?id=${m.id}&tab=info" class="rank-card">
      <div class="poster-frame">
        <img src="${cv(m.cover)}" alt="${m.titleFa}" loading="lazy" />
        <div class="poster-fade"></div>
        <span class="card-badge-top">★ ${m.rating}</span>
      </div>
      <div class="card-title">${m.titleFa}</div>
      <div class="card-meta">${m.mainGenre}</div>
    </a>`).join("");
}

/* ---------- Pro 3-Mode Fullscreen Manga Reader ---------- */
const crBtn = "padding:7px 12px;border-radius:12px;background:color-mix(in srgb,var(--work-accent,#2563eb) 22%,rgba(15,23,42,.58));border:1px solid var(--work-accent-border,rgba(147,197,253,.38));backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 6px 16px rgba(0,0,0,.28);color:#f8fafc;font-size:12px;font-weight:800;display:inline-flex;align-items:center;gap:6px;cursor:pointer;";

let prSeqToken = 0;

async function prRunSequentialLoad(startIdx, token) {
  const box = document.getElementById("reader-pages");
  if (!box) return;
  const slots = Array.from(box.children);
  const total = slots.length;
  if (!total) return;

  const order = [];
  const start = Math.max(0, Math.min(total - 1, startIdx || 0));
  for (let i = start; i < total; i++) order.push(i);
  for (let i = start - 1; i >= 0; i--) order.push(i);

  for (const idx of order) {
    if (token !== prSeqToken) return;
    const slot = slots[idx];
    if (!slot || slot.dataset.loaded === "1") continue;
    const img = slot.querySelector("img");
    const lbl = slot.querySelector(".pr-slot-lbl");
    const src = slot.dataset.src;
    if (!img || !src) continue;
    const sub = slot.querySelector(".pr-slot-sub"); if (sub) sub.textContent = "در حال بارگذاری...";

    await new Promise(resolve => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ok) {
          slot.dataset.loaded = "1";
          slot.style.minHeight = "0";
          slot.style.background = "transparent";
          slot.style.borderBottom = "0";
          if (lbl) lbl.remove();
          img.style.display = "block";
        } else if (lbl) {
          const sub = slot.querySelector(".pr-slot-sub"); if (sub) sub.textContent = "خطا در بارگذاری صفحه";
        }
        resolve();
      };
      const timer = setTimeout(() => done(false), 15000);
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = src;
      if (img.complete && img.naturalWidth > 0) done(true);
    });
  }
}

function ensureProReader() {
  if (!document.getElementById("pr-protect-style")) {
    const st = document.createElement("style");
    st.id = "pr-protect-style";
    st.textContent = `
      #reader-overlay, #reader-overlay * {
        -webkit-user-select: none;
        user-select: none;
        -webkit-touch-callout: none;
      }
      #reader-overlay img {
        pointer-events: none !important;
        -webkit-user-drag: none !important;
        -webkit-touch-callout: none !important;
      }
      @keyframes prSpin { to { transform: rotate(360deg); } }
      .pr-spin {
        width: 38px; height: 38px; border-radius: 50%;
        border: 3px solid rgba(255,255,255,.12);
        border-top-color: var(--work-accent, #3b82f6);
        animation: prSpin 720ms linear infinite;
      }
      .pr-slot-card {
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
        padding: 24px 28px; border-radius: 18px;
        background: rgba(12, 18, 34, .78);
        border: 1px solid var(--work-accent-border, rgba(147,197,253,.24));
        backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
        text-align: center;
      }
      #reader-page {
        overflow: hidden;
      }
      #reader-spread {
        direction: rtl !important;
        flex-direction: row !important;
      }
      #pr-curl-layer {
        display: none;
        position: absolute;
        inset: 0;
        z-index: 6;
        direction: ltr !important;
        pointer-events: none;
        overflow: hidden;
      }
      #pr-curl-old-clip {
        position: absolute;
        inset: 0;
        overflow: hidden;
        will-change: clip-path;
      }
      #pr-curl-old-img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: contain;
        background: #000;
      }
      #pr-curl-shadow {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        width: 52px;
        background: linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,.58) 100%);
        will-change: transform, opacity;
      }
      #pr-curl-flap {
        position: absolute;
        top: -1%;
        bottom: -1%;
        left: 0;
        overflow: hidden;
        background: #e5e7eb;
        box-shadow: -12px 0 28px rgba(0,0,0,.62), 6px 0 18px rgba(0,0,0,.45);
        will-change: transform, width, opacity;
      }
      #pr-curl-flap-img {
        position: absolute;
        top: 0;
        height: 100%;
        object-fit: contain;
        transform: scaleX(-1);
        opacity: .72;
        filter: contrast(.92) brightness(.95);
      }
      #pr-curl-flap-light {
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg,
          rgba(0,0,0,.42) 0%,
          rgba(255,255,255,.52) 26%,
          rgba(240,242,248,.22) 52%,
          rgba(0,0,0,.12) 78%,
          rgba(0,0,0,.55) 100%);
      }
    `;
    document.head.appendChild(st);
  }
  let o = document.getElementById("reader-overlay");
  if (o) return o;
  o = document.createElement("div");
  o.id = "reader-overlay";
  o.style.cssText = "display:none;position:fixed;inset:0;z-index:200;background:#000000;flex-direction:column;height:100dvh";
  o.innerHTML = `
    <div class="pr-topbar" style="position:absolute;top:0;inset-inline:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:rgba(8,12,24,.74);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom:1px solid var(--work-accent-border,rgba(147,197,253,.22));">
      <button type="button" onclick="closeProReader()" style="${crBtn}"><i class="fa-solid fa-xmark"></i> بستن</button>
      <div style="min-width:0;text-align:center;flex:1;">
        <div id="reader-title" style="color:#fff;font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
        <div id="reader-counter" style="color:var(--work-accent-soft,#93c5fd);font-size:11px;direction:ltr;"></div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" id="reader-mode-btn" onclick="prCycleMode()" style="${crBtn}"></button>
        <button type="button" onclick="prToggleFullscreen()" aria-label="تمام‌صفحه" style="${crBtn}"><i class="fa-solid fa-expand"></i></button>
      </div>
    </div>
    <div style="position:absolute;top:0;inset-inline:0;height:3px;z-index:25;background:rgba(255,255,255,.08);direction:rtl;"><div id="reader-bar" style="height:100%;width:0;background:var(--work-accent,#3b82f6);box-shadow:0 0 10px var(--work-accent-glow,rgba(59,130,246,.5));transition:width 140ms linear;"></div></div>

    <div id="reader-body" style="flex:1;position:relative;overflow:hidden;filter:brightness(${prBrightness}%)">
      <div id="reader-page" style="position:absolute;inset:0;touch-action:pan-y;">
        <div id="pr-page-loader" style="display:none;position:absolute;inset:0;z-index:4;align-items:center;justify-content:center;background:rgba(0,0,0,.45);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);">
          <div class="pr-slot-card">
            <div class="pr-spin"></div>
            <div id="pr-page-loader-num" style="font-size:.92rem;font-weight:900;color:#f8fafc;">صفحه ۱</div>
            <div style="font-size:.76rem;color:var(--work-accent-soft,#93c5fd);">در حال بارگذاری صفحه...</div>
          </div>
        </div>
        <img id="reader-img" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;user-select:none;transition:opacity 180ms ease;" />
        <div id="pr-curl-layer" aria-hidden="true">
          <div id="pr-curl-old-clip"><img id="pr-curl-old-img" alt="" /></div>
          <div id="pr-curl-shadow"></div>
          <div id="pr-curl-flap">
            <img id="pr-curl-flap-img" alt="" />
            <div id="pr-curl-flap-light"></div>
          </div>
        </div>
        <div id="reader-spread" class="pr-spread-wrap" style="display:none;">
          <img id="reader-img-left" alt="" />
          <img id="reader-img-right" alt="" />
        </div>
        <div id="reader-end" style="display:none;position:absolute;inset:0;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(5,5,8,.94);">
          <div style="font-size:1.15rem;font-weight:900;">پایان چپتر</div>
          <div style="display:flex;gap:8px;">
            <button type="button" onclick="readerStep(-1)" class="btn-secondary">چپتر قبلی</button>
            <button type="button" onclick="readerStep(1)" class="btn-cta">چپتر بعدی</button>
          </div>
          <button type="button" onclick="crShowPage(0)" style="font-size:.82rem;color:#60a5fa;font-weight:700;">خواندن دوباره از صفحه ۱</button>
        </div>
      </div>
      <div id="reader-scroll" style="display:none;position:absolute;inset:0;overflow-y:auto;padding-top:58px;padding-bottom:112px;">
        <div id="reader-pages" style="max-width:48rem;margin:0 auto;line-height:0;font-size:0;"></div>
        <div class="pr-scroll-footer">
          <div style="font-size:.92rem;font-weight:900;color:#fff;">پایان این چپتر</div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;width:100%;">
            <button type="button" onclick="readerStep(1)" class="btn-cta" style="min-width:165px;">
              <span>چپتر بعدی</span>
              <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
            </button>
            <button type="button" onclick="readerStep(-1)" class="btn-secondary" style="min-width:130px;">چپتر قبلی</button>
          </div>
        </div>
      </div>
      <div class="pr-warm-overlay" aria-hidden="true"></div>
      <div id="pr-float-pill" class="pr-float-pill">1 / 1</div>
    </div>

    <div class="pr-bottombar" style="position:absolute;bottom:0;inset-inline:0;z-index:20;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(8,12,24,.76);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid var(--work-accent-border,rgba(147,197,253,.22));display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;align-items:center;gap:10px;">
        <span style="font-size:11px;color:#94a3b8;">صفحه:</span>
        <input id="pr-scrubber" type="range" min="1" max="1" value="1" oninput="prScrubTo(Number(this.value))" style="flex:1;accent-color:var(--work-accent,#3b82f6);direction:ltr;" />
        <span id="pr-scrub-lbl" style="font-size:11px;color:var(--work-accent-soft,#93c5fd);font-weight:800;min-width:46px;text-align:left;direction:ltr;">1 / 1</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:6px;">
          <i class="fa-solid fa-sun" style="color:#fcd34d;font-size:12px;"></i>
          <input type="range" min="40" max="100" value="${prBrightness}" oninput="prSetBrightness(this.value)" style="width:84px;accent-color:var(--work-accent,#3b82f6);direction:ltr;" />
          <span id="pr-bright-val" style="font-size:11px;color:#cbd5e1;min-width:34px;">${prBrightness}%</span>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" id="pr-warm-btn" onclick="prToggleWarmEye()" style="${crBtn}"><i class="fa-solid fa-eye"></i> فیلتر شب</button>
          <button type="button" id="pr-auto-btn" onclick="prCycleAutoScroll()" style="${crBtn}"><i class="fa-solid fa-play"></i> اسکرول خودکار</button>
          <button type="button" onclick="readerStep(-1)" style="${crBtn}">قبلی</button>
          <button type="button" onclick="readerStep(1)" style="${crBtn};background:linear-gradient(135deg,var(--work-accent,#2563eb),var(--work-accent-deep,#1d4ed8));border-color:var(--work-accent-soft,rgba(147,197,253,.55));box-shadow:0 6px 20px var(--work-accent-glow,rgba(37,99,235,.42)),inset 0 1px 0 rgba(255,255,255,.28);">بعدی</button>
        </div>
      </div>
    </div>`;
  const hero = document.getElementById("detail-hero");
  if (hero) {
    ["--work-accent","--work-accent-deep","--work-accent-soft","--work-accent-glow","--work-accent-border"].forEach(k => {
      const val = hero.style.getPropertyValue(k);
      if (val) o.style.setProperty(k, val);
    });
  }
  o.addEventListener("contextmenu", e => { e.preventDefault(); return false; });
  o.addEventListener("dragstart", e => { e.preventDefault(); return false; });
  document.body.appendChild(o);

  const pg = o.querySelector("#reader-page");
  let prCurlRaf = null;
  let prCurlActive = false;

  function prPaintCurl(progress) {
    // progress: 0 = old page fully covering, 1 = old page completely peeled off to the right revealing new page underneath
    const p = Math.max(0, Math.min(1, progress));
    const W = pg.clientWidth || window.innerWidth || 360;
    const oldClip = document.getElementById("pr-curl-old-clip");
    const shadow = document.getElementById("pr-curl-shadow");
    const flap = document.getElementById("pr-curl-flap");
    const flapImg = document.getElementById("pr-curl-flap-img");
    if (!oldClip || !shadow || !flap || !flapImg) return;

    const foldX = p * W;
    // Clip old page to the right of foldX (left side 0..foldX reveals new page underneath)
    oldClip.style.clipPath = `inset(0 0 0 ${foldX.toFixed(1)}px)`;

    // Smooth cylindrical paper curl back-flap anchored right at foldX
    const swell = Math.sin(p * Math.PI);
    const flapW = Math.max(0, swell * Math.min(W * 0.22, 96));
    const tiltDeg = -swell * 1.6;

    flap.style.width = `${flapW.toFixed(1)}px`;
    flap.style.transform = `translate3d(${foldX.toFixed(1)}px, 0, 0) rotate(${tiltDeg.toFixed(2)}deg)`;
    flap.style.opacity = swell > 0.02 ? "1" : "0";

    flapImg.style.width = `${W}px`;
    flapImg.style.left = `${(-foldX).toFixed(1)}px`;

    // Soft cast shadow on the revealed new page just to the left of foldX
    shadow.style.transform = `translate3d(${(foldX - 52).toFixed(1)}px, 0, 0)`;
    shadow.style.opacity = (swell * 0.85).toFixed(3);
  }

  function prEndCurl() {
    if (prCurlRaf) { cancelAnimationFrame(prCurlRaf); prCurlRaf = null; }
    prCurlActive = false;
    const layer = document.getElementById("pr-curl-layer");
    if (layer) layer.style.display = "none";
  }

  function prAnimateCurl(fromP, toP, durMs, onDone) {
    if (prCurlRaf) cancelAnimationFrame(prCurlRaf);
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / Math.max(1, durMs));
      // Smooth physical paper easing
      const ease = 1 - Math.pow(1 - t, 3);
      prPaintCurl(fromP + (toP - fromP) * ease);
      if (t < 1) {
        prCurlRaf = requestAnimationFrame(step);
      } else {
        prEndCurl();
        if (onDone) onDone();
      }
    };
    prCurlRaf = requestAnimationFrame(step);
  }

  function prBeginCurlOverlay(oldSrc) {
    const layer = document.getElementById("pr-curl-layer");
    const oldImg = document.getElementById("pr-curl-old-img");
    const flapImg = document.getElementById("pr-curl-flap-img");
    if (!layer || !oldImg || !flapImg || !oldSrc) return false;
    oldImg.src = oldSrc;
    flapImg.src = oldSrc;
    layer.style.display = "block";
    prCurlActive = true;
    return true;
  }

  window.prFlipPage = function (dir) {
    const step = crMode === "spread" ? 2 : 1;
    const targetIdx = crIdx + dir * step;
    if (crMode !== "page" || targetIdx < 0 || targetIdx >= crPages.length) {
      crShowPage(targetIdx);
      return;
    }
    const oldSrc = crPages[crIdx];
    const newSrc = crPages[targetIdx];
    if (!oldSrc || !newSrc) { crShowPage(targetIdx); return; }

    const runCurlNow = () => {
      if (dir > 0) {
        if (!prBeginCurlOverlay(oldSrc)) { crShowPage(targetIdx); return; }
        prPaintCurl(0);
        const img = document.getElementById("reader-img");
        if (img) img.src = newSrc;
        prAnimateCurl(0, 1, 380, () => { crShowPage(targetIdx); });
      } else {
        if (!prBeginCurlOverlay(newSrc)) { crShowPage(targetIdx); return; }
        prPaintCurl(1);
        prAnimateCurl(1, 0, 380, () => { crShowPage(targetIdx); });
      }
    };

    // Check if target image is already cached in memory for zero-jank curl!
    const pre = new Image();
    pre.src = newSrc;
    if (pre.complete && pre.naturalWidth > 0) {
      runCurlNow();
    } else {
      crShowPage(targetIdx);
    }
  };

  let sx = 0, sy = 0, dragMode = 0, dragProgress = 0; // dragMode: 0=none, 1=next, -1=prev
  let dragTargetIdx = -1;

  pg.addEventListener("touchstart", e => {
    if (prCurlActive) prEndCurl();
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    dragMode = 0;
    dragProgress = 0;
    dragTargetIdx = -1;
  }, { passive: true });

  pg.addEventListener("touchmove", e => {
    if (!e.touches[0]) return;
    const dx = e.touches[0].clientX - sx;
    const dy = e.touches[0].clientY - sy;
    if (!dragMode && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const dir = dx > 0 ? 1 : -1;
      if (crMode === "page") {
        const nextI = crIdx + dir;
        if (nextI >= 0 && nextI < crPages.length) {
          dragMode = dir;
          dragTargetIdx = nextI;
          if (dir > 0) {
            // Put next page underneath immediately, old page curls with finger!
            prBeginCurlOverlay(crPages[crIdx]);
            const img = document.getElementById("reader-img");
            if (img) img.src = crPages[nextI];
          } else {
            // Previous page uncurls from right onto current page
            prBeginCurlOverlay(crPages[nextI]);
          }
        }
      }
    }
    if (dragMode) {
      const W = pg.clientWidth || window.innerWidth || 360;
      if (dragMode > 0) {
        dragProgress = Math.max(0, Math.min(1, dx / (W * 0.78)));
      } else {
        dragProgress = Math.max(0, Math.min(1, 1 + dx / (W * 0.78)));
      }
      prPaintCurl(dragProgress);
    }
  }, { passive: true });

  pg.addEventListener("touchend", e => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (dragMode && dragTargetIdx >= 0) {
      pg._swiped = true;
      const mode = dragMode;
      const target = dragTargetIdx;
      dragMode = 0;
      dragTargetIdx = -1;
      if (mode > 0) {
        if (dragProgress > 0.16) {
          prAnimateCurl(dragProgress, 1, 240, () => crShowPage(target));
        } else {
          prAnimateCurl(dragProgress, 0, 200, () => {
            const img = document.getElementById("reader-img");
            if (img && crPages[crIdx]) img.src = crPages[crIdx];
          });
        }
      } else {
        if (dragProgress < 0.84) {
          prAnimateCurl(dragProgress, 0, 240, () => crShowPage(target));
        } else {
          prAnimateCurl(dragProgress, 1, 200);
        }
      }
      return;
    }
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      pg._swiped = true;
      window.prFlipPage(dx > 0 ? 1 : -1);
    }
  }, { passive: true });

  pg.addEventListener("click", e => {
    if (pg._swiped) { pg._swiped = false; return; }
    if (e.target.closest("button, input")) return;
    const r = pg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    if (x < 0.32) window.prFlipPage(1);
    else if (x > 0.68) window.prFlipPage(-1);
    else prToggleHud();
  });
  o.querySelector("#reader-scroll").addEventListener("click", e => {
    if (!e.target.closest("button, input")) prToggleHud();
  });
  o.querySelector("#reader-scroll").addEventListener("scroll", e => {
    const s = e.target;
    const total = Math.max(1, crPages.length);
    const max = s.scrollHeight - s.clientHeight;
    const p = max > 0 ? Math.max(0, Math.min(1, s.scrollTop / max)) : 0;

    // Detect exact visible image index inside #reader-pages
    const box = document.getElementById("reader-pages");
    let curIdx = Math.min(total - 1, Math.floor(p * total));
    if (box && box.children.length) {
      const midY = s.scrollTop + s.clientHeight * 0.35;
      for (let i = 0; i < box.children.length; i++) {
        const el = box.children[i];
        if (el.offsetTop <= midY) curIdx = i;
        else break;
      }
    }
    crIdx = curIdx;
    const curPage = curIdx + 1;
    const pct = Math.round(p * 100);
    const pageTxt = `${curPage} / ${total}`;

    document.getElementById("reader-bar").style.width = (p * 100) + "%";
    document.getElementById("reader-counter").textContent = `${pageTxt} (${pct}%)`;
    const fp = document.getElementById("pr-float-pill");
    if (fp) fp.textContent = pageTxt;
    const sc = document.getElementById("pr-scrubber");
    if (sc) { sc.max = String(total); sc.value = String(curPage); }
    const sl = document.getElementById("pr-scrub-lbl");
    if (sl) sl.textContent = pageTxt;

    if (typeof activeChapterLabel === "number") {
      saveReadingProgress(activeMangaId, activeChapterLabel, curIdx, total);
    }
  }, { passive: true });
  return o;
}

function prToggleHud() {
  const o = document.getElementById("reader-overlay");
  if (!o) return;
  prHudHidden = !prHudHidden;
  o.classList.toggle("pro-reader-hud-hidden", prHudHidden);
}

function prSetBrightness(v) {
  prBrightness = Math.max(40, Math.min(100, Number(v) || 100));
  try { localStorage.setItem("prBrightness", String(prBrightness)); } catch (e) {}
  const body = document.getElementById("reader-body");
  if (body) body.style.filter = `brightness(${prBrightness}%)`;
  const lbl = document.getElementById("pr-bright-val");
  if (lbl) lbl.textContent = prBrightness + "%";
}

function prStopAuto() {
  prAutoSpeed = 0;
  if (prAutoRaf) cancelAnimationFrame(prAutoRaf);
  prAutoRaf = null;
  const b = document.getElementById("pr-auto-btn");
  if (b) b.innerHTML = '<i class="fa-solid fa-play"></i> اسکرول خودکار';
}

function prCycleAutoScroll() {
  if (crMode !== "scroll") { crMode = "scroll"; localStorage.setItem("crMode", crMode); crApplyMode(); }
  prAutoSpeed = (prAutoSpeed + 1) % 4;
  const b = document.getElementById("pr-auto-btn");
  if (!prAutoSpeed) { prStopAuto(); return; }
  if (b) b.innerHTML = `<i class="fa-solid fa-pause"></i> سرعت ${prAutoSpeed}x`;
  const sc = document.getElementById("reader-scroll");
  const loop = () => { if (!prAutoSpeed || !sc) return; sc.scrollTop += prAutoSpeed * 1.1; prAutoRaf = requestAnimationFrame(loop); };
  if (prAutoRaf) cancelAnimationFrame(prAutoRaf);
  prAutoRaf = requestAnimationFrame(loop);
}

function prToggleFullscreen() {
  const o = document.getElementById("reader-overlay");
  if (!o) return;
  if (!document.fullscreenElement) o.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

function prScrubTo(pageNum) {
  const total = Math.max(1, crPages.length);
  const clamped = Math.max(1, Math.min(total, Number(pageNum) || 1));
  if (crMode === "scroll") {
    crIdx = clamped - 1;
    const box = document.getElementById("reader-pages");
    const sc = document.getElementById("reader-scroll");
    const target = box && box.children[crIdx];
    if (sc && target) sc.scrollTop = target.offsetTop;
    prSeqToken++;
    prRunSequentialLoad(crIdx, prSeqToken);
    const pageTxt = `${clamped} / ${total}`;
    const fp = document.getElementById("pr-float-pill");
    if (fp) fp.textContent = pageTxt;
    const sl = document.getElementById("pr-scrub-lbl");
    if (sl) sl.textContent = pageTxt;
    return;
  }
  crShowPage(clamped - 1);
}

function crShowPage(i) {
  const n = crPages.length;
  if (i < 0) { readerStep(-1); return; }
  if (i > n) return;
  crIdx = i;
  const img = document.getElementById("reader-img");
  const spread = document.getElementById("reader-spread");
  const end = document.getElementById("reader-end");
  const sc = document.getElementById("pr-scrubber");
  if (sc) { sc.max = String(Math.max(1, n)); sc.value = String(Math.min(i + 1, n)); }

  const _ld = document.getElementById("pr-page-loader"); if (_ld) _ld.style.display = "none";
  if (i >= n) {
    img.style.display = "none";
    spread.style.display = "none";
    end.style.display = "flex";
  } else if (crMode === "spread") {
    end.style.display = "none";
    img.style.display = "none";
    spread.style.display = "flex";
    // RTL manga spread: 1st child renders on the RIGHT (page i), 2nd child renders on the LEFT (page i+1)
    const firstRight = document.getElementById("reader-img-left");
    const secondLeft = document.getElementById("reader-img-right");
    firstRight.style.display = "block";
    firstRight.src = crPages[i] || "";
    if (crPages[i + 1]) { secondLeft.style.display = "block"; secondLeft.src = crPages[i + 1]; }
    else { secondLeft.style.display = "none"; secondLeft.removeAttribute("src"); }
  } else {
    end.style.display = "none";
    spread.style.display = "none";
    img.style.display = "block";
    const loader = document.getElementById("pr-page-loader");
    const loaderNum = document.getElementById("pr-page-loader-num");
    const myTok = ++prSeqToken;
    const targetSrc = crPages[i];
    if (loaderNum) loaderNum.textContent = `صفحه ${i + 1} از ${n}`;
    img.onload = null;
    img.onerror = null;
    if (loader) loader.style.display = "flex";

    const probe = new Image();
    probe.onload = () => {
      if (myTok !== prSeqToken) return;
      img.src = targetSrc;
      img.style.opacity = "1";
      if (loader) loader.style.display = "none";
      // Strictly sequential: preload next page ONLY AFTER current page finishes!
      if (crPages[i + 1]) {
        const nextPre = new Image();
        nextPre.src = crPages[i + 1];
      }
    };
    probe.onerror = () => {
      if (myTok !== prSeqToken) return;
      img.src = targetSrc;
      img.style.opacity = "1";
      if (loader) loader.style.display = "none";
    };
    probe.src = targetSrc;
  }
  const txt = i >= n ? "پایان" : `${i + 1} / ${n}`; document.getElementById("reader-counter").textContent = txt; const fp = document.getElementById("pr-float-pill"); if (fp) fp.textContent = txt; const sl = document.getElementById("pr-scrub-lbl"); if (sl) sl.textContent = txt;
  document.getElementById("reader-bar").style.width = (Math.min(i + 1, n) / Math.max(1, n) * 100) + "%";
  if (typeof activeChapterLabel === "number") saveReadingProgress(activeMangaId, activeChapterLabel, Math.min(i, n - 1), n);
}

function crApplyMode() {
  const isScroll = crMode === "scroll";
  document.getElementById("reader-page").style.display = isScroll ? "none" : "block";
  document.getElementById("reader-scroll").style.display = isScroll ? "block" : "none";
  const labels = {
    page: '<i class="fa-solid fa-book-open"></i> تک‌صفحه',
    scroll: '<i class="fa-solid fa-arrows-up-down"></i> عمودی',
    spread: '<i class="fa-solid fa-columns"></i> دوصفحه'
  };
  const isMh = currentManga && (workType(currentManga) === "manhwa" || workType(currentManga) === "manhua");
  const isWideScreen = window.innerWidth >= 860;
  if (!isMh && !isWideScreen && crMode === "spread") {
    crMode = "page";
  }
  const modeBtn = document.getElementById("reader-mode-btn");
  if (modeBtn) {
    modeBtn.style.display = (!isMh && isWideScreen) ? "inline-flex" : "none";
    modeBtn.innerHTML = labels[crMode] || labels.page;
  }
  const autoBtn = document.getElementById("pr-auto-btn");
  if (autoBtn) autoBtn.style.display = isMh ? "inline-flex" : "none";
  if (!isScroll) { prStopAuto(); crShowPage(Math.min(crIdx, crPages.length)); return; }
  const box = document.getElementById("reader-pages"), sc = document.getElementById("reader-scroll");
  if (!crBuilt) {
    const totalP = crPages.length;
    box.innerHTML = crPages.map((p, i) => `
      <div class="pr-page-slot" data-idx="${i}" data-src="${String(p).replace(/"/g, "&quot;")}" style="position:relative;width:100%;min-height:58dvh;background:#04060d;border-bottom:1px solid rgba(148,163,184,.08);display:flex;align-items:center;justify-content:center;">
        <div class="pr-slot-lbl pr-slot-card">
          <div class="pr-spin"></div>
          <div style="font-size:.88rem;font-weight:900;color:#f8fafc;">صفحه ${i + 1} از ${totalP}</div>
          <div class="pr-slot-sub" style="font-size:.74rem;color:var(--work-accent-soft,#93c5fd);">در انتظار بارگذاری...</div>
        </div>
        <img alt="صفحه ${i + 1}" draggable="false" style="display:none;width:100%;height:auto;pointer-events:none;">
      </div>`).join("");
    crBuilt = true;
    prSeqToken++;
    prRunSequentialLoad(crIdx || 0, prSeqToken);
  }
  const total = Math.max(1, crPages.length);
  const initPage = Math.min(total, Math.max(1, crIdx + 1));
  const initTxt = `${initPage} / ${total}`;
  const scrubber = document.getElementById("pr-scrubber");
  if (scrubber) { scrubber.max = String(total); scrubber.value = String(initPage); }
  const sl = document.getElementById("pr-scrub-lbl");
  if (sl) sl.textContent = initTxt;
  const fp = document.getElementById("pr-float-pill");
  if (fp) fp.textContent = initTxt;
  const target = box.children[Math.min(crIdx, total - 1)];
  sc.scrollTop = target ? target.offsetTop : 0;
  sc.dispatchEvent(new Event("scroll"));
}

function prCycleMode() {
  const isMh = currentManga && (workType(currentManga) === "manhwa" || workType(currentManga) === "manhua");
  if (isMh) { crMode = "scroll"; crApplyMode(); return; }
  crMode = crMode === "spread" ? "page" : "spread";
  try { localStorage.setItem("crMode", crMode); } catch (e) {}
  prApplyBgTheme();
  crApplyMode();
}

function openProReaderWithPages(manga, label, pages, startPage) {
  activeChapterLabel = label;
  crPages = pages;
  crIdx = startPage || 0;
  crBuilt = false;
  prHudHidden = false;
  // Auto-switch to seamless vertical webtoon scroll for Manhwa / Manhua
  if (workType(manga) === "manhwa" || workType(manga) === "manhua") {
    crMode = "scroll";
  } else {
    const saved = localStorage.getItem("crMode") || "page";
    crMode = (saved === "spread" && window.innerWidth >= 860) ? "spread" : "page";
  }
  const o = ensureProReader();
  o.classList.remove("pro-reader-hud-hidden");
  o.style.display = "flex";
  document.body.style.overflow = "hidden";
  document.getElementById("reader-title").textContent = `${manga.titleFa} — چپتر ${label}`;
  crApplyMode();
}


/* ---------- v44: Require Login to Read Chapters ---------- */
function isBluLoggedIn() {
  try {
    const raw = localStorage.getItem("bluManga_auth_session_v1");
    if (!raw) return false;
    const s = JSON.parse(raw);
    return Boolean(s && s.access_token && s.user);
  } catch (e) { return false; }
}

function showLoginRequiredModal() {
  let m = document.getElementById("blu-login-gate");
  if (!m) {
    m = document.createElement("div");
    m.id = "blu-login-gate";
    m.style.cssText = "position:fixed;inset:0;z-index:260;background:rgba(3,7,20,.82);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;";
    const nextPath = encodeURIComponent(location.pathname.split("/").pop() + location.search);
    m.innerHTML = `
      <div style="width:min(390px,100%);background:linear-gradient(180deg,#111a33,#0a1020);border:1px solid rgba(96,165,250,.28);border-radius:22px;padding:26px 22px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.6);">
        <div style="width:58px;height:58px;margin:0 auto 14px;border-radius:50%;background:rgba(37,99,235,.2);border:1px solid rgba(96,165,250,.38);display:flex;align-items:center;justify-content:center;color:#60a5fa;font-size:1.45rem;">
          <i class="fa-solid fa-lock"></i>
        </div>
        <h3 style="font-size:1.1rem;font-weight:900;color:#f8fafc;margin-bottom:8px;">ورود برای مطالعه چپتر</h3>
        <p style="font-size:.84rem;color:#94a3b8;line-height:1.7;margin-bottom:18px;">برای خواندن تمام مانگاها و مانهواهای بلو مانگا، ابتدا وارد حساب کاربری خود شوید یا ثبت‌نام کنید.</p>
        <div style="display:grid;gap:10px;">
          <a href="profile.html?next=${nextPath}" class="btn-cta" style="width:100%;justify-content:center;">ورود / ثبت‌نام</a>
          <button type="button" onclick="document.getElementById('blu-login-gate')?.remove()" class="btn-secondary" style="width:100%;justify-content:center;">بستن</button>
        </div>
      </div>`;
    m.addEventListener("click", (ev) => { if (ev.target === m) m.remove(); });
    document.body.appendChild(m);
  }
}

function openProReader(mangaId, chNum, startPage) {
  const m = mangaDatabase.find(x => x.id === mangaId);
  const pages = chapterPages(mangaId, chNum);
  if (!m || !pages || !pages.length) { openSamplePreview(); return; }
  openProReaderWithPages(m, Number(chNum), pages, startPage || 0);
}

function readerStep(dir) {
  if (typeof activeChapterLabel !== "number") { showToast("چپتر دیگری در حالت نمونه نیست"); return; }
  const cfg = MANGA_CHAPTERS[String(activeMangaId)];
  if (!cfg || !cfg.chapters) return;
  const nums = Object.keys(cfg.chapters).map(Number).sort((a, b) => a - b);
  const next = nums[nums.indexOf(activeChapterLabel) + dir];
  if (next === undefined) { showToast(dir > 0 ? "این آخرین چپتر موجود است" : "این اولین چپتر است"); return; }
  openProReader(activeMangaId, next, 0);
}

function closeProReader() {
  prSeqToken++;
  prStopAuto();
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  const o = document.getElementById("reader-overlay");
  if (o) o.style.display = "none";
  document.body.style.overflow = "";
  updateQuickReadUI();
  renderChaptersList();
}

document.addEventListener("keydown", e => {
  const o = document.getElementById("reader-overlay");
  if (!o || o.style.display === "none") return;
  const step = crMode === "spread" ? 2 : 1;
  if (e.key === "ArrowLeft") crShowPage(crIdx + step);
  else if (e.key === "ArrowRight") crShowPage(crIdx - step);
  else if (e.key.toLowerCase() === "f") prToggleFullscreen();
  else if (e.key === "Escape") closeProReader();
});


const PANEL_STRIPS = {
  "1": ["assets/panels/panels-1-a.webp", "assets/panels/panels-1-b.webp"],
  "11": ["assets/panels/panels-1-b.webp", "assets/panels/panels-1-a.webp"]
};

function applyDetailPanels(mangaId) {
  const hero = document.getElementById("detail-hero");
  const host = document.getElementById("detail-panels-in");
  if (!hero || !host) return;
  const key = String(mangaId);

  if (PANEL_STRIPS[key]) {
    const strips = PANEL_STRIPS[key];
    const cols = window.innerWidth < 640 ? 4 : 6;
    let html = "";
    for (let c = 0; c < cols; c++) {
      const src = strips[c % strips.length];
      const offset = -(c * 170);
      const cls = c % 3 === 2 ? "dp-strip is-slow" : (c % 2 ? "dp-strip is-even" : "dp-strip");
      html += `<div class="${cls}" style="background-image:url('${src}');background-position:center ${offset}px"></div>`;
    }
    host.innerHTML = html;
    hero.classList.add("has-panels");
    return;
  }

  if (typeof PANEL_SETS !== "undefined" && Array.isArray(PANEL_SETS[key]) && PANEL_SETS[key].length) {
    const urls = PANEL_SETS[key];
    const cols = window.innerWidth < 640 ? 4 : 6;
    let html = "";
    for (let c = 0; c < cols; c++) {
      html += `<div class="dp-col ${c % 2 ? "is-even" : ""}">`;
      for (let i = 0; i < 8; i++) {
        html += `<img src="${urls[(c * 5 + i * 7) % urls.length]}" alt="" decoding="async" loading="eager">`;
      }
      html += `</div>`;
    }
    host.innerHTML = html;
    hero.classList.add("has-panels");
    return;
  }

  hero.classList.remove("has-panels");
  host.innerHTML = "";
}

/* ---------- Boot ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initDatabase();
  const params = new URLSearchParams(location.search);
  activeMangaId = Number(params.get("id") || 0);
  currentManga = mangaDatabase.find(m => m.id === activeMangaId) || mangaDatabase[0];
  if (!currentManga) return;
  activeMangaId = currentManga.id;

  document.title = `${currentManga.titleFa} | بلو مانگا`;
  document.getElementById("detail-backdrop").style.backgroundImage = `url('${thumbUrl(currentManga.cover)}')`;
  applyDetailPanels(activeMangaId);
  fetch("data/backgrounds.json?t=" + Date.now())
    .then(r => r.ok ? r.json() : null)
    .then(bgMap => {
      if (bgMap && Array.isArray(bgMap[String(activeMangaId)]) && bgMap[String(activeMangaId)].length) {
        PANEL_STRIPS[String(activeMangaId)] = bgMap[String(activeMangaId)];
        applyDetailPanels(activeMangaId);
      }
    })
    .catch(() => {});
  const dCoverEl = document.getElementById("d-cover");
  dCoverEl.crossOrigin = "anonymous";
  dCoverEl.src = cv(currentManga.cover);
  applyAdaptiveAccentColor(dCoverEl);
  document.getElementById("d-cover").alt = currentManga.titleFa;
  const dTypeEl = document.getElementById("d-type");
  if (dTypeEl) {
    const t = workType(currentManga);
    dTypeEl.textContent = workTypeFullLabel(currentManga);
    dTypeEl.className = "pill " + (t === "manhwa" ? "pill-manhwa" : t === "manhua" ? "pill-manhua" : "pill-brand");
  }
  document.getElementById("d-status").textContent = currentManga.status || "";
  document.getElementById("d-year").textContent = String(currentManga.year || "");
  document.getElementById("d-rating").textContent = `★ ${currentManga.rating}`;
  document.getElementById("d-title-fa").textContent = currentManga.titleFa;
  document.getElementById("d-title-en").textContent = `${currentManga.titleEn || ""} · ${currentManga.jpTitle || ""}`;
  document.getElementById("d-author").textContent = currentManga.author || "";
  document.getElementById("d-genres").innerHTML = (currentManga.genres || []).map(g => `<span class="pill">${g}</span>`).join("");
  document.getElementById("d-synopsis").textContent = currentManga.synopsis || "";
  const qEl = document.getElementById("d-quote"); if (qEl) qEl.textContent = currentManga.quote || "";
  document.getElementById("d-jp").textContent = currentManga.jpTitle || "—";
  document.getElementById("d-mag").textContent = currentManga.magazine || "—";
  document.getElementById("d-main-genre").textContent = currentManga.mainGenre || "—";
  document.getElementById("d-ch-count").textContent = `${currentManga.chaptersCount || 1} چپتر`;

  updateDetailBookmarkUI();
  renderComments();
  renderSimilar();

  const tab = params.get("tab");
  if (tab === "chapters" || tab === "comments") switchTab(tab);

  fetch("data/chapters.json?t=" + Date.now())
    .then(r => r.ok ? r.json() : {})
    .then(j => {
      MANGA_CHAPTERS = j || {};
      renderChaptersList();
      const resCh = params.get("resume");
      if (resCh) openProReader(activeMangaId, Number(resCh), Number(params.get("page") || 0));
    })
    .catch(() => { renderChaptersList(); });
});

/* ---------- v48: Real Supabase Views (#2), Shelf Categories (#7), Story Card (#10) ---------- */
async function trackAndShowMangaViews(mangaId) {
  const id = Number(mangaId);
  if (!id || typeof SB_URL === "undefined") return;
  const sessKey = "blu_viewed_" + id;
  let views = null;
  try {
    if (!sessionStorage.getItem(sessKey)) {
      const res = await fetch(`${SB_URL}/rest/v1/rpc/increment_manga_view`, {
        method: "POST",
        headers: { apikey: SB_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ p_manga_id: id })
      });
      if (res.ok) {
        views = await res.json();
        sessionStorage.setItem(sessKey, "1");
      }
    }
    if (views == null) {
      const res = await fetch(
        `${SB_URL}/rest/v1/manga_views?manga_id=eq.${id}&select=views`,
        { headers: { apikey: SB_KEY }, cache: "no-store" }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows[0]) views = rows[0].views;
      }
    }
  } catch (e) {}
  if (views != null && Number(views) > 0) {
    const meta = document.getElementById("d-meta");
    if (meta && !document.getElementById("d-views-pill")) {
      const sp = document.createElement("span");
      sp.id = "d-views-pill";
      sp.className = "pill pill-soft";
      sp.innerHTML = `<i class="fa-regular fa-eye" style="margin-left:4px;color:#60a5fa;"></i>${fmtViewsCount(views)} بازدید`;
      meta.appendChild(sp);
    }
  }
}

function renderShelfStatusPills() {
  const host = document.getElementById("d-shelf-row");
  if (!host || !currentManga || typeof getShelfStatusMap !== "function") return;
  const cur = getShelfStatusMap()[String(currentManga.id)] || "";
  const opts = [
    { key: "reading", label: "در حال خواندن", icon: "fa-book-open" },
    { key: "plan", label: "بعداً می‌خوانم", icon: "fa-clock" },
    { key: "done", label: "تمام‌شده", icon: "fa-check" }
  ];
  host.innerHTML = opts.map(o => {
    const active = cur === o.key;
    return `<button type="button" onclick="pickDetailShelfStatus('${o.key}')" style="padding:6px 12px;border-radius:999px;font-family:inherit;font-size:.74rem;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:6px;background:${active ? "rgba(37,99,235,0.28)" : "rgba(255,255,255,0.05)"};border:1px solid ${active ? "rgba(147,197,253,0.55)" : "rgba(148,163,184,0.2)"};color:${active ? "#e0f2fe" : "#94a3b8"};backdrop-filter:blur(8px);"><i class="fa-solid ${o.icon}"></i><span>${o.label}</span></button>`;
  }).join("");
}

function pickDetailShelfStatus(status) {
  if (!currentManga || typeof setMangaShelfStatus !== "function") return;
  const cur = getShelfStatusMap()[String(currentManga.id)] || "";
  const next = cur === status ? "" : status;
  setMangaShelfStatus(currentManga.id, next);
  renderShelfStatusPills();
  if (typeof updateBookmarkUI === "function") updateBookmarkUI();
  const labels = { reading: "در حال خواندن", plan: "بعداً می‌خوانم", done: "تمام‌شده" };
  showToast(next ? `در دسته «${labels[next]}» ذخیره شد ✓` : "از دسته‌بندی خارج شد");
}

async function openStoryCardModal() {
  if (!currentManga) return;
  showToast("در حال ساخت کارت استوری...");
  const m = currentManga;
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");

  // 1. Deep OLED Cinema Background
  const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1920);
  bgGrad.addColorStop(0, "#071330");
  bgGrad.addColorStop(0.5, "#030714");
  bgGrad.addColorStop(1, "#09193c");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1920);

  // Load cover image
  const img = await new Promise(resolve => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = cv(m.cover);
  });

  if (img) {
    // Blurred atmospheric cover backdrop
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.filter = "blur(36px) saturate(1.3)";
    const scale = Math.max(1080 / img.width, 1920 / img.height);
    const bw = img.width * scale;
    const bh = img.height * scale;
    ctx.drawImage(img, (1080 - bw) / 2, (1920 - bh) / 2, bw, bh);
    ctx.restore();
  }

  // Dark vignette overlay
  const vig = ctx.createLinearGradient(0, 0, 0, 1920);
  vig.addColorStop(0, "rgba(3,7,20,0.45)");
  vig.addColorStop(0.55, "rgba(3,7,20,0.55)");
  vig.addColorStop(1, "rgba(3,7,20,0.96)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 1080, 1920);

  // Top brand badge
  ctx.fillStyle = "rgba(37,99,235,0.22)";
  ctx.strokeStyle = "rgba(147,197,253,0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(350, 110, 380, 74, 37);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e0f2fe";
  ctx.font = "900 34px Vazirmatn, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("BLU MANGA · بلو مانگا", 540, 159);

  // Framed Poster Cover
  const px = 215, py = 250, pw = 650, ph = 940;
  ctx.save();
  ctx.shadowColor = "rgba(37,99,235,0.45)";
  ctx.shadowBlur = 70;
  ctx.fillStyle = "#0b1328";
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 42);
  ctx.fill();
  ctx.restore();

  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 42);
    ctx.clip();
    const s = Math.max(pw / img.width, ph / img.height);
    const dw = img.width * s, dh = img.height * s;
    ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
    ctx.restore();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 42);
  ctx.stroke();

  // Rating & Genre Pills
  ctx.fillStyle = "rgba(245,158,11,0.22)";
  ctx.strokeStyle = "rgba(251,191,36,0.5)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(240, 1245, 220, 62, 31);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fde68a";
  ctx.font = "900 32px Vazirmatn, sans-serif";
  ctx.fillText(`★ ${m.rating || "9.0"}`, 350, 1288);

  ctx.fillStyle = "rgba(59,130,246,0.22)";
  ctx.strokeStyle = "rgba(96,165,250,0.45)";
  ctx.beginPath();
  ctx.roundRect(490, 1245, 350, 62, 31);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#dbeafe";
  ctx.font = "800 30px Vazirmatn, sans-serif";
  ctx.fillText(String(m.mainGenre || "مانگا").slice(0, 18), 665, 1287);

  // Persian Title + English Subtitle
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 72px Vazirmatn, sans-serif";
  ctx.fillText(String(m.titleFa || "").slice(0, 26), 540, 1415);

  ctx.fillStyle = "#93c5fd";
  ctx.font = "700 36px sans-serif";
  ctx.fillText(String(m.titleEn || "").slice(0, 38), 540, 1485);

  // Bottom CTA Bar
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.strokeStyle = "rgba(147,197,253,0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(140, 1640, 800, 140, 32);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 40px Vazirmatn, sans-serif";
  ctx.fillText("مطالعه آنلاین در بلو مانگا", 540, 1702);
  ctx.fillStyle = "#60a5fa";
  ctx.font = "900 38px monospace";
  ctx.fillText("BLUEMANGA.IR", 540, 1754);

  const dataUrl = canvas.toDataURL("image/png");
  let modal = document.getElementById("blu-story-modal");
  if (modal) modal.remove();
  modal = document.createElement("div");
  modal.id = "blu-story-modal";
  modal.style.cssText = "position:fixed;inset:0;z-index:270;background:rgba(3,7,20,.88);backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:16px;";
  modal.innerHTML = `
    <div style="width:min(360px,100%);background:#0b1328;border:1px solid rgba(96,165,250,.3);border-radius:22px;padding:16px;display:flex;flex-direction:column;gap:12px;max-height:92dvh;">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <strong style="font-size:.95rem;color:#f8fafc;">کارت استوری آماده شد</strong>
        <button type="button" onclick="document.getElementById('blu-story-modal')?.remove()" style="color:#94a3b8;padding:4px 8px;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <img src="${dataUrl}" alt="کارت استوری" style="width:100%;max-height:58dvh;object-fit:contain;border-radius:14px;border:1px solid rgba(148,163,184,.2);" />
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <a href="${dataUrl}" download="bluemanga-story-${m.id}.png" class="btn-cta" style="justify-content:center;font-size:.82rem;">دانلود استوری</a>
        <button type="button" id="blu-story-share-btn" class="btn-secondary" style="justify-content:center;font-size:.82rem;">اشتراک‌گذاری</button>
      </div>
    </div>`;
  modal.addEventListener("click", ev => { if (ev.target === modal) modal.remove(); });
  document.body.appendChild(modal);

  document.getElementById("blu-story-share-btn")?.addEventListener("click", async () => {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], `bluemanga-story-${m.id}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: m.titleFa, text: `${m.titleFa} در بلو مانگا: https://bluemanga.ir` });
        return;
      }
    } catch (e) {}
    showToast("برای اشتراک، دکمه دانلود استوری را بزنید");
  });
}
