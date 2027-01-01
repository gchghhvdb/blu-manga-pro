// Blu Manga — Original OLED Bento Profile, Supabase Auth & Silent Cloud Sync (v46)
const PF_SB_URL = "https://heozduhefvdrbqutcigx.supabase.co";
const PF_SB_KEY = "sb_publishable_lgKxpuF3aYr-WeBQAYLPGA_k7axljBm";
const PF_AUTH_KEY = "bluManga_auth_session_v1";
const PF_SEEN_NOTIF_KEY = "bluManga_seen_notifs_v1";

let pfSession = null;
let pfProfile = null;
let pfView = "reading"; // reading | bookmarks | notifs | edit
let pfAuthMode = "login"; // login | signup
let pfSelectedAvatar = "";
let pfNotifs = [];
let pfChaptersData = {};
let pfSignupNotice = "";
let pfBmFilter = "all"; // all | reading | plan | done
let pfTickets = [];
const PF_SHELF_LABELS = { reading: "در حال خواندن", plan: "بعداً می‌خوانم", done: "تمام‌شده" };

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
    const qNext = new URLSearchParams(location.search).get("next") || "";
    if (qNext && !qNext.startsWith("http") && !qNext.startsWith("//")) return qNext;
    const sNext = sessionStorage.getItem("blu_auth_next") || "";
    if (sNext && !sNext.startsWith("http") && !sNext.startsWith("//")) return sNext;
  } catch (e) {}
  return "";
}

