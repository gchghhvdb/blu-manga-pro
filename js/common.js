
/* ---------- v69: Clean Slug URLs (manga?one-piece & profile) ---------- */
function mangaSlug(m) {
  const raw = String((m && (m.slug || m.titleEn || m.titleFa)) || "").toLowerCase();
  const s = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || ("work-" + (m && m.id != null ? m.id : "1"));
}

function mangaUrl(m, opts) {
  const slug = mangaSlug(m);
  const qs = [];
  if (opts && opts.tab && opts.tab !== "info") qs.push("tab=" + encodeURIComponent(opts.tab));
  if (opts && opts.resume != null) qs.push("resume=" + encodeURIComponent(opts.resume));
  if (opts && opts.page != null) qs.push("page=" + encodeURIComponent(opts.page));
  return "manga?" + slug + (qs.length ? "&" + qs.join("&") : "");
}

// Blu Manga — Core State, Reading History, Spotlight Search, Tools/Backup & PWA
const DB_KEY = "blueManga_db_v4";
const BM_KEY = "blueManga_bookmarks_v1";
const HIST_KEY = "blueManga_history_v2";
const READ_KEY = "blueManga_readChapters_v2";
const BLU_LOCAL_TS_KEY = "bluManga_local_updated_v1";
function markBluLocalUpdated() {
  try { localStorage.setItem(BLU_LOCAL_TS_KEY, String(Date.now())); } catch (e) {}
}

let mangaDatabase = [];
let bookmarkedIds = [];

function cv(f) {
  if (!f) return "assets/covers/446996.jpg";
  if (/^(https?:|data:|blob:|assets\/|\/)/.test(f)) return f;
  if (f.startsWith("panel_")) return "assets/panels/" + f;
  return "assets/covers/" + f;
}
function thumbUrl(f) {
  if (!f || /^(https?:|data:|blob:)/.test(f)) return cv(f);
  const base = f.replace(/^assets\/covers\//, "").replace(/\.[^.]+$/, "");
  return "assets/thumbs/" + base + ".webp";
}


function workType(m) {
  const t = String((m && m.type) || "manga").toLowerCase();
  if (t === "manhwa" || t === "manhua") return t;
  return "manga";
}
function workTypeLabel(m) {
  const t = workType(m);
  return t === "manhwa" ? "مانهوا" : t === "manhua" ? "مانها" : "مانگا";
}
function workTypeFullLabel(m) {
  const t = workType(m);
  return t === "manhwa" ? "مانهوا کره‌ای" : t === "manhua" ? "مانها چینی" : "مانگا ژاپنی";
}
function workTypePillHtml(m) {
  const t = workType(m);
  const cls = t === "manhwa" ? "pill-manhwa" : t === "manhua" ? "pill-manhua" : "pill-brand";
  return `<span class="pill ${cls}">${workTypeLabel(m)}</span>`;
}

function initDatabase() {
  const base = JSON.parse(JSON.stringify(initialMangaList || []));
  try {
    const saved = JSON.parse(localStorage.getItem(DB_KEY) || "null");
    if (Array.isArray(saved) && saved.length) {
      const savedById = new Map(saved.map(x => [String(x.id), x]));
      base.forEach(m => {
        const old = savedById.get(String(m.id));
        if (old && Array.isArray(old.comments) && old.comments.length > (m.comments ? m.comments.length : 0)) {
          m.comments = old.comments;
        }
      });
    }
  } catch (e) {}
  mangaDatabase = base;
  try {
    bookmarkedIds = JSON.parse(localStorage.getItem(BM_KEY) || "[]");
  } catch (e) {
    bookmarkedIds = [];
  }
  updateBookmarkBadge();
}

function persistDatabase() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(mangaDatabase)); } catch (e) {}
}

function updateBookmarkBadge() {
  const b = document.getElementById("bookmark-count-badge");
  if (b) b.textContent = String(bookmarkedIds.length);
}

