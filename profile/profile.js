// Blu Manga — User Profile, Supabase Auth, Email-Confirm Auto-Login & Cloud Sync (profile/profile.js)
const PF_SB_URL = "https://heozduhefvdrbqutcigx.supabase.co";
const PF_SB_KEY = "sb_publishable_lgKxpuF3aYr-WeBQAYLPGA_k7axljBm";
const PF_AUTH_KEY = "bluManga_auth_session_v1";
const PF_SEEN_NOTIF_KEY = "bluManga_seen_notifs_v1";

let pfSession = null;
let pfProfile = null;
let pfActiveTab = "overview"; // overview | edit | notifs
let pfAuthMode = "login"; // login | signup
let pfSelectedAvatar = "";
let pfNotifs = [];
let pfChaptersData = {};
let pfSignupNotice = "";

function pfEsc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function pfLoadSession() {
  try {
    const raw = localStorage.getItem(PF_AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function pfSaveSession(sess) {
  pfSession = sess;
  try {
    if (sess) localStorage.setItem(PF_AUTH_KEY, JSON.stringify(sess));
    else localStorage.removeItem(PF_AUTH_KEY);
  } catch (e) {}
}

function pfGetNextUrl() {
  try {
    const next = new URLSearchParams(location.search).get("next") || "";
    if (next && !next.startsWith("http") && !next.startsWith("//")) return next;
  } catch (e) {}
  return "";
}

async function pfLoadChaptersData() {
  try {
    const res = await fetch("data/chapters.json", { cache: "no-store" });
    if (res.ok) pfChaptersData = await res.json();
  } catch (e) { pfChaptersData = {}; }
}

async function pfHandleEmailConfirmHash() {
  const hash = window.location.hash || "";
  if (!hash.includes("access_token=")) return false;
  try {
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token") || "";
    const expires_in = Number(params.get("expires_in") || 3600);
    if (!access_token) return false;
    const res = await fetch(`${PF_SB_URL}/auth/v1/user`, {
      headers: { apikey: PF_SB_KEY, Authorization: `Bearer ${access_token}` }
    });
    if (!res.ok) return false;
    const user = await res.json();
    pfSaveSession({
      access_token,
      refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + expires_in,
      user
    });
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    return true;
  } catch (e) { return false; }
}

function pfGetRank(totalCh) {
  if (totalCh >= 100) return { label: "افسانه بلو مانگا", icon: "fa-crown" };
  if (totalCh >= 35) return { label: "اوتاکوی حرفه‌ای", icon: "fa-fire" };
  if (totalCh >= 10) return { label: "مانگاخوان فعال", icon: "fa-book-open" };
  return { label: "عضو تازه‌وارد", icon: "fa-star" };
}

function pfAvatarGallery() {
  const picks = (typeof mangaDatabase !== "undefined" ? mangaDatabase : []).slice(0, 8);
  return picks.map(m => ({ label: m.titleFa, url: cv(m.cover) }));
}

async function pfRefreshIfNeeded() {
  if (!pfSession || !pfSession.refresh_token) return Boolean(pfSession && pfSession.access_token);
  const now = Math.floor(Date.now() / 1000);
  if (pfSession.expires_at && pfSession.expires_at - now > 120) return true;
  try {
    const res = await fetch(`${PF_SB_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: PF_SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: pfSession.refresh_token })
    });
    if (!res.ok) { pfSaveSession(null); return false; }
    const data = await res.json();
    pfSaveSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
      user: data.user
    });
    return true;
  } catch (e) { return false; }
}

async function pfFetchOrSyncCloudProfile() {
  if (!pfSession || !pfSession.user) return;
  const ok = await pfRefreshIfNeeded();
  if (!ok) return;
  const uid = pfSession.user.id;
  const authHeaders = {
    apikey: PF_SB_KEY,
    Authorization: `Bearer ${pfSession.access_token}`,
    "Content-Type": "application/json"
  };

  try {
    const res = await fetch(
      `${PF_SB_URL}/rest/v1/user_profiles?user_id=eq.${encodeURIComponent(uid)}&select=*`,
      { headers: authHeaders, cache: "no-store" }
    );
    if (!res.ok) return;
    const rows = await res.json();
    const localBm = Array.isArray(bookmarkedIds) ? bookmarkedIds : [];
    const localHist = getReadingHistory();
    const localRead = getReadChaptersMap();

    if (Array.isArray(rows) && rows[0]) {
      pfProfile = rows[0];
      const mergedBm = Array.from(new Set([...(pfProfile.bookmarks || []), ...localBm]));
      const mergedRead = { ...(pfProfile.read_chapters || {}) };
      Object.keys(localRead).forEach(k => {
        mergedRead[k] = Array.from(new Set([...(mergedRead[k] || []), ...(localRead[k] || [])]));
      });
      const histMap = new Map();
      [...(pfProfile.reading_history || []), ...localHist].forEach(it => {
        if (!it || !it.mangaId) return;
        const prev = histMap.get(it.mangaId);
        if (!prev || (it.updatedAt || 0) >= (prev.updatedAt || 0)) histMap.set(it.mangaId, it);
      });
      const mergedHist = Array.from(histMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 12);

      bookmarkedIds = mergedBm;
      try {
        localStorage.setItem(BM_KEY, JSON.stringify(mergedBm));
        localStorage.setItem(HIST_KEY, JSON.stringify(mergedHist));
        localStorage.setItem(READ_KEY, JSON.stringify(mergedRead));
        if (pfProfile.display_name) localStorage.setItem("blu_comment_name", pfProfile.display_name);
      } catch (e) {}

      await pfUpsertCloudProfile({
        display_name: pfProfile.display_name || pfDefaultName(),
        avatar_url: pfProfile.avatar_url || "",
        bookmarks: mergedBm,
        reading_history: mergedHist,
        read_chapters: mergedRead
      });
    } else {
      const initial = {
        display_name: pfDefaultName(),
        avatar_url: "",
        bookmarks: localBm,
        reading_history: localHist,
        read_chapters: localRead
      };
      pfProfile = { user_id: uid, ...initial };
      try { localStorage.setItem("blu_comment_name", initial.display_name); } catch (e) {}
      await pfUpsertCloudProfile(initial);
    }
  } catch (e) {}
}

async function pfUpsertCloudProfile(fields) {
  if (!pfSession || !pfSession.user) return false;
  const ok = await pfRefreshIfNeeded();
  if (!ok) return false;
  const payload = {
    user_id: pfSession.user.id,
    ...fields,
    updated_at: new Date().toISOString()
  };
  const res = await fetch(`${PF_SB_URL}/rest/v1/user_profiles?on_conflict=user_id`, {
    method: "POST",
    headers: {
      apikey: PF_SB_KEY,
      Authorization: `Bearer ${pfSession.access_token}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=representation"
    },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    const out = await res.json();
    if (Array.isArray(out) && out[0]) pfProfile = out[0];
    return true;
  }
  return false;
}

function pfDefaultName() {
  const metaName = pfSession?.user?.user_metadata?.display_name;
  if (metaName) return metaName;
  const email = pfSession?.user?.email || "";
  return email ? email.split("@")[0] : "کاربر بلو مانگا";
}

function pfBuildNotifications() {
  const seenMap = (() => {
    try { return JSON.parse(localStorage.getItem(PF_SEEN_NOTIF_KEY) || "{}"); } catch (e) { return {}; }
  })();
  const watchedIds = new Set([
    ...(Array.isArray(bookmarkedIds) ? bookmarkedIds : []),
    ...getReadingHistory().map(x => x.mangaId)
  ]);
  const readMap = getReadChaptersMap();
  const list = [];

  Object.keys(pfChaptersData || {}).forEach(idStr => {
    const id = Number(idStr);
    const cfg = pfChaptersData[idStr];
    if (!cfg || !cfg.chapters) return;
    const m = mangaDatabase.find(x => x.id === id);
    if (!m) return;
    const chNums = Object.keys(cfg.chapters).map(Number).filter(n => !isNaN(n)).sort((a, b) => b - a);
    if (!chNums.length) return;
    const latest = chNums[0];
    const readArr = readMap[String(id)] || [];
    if (watchedIds.size > 0 && !watchedIds.has(id)) return;
    if (readArr.includes(latest)) return;
    const key = `${id}-${latest}`;
    list.push({
      key,
      manga: m,
      chapterNum: latest,
      unread: !seenMap[key]
    });
  });

  pfNotifs = list;
}

function pfMarkAllNotifsRead() {
  const seenMap = {};
  pfNotifs.forEach(n => { seenMap[n.key] = 1; n.unread = false; });
  try { localStorage.setItem(PF_SEEN_NOTIF_KEY, JSON.stringify(seenMap)); } catch (e) {}
  pfRender();
  showToast("همه اعلان‌ها خوانده شدند");
}

function pfSwitchTab(tab) {
  pfActiveTab = tab;
  if (tab === "edit") pfSelectedAvatar = pfProfile?.avatar_url || "";
  pfRender();
}

function pfSwitchAuthMode(mode) {
  pfAuthMode = mode;
  pfSignupNotice = "";
  pfRender();
}

async function pfHandleAuthSubmit(e) {
  e.preventDefault();
  const email = (document.getElementById("pf-email")?.value || "").trim().toLowerCase();
  const password = document.getElementById("pf-pass")?.value || "";
  const displayName = (document.getElementById("pf-dname")?.value || "").trim().slice(0, 40);
  const btn = document.getElementById("pf-auth-submit");
  if (!email || password.length < 6) {
    showToast("ایمیل معتبر و رمز حداقل ۶ کاراکتر وارد کنید");
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = "لطفاً صبر کنید..."; }

  try {
    if (pfAuthMode === "signup") {
      const redirectTo = `${location.origin}/profile.html`;
      const res = await fetch(`${PF_SB_URL}/auth/v1/signup`, {
        method: "POST",
        headers: { apikey: PF_SB_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          data: { display_name: displayName || email.split("@")[0] },
          options: { emailRedirectTo: redirectTo }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.msg || data.error_description || data.message || "خطا در ثبت‌نام");
      if (data.access_token) {
        pfSaveSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
          user: data.user
        });
        await pfFetchOrSyncCloudProfile();
        pfBuildNotifications();
        const nextUrl = pfGetNextUrl();
        if (nextUrl) { location.href = nextUrl; return; }
        pfActiveTab = "overview";
        pfRender();
        showToast("حساب شما با موفقیت ساخته شد ✓");
      } else {
        pfSignupNotice = `لینک تایید به ایمیل ${email} ارسال شد. لطفاً صندوق ایمیل (یا پوشه Spam) را باز کرده و روی لینک تایید بزنید، سپس وارد حسابتان شوید.`;
        pfAuthMode = "login";
        pfRender();
        showToast("ایمیل تایید ارسال شد ✓");
      }
    } else {
      const res = await fetch(`${PF_SB_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: PF_SB_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = String(data.error_description || data.msg || "");
        if (msg.toLowerCase().includes("confirm")) {
          throw new Error("ابتدا ایمیل خود را از طریق لینک ارسال‌شده تایید کنید");
        }
        throw new Error("ایمیل یا رمز عبور اشتباه است");
      }
      pfSaveSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
        user: data.user
      });
      await pfFetchOrSyncCloudProfile();
      pfBuildNotifications();
      const nextUrl = pfGetNextUrl();
      if (nextUrl) { location.href = nextUrl; return; }
      pfActiveTab = "overview";
      pfRender();
      showToast("خوش آمدید ✓");
    }
  } catch (err) {
    showToast(err.message || "خطا در ارتباط با سرور");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = pfAuthMode === "signup" ? "ایجاد حساب کاربری" : "ورود به حساب";
    }
  }
}

async function pfLogout() {
  try {
    if (pfSession?.access_token) {
      await fetch(`${PF_SB_URL}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: PF_SB_KEY, Authorization: `Bearer ${pfSession.access_token}` }
      });
    }
  } catch (e) {}
  pfSaveSession(null);
  pfProfile = null;
  pfActiveTab = "overview";
  pfRender();
  showToast("از حساب کاربری خارج شدید");
}

function pfPickAvatar(url) {
  pfSelectedAvatar = url;
  document.querySelectorAll(".pf-av-opt").forEach(el => {
    el.classList.toggle("is-selected", el.dataset.url === url);
  });
  const preview = document.getElementById("pf-edit-preview");
  if (preview && url) preview.innerHTML = `<img src="${pfEsc(url)}" alt="آواتار" />`;
}

function pfHandleAvatarUpload(input) {
  const file = input?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const size = 160;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      const webp = canvas.toDataURL("image/webp", 0.78);
      pfPickAvatar(webp);
      showToast("تصویر آماده ذخیره است");
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function pfSaveProfileEdit(e) {
  e.preventDefault();
  const name = (document.getElementById("pf-edit-name")?.value || "").trim().slice(0, 40) || pfDefaultName();
  const btn = document.getElementById("pf-save-btn");
  if (btn) { btn.disabled = true; btn.textContent = "در حال ذخیره..."; }
  try {
    const ok = await pfUpsertCloudProfile({
      display_name: name,
      avatar_url: pfSelectedAvatar || "",
      bookmarks: Array.isArray(bookmarkedIds) ? bookmarkedIds : [],
      reading_history: getReadingHistory(),
      read_chapters: getReadChaptersMap()
    });
    if (!ok) throw new Error("خطا در ذخیره پروفایل");
    try { localStorage.setItem("blu_comment_name", name); } catch (err) {}
    pfActiveTab = "overview";
    pfRender();
    showToast("پروفایل با موفقیت ذخیره شد ✓");
  } catch (err) {
    showToast("ذخیره نشد؛ دوباره تلاش کنید");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "ذخیره تغییرات"; }
  }
}

function pfReadWorksList() {
  const hist = getReadingHistory();
  const readMap = getReadChaptersMap();
  const seen = new Set();
  const works = [];
  hist.forEach(item => {
    const m = mangaDatabase.find(x => x.id === item.mangaId);
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      works.push({ m, meta: `چپتر ${item.chapterNum} · ${item.pct}%` });
    }
  });
  Object.keys(readMap).forEach(idStr => {
    const id = Number(idStr);
    if (seen.has(id) || !(readMap[idStr] || []).length) return;
    const m = mangaDatabase.find(x => x.id === id);
    if (m) {
      seen.add(id);
      works.push({ m, meta: `${readMap[idStr].length} چپتر خوانده‌شده` });
    }
  });
  return works;
}