function pfLoginWithGoogle() {
  const next = pfGetNextUrl();
  try { if (next) sessionStorage.setItem("blu_auth_next", next); } catch (e) {}
  const redirectTo = encodeURIComponent(location.origin + "/profile.html");
  location.href = `${PF_SB_URL}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
}

async function pfLoadChaptersData() {
  try {
    const res = await fetch("data/chapters.json", { cache: "no-store" });
    if (res.ok) pfChaptersData = await res.json();
  } catch (e) { pfChaptersData = {}; }
}

function pfDecodeJwtPayload(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(atob(b64).split("").map(c => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join(""));
    return JSON.parse(json);
  } catch (e) { return null; }
}

async function pfHandleEmailConfirmHash() {
  const hash = window.location.hash || "";
  const search = window.location.search || "";
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  const searchParams = new URLSearchParams(search.replace(/^\?/, ""));

  const errDesc = hashParams.get("error_description") || searchParams.get("error_description") || hashParams.get("error") || searchParams.get("error");
  if (errDesc) {
    pfSignupNotice = "خطای ورود با گوگل: " + errDesc;
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    return false;
  }

  const access_token = hashParams.get("access_token");
  if (!access_token) return false;

  const refresh_token = hashParams.get("refresh_token") || "";
  const expires_in = Number(hashParams.get("expires_in") || 3600);

  let user = null;
  try {
    const res = await fetch(`${PF_SB_URL}/auth/v1/user`, {
      headers: { apikey: PF_SB_KEY, Authorization: `Bearer ${access_token}` }
    });
    if (res.ok) user = await res.json();
  } catch (e) {}

  // Fallback: decode JWT locally if /auth/v1/user momentarily failed
  if (!user || !user.id) {
    const payload = pfDecodeJwtPayload(access_token);
    if (payload && payload.sub) {
      user = {
        id: payload.sub,
        email: payload.email || "",
        user_metadata: payload.user_metadata || {}
      };
    }
  }
  if (!user || !user.id) return false;

  pfSaveSession({
    access_token,
    refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + expires_in,
    user
  });
  try { history.replaceState(null, "", location.pathname.replace(/\/profile\.html$/i, "/profile") + location.search); } catch (e) {}
  return true;
}

function pfGetLevelInfo(totalCh) {
  const tiers = [
    { lvl: 1, label: "تازه‌وارد", min: 0, next: 10 },
    { lvl: 2, label: "مانگاخوان", min: 10, next: 35 },
    { lvl: 3, label: "اوتاکوی حرفه‌ای", min: 35, next: 100 },
    { lvl: 4, label: "افسانه بلو مانگا", min: 100, next: 100 }
  ];
  let cur = tiers[0];
  for (const t of tiers) { if (totalCh >= t.min) cur = t; }
  const isMax = cur.lvl === 4;
  const pct = isMax ? 100 : Math.min(100, Math.round(((totalCh - cur.min) / (cur.next - cur.min)) * 100));
  const remain = isMax ? 0 : Math.max(0, cur.next - totalCh);
  return { ...cur, pct, remain, isMax };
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
    if (!res.ok) { pfSaveSession(null);
  try { localStorage.removeItem("bluManga_avatar_v1"); } catch (e) {} return false; }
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
  const uid = String(pfSession.user.id);
  const prevUid = localStorage.getItem("bluManga_synced_uid_v1") || "";
  const switchedAccount = !prevUid || prevUid !== uid;
  if (switchedAccount) {
    try {
      localStorage.removeItem(HIST_KEY);
      localStorage.removeItem(READ_KEY);
      localStorage.removeItem(BM_KEY);
      if (typeof SHELF_KEY !== "undefined") localStorage.removeItem(SHELF_KEY);
      if (typeof BLU_LOCAL_TS_KEY !== "undefined") localStorage.removeItem(BLU_LOCAL_TS_KEY);
    } catch (e) {}
    bookmarkedIds = [];
  }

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
    localStorage.setItem("bluManga_synced_uid_v1", uid);

    const localBm = Array.isArray(bookmarkedIds) ? bookmarkedIds : [];
    const localHist = getReadingHistory();
    const localRead = getReadChaptersMap();
    const localShelf = typeof getShelfStatusMap === "function" ? getShelfStatusMap() : {};
    const localTs = switchedAccount ? 0 : (Number(localStorage.getItem(typeof BLU_LOCAL_TS_KEY !== "undefined" ? BLU_LOCAL_TS_KEY : "bluManga_local_updated_v1") || 0));

    if (Array.isArray(rows) && rows[0]) {
      pfProfile = rows[0];
      const cloudTs = Date.parse(pfProfile.updated_at || "") || 0;

      if (!switchedAccount && localTs > cloudTs + 500) {
        // Local changes (including deletions) are newer than cloud: push local to cloud
        await pfUpsertCloudProfile({
          display_name: pfProfile.display_name || pfDefaultName(),
          avatar_url: pfProfile.avatar_url || "",
          bookmarks: localBm,
          reading_history: localHist,
          read_chapters: localRead,
          shelf_status: localShelf
        });
      } else {
        // Cloud is authoritative (never resurrect deleted items)
        const cBm = Array.isArray(pfProfile.bookmarks) ? pfProfile.bookmarks.slice() : [];
        const cHist = Array.isArray(pfProfile.reading_history) ? pfProfile.reading_history.slice(0, 12) : [];
        const cRead = (pfProfile.read_chapters && typeof pfProfile.read_chapters === "object") ? pfProfile.read_chapters : {};
        const cShelf = (pfProfile.shelf_status && typeof pfProfile.shelf_status === "object") ? pfProfile.shelf_status : {};

        bookmarkedIds = cBm;
        try {
          localStorage.setItem(BM_KEY, JSON.stringify(cBm));
          localStorage.setItem(HIST_KEY, JSON.stringify(cHist));
          localStorage.setItem(READ_KEY, JSON.stringify(cRead));
          if (typeof SHELF_KEY !== "undefined") localStorage.setItem(SHELF_KEY, JSON.stringify(cShelf));
          if (cloudTs) localStorage.setItem(typeof BLU_LOCAL_TS_KEY !== "undefined" ? BLU_LOCAL_TS_KEY : "bluManga_local_updated_v1", String(cloudTs));
          if (pfProfile.display_name) localStorage.setItem("blu_comment_name", pfProfile.display_name);
          localStorage.setItem("bluManga_avatar_v1", pfProfile.avatar_url || "");
        } catch (e) {}
      }
    } else {
      const initial = {
        display_name: pfDefaultName(),
        avatar_url: pfDefaultAvatar(),
        bookmarks: localBm,
        reading_history: localHist,
        read_chapters: localRead,
        shelf_status: localShelf
      };
      pfProfile = { user_id: uid, ...initial };
      try {
        localStorage.setItem("blu_comment_name", initial.display_name);
        if (initial.avatar_url) localStorage.setItem("bluManga_avatar_v1", initial.avatar_url);
      } catch (e) {}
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
  const m = pfSession?.user?.user_metadata || {};
  const metaName = m.display_name || m.full_name || m.name;
  if (metaName) return String(metaName).slice(0, 40);
  const email = pfSession?.user?.email || "";
  return email ? email.split("@")[0] : "کاربر بلو مانگا";
}
function pfDefaultAvatar() {
  const m = pfSession?.user?.user_metadata || {};
  return m.avatar_url || m.picture || "";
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


async function pfLoadTickets() {
  if (!pfSession || !pfSession.user) { pfTickets = []; return; }
  const ok = await pfRefreshIfNeeded();
  if (!ok) return;
  try {
    const res = await fetch(
      `${PF_SB_URL}/rest/v1/tickets?user_id=eq.${encodeURIComponent(pfSession.user.id)}&select=*&order=created_at.desc&limit=30`,
      { headers: { apikey: PF_SB_KEY, Authorization: `Bearer ${pfSession.access_token}` }, cache: "no-store" }
    );
    if (res.ok) pfTickets = await res.json();
  } catch (e) {}
}

async function pfSubmitTicket(e) {
  e.preventDefault();
  if (!pfSession || !pfSession.user) return;
  const ok = await pfRefreshIfNeeded();
  if (!ok) { showToast("لطفاً دوباره وارد شوید"); return; }
  const category = document.getElementById("pf-tk-cat")?.value || "درخواست مانگا/مانهوا";
  const subject = (document.getElementById("pf-tk-sub")?.value || "").trim().slice(0, 120);
  const message = (document.getElementById("pf-tk-msg")?.value || "").trim().slice(0, 1500);
  if (!subject || !message) { showToast("عنوان و توضیحات تیکت را وارد کنید"); return; }
  const btn = document.getElementById("pf-tk-btn");
  if (btn) { btn.disabled = true; btn.textContent = "در حال ارسال..."; }
  try {
    const res = await fetch(`${PF_SB_URL}/rest/v1/tickets`, {
      method: "POST",
      headers: {
        apikey: PF_SB_KEY,
        Authorization: `Bearer ${pfSession.access_token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation"
      },
      body: JSON.stringify({
        user_id: pfSession.user.id,
        author_name: pfProfile?.display_name || pfDefaultName(),
        category,
        subject,
        message
      })
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const out = await res.json();
    if (Array.isArray(out) && out[0]) pfTickets.unshift(out[0]);
    pfRender();
    showToast("تیکت شما ثبت شد ✓");
  } catch (err) {
    showToast("خطا در ارسال تیکت؛ دوباره تلاش کنید");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "ارسال تیکت"; }
  }
}