function toggleBookmark(id, ev) {
  if (ev) ev.stopPropagation();
  const idx = bookmarkedIds.indexOf(id);
  if (idx >= 0) {
    bookmarkedIds.splice(idx, 1);
    showToast("از لیست مطالعه حذف شد");
  } else {
    bookmarkedIds.push(id);
    showToast("به لیست مطالعه اضافه شد");
  }
  try { localStorage.setItem(BM_KEY, JSON.stringify(bookmarkedIds)); } catch (e) {}
  markBluLocalUpdated();
  if (typeof scheduleBluCloudSync === "function") scheduleBluCloudSync(true);
  updateBookmarkBadge();
  if (typeof renderArchive === "function") renderArchive();
  if (typeof updateDetailBookmarkUI === "function") updateDetailBookmarkUI();
}

function getReadingHistory() {
  try { return JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch (e) { return []; }
}

function getReadChaptersMap() {
  try { return JSON.parse(localStorage.getItem(READ_KEY) || "{}"); } catch (e) { return {}; }
}

function isBluUserLoggedIn() {
  try {
    const raw = localStorage.getItem("bluManga_auth_session_v1");
    if (!raw) return false;
    const s = JSON.parse(raw);
    return Boolean(s && s.access_token && s.user && s.user.id);
  } catch (e) { return false; }
}

function clearLocalUserReadingData() {
  try {
    localStorage.removeItem(HIST_KEY);
    localStorage.removeItem(READ_KEY);
    localStorage.removeItem(BM_KEY);
    localStorage.removeItem(SHELF_KEY);
    localStorage.removeItem(BLU_AVATAR_CACHE_KEY);
    localStorage.removeItem("blu_comment_name");
    localStorage.removeItem("bluManga_synced_uid_v1");
    localStorage.removeItem(BLU_LOCAL_TS_KEY);
  } catch (e) {}
  bookmarkedIds = [];
  if (typeof updateBookmarkBadge === "function") updateBookmarkBadge();
}

function saveReadingProgress(mangaId, chapterNum, pageIdx, totalPages) {
  if (!isBluUserLoggedIn()) return;
  try {
    const list = getReadingHistory().filter(x => x.mangaId !== mangaId);
    const pct = totalPages > 0 ? Math.min(100, Math.max(5, Math.round(((pageIdx + 1) / totalPages) * 100))) : 100;
    list.unshift({ mangaId, chapterNum, pageIdx, totalPages, pct, updatedAt: Date.now() });
    localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, 12)));

    if (typeof chapterNum === "number") {
      const map = getReadChaptersMap();
      if (!map[mangaId]) map[mangaId] = [];
      if (!map[mangaId].includes(chapterNum)) {
        map[mangaId].push(chapterNum);
        localStorage.setItem(READ_KEY, JSON.stringify(map));
      }
    }
    markBluLocalUpdated();
    if (typeof scheduleBluCloudSync === "function") scheduleBluCloudSync(false);
  } catch (e) {}
}

function removeHistoryItem(mangaId, ev) {
  if (ev) ev.stopPropagation();
  const list = getReadingHistory().filter(x => x.mangaId !== mangaId);
  try { localStorage.setItem(HIST_KEY, JSON.stringify(list)); } catch (e) {}
  markBluLocalUpdated();
  if (typeof renderContinueReading === "function") renderContinueReading();
  if (typeof scheduleBluCloudSync === "function") scheduleBluCloudSync(true);
  showToast("از ادامه مطالعه حذف شد");
}

let _toastTimer;
function showToast(msg) {
  const box = document.getElementById("toast-box");
  if (!box) return;
  box.textContent = msg;
  box.classList.add("is-show");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => box.classList.remove("is-show"), 2200);
}

function openRandomManga() {
  if (!mangaDatabase.length) return;
  const pick = mangaDatabase[Math.floor(Math.random() * mangaDatabase.length)];
  showToast("پیشنهاد شانسی: " + pick.titleFa);
  setTimeout(() => { location.href = mangaUrl(pick); }, 260);
}