function pfRender() {
  const root = document.getElementById("pf-root");
  if (!root) return;

  const readMap = getReadChaptersMap();
  const totalCh = Object.values(readMap).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
  const readWorks = pfReadWorksList();
  const unreadNotifs = pfNotifs.filter(n => n.unread).length;
  const rank = pfGetRank(totalCh);
  const loggedIn = Boolean(pfSession && pfSession.user);
  const displayName = loggedIn ? (pfProfile?.display_name || pfDefaultName()) : "کاربر مهمان";
  const avatarUrl = loggedIn ? (pfProfile?.avatar_url || "") : "";
  const hasNext = Boolean(pfGetNextUrl());

  const headerCard = loggedIn
    ? `
      <section class="pf-card">
        <div class="pf-hero">
          <div class="pf-avatar-ring">
            ${avatarUrl
              ? `<img src="${pfEsc(avatarUrl)}" alt="${pfEsc(displayName)}" />`
              : `<div class="pf-avatar-fallback"><i class="fa-solid fa-user-astronaut"></i></div>`}
          </div>
          <h1 class="pf-name">${pfEsc(displayName)}</h1>
          <div class="pf-sub">
            <span class="pf-rank-chip"><i class="fa-solid ${rank.icon}"></i> ${rank.label}</span>
            <span>${pfEsc(pfSession.user.email || "")}</span>
          </div>
        </div>
        <div class="pf-tabs">
          <button type="button" class="pf-tab-btn ${pfActiveTab === "overview" ? "is-active" : ""}" onclick="pfSwitchTab('overview')">پروفایل</button>
          <button type="button" class="pf-tab-btn ${pfActiveTab === "edit" ? "is-active" : ""}" onclick="pfSwitchTab('edit')">ویرایش پروفایل</button>
          <button type="button" class="pf-tab-btn ${pfActiveTab === "notifs" ? "is-active" : ""}" onclick="pfSwitchTab('notifs')">
            اعلان‌ها ${unreadNotifs > 0 ? `<span class="pf-badge">${unreadNotifs}</span>` : ""}
          </button>
          <button type="button" class="pf-tab-btn is-danger" onclick="pfLogout()">خروج</button>
        </div>
      </section>`
    : `
      <section class="pf-card">
        <div class="pf-hero">
          <div class="pf-avatar-ring">
            <div class="pf-avatar-fallback"><i class="fa-regular fa-user"></i></div>
          </div>
          <h1 class="pf-name">${hasNext ? "برای مطالعه وارد حسابت شو" : "حساب کاربری بلو مانگا"}</h1>
          <p class="pf-sub">${hasNext ? "پس از ورود یا ثبت‌نام رایگان، مستقیم به صفحه همان مانگا برمی‌گردی." : "برای مطالعه تمام مانگاها و ذخیره ابری لیست مطالعه وارد حسابت شو."}</p>
        </div>
        <div class="pf-body" style="padding-top:4px;">
          ${pfSignupNotice ? `<div style="padding:12px 14px;border-radius:14px;background:rgba(16,185,129,0.14);border:1px solid rgba(52,211,153,0.35);color:#a7f3d0;font-size:.82rem;line-height:1.7;">${pfEsc(pfSignupNotice)}</div>` : ""}
          <div class="pf-auth-switch">
            <button type="button" class="pf-auth-tab ${pfAuthMode === "login" ? "is-active" : ""}" onclick="pfSwitchAuthMode('login')">ورود</button>
            <button type="button" class="pf-auth-tab ${pfAuthMode === "signup" ? "is-active" : ""}" onclick="pfSwitchAuthMode('signup')">ثبت‌نام رایگان</button>
          </div>
          <form class="pf-form" onsubmit="pfHandleAuthSubmit(event)">
            ${pfAuthMode === "signup" ? `
              <div class="pf-field">
                <label for="pf-dname">نام نمایشی</label>
                <input id="pf-dname" type="text" placeholder="مثلاً: mahD" maxlength="40" required />
              </div>` : ""}
            <div class="pf-field">
              <label for="pf-email">ایمیل</label>
              <input id="pf-email" type="email" dir="ltr" placeholder="name@example.com" required />
            </div>
            <div class="pf-field">
              <label for="pf-pass">رمز عبور (حداقل ۶ کاراکتر)</label>
              <input id="pf-pass" type="password" dir="ltr" minlength="6" placeholder="••••••••" required />
            </div>
            <button type="submit" id="pf-auth-submit" class="btn-cta" style="width:100%;justify-content:center;">
              ${pfAuthMode === "signup" ? "ایجاد حساب کاربری" : "ورود به حساب"}
            </button>
          </form>
        </div>
      </section>`;

  let mainSection = "";
  if (loggedIn && pfActiveTab === "edit") {
    const gallery = pfAvatarGallery();
    mainSection = `
      <section class="pf-card">
        <div class="pf-body">
          <h2 class="pf-sec-title">ویرایش پروفایل</h2>
          <form class="pf-form" onsubmit="pfSaveProfileEdit(event)">
            <div style="display:flex;align-items:center;gap:14px;">
              <div class="pf-avatar-ring" id="pf-edit-preview" style="width:70px;height:70px;flex-shrink:0;">
                ${pfSelectedAvatar
                  ? `<img src="${pfEsc(pfSelectedAvatar)}" alt="آواتار" />`
                  : `<div class="pf-avatar-fallback" style="font-size:1.5rem;"><i class="fa-solid fa-user-astronaut"></i></div>`}
              </div>
              <div style="flex:1;">
                <label class="pf-util-btn" style="width:100%;">
                  <i class="fa-solid fa-image"></i>
                  <span>انتخاب عکس از گالری</span>
                  <input type="file" accept="image/*" hidden onchange="pfHandleAvatarUpload(this)" />
                </label>
              </div>
            </div>
            <div class="pf-field">
              <label for="pf-edit-name">نام نمایشی</label>
              <input id="pf-edit-name" type="text" value="${pfEsc(displayName)}" maxlength="40" required />
            </div>
            <div class="pf-field">
              <label>یا انتخاب آواتار مانگایی آماده</label>
              <div class="pf-avatars">
                ${gallery.map(av => `
                  <button type="button" class="pf-av-opt ${pfSelectedAvatar === av.url ? "is-selected" : ""}" data-url="${pfEsc(av.url)}" onclick="pfPickAvatar('${pfEsc(av.url)}')" title="${pfEsc(av.label)}">
                    <img src="${pfEsc(av.url)}" alt="${pfEsc(av.label)}" loading="lazy" />
                  </button>`).join("")}
              </div>
            </div>
            <button type="submit" id="pf-save-btn" class="btn-cta" style="width:100%;justify-content:center;">ذخیره تغییرات</button>
          </form>
        </div>
      </section>`;
  } else if (loggedIn && pfActiveTab === "notifs") {
    mainSection = `
      <section class="pf-card">
        <div class="pf-body">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <h2 class="pf-sec-title">اعلان چپترهای جدید</h2>
            ${unreadNotifs > 0 ? `<button type="button" onclick="pfMarkAllNotifsRead()" class="pf-rank-chip" style="cursor:pointer;">خوانده شد ✓</button>` : ""}
          </div>
          ${pfNotifs.length
            ? pfNotifs.map(n => `
              <a href="manga.html?id=${n.manga.id}&tab=chapters" class="pf-notif-item">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                  <img src="${cv(n.manga.cover)}" alt="${pfEsc(n.manga.titleFa)}" loading="lazy" />
                  <div style="min-width:0;">
                    <div style="font-size:.86rem;font-weight:800;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${pfEsc(n.manga.titleFa)}</div>
                    <div style="font-size:.74rem;color:#60a5fa;margin-top:2px;">چپتر ${n.chapterNum} منتشر شد</div>
                  </div>
                </div>
                <span style="font-size:.76rem;font-weight:800;color:#93c5fd;flex-shrink:0;">مطالعه ←</span>
              </a>`).join("")
            : `<div class="pf-empty">اعلان جدیدی نداری—همه چپترهای آثارت رو خوندی!</div>`}
        </div>
      </section>`;
  } else {
    mainSection = `
      <section class="pf-card">
        <div class="pf-body">
          <h2 class="pf-sec-title">پروفایل من</h2>
          <div class="pf-banner">
            <div class="pf-banner-icon ${loggedIn ? "" : "is-gold"}">
              <i class="fa-solid ${loggedIn ? "fa-cloud-arrow-up" : rank.icon}"></i>
            </div>
            <div class="pf-banner-text">
              <div class="pf-banner-title">${loggedIn ? "همگام‌سازی ابری فعال است" : rank.label}</div>
              <div class="pf-banner-sub">${loggedIn ? `رتبه فعلی شما: ${rank.label} · اطلاعات خودکار ذخیره می‌شوند` : "برای مطالعه مانگاها و ذخیره ابری لیستت، بالا وارد حسابت شو"}</div>
            </div>
            ${loggedIn ? `<button type="button" class="pf-banner-cta" onclick="pfSwitchTab('edit')" aria-label="ویرایش"><i class="fa-solid fa-pen"></i></button>` : ""}
          </div>

          <div class="pf-stat-box">
            <div class="pf-stat-num">${readWorks.length}</div>
            <div class="pf-stat-label">مانگا و مانهوای خوانده‌شده (${totalCh} چپتر)</div>
          </div>

          <div class="pf-stat-box" onclick="${loggedIn ? "pfSwitchTab('notifs')" : ""}" style="${loggedIn ? "cursor:pointer;" : ""}">
            <div class="pf-stat-num">${unreadNotifs}</div>
            <div class="pf-stat-label">اعلان چپتر جدید</div>
          </div>

          <div style="margin-top:6px;">
            <h3 style="font-size:0.96rem;font-weight:900;color:#f8fafc;margin-bottom:10px;">آثار خوانده‌شده</h3>
            ${readWorks.length
              ? `<div class="pf-read-grid">
                  ${readWorks.slice(0, 6).map(({ m, meta }) => `
                    <a href="manga.html?id=${m.id}&tab=chapters" class="pf-work-card">
                      <img src="${cv(m.cover)}" alt="${pfEsc(m.titleFa)}" loading="lazy" />
                      <div class="pf-work-overlay">
                        <div class="pf-work-title">${pfEsc(m.titleFa)}</div>
                        <div class="pf-work-meta">${pfEsc(meta)}</div>
                      </div>
                    </a>`).join("")}
                </div>`
              : `<div class="pf-empty">هنوز اثری نخوندی—یه مانگا باز کن تا اینجا نمایش داده بشه!</div>`}
          </div>

          <div class="pf-util-row">
            <button type="button" class="pf-util-btn" onclick="openRandomManga()">
              <i class="fa-solid fa-dice"></i>
              <span>پیشنهاد شانسی</span>
            </button>
            <button type="button" class="pf-util-btn" onclick="installBluApp()">
              <i class="fa-solid fa-mobile-screen-button"></i>
              <span>نصب اپلیکیشن</span>
            </button>
          </div>
        </div>
      </section>`;
  }

  root.innerHTML = `<div class="pf-shell">${headerCard}${mainSection}</div>`;
}

document.addEventListener("DOMContentLoaded", async () => {
  try { if (typeof initDatabase === "function") initDatabase(); } catch (e) {}
  pfSession = pfLoadSession();
  const confirmed = await pfHandleEmailConfirmHash();
  pfRender();
  await pfLoadChaptersData();
  pfBuildNotifications();
  if (pfSession && pfSession.user) {
    await pfFetchOrSyncCloudProfile();
    pfBuildNotifications();
    if (confirmed) showToast("ایمیل تایید شد و وارد حساب شدید ✓");
  }
  pfRender();
});