function pfSetBmFilter(f) {
  pfBmFilter = f;
  pfRender();
}

function pfSetView(v) {
  pfView = v;
  if (v === "edit") pfSelectedAvatar = pfProfile?.avatar_url || "";
  if (v === "tickets") pfLoadTickets().then(pfRender);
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
        pfView = "reading";
        pfRender();
        showToast("حساب شما ساخته شد ✓");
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
      pfView = "reading";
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
  if (typeof clearLocalUserReadingData === "function") clearLocalUserReadingData();
  else { try { localStorage.removeItem("bluManga_avatar_v1"); } catch (e) {} }
  try { sessionStorage.removeItem("blu_auth_next"); } catch (e) {}
  pfProfile = null;
  pfView = "reading";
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
    try {
      localStorage.setItem("blu_comment_name", name);
      localStorage.setItem("bluManga_avatar_v1", pfSelectedAvatar || "");
    } catch (err) {}
    pfView = "reading";
    pfRender();
    showToast("پروفایل ذخیره شد ✓");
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
      works.push({
        m,
        meta: `چپتر ${item.chapterNum} · ${item.pct}%`,
        href: mangaUrl(m, { tab: "chapters", resume: item.chapterNum, page: item.pageIdx || 0 })
      });
    }
  });
  Object.keys(readMap).forEach(idStr => {
    const id = Number(idStr);
    if (seen.has(id) || !(readMap[idStr] || []).length) return;
    const m = mangaDatabase.find(x => x.id === id);
    if (m) {
      seen.add(id);
      works.push({
        m,
        meta: `${readMap[idStr].length} چپتر خوانده‌شده`,
        href: mangaUrl(m, { tab: "chapters" })
      });
    }
  });
  return works;
}