/* ---------- Spotlight Command Palette ---------- */
let _spotIdx = 0;
function ensureSpotlight() {
  let el = document.getElementById("spotlight-modal");
  if (el) return el;
  el = document.createElement("div");
  el.id = "spotlight-modal";
  el.className = "modal-backdrop";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "جستجوی سریع");
  el.innerHTML = `
    <div class="modal-panel" onclick="event.stopPropagation()">
      <div style="display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--border-subtle);">
        <i class="fa-solid fa-magnifying-glass" style="color:var(--color-primary-hover);"></i>
        <input id="spot-input" type="search" placeholder="نام فارسی، انگلیسی، ژاپنی یا نویسنده..." style="flex:1;background:transparent;border:0;color:#fff;font-family:inherit;font-size:.94rem;outline:none;" />
        <button type="button" onclick="closeSpotlight()" class="pill" style="cursor:pointer;">ESC</button>
      </div>
      <div id="spot-filters" class="spot-filters">
        <button type="button" class="spot-chip is-active" onclick="setSpotFilter('all', this)">همه</button>
        <button type="button" class="spot-chip" onclick="setSpotFilter('manga', this)">مانگا</button>
        <button type="button" class="spot-chip" onclick="setSpotFilter('manhwa', this)">مانهوا</button>
      </div>
      <div id="spot-results" style="padding:10px;max-height:54dvh;overflow-y:auto;display:grid;gap:4px;"></div>
      <div style="padding:10px 16px;border-top:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;font-size:.76rem;color:var(--text-secondary);">
        <span>میانبر: / یا Ctrl+K</span>
        <button type="button" onclick="closeSpotlight();openRandomManga()" style="color:#60a5fa;font-weight:700;">شانسی چی بخونم؟</button>
      </div>
    </div>`;
  el.addEventListener("click", closeSpotlight);
  document.body.appendChild(el);
  const inp = el.querySelector("#spot-input");
  inp.addEventListener("input", () => { _spotIdx = 0; renderSpotlight(inp.value); });
  inp.addEventListener("keydown", e => {
    const rows = el.querySelectorAll(".spotlight-row");
    if (e.key === "ArrowDown") { e.preventDefault(); _spotIdx = Math.min(rows.length - 1, _spotIdx + 1); renderSpotlight(inp.value); }
    else if (e.key === "ArrowUp") { e.preventDefault(); _spotIdx = Math.max(0, _spotIdx - 1); renderSpotlight(inp.value); }
    else if (e.key === "Enter" && rows[_spotIdx]) { e.preventDefault(); rows[_spotIdx].click(); }
  });
  return el;
}

let _spotType = "all";
let _spotLatestMap = null;

function setSpotFilter(type, btn) {
  _spotType = type;
  document.querySelectorAll("#spot-filters .spot-chip").forEach(b => b.classList.remove("is-active"));
  if (btn) btn.classList.add("is-active");
  _spotIdx = 0;
  renderSpotlight(document.getElementById("spot-input")?.value || "");
}

function ensureSpotChapters() {
  if (_spotLatestMap !== null) return;
  _spotLatestMap = {};
  fetch("data/chapters.json?t=" + Date.now())
    .then(r => r.ok ? r.json() : {})
    .then(data => {
      Object.entries(data || {}).forEach(([id, cfg]) => {
        if (!cfg || !cfg.chapters) return;
        const real = Object.keys(cfg.chapters).filter(k => {
          const v = cfg.chapters[k];
          return !Array.isArray(v) || v.some(p => (String(p).startsWith("chapters/") || String(p).includes("/chapters/") || String(p).startsWith("https://")));
        });
        if (real.length) {
          _spotLatestMap[String(id)] = real.reduce((a, b) => (Number(b) > Number(a) ? b : a), real[0]);
        }
      });
      const modal = document.getElementById("spotlight-modal");
      if (modal && modal.classList.contains("is-open")) {
        renderSpotlight(document.getElementById("spot-input")?.value || "");
      }
    })
    .catch(() => {});
}

function renderSpotlight(q) {
  const box = document.getElementById("spot-results");
  if (!box) return;
  ensureSpotChapters();
  const term = (q || "").trim().toLowerCase();
  const list = mangaDatabase.filter(m => {
    if (_spotType !== "all" && workType(m) !== _spotType) return false;
    if (!term) return true;
    return (
      (m.titleFa || "").toLowerCase().includes(term) ||
      (m.titleEn || "").toLowerCase().includes(term) ||
      (m.jpTitle || "").toLowerCase().includes(term) ||
      (m.author || "").toLowerCase().includes(term) ||
      (m.mainGenre || "").toLowerCase().includes(term)
    );
  }).slice(0, 8);

  if (!list.length) {
    box.innerHTML = '<div style="padding:28px;text-align:center;color:var(--text-secondary);font-size:.84rem;">نتیجه‌ای پیدا نشد.</div>';
    return;
  }
  box.innerHTML = list.map((m, i) => {
    const latest = _spotLatestMap && _spotLatestMap[String(m.id)];
    return `
    <button type="button" onclick="location.href='${mangaUrl(m)}'" class="spotlight-row ${i === _spotIdx ? "is-selected" : ""}">
      <img src="${cv(m.cover)}" alt="" style="width:40px;height:56px;border-radius:8px;object-fit:cover;flex:none;" />
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;gap:6px;">
          <span style="font-size:.88rem;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.titleFa}</span>
          ${workTypePillHtml(m)}
        </div>
        <div style="font-size:.73rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${m.mainGenre}${latest ? ` · چپتر ${latest}` : ""}</div>
      </div>
      <span class="pill pill-gold" style="flex:none;">★ ${m.rating}</span>
    </button>`;
  }).join("");
}

function openSpotlight() {
  const el = ensureSpotlight();
  el.classList.add("is-open");
  const inp = el.querySelector("#spot-input");
  inp.value = "";
  _spotIdx = 0;
  renderSpotlight("");
  setTimeout(() => inp.focus(), 40);
}
function closeSpotlight() {
  const el = document.getElementById("spotlight-modal");
  if (el) el.classList.remove("is-open");
}

/* ---------- Tools, Stats & Backup Modal (Replaces cluttered header buttons) ---------- */
function ensureToolsModal() {
  let el = document.getElementById("tools-modal");
  if (el) return el;
  el = document.createElement("div");
  el.id = "tools-modal";
  el.className = "modal-backdrop";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "امکانات و آمار مطالعه");
  el.innerHTML = `
    <div class="modal-panel" style="padding:22px;display:grid;gap:18px;" onclick="event.stopPropagation()">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <h3 style="font-size:1.1rem;font-weight:900;">امکانات و پروفایل مطالعه</h3>
        <button type="button" onclick="closeToolsModal()" class="icon-square" aria-label="بستن"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div id="tools-stats" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center;"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <button type="button" onclick="closeToolsModal();openRandomManga()" class="btn-secondary"><i class="fa-solid fa-dice"></i><span>پیشنهاد شانسی</span></button>
        <button type="button" onclick="installBluApp()" class="btn-secondary"><i class="fa-solid fa-mobile-screen-button"></i><span>نصب اپلیکیشن</span></button>
      </div>
      <div style="padding-top:12px;border-top:1px solid var(--border-subtle);display:flex;flex-wrap:wrap;gap:10px;">
        <button type="button" onclick="exportFullBackup()" class="btn-cta" style="flex:1;"><i class="fa-solid fa-download"></i><span>دانلود بکاپ JSON</span></button>
        <label class="btn-secondary" style="flex:1;cursor:pointer;">
          <i class="fa-solid fa-upload"></i><span>بازیابی بکاپ</span>
          <input type="file" accept=".json" hidden onchange="importFullBackup(this.files[0])" />
        </label>
      </div>
    </div>`;
  el.addEventListener("click", closeToolsModal);
  document.body.appendChild(el);
  return el;
}