function pfBookmarkedList() {
  const ids = Array.isArray(bookmarkedIds) ? bookmarkedIds : [];
  return ids.map(id => mangaDatabase.find(x => x.id === id)).filter(Boolean);
}

function pfRender() {
  const root = document.getElementById("pf-root");
  if (!root) return;

  const loggedIn = Boolean(pfSession && pfSession.user);
  const hasNext = Boolean(pfGetNextUrl());

  if (!loggedIn) {
    root.innerHTML = `
      <div class="pf-shell pf-guest-wrap">
        <section class="pf-card">
          <div class="pf-hero">
            <div class="pf-squircle">
              <div class="pf-squircle-fallback"><i class="fa-regular fa-user"></i></div>
            </div>
            <h1 class="pf-name">${hasNext ? "برای مطالعه وارد حسابت شو" : "حساب کاربری"}</h1>
            <p class="pf-sub">${hasNext ? "پس از ورود یا ثبت‌نام، مستقیم به صفحه همان مانگا برمی‌گردی." : "برای مطالعه تمام مانگاها و دسترسی به کتابخانه شخصی وارد حسابت شو."}</p>
          </div>
          <div class="pf-body" style="padding-top:4px;">
            ${pfSignupNotice ? `<div style="padding:12px 14px;border-radius:14px;background:rgba(16,185,129,0.14);border:1px solid rgba(52,211,153,0.35);color:#a7f3d0;font-size:.82rem;line-height:1.7;">${pfEsc(pfSignupNotice)}</div>` : ""}
            <div class="pf-auth-switch">
              <button type="button" class="pf-auth-tab ${pfAuthMode === "login" ? "is-active" : ""}" onclick="pfSwitchAuthMode('login')">ورود</button>
              <button type="button" class="pf-auth-tab ${pfAuthMode === "signup" ? "is-active" : ""}" onclick="pfSwitchAuthMode('signup')">ثبت‌نام</button>
            </div>
            <form class="pf-form" onsubmit="pfHandleAuthSubmit(event)">
              ${pfAuthMode === "signup" ? `
                <div class="pf-field">
                  <label for="pf-dname">نام نمایشی</label>
                  <input id="pf-dname" type="text" placeholder="مثلاً: Mahdi" maxlength="40" required />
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
            <div style="display:flex;align-items:center;gap:10px;color:#64748b;font-size:.76rem;margin:2px 0;">
              <span style="flex:1;height:1px;background:rgba(148,163,184,.18);"></span>
              <span>یا</span>
              <span style="flex:1;height:1px;background:rgba(148,163,184,.18);"></span>
            </div>
            <button type="button" onclick="pfLoginWithGoogle()" style="width:100%;padding:11px 16px;border-radius:14px;background:#ffffff;color:#0f172a;border:0;font-family:inherit;font-size:.86rem;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:10px;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.28);">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.0 24.0 0 0 0 0 21.56l7.98-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
              <span>ورود با حساب گوگل</span>
            </button>
          </div>
        </section>
      </div>`;
    return;
  }

  const readMap = getReadChaptersMap();
  const totalCh = Object.values(readMap).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
  const readWorks = pfReadWorksList();
  const bmWorks = pfBookmarkedList();
  const unreadNotifs = pfNotifs.filter(n => n.unread).length;
  const lvl = pfGetLevelInfo(totalCh);
  const displayName = pfProfile?.display_name || pfDefaultName();
  const avatarUrl = pfProfile?.avatar_url || "";
  const bannerCover = readWorks[0]?.m ? cv(readWorks[0].m.cover) : (bmWorks[0] ? cv(bmWorks[0].cover) : "");

  let panelHtml = "";
  if (pfView === "edit") {
    const gallery = pfAvatarGallery();
    panelHtml = `
      <section class="pf-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <h2 style="font-size:1rem;font-weight:900;color:#f8fafc;">ویرایش پروفایل</h2>
          <button type="button" onclick="pfSetView('reading')" class="pf-lvl-tag" style="cursor:pointer;">بازگشت</button>
        </div>
        <form class="pf-form" onsubmit="pfSaveProfileEdit(event)">
          <div style="display:flex;align-items:center;gap:14px;">
            <div class="pf-squircle" id="pf-edit-preview" style="width:68px;height:68px;">
              ${pfSelectedAvatar
                ? `<img src="${pfEsc(pfSelectedAvatar)}" alt="آواتار" />`
                : `<div class="pf-squircle-fallback" style="font-size:1.45rem;"><i class="fa-solid fa-user-astronaut"></i></div>`}
            </div>
            <label class="pf-util-btn" style="flex:1;">
              <i class="fa-solid fa-image"></i>
              <span>انتخاب عکس از گالری</span>
              <input type="file" accept="image/*" hidden onchange="pfHandleAvatarUpload(this)" />
            </label>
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
      </section>`;
  } else if (pfView === "bookmarks") {
    const shelfMap = typeof getShelfStatusMap === "function" ? getShelfStatusMap() : {};
    const filteredBm = pfBmFilter === "all"
      ? bmWorks
      : bmWorks.filter(m => (shelfMap[String(m.id)] || "plan") === pfBmFilter);
    const cntReading = bmWorks.filter(m => shelfMap[String(m.id)] === "reading").length;
    const cntPlan = bmWorks.filter(m => (shelfMap[String(m.id)] || "plan") === "plan").length;
    const cntDone = bmWorks.filter(m => shelfMap[String(m.id)] === "done").length;

    panelHtml = `
      <section class="pf-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <h2 style="font-size:.98rem;font-weight:900;color:#f8fafc;">لیست مطالعه من</h2>
          <span style="font-size:.74rem;color:#94a3b8;">${filteredBm.length} اثر</span>
        </div>
        <div class="pf-chips">
          <button type="button" class="pf-chip ${pfBmFilter === "all" ? "is-active" : ""}" onclick="pfSetBmFilter('all')">همه (${bmWorks.length})</button>
          <button type="button" class="pf-chip ${pfBmFilter === "reading" ? "is-active" : ""}" onclick="pfSetBmFilter('reading')">در حال خواندن (${cntReading})</button>
          <button type="button" class="pf-chip ${pfBmFilter === "plan" ? "is-active" : ""}" onclick="pfSetBmFilter('plan')">بعداً می‌خوانم (${cntPlan})</button>
          <button type="button" class="pf-chip ${pfBmFilter === "done" ? "is-active" : ""}" onclick="pfSetBmFilter('done')">تمام‌شده (${cntDone})</button>
        </div>
        ${filteredBm.length
          ? `<div class="pf-bm-grid">
              ${filteredBm.map(m => {
                const st = shelfMap[String(m.id)];
                return `
                <a href="${mangaUrl(m, { tab: 'chapters' })}" class="pf-bm-card">
                  <div class="pf-bm-poster">
                    <img src="${cv(m.cover)}" alt="${pfEsc(m.titleFa)}" loading="lazy" />
                    ${st && PF_SHELF_LABELS[st] ? `<span class="pf-bm-status">${PF_SHELF_LABELS[st]}</span>` : ""}
                  </div>
                  <div class="pf-bm-name">${pfEsc(m.titleFa)}</div>
                </a>`;
              }).join("")}
            </div>`
          : `<div class="pf-empty">در این دسته هنوز اثری نداری! از صفحه هر مانگا وضعیتش رو انتخاب کن.</div>`}
      </section>`;
  } else if (pfView === "tickets") {
    panelHtml = `
      <section class="pf-panel">
        <h2 style="font-size:.98rem;font-weight:900;color:#f8fafc;">ارسال تیکت و درخواست</h2>
        <form class="pf-form" onsubmit="pfSubmitTicket(event)">
          <div class="pf-field">
            <label for="pf-tk-cat">موضوع</label>
            <select id="pf-tk-cat">
              <option value="درخواست مانگا/مانهوا">درخواست افزودن مانگا / مانهوا</option>
              <option value="گزارش خرابی چپتر">گزارش خرابی چپتر یا صفحه</option>
              <option value="پیشنهاد و پشتیبانی">پیشنهاد و پشتیبانی</option>
            </select>
          </div>
          <div class="pf-field">
            <label for="pf-tk-sub">عنوان</label>
            <input id="pf-tk-sub" type="text" placeholder="مثلاً: درخواست مانهوای Omniscient Reader" maxlength="120" required />
          </div>
          <div class="pf-field">
            <label for="pf-tk-msg">توضیحات</label>
            <textarea id="pf-tk-msg" placeholder="اسم اثر، شماره چپتر خراب یا توضیح دلخواهت رو بنویس..." maxlength="1500" required></textarea>
          </div>
          <button type="submit" id="pf-tk-btn" class="btn-cta" style="width:100%;justify-content:center;">ارسال تیکت</button>
        </form>
        <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
          <h3 style="font-size:.88rem;font-weight:900;color:#cbd5e1;">تیکت‌های من (${pfTickets.length})</h3>
          ${pfTickets.length
            ? pfTickets.map(t => `
              <div class="pf-ticket-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <strong style="font-size:.84rem;color:#f8fafc;">${pfEsc(t.subject)}</strong>
                  <span class="pf-ticket-status ${t.status === "انجام شد" || t.status === "پاسخ داده‌شده" ? "is-done" : ""}">${pfEsc(t.status || "در انتظار بررسی")}</span>
                </div>
                <div style="font-size:.72rem;color:#60a5fa;">${pfEsc(t.category || "")}</div>
                <p style="font-size:.8rem;color:#cbd5e1;line-height:1.65;white-space:pre-wrap;">${pfEsc(t.message)}</p>
                ${t.admin_reply ? `<div class="pf-ticket-reply"><strong>پاسخ ادمین:</strong> ${pfEsc(t.admin_reply)}</div>` : ""}
              </div>`).join("")
            : `<div class="pf-empty">هنوز تیکتی ثبت نکردی.</div>`}
        </div>
      </section>`;
  } else if (pfView === "notifs") {
    panelHtml = `
      <section class="pf-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <h2 style="font-size:.98rem;font-weight:900;color:#f8fafc;">اعلان چپترهای جدید</h2>
          ${unreadNotifs > 0 ? `<button type="button" onclick="pfMarkAllNotifsRead()" class="pf-lvl-tag" style="cursor:pointer;">خوانده شد ✓</button>` : ""}
        </div>
        ${pfNotifs.length
          ? `<div class="pf-history-list">
              ${pfNotifs.map(n => `
                <a href="${mangaUrl(n.manga, { tab: 'chapters' })}" class="pf-hist-row">
                  <img src="${cv(n.manga.cover)}" alt="${pfEsc(n.manga.titleFa)}" loading="lazy" />
                  <div class="pf-hist-info">
                    <div class="pf-hist-title">${pfEsc(n.manga.titleFa)}</div>
                    <div class="pf-hist-sub">چپتر ${n.chapterNum} منتشر شد</div>
                  </div>
                  <span class="pf-glass-cta">مطالعه</span>
                </a>`).join("")}
            </div>`
          : `<div class="pf-empty">اعلان جدیدی نداری—همه چپترها رو خوندی!</div>`}
      </section>`;
  } else {
    panelHtml = `
      <section class="pf-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <h2 style="font-size:.98rem;font-weight:900;color:#f8fafc;">آخرین مطالعه‌ها</h2>
          <span style="font-size:.74rem;color:#94a3b8;">${readWorks.length} اثر</span>
        </div>
        ${readWorks.length
          ? `<div class="pf-history-list">
              ${readWorks.slice(0, 6).map(({ m, meta, href }) => `
                <a href="${href}" class="pf-hist-row">
                  <img src="${cv(m.cover)}" alt="${pfEsc(m.titleFa)}" loading="lazy" />
                  <div class="pf-hist-info">
                    <div class="pf-hist-title">${pfEsc(m.titleFa)}</div>
                    <div class="pf-hist-sub">${pfEsc(meta)}</div>
                  </div>
                  <span class="pf-glass-cta">ادامه</span>
                </a>`).join("")}
            </div>`
          : `<div class="pf-empty">هنوز اثری نخوندی—یه مانگا باز کن تا اینجا بیاد!</div>`}
      </section>`;
  }

  root.innerHTML = `
    <div class="pf-shell">
      <section class="pf-banner-wrap">
        <div class="pf-cover-strip">
          ${bannerCover ? `<img src="${bannerCover}" alt="" aria-hidden="true" />` : ""}
          <div class="pf-cover-dots"></div>
          <div class="pf-cover-fade"></div>
          <div class="pf-top-actions">
            <button type="button" class="pf-icon-pill ${pfView === "notifs" ? "is-active" : ""}" onclick="pfSetView('notifs')" aria-label="اعلان‌ها">
              <i class="fa-regular fa-bell"></i>
              ${unreadNotifs > 0 ? `<span class="pf-dot-badge">${unreadNotifs}</span>` : ""}
            </button>
            <button type="button" class="pf-icon-pill ${pfView === "edit" ? "is-active" : ""}" onclick="pfSetView('edit')" aria-label="ویرایش پروفایل">
              <i class="fa-solid fa-pen"></i>
            </button>
            <button type="button" class="pf-icon-pill is-danger" onclick="pfLogout()" aria-label="خروج">
              <i class="fa-solid fa-right-from-bracket"></i>
            </button>
          </div>
        </div>

        <div class="pf-identity">
          <div class="pf-squircle">
            ${avatarUrl
              ? `<img src="${pfEsc(avatarUrl)}" alt="${pfEsc(displayName)}" />`
              : `<div class="pf-squircle-fallback"><i class="fa-solid fa-user-astronaut"></i></div>`}
          </div>
          <div class="pf-id-meta">
            <div class="pf-name-row">
              <h1 class="pf-name">${pfEsc(displayName)}</h1>
              <span class="pf-lvl-tag">سطح ${lvl.lvl} · ${lvl.label}</span>
            </div>
            <div class="pf-email-txt">${pfEsc(pfSession.user.email || "")}</div>
          </div>
        </div>

        <div class="pf-xp-box">
          <div class="pf-xp-head">
            <span>پیشرفت سطح مطالعه</span>
            <span>${lvl.isMax ? "حداکثر سطح!" : `${lvl.remain} چپتر تا سطح بعدی`}</span>
          </div>
          <div class="pf-xp-track"><div class="pf-xp-fill" style="width:${lvl.pct}%"></div></div>
        </div>
      </section>

      <section class="pf-bento">
        <button type="button" class="pf-bento-tile is-blue" onclick="pfSetView('reading')">
          <div class="pf-bento-num">${totalCh}</div>
          <div class="pf-bento-lbl">چپتر خوانده</div>
        </button>
        <button type="button" class="pf-bento-tile is-amber" onclick="pfSetView('reading')">
          <div class="pf-bento-num">${readWorks.length}</div>
          <div class="pf-bento-lbl">آثار من</div>
        </button>
        <button type="button" class="pf-bento-tile is-cyan" onclick="pfSetView('bookmarks')">
          <div class="pf-bento-num">${bmWorks.length}</div>
          <div class="pf-bento-lbl">لیست من</div>
        </button>
      </section>

      <div class="pf-seg">
        <button type="button" class="pf-seg-btn ${pfView === "reading" ? "is-active" : ""}" onclick="pfSetView('reading')">مطالعه‌ها</button>
        <button type="button" class="pf-seg-btn ${pfView === "bookmarks" ? "is-active" : ""}" onclick="pfSetView('bookmarks')">لیست من</button>
        <button type="button" class="pf-seg-btn ${pfView === "tickets" ? "is-active" : ""}" onclick="pfSetView('tickets')">تیکت</button>
        <button type="button" class="pf-seg-btn ${pfView === "notifs" ? "is-active" : ""}" onclick="pfSetView('notifs')">اعلان‌ها${unreadNotifs > 0 ? ` (${unreadNotifs})` : ""}</button>
      </div>

      ${panelHtml}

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
    </div>`;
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
    await pfLoadTickets();
    pfBuildNotifications();
    if (confirmed) {
      const nextUrl = pfGetNextUrl();
      try { sessionStorage.removeItem("blu_auth_next"); } catch (e) {}
      if (nextUrl) { location.href = nextUrl; return; }
      showToast("با موفقیت وارد حساب شدید ✓");
    }
  }
  pfRender();
});