function openToolsModal() {
  const el = ensureToolsModal();
  const hist = getReadingHistory();
  const totalCh = Object.values(getReadChaptersMap()).reduce((s, a) => s + a.length, 0);
  el.querySelector("#tools-stats").innerHTML = `
    <div style="padding:12px;border-radius:12px;background:var(--bg-void);border:1px solid var(--border-subtle);">
      <div style="font-size:1.35rem;font-weight:900;color:#60a5fa;">${bookmarkedIds.length}</div>
      <div style="font-size:.72rem;color:var(--text-secondary);">لیست مطالعه</div>
    </div>
    <div style="padding:12px;border-radius:12px;background:var(--bg-void);border:1px solid var(--border-subtle);">
      <div style="font-size:1.35rem;font-weight:900;color:#fff;">${hist.length}</div>
      <div style="font-size:.72rem;color:var(--text-secondary);">در حال مطالعه</div>
    </div>
    <div style="padding:12px;border-radius:12px;background:var(--bg-void);border:1px solid var(--border-subtle);">
      <div style="font-size:1.35rem;font-weight:900;color:#fcd34d;">${totalCh}</div>
      <div style="font-size:.72rem;color:var(--text-secondary);">چپتر خوانده‌شده</div>
    </div>`;
  el.classList.add("is-open");
}
function closeToolsModal() {
  const el = document.getElementById("tools-modal");
  if (el) el.classList.remove("is-open");
}

function exportFullBackup() {
  const payload = {
    version: 4,
    exportedAt: new Date().toISOString(),
    bookmarks: bookmarkedIds,
    history: getReadingHistory(),
    readChapters: getReadChaptersMap(),
    customManga: mangaDatabase.filter(m => m.id >= 1000)
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  a.download = "blu-manga-backup.json";
  a.click();
  showToast("فایل بکاپ دانلود شد");
}

function importFullBackup(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (Array.isArray(d.bookmarks)) localStorage.setItem(BM_KEY, JSON.stringify(d.bookmarks));
      if (Array.isArray(d.history)) localStorage.setItem(HIST_KEY, JSON.stringify(d.history));
      if (d.readChapters) localStorage.setItem(READ_KEY, JSON.stringify(d.readChapters));
      showToast("بکاپ بازیابی شد؛ در حال بازنشانی...");
      setTimeout(() => location.reload(), 650);
    } catch (e) {
      showToast("فایل بکاپ معتبر نیست");
    }
  };
  r.readAsText(file);
}

/* ---------- PWA Install & Scroll Progress ---------- */
let _deferredPrompt = null;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  _deferredPrompt = e;
  if (sessionStorage.getItem("pwaBannerDismissed") === "1") return;
  if (document.getElementById("pwa-install-banner")) return;
  const b = document.createElement("div");
  b.id = "pwa-install-banner";
  b.className = "pwa-banner";
  b.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
      <span class="brand-mark" style="width:34px;height:34px;font-size:.95rem;flex:none;">青</span>
      <div style="min-width:0;">
        <div style="font-size:.84rem;font-weight:800;color:#fff;">نصب اپلیکیشن بلو مانگا</div>
        <div style="font-size:.72rem;color:var(--text-secondary);">اجرای سریع و تمام‌صفحه روی گوشی</div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:6px;flex:none;">
      <button type="button" onclick="installBluApp()" class="btn-cta" style="min-height:36px;padding:0 12px;font-size:.76rem;">نصب</button>
      <button type="button" onclick="sessionStorage.setItem('pwaBannerDismissed','1');this.closest('.pwa-banner').remove()" class="icon-square" style="width:34px;height:34px;" aria-label="بستن"><i class="fa-solid fa-xmark"></i></button>
    </div>`;
  document.body.appendChild(b);
});
function installBluApp() {
  if (!_deferredPrompt) {
    showToast("از منوی کروم (⋮) گزینه Add to Home screen را بزنید");
    return;
  }
  _deferredPrompt.prompt();
  _deferredPrompt.userChoice.finally(() => { _deferredPrompt = null; });
}
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

let _lastScrollY = window.scrollY || 0;
let _scrollRaf = false;
let _barsHidden = false;

window.addEventListener("scroll", () => {
  if (_scrollRaf) return;
  _scrollRaf = true;
  requestAnimationFrame(() => {
    _scrollRaf = false;
    const h = document.documentElement;
    const y = Math.max(0, window.scrollY || h.scrollTop || 0);
    const pct = (y / Math.max(1, h.scrollHeight - h.clientHeight)) * 100;
    const bar = document.getElementById("scroll-bar");
    if (bar) bar.style.width = Math.min(100, pct) + "%";

    // Paired Chrome-style auto-hide for top header + bottom mobile tabbar (skip on admin.html)
    if (!/admin\.html/i.test(location.pathname)) {
      const delta = y - _lastScrollY;
      if (y < 48) {
        if (_barsHidden) { _barsHidden = false; document.body.classList.remove("bars-hidden"); }
      } else if (delta > 7 && y > 64) {
        if (!_barsHidden) { _barsHidden = true; document.body.classList.add("bars-hidden"); }
      } else if (delta < -6) {
        if (_barsHidden) { _barsHidden = false; document.body.classList.remove("bars-hidden"); }
      }
    }
    _lastScrollY = y;
  });
}, { passive: true });

document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSpotlight(); }
  else if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) { e.preventDefault(); openSpotlight(); }
  else if (e.key === "Escape") { closeSpotlight(); closeToolsModal(); }
});


/* ---------- v48: Shelf Status Categories, Header User Avatar & View Formatter ---------- */
const SHELF_KEY = "bluManga_shelf_status_v1";
const BLU_AVATAR_CACHE_KEY = "bluManga_avatar_v1";

function getShelfStatusMap() {
  try { return JSON.parse(localStorage.getItem(SHELF_KEY) || "{}"); } catch (e) { return {}; }
}

function setMangaShelfStatus(mangaId, status) {
  const map = getShelfStatusMap();
  const k = String(mangaId);
  if (!status) delete map[k];
  else {
    map[k] = status;
    if (!bookmarkedIds.includes(Number(mangaId))) {
      bookmarkedIds.push(Number(mangaId));
      try { localStorage.setItem(BM_KEY, JSON.stringify(bookmarkedIds)); } catch (e) {}
  if (typeof scheduleBluCloudSync === "function") scheduleBluCloudSync();
      updateBookmarkBadge();
    }
  }
  try { localStorage.setItem(SHELF_KEY, JSON.stringify(map)); } catch (e) {}
  markBluLocalUpdated();
  if (typeof scheduleBluCloudSync === "function") scheduleBluCloudSync(true);
  return map;
}

function fmtViewsCount(n) {
  const v = Number(n) || 0;
  if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(v);
}

function hydrateHeaderProfileAvatar() {
  try {
    const rawSess = localStorage.getItem("bluManga_auth_session_v1");
    if (!rawSess) return;
    const sess = JSON.parse(rawSess);
    if (!sess || !sess.user) return;
    const av = localStorage.getItem(BLU_AVATAR_CACHE_KEY) || "";
    const dname = localStorage.getItem("blu_comment_name") || sess.user.user_metadata?.display_name || "پروفایل";
    document.querySelectorAll('a.header-search-btn[href="profile"], a.header-search-btn[href="profile.html"]').forEach(btn => {
      if (av) {
        btn.innerHTML = `<img src="${av.replace(/"/g, "&quot;")}" alt="${dname.replace(/"/g, "&quot;")}" style="width:28px;height:28px;border-radius:9px;object-fit:cover;border:1.5px solid #60a5fa;box-shadow:0 0 10px rgba(59,130,246,.4);" /><span class="header-search-label">${dname.replace(/</g, "&lt;")}</span>`;
      } else {
        btn.innerHTML = `<i class="fa-solid fa-user-check" style="color:#60a5fa;" aria-hidden="true"></i><span class="header-search-label">${dname.replace(/</g, "&lt;")}</span>`;
      }
    });
  } catch (e) {}
}

document.addEventListener("DOMContentLoaded", hydrateHeaderProfileAvatar);


/* ---------- v71: Deletion-Safe Instant Cloud Sync & Account-Isolated Pull (Supabase) ---------- */
let _bluSyncTimer = null;
function scheduleBluCloudSync(immediate) {
  if (_bluSyncTimer) clearTimeout(_bluSyncTimer);
  const delay = immediate ? 80 : 1000;
  _bluSyncTimer = setTimeout(async () => {
    try {
      const raw = localStorage.getItem("bluManga_auth_session_v1");
      if (!raw) return;
      const sess = JSON.parse(raw);
      if (!sess || !sess.user || !sess.user.id || !sess.access_token) return;

      const sbUrl = "https://heozduhefvdrbqutcigx.supabase.co";
      const sbKey = "sb_publishable_lgKxpuF3aYr-WeBQAYLPGA_k7axljBm";
      let token = sess.access_token;
      const nowSec = Math.floor(Date.now() / 1000);
      if (sess.refresh_token && sess.expires_at && sess.expires_at - nowSec < 120) {
        const rr = await fetch(`${sbUrl}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: { apikey: sbKey, "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: sess.refresh_token })
        });
        if (rr.ok) {
          const nd = await rr.json();
          token = nd.access_token;
          sess.access_token = nd.access_token;
          sess.refresh_token = nd.refresh_token;
          sess.expires_at = nd.expires_at || (nowSec + (nd.expires_in || 3600));
          localStorage.setItem("bluManga_auth_session_v1", JSON.stringify(sess));
        }
      }

      const nowIso = new Date().toISOString();
      const payload = {
        user_id: sess.user.id,
        bookmarks: Array.isArray(bookmarkedIds) ? bookmarkedIds : [],
        reading_history: getReadingHistory(),
        read_chapters: getReadChaptersMap(),
        shelf_status: getShelfStatusMap(),
        updated_at: nowIso
      };
      const savedName = localStorage.getItem("blu_comment_name");
      if (savedName) payload.display_name = savedName;
      const savedAv = localStorage.getItem("bluManga_avatar_v1");
      if (savedAv) payload.avatar_url = savedAv;

      const res = await fetch(`${sbUrl}/rest/v1/user_profiles?on_conflict=user_id`, {
        method: "POST",
        keepalive: true,
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates"
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        localStorage.setItem("bluManga_synced_uid_v1", String(sess.user.id));
        localStorage.setItem(BLU_LOCAL_TS_KEY, String(Date.parse(nowIso)));
      }
    } catch (e) {}
  }, delay);
}

async function pullBluCloudProfileOnLoad() {
  try {
    // profile.js handles its own full profile sync on /profile
    if (/\/profile(?:\.html)?$/i.test(location.pathname)) return;
    const raw = localStorage.getItem("bluManga_auth_session_v1");
    if (!raw) return;
    const sess = JSON.parse(raw);
    if (!sess || !sess.user || !sess.user.id || !sess.access_token) return;

    const uid = String(sess.user.id);
    const prevUid = localStorage.getItem("bluManga_synced_uid_v1") || "";
    const switchedAccount = !prevUid || prevUid !== uid;
    if (switchedAccount) {
      localStorage.removeItem(HIST_KEY);
      localStorage.removeItem(READ_KEY);
      localStorage.removeItem(BM_KEY);
      localStorage.removeItem(SHELF_KEY);
      localStorage.removeItem(BLU_LOCAL_TS_KEY);
      bookmarkedIds = [];
    }

    const sbUrl = "https://heozduhefvdrbqutcigx.supabase.co";
    const sbKey = "sb_publishable_lgKxpuF3aYr-WeBQAYLPGA_k7axljBm";
    let token = sess.access_token;
    const nowSec = Math.floor(Date.now() / 1000);
    if (sess.refresh_token && sess.expires_at && sess.expires_at - nowSec < 120) {
      const rr = await fetch(`${sbUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { apikey: sbKey, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: sess.refresh_token })
      });
      if (rr.ok) {
        const nd = await rr.json();
        token = nd.access_token;
        sess.access_token = nd.access_token;
        sess.refresh_token = nd.refresh_token;
        sess.expires_at = nd.expires_at || (nowSec + (nd.expires_in || 3600));
        localStorage.setItem("bluManga_auth_session_v1", JSON.stringify(sess));
      }
    }

    const res = await fetch(
      `${sbUrl}/rest/v1/user_profiles?user_id=eq.${encodeURIComponent(uid)}&select=display_name,avatar_url,bookmarks,reading_history,read_chapters,shelf_status,updated_at`,
      { headers: { apikey: sbKey, Authorization: `Bearer ${token}` }, cache: "no-store" }
    );
    if (!res.ok) return;
    const rows = await res.json();
    localStorage.setItem("bluManga_synced_uid_v1", uid);
    if (!Array.isArray(rows) || !rows[0]) return;
    const cloud = rows[0];

    const cloudTs = Date.parse(cloud.updated_at || "") || 0;
    const localTs = switchedAccount ? 0 : (Number(localStorage.getItem(BLU_LOCAL_TS_KEY) || 0));

    if (!switchedAccount && localTs > cloudTs + 500) {
      // Local state is strictly newer (e.g. user deleted/changed right before reload): push local to cloud
      scheduleBluCloudSync(true);
    } else {
      // Cloud state is authoritative (respects deletions across devices!)
      if (Array.isArray(cloud.bookmarks)) {
        bookmarkedIds = cloud.bookmarks.slice();
        localStorage.setItem(BM_KEY, JSON.stringify(bookmarkedIds));
      }
      if (Array.isArray(cloud.reading_history)) {
        localStorage.setItem(HIST_KEY, JSON.stringify(cloud.reading_history.slice(0, 12)));
      }
      if (cloud.read_chapters && typeof cloud.read_chapters === "object") {
        localStorage.setItem(READ_KEY, JSON.stringify(cloud.read_chapters));
      }
      if (cloud.shelf_status && typeof cloud.shelf_status === "object") {
        localStorage.setItem(SHELF_KEY, JSON.stringify(cloud.shelf_status));
      }
      if (cloudTs) localStorage.setItem(BLU_LOCAL_TS_KEY, String(cloudTs));
    }

    if (cloud.avatar_url) localStorage.setItem(BLU_AVATAR_CACHE_KEY, cloud.avatar_url);
    if (cloud.display_name) localStorage.setItem("blu_comment_name", cloud.display_name);

    if (typeof hydrateHeaderProfileAvatar === "function") hydrateHeaderProfileAvatar();
    if (typeof updateBookmarkBadge === "function") updateBookmarkBadge();
    if (typeof renderContinueReading === "function") renderContinueReading();
    if (typeof updateDetailBookmarkUI === "function") updateDetailBookmarkUI();
    if (typeof updateQuickReadUI === "function") updateQuickReadUI();
    if (typeof renderShelfStatusPills === "function") renderShelfStatusPills();
    if (typeof renderChaptersList === "function") renderChaptersList();
  } catch (e) {}
}
document.addEventListener("DOMContentLoaded", pullBluCloudProfileOnLoad);
