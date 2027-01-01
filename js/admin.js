// Blu Manga — Studio Chapter Upload Admin (Direct GitHub API + Per-Manga Folders + Auto WebP)
let chaptersDb = {};
let selectedPages = []; // [{ file, url, name }]
let ghConnected = false;

const GH_STORAGE_KEY = "bluMangaGhCfg_v1";

function slugifyManga(m) {
  const raw = (m.titleEn || `manga-${m.id}`)
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return raw || `manga-${m.id}`;
}

function getGhConfig() {
  return {
    owner: (document.getElementById("gh-owner")?.value || "gchghhvdb").trim(),
    repo: (document.getElementById("gh-repo")?.value || "blu-manga-pro").trim(),
    chRepo: (document.getElementById("gh-ch-repo")?.value || "").trim(),
    token: (document.getElementById("gh-token")?.value || "").trim()
  };
}

function loadSavedGhConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(GH_STORAGE_KEY) || "null");
    if (saved) {
      if (saved.owner) document.getElementById("gh-owner").value = saved.owner;
      if (saved.repo) document.getElementById("gh-repo").value = saved.repo;
      if (saved.chRepo && document.getElementById("gh-ch-repo")) document.getElementById("gh-ch-repo").value = saved.chRepo;
      if (saved.token) {
        document.getElementById("gh-token").value = saved.token;
        setGhStatus(true, saved.chRepo && saved.chRepo !== saved.repo ? `${saved.repo} + ${saved.chRepo}` : `${saved.owner}/${saved.repo}`);
        document.getElementById("gh-settings-body").style.display = "none";
      }
    }
  } catch (e) {}
}

function setGhStatus(ok, label) {
  ghConnected = ok;
  const pill = document.getElementById("gh-status-pill");
  if (!pill) return;
  pill.className = ok ? "status-pill is-ok" : "status-pill is-off";
  pill.textContent = ok ? `متصل: ${label}` : "متصل نیست";
}

function toggleGhSettings() {
  const body = document.getElementById("gh-settings-body");
  if (!body) return;
  body.style.display = body.style.display === "none" ? "flex" : "none";
}

async function saveAndTestGithub() {
  const cfg = getGhConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    showToast("لطفاً نام کاربری، ریپازیتوری و توکن گیت‌هاب را وارد کن");
    return;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: "application/vnd.github+json"
      }
    });
    if (!res.ok) throw new Error(`کد خطا: ${res.status}`);
    const data = await res.json();
    if (data.permissions && data.permissions.push === false) {
      showToast("توکن فقط خواندنی است؛ دسترسی Contents: Read & Write لازم است");
      return;
    }
    if (cfg.chRepo && cfg.chRepo !== cfg.repo) {
      const r2 = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.chRepo}`, {
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github+json" }
      });
      if (!r2.ok) throw new Error(`ریپازیتوری انبار (${cfg.chRepo}) پیدا نشد یا توکن به آن دسترسی ندارد (کد ${r2.status})`);
      const d2 = await r2.json();
      if (d2.permissions && d2.permissions.push === false) {
        showToast(`توکن دسترسی نوشتن روی ${cfg.chRepo} ندارد!`);
        return;
      }
    }
    localStorage.setItem(GH_STORAGE_KEY, JSON.stringify(cfg));
    setGhStatus(true, cfg.chRepo && cfg.chRepo !== cfg.repo ? `${cfg.repo} + ${cfg.chRepo}` : `${cfg.owner}/${cfg.repo}`);
    document.getElementById("gh-settings-body").style.display = "none";
    showToast("اتصال به گیت‌هاب با موفقیت برقرار شد!");
    if (typeof populateStorageRepoDropdown === "function") populateStorageRepoDropdown().then(refreshRepoStorage);
    loadChaptersRegistry(true);
  } catch (err) {
    setGhStatus(false, "");
    showToast(err.message || "اتصال ناموفق بود؛ توکن یا نام ریپازیتوری را چک کن");
  }
}

function clearGithubToken() {
  localStorage.removeItem(GH_STORAGE_KEY);
  document.getElementById("gh-token").value = "";
  setGhStatus(false, "");
  document.getElementById("gh-settings-body").style.display = "flex";
  showToast("توکن از حافظه دستگاه پاک شد");
}

function getSelectedManga() {
  const id = Number(document.getElementById("adm-manga")?.value || 0);
  return mangaDatabase.find(m => m.id === id) || mangaDatabase[0];
}

function populateMangaSelect() {
  const sel = document.getElementById("adm-manga");
  if (!sel) return;
  sel.innerHTML = mangaDatabase.map(m =>
    `<option value="${m.id}">${m.titleFa} (${m.titleEn})</option>`
  ).join("");
  onMangaChange();
}

function onMangaChange() {
  const m = getSelectedManga();
  if (!m) return;
  const slug = slugifyManga(m);
  document.getElementById("prev-cover").src = cv(m.cover);
  document.getElementById("prev-cover").alt = m.titleFa;
  document.getElementById("prev-title").textContent = `${m.titleFa} — ${m.titleEn}`;

  // Auto-suggest next chapter number
  const entry = chaptersDb[String(m.id)];
  const existingNums = entry && entry.chapters ? Object.keys(entry.chapters).map(Number).filter(n => !isNaN(n)) : [];
  const nextNum = existingNums.length ? Math.max(...existingNums) + 1 : 1;
  document.getElementById("adm-ch-num").value = nextNum;
  const bStart = document.getElementById("batch-start-num");
  if (bStart) bStart.value = nextNum;

  updateTargetPathPreview();
  renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();
}

function updateTargetPathPreview() {
  const m = getSelectedManga();
  if (!m) return;
  const slug = slugifyManga(m);
  const ch = (document.getElementById("adm-ch-num")?.value || "1").trim();
  const el = document.getElementById("prev-path");
  if (el) el.textContent = `chapters/${slug}/${ch}/001.webp ...`;
}

function naturalCompare(a, b) {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}

function handleFilesSelected(fileList) {
  if (!fileList || !fileList.length) return;
  const incoming = Array.from(fileList).filter(f => f.type.startsWith("image/")).sort(naturalCompare);
  for (const file of incoming) {
    selectedPages.push({ file, url: URL.createObjectURL(file), name: file.name });
  }
  document.getElementById("pages-input").value = "";
  renderSelectedPages();
}

function renderSelectedPages() {
  const grid = document.getElementById("pages-grid");
  const badge = document.getElementById("pages-count-badge");
  const toolbar = document.getElementById("pages-toolbar");
  if (!grid) return;

  badge.textContent = `${selectedPages.length} صفحه`;
  toolbar.style.display = selectedPages.length ? "flex" : "none";

  grid.innerHTML = selectedPages.map((p, idx) => `
    <div class="page-tile">
      <span class="page-num-tag">${String(idx + 1).padStart(3, "0")}</span>
      <img src="${p.url}" alt="صفحه ${idx + 1}" loading="lazy" />
      <div class="page-tile-actions">
        <button type="button" onclick="movePage(${idx}, -1)" aria-label="جابه‌جایی به قبل" ${idx === 0 ? "disabled style='opacity:.35'" : ""}>▶</button>
        <button type="button" onclick="movePage(${idx}, 1)" aria-label="جابه‌جایی به بعد" ${idx === selectedPages.length - 1 ? "disabled style='opacity:.35'" : ""}>◀</button>
        <button type="button" class="btn-del" onclick="removePage(${idx})" aria-label="حذف"><i class="fa-solid fa-xmark"></i></button>
      </div>
    </div>
  `).join("");
}

function movePage(idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= selectedPages.length) return;
  const tmp = selectedPages[idx];
  selectedPages[idx] = selectedPages[target];
  selectedPages[target] = tmp;
  renderSelectedPages();
}

function removePage(idx) {
  const [removed] = selectedPages.splice(idx, 1);
  if (removed && removed.url) URL.revokeObjectURL(removed.url);
  renderSelectedPages();
}

function reversePagesOrder() {
  selectedPages.reverse();
  renderSelectedPages();
}

function clearSelectedPages() {
  selectedPages.forEach(p => p.url && URL.revokeObjectURL(p.url));
  selectedPages = [];
  renderSelectedPages();
}


/* ---------- Archive & PDF Extraction (ZIP / CBZ / PDF) ---------- */
function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    s.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      } else {
        reject(new Error("بارگذاری مبدل PDF ناموفق بود"));
      }
    };
    s.onerror = () => reject(new Error("عدم دسترسی به مبدل PDF (اینترنت را چک کن)"));
    document.head.appendChild(s);
  });
}

async function extractZipOrCbz(file) {
  if (typeof JSZip === "undefined") {
    throw new Error("کتابخانه استخراج ZIP هنوز لود نشده؛ یک لحظه بعد دوباره امتحان کن");
  }
  setProgress(true, `در حال باز کردن فایل ${file.name}...`, 12);
  const zip = await JSZip.loadAsync(file);
  const imgExts = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
  const entries = [];
  zip.forEach((relPath, entry) => {
    if (!entry.dir && !relPath.startsWith("__MACOSX") && imgExts.test(relPath)) {
      entries.push({ name: relPath, entry });
    }
  });
  entries.sort(naturalCompare);
  if (!entries.length) throw new Error("هیچ تصویر صفحه‌ای داخل این فایل زیپ پیدا نشد");

  let added = 0;
  for (let i = 0; i < entries.length; i++) {
    setProgress(true, `استخراج صفحه ${i + 1} از ${entries.length}...`, ((i + 1) / entries.length) * 100);
    const blob = await entries[i].entry.async("blob");
    const ext = (entries[i].name.split(".").pop() || "jpg").toLowerCase();
    const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
    const typedFile = new File([blob], entries[i].name.split("/").pop(), { type: mime });
    selectedPages.push({ file: typedFile, url: URL.createObjectURL(typedFile), name: typedFile.name });
    added++;
  }
  return added;
}

async function extractPdfPages(file) {
  setProgress(true, "در حال آماده‌سازی مبدل PDF...", 8);
  const pdfjs = await ensurePdfJs();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const total = pdf.numPages;
  if (!total) throw new Error("این فایل PDF هیچ صفحه‌ای ندارد");

  for (let p = 1; p <= total; p++) {
    setProgress(true, `استخراج صفحه ${p} از ${total} از PDF...`, (p / total) * 100);
    const page = await pdf.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(2, Math.max(1.25, 1300 / baseVp.width));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
    const blob = await new Promise(res => canvas.toBlob(res, "image/webp", 0.84) || canvas.toBlob(res, "image/jpeg", 0.88));
    const pageFile = new File([blob], `page_${String(p).padStart(3, "0")}.webp`, { type: blob.type || "image/webp" });
    selectedPages.push({ file: pageFile, url: URL.createObjectURL(pageFile), name: pageFile.name });
  }
  return total;
}

async function handleArchiveSelected(fileList) {
  if (!fileList || !fileList.length) return;
  const file = fileList[0];
  const inp = document.getElementById("archive-input");
  if (inp) inp.value = "";

  const lower = (file.name || "").toLowerCase();
  try {
    let count = 0;
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      count = await extractPdfPages(file);
    } else if (lower.endsWith(".zip") || lower.endsWith(".cbz") || file.type.includes("zip")) {
      count = await extractZipOrCbz(file);
    } else if (file.type.startsWith("image/")) {
      handleFilesSelected([file]);
      return;
    } else {
      showToast("فرمت پشتیبانی‌شده: ZIP ،CBZ یا PDF (فایل RAR اول باید به ZIP تبدیل شود)");
      return;
    }
    renderSelectedPages();
    setProgress(false);
    showToast(`${count} صفحه با موفقیت از فایل استخراج و مرتب شد!`);
  } catch (err) {
    setProgress(false);
    showToast(err.message || "خطا در باز کردن فایل چپتر");
  }
}

/* ---------- Image WebP Compression & Base64 ---------- */
function fileToBase64(file, convertWebp) {
  return new Promise((resolve, reject) => {
    const lowerName = String(file.name || "").toLowerCase();
    const alreadyFast = (lowerName.endsWith(".webp") && file.size <= 750 * 1024) ||
                        ((lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) && file.size <= 220 * 1024);
    if (!convertWebp || alreadyFast) {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        resolve({ base64: res.split(",")[1], ext });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const maxW = 1400;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxW) {
        h = Math.round(h * (maxW / w));
        w = maxW;
      }
      if (h > 10000) {
        const reader = new FileReader();
        reader.onload = () => {
          const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
          resolve({ base64: String(reader.result || "").split(",")[1], ext });
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL("image/webp", 0.82);
      if (dataUrl.startsWith("data:image/webp")) {
        resolve({ base64: dataUrl.split(",")[1], ext: "webp" });
      } else {
        const jpgUrl = canvas.toDataURL("image/jpeg", 0.85);
        resolve({ base64: jpgUrl.split(",")[1], ext: "jpg" });
      }
    };
    img.onerror = e => { URL.revokeObjectURL(objUrl); reject(e); };
    img.src = objUrl;
  });
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

/* ---------- GitHub Contents API Helpers ---------- */
async function ghGetFileSha(cfg, path) {
  const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`, {
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github+json" }
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub GET ${path}: ${res.status}`);
  const j = await res.json();
  return j.sha || null;
}

async function ghPutFile(cfg, path, base64Content, message) {
  const sha = await ghGetFileSha(cfg, path);
  const body = { message, content: base64Content };
  if (sha) body.sha = sha;
  const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => "");
    throw new Error(`خطای آپلود ${path} (${res.status}): ${errTxt.slice(0, 120)}`);
  }
  return res.json();
}

function setProgress(visible, text, pct) {
  const box = document.getElementById("upload-progress-box");
  if (!box) return;
  box.classList.toggle("is-visible", visible);
  if (text !== undefined) document.getElementById("upload-progress-text").textContent = text;
  if (pct !== undefined) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    document.getElementById("upload-progress-pct").textContent = `${p}%`;
    document.getElementById("upload-progress-fill").style.width = `${p}%`;
  }
}

/* ---------- GitHub Git Data API (Single Atomic Commit = 1 Pages Build!) ---------- */
async function ghApi(cfg, method, endpoint, bodyObj) {
  const opts = {
    method,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json"
    }
  };
  if (bodyObj !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(bodyObj);
  }
  let url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}${endpoint}`;
  if (method === "GET") {
    url += (url.includes("?") ? "&" : "?") + "t=" + Date.now();
  }
  const res = await fetch(url, opts);
  if (!res.ok) {
    const errTxt = await res.text().catch(() => "");
    const err = new Error(`خطای گیت‌هاب (${res.status}): ${errTxt.slice(0, 140)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function ghCreateBlob(cfg, base64Content, attempt = 1) {
  try {
    const data = await ghApi(cfg, "POST", "/git/blobs", {
      content: base64Content,
      encoding: "base64"
    });
    return data.sha;
  } catch (err) {
    if (attempt < 3) {
      await new Promise(r => setTimeout(r, 700 * attempt));
      return ghCreateBlob(cfg, base64Content, attempt + 1);
    }
    throw err;
  }
}

async function ghCommitMultipleFiles(cfg, filesList, message, attempt = 1) {
  // 1. Always fetch fresh default branch HEAD commit & its base tree (no cache!)
  const repoInfo = await ghApi(cfg, "GET", "");
  const branch = repoInfo.default_branch || "main";
  const refData = await ghApi(cfg, "GET", `/git/ref/heads/${branch}`);
  const headSha = refData.object.sha;
  const commitData = await ghApi(cfg, "GET", `/git/commits/${headSha}`);
  const baseTreeSha = commitData.tree.sha;

  // 2. Create one tree with all uploaded blobs
  const treeEntries = filesList.map(item => ({
    path: item.path,
    mode: "100644",
    type: "blob",
    sha: item.sha
  }));
  const newTree = await ghApi(cfg, "POST", "/git/trees", {
    base_tree: baseTreeSha,
    tree: treeEntries
  });

  // 3. Create ONE commit
  const newCommit = await ghApi(cfg, "POST", "/git/commits", {
    message,
    tree: newTree.sha,
    parents: [headSha]
  });

  // 4. Move branch pointer ONCE (auto-retry once on 422 race without re-uploading blobs!)
  try {
    await ghApi(cfg, "PATCH", `/git/refs/heads/${branch}`, {
      sha: newCommit.sha,
      force: false
    });
    return newCommit.sha;
  } catch (err) {
    if (err && err.status === 422 && attempt < 3) {
      await new Promise(r => setTimeout(r, 700));
      return ghCommitMultipleFiles(cfg, filesList, message, attempt + 1);
    }
    throw err;
  }
}

/* ---------- Main Upload Flow (All Pages in 1 Single Commit) ---------- */
async function uploadChapterToGithub() {
  const cfg = getGhConfig();
  if (!cfg.token) {
    document.getElementById("gh-settings-body").style.display = "flex";
    showToast("اول در مرحله ۱ توکن گیت‌هاب رو وارد و ذخیره کن");
    return;
  }
  if (!selectedPages.length) {
    showToast("حداقل یک تصویر صفحه انتخاب کن");
    return;
  }

  const m = getSelectedManga();
  const slug = slugifyManga(m);
  const chNum = String(document.getElementById("adm-ch-num").value || "").trim();
  const chTitle = (document.getElementById("adm-ch-title").value || "").trim();
  const convertWebp = document.getElementById("opt-webp").checked;

  if (!chNum) { showToast("شماره چپتر را وارد کن"); return; }

  const btn = document.getElementById("btn-upload-gh");
  const doneBox = document.getElementById("upload-done-link");
  btn.disabled = true;
  doneBox.style.display = "none";

  try {
    setProgress(true, "در حال دریافت آخرین نسخه chapters.json...", 3);
    await loadChaptersRegistry(true);

    const totalPages = selectedPages.length;
    const uploadedPaths = new Array(totalPages);
    const blobItems = new Array(totalPages);
    let completed = 0;

    const useExternalChRepo = Boolean(cfg.chRepo && cfg.chRepo !== cfg.repo);
    const chCfg = useExternalChRepo ? { owner: cfg.owner, repo: cfg.chRepo, token: cfg.token } : cfg;
    let chBranch = "main";
    if (useExternalChRepo) {
      const chRepoInfo = await ghApi(chCfg, "GET", "");
      chBranch = chRepoInfo.default_branch || "main";
    }

    const CONCURRENCY = 8;
    let nextIdx = 0;
    async function worker() {
      while (nextIdx < totalPages) {
        const i = nextIdx++;
        const pageNumStr = String(i + 1).padStart(3, "0");
        const { base64, ext } = await fileToBase64(selectedPages[i].file, convertWebp);
        const relPath = `chapters/${slug}/${chNum}/${pageNumStr}.${ext}`;
        const sha = await ghCreateBlob(chCfg, base64);
        uploadedPaths[i] = useExternalChRepo
          ? `https://cdn.jsdelivr.net/gh/${cfg.owner}/${cfg.chRepo}@${chBranch}/${relPath}`
          : relPath;
        blobItems[i] = { path: relPath, sha };
        completed++;
        setProgress(
          true,
          `آپلود صفحه ${completed} از ${totalPages}${useExternalChRepo ? ` در ${cfg.chRepo}` : ""}...`,
          5 + (completed / totalPages) * 85
        );
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, totalPages) }, () => worker()));

    const idKey = String(m.id);
    if (!chaptersDb[idKey]) chaptersDb[idKey] = { slug, titles: {}, chapters: {} };
    chaptersDb[idKey].slug = slug;
    if (!chaptersDb[idKey].titles) chaptersDb[idKey].titles = {};
    if (!chaptersDb[idKey].chapters) chaptersDb[idKey].chapters = {};
    if (chTitle) chaptersDb[idKey].titles[chNum] = chTitle;
    if (!chaptersDb[idKey].dates) chaptersDb[idKey].dates = {};
    const nowTs = Date.now();
    chaptersDb[idKey].dates[chNum] = nowTs;
    chaptersDb[idKey].updatedAt = nowTs;
    chaptersDb[idKey].chapters[chNum] = uploadedPaths;

    if (useExternalChRepo) {
      setProgress(true, `ثبت صفحات در ریپازیتوری انبار (${cfg.chRepo})...`, 92);
      await ghCommitMultipleFiles(chCfg, blobItems, `Add ${slug} chapter ${chNum} (${totalPages} pages)`);
      setProgress(true, "به‌روزرسانی فهرست چپترها در سایت اصلی...", 96);
      const jsonBlobSha = await ghCreateBlob(cfg, utf8ToBase64(JSON.stringify(chaptersDb, null, 2)));
      await ghCommitMultipleFiles(cfg, [{ path: "data/chapters.json", sha: jsonBlobSha }], `Register ${slug} chapter ${chNum} via ${cfg.chRepo}`);
    } else {
      setProgress(true, "در حال ثبت نهایی همه صفحات در یک کامیت واحد...", 94);
      const jsonBlobSha = await ghCreateBlob(cfg, utf8ToBase64(JSON.stringify(chaptersDb, null, 2)));
      blobItems.push({ path: "data/chapters.json", sha: jsonBlobSha });
      await ghCommitMultipleFiles(cfg, blobItems, `Add ${slug} chapter ${chNum} (${totalPages} pages)`);
    }

    setProgress(true, `همه ${totalPages} صفحه چپتر ${chNum} با فقط ۱ بار بیلد منتشر شد!`, 100);
    showToast("چپتر با موفقیت و در یک کامیت واحد ثبت شد!");
    clearSelectedPages();
    document.getElementById("adm-ch-title").value = "";
    const numVal = Number(chNum);
    if (!isNaN(numVal)) {
      document.getElementById("adm-ch-num").value = numVal + 1;
      updateTargetPathPreview();
    }
    renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();

    doneBox.innerHTML = `
      <a href="manga.html?id=${m.id}&tab=chapters" class="btn-secondary" style="width:100%;justify-content:center;border-color:rgba(34,197,94,.45);color:#86efac;">
        <i class="fa-solid fa-book-open-reader" aria-hidden="true"></i>
        <span>مشاهده چپتر ${chNum} در صفحه‌ی «${m.titleFa}» (پس از ~۱ دقیقه بروزرسانی گیت‌هاب)</span>
      </a>`;
    doneBox.style.display = "block";
  } catch (err) {
    setProgress(true, err.message || "خطا در آپلود روی گیت‌هاب", 0);
    showToast("آپلود متوقف شد؛ پیام خطا را ببین");
  } finally {
    btn.disabled = false;
  }
}


/* ---------- Batch Multi-Chapter Upload (10+ ZIP/CBZ/PDF Chapters in 1 Single Atomic Commit) ---------- */
let batchQueue = []; // [{ file, chNum }]

function handleBatchFilesSelected(fileList) {
  if (!fileList || !fileList.length) return;
  const files = Array.from(fileList)
    .filter(f => /\.(zip|cbz|pdf)$/i.test(f.name) || f.type === "application/pdf" || f.type.includes("zip"))
    .sort(naturalCompare);
  document.getElementById("batch-files-input").value = "";
  if (!files.length) {
    showToast("فقط فایل‌های ZIP، CBZ یا PDF پشتیبانی می‌شوند");
    return;
  }
  const startNum = Number(document.getElementById("batch-start-num")?.value) || 1;
  const baseOffset = batchQueue.length;
  files.forEach((file, i) => {
    batchQueue.push({ file, chNum: String(startNum + baseOffset + i) });
  });
  renderBatchQueue();
  showToast(`${files.length} فایل چپتر به صف آپلود گروهی اضافه شد`);
}

function renumberBatchSequential() {
  const start = Number(document.getElementById("batch-start-num")?.value);
  const base = isNaN(start) ? 1 : start;
  batchQueue.forEach((item, i) => { item.chNum = String(base + i); });
  renderBatchQueue();
}

function detectBatchNumbersFromNames() {
  let matched = 0;
  batchQueue.forEach((item, i) => {
    const m = item.file.name.match(/(\d+(?:\.\d+)?)/);
    if (m) { item.chNum = m[1]; matched++; }
  });
  renderBatchQueue();
  showToast(matched ? `شماره ${matched} چپتر از نام فایل تشخیص داده شد` : "عددی در نام فایل‌ها پیدا نشد");
}

function updateBatchChNum(idx, val) {
  if (batchQueue[idx]) batchQueue[idx].chNum = String(val || "").trim();
}

function moveBatchItem(idx, delta) {
  const t = idx + delta;
  if (t < 0 || t >= batchQueue.length) return;
  const tmp = batchQueue[idx];
  batchQueue[idx] = batchQueue[t];
  batchQueue[t] = tmp;
  renderBatchQueue();
}

function removeBatchItem(idx) {
  batchQueue.splice(idx, 1);
  renderBatchQueue();
}

function clearBatchQueue() {
  batchQueue = [];
  renderBatchQueue();
}

function renderBatchQueue() {
  const listEl = document.getElementById("batch-queue-list");
  const badge = document.getElementById("batch-count-badge");
  const toolbar = document.getElementById("batch-toolbar");
  const btn = document.getElementById("btn-upload-batch");
  const btnLbl = document.getElementById("btn-upload-batch-lbl");
  if (!listEl) return;

  badge.textContent = `${batchQueue.length} فایل`;
  toolbar.style.display = batchQueue.length ? "flex" : "none";
  btn.style.display = batchQueue.length ? "inline-flex" : "none";
  if (btnLbl) btnLbl.textContent = `آپلود یکجای همه ${batchQueue.length} چپتر روی گیت‌هاب (فقط ۱ بیلد)`;

  listEl.innerHTML = batchQueue.map((item, idx) => `
    <div class="ch-list-item" style="gap:8px;">
      <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
        <span style="font-size:.74rem;color:#c084fc;font-weight:800;flex:none;">چپتر</span>
        <input type="number" step="0.5" value="${item.chNum}" onchange="updateBatchChNum(${idx}, this.value)" class="admin-input" style="width:74px;min-height:36px;padding:0 8px;text-align:center;flex:none;" />
        <div style="min-width:0;flex:1;">
          <div style="font-size:.78rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" dir="ltr">${item.file.name}</div>
          <div style="font-size:.68rem;color:var(--text-secondary);">${(item.file.size / (1024 * 1024)).toFixed(1)} MB</div>
        </div>
      </div>
      <div style="display:flex;gap:4px;flex:none;">
        <button type="button" onclick="moveBatchItem(${idx}, -1)" class="btn-secondary" style="min-height:32px;padding:0 8px;font-size:.7rem;" ${idx === 0 ? "disabled style='opacity:.35'" : ""}>▲</button>
        <button type="button" onclick="moveBatchItem(${idx}, 1)" class="btn-secondary" style="min-height:32px;padding:0 8px;font-size:.7rem;" ${idx === batchQueue.length - 1 ? "disabled style='opacity:.35'" : ""}>▼</button>
        <button type="button" onclick="removeBatchItem(${idx})" class="btn-secondary" style="min-height:32px;padding:0 8px;font-size:.7rem;color:#fca5a5;">×</button>
      </div>
    </div>
  `).join("");
}

function setBatchProgress(visible, text, pct) {
  const box = document.getElementById("batch-progress-box");
  if (!box) return;
  box.classList.toggle("is-visible", visible);
  if (text !== undefined) document.getElementById("batch-progress-text").textContent = text;
  if (pct !== undefined) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    document.getElementById("batch-progress-pct").textContent = `${p}%`;
    document.getElementById("batch-progress-fill").style.width = `${p}%`;
  }
}

async function extractChapterFileToFiles(file, onPageProgress) {
  const lower = (file.name || "").toLowerCase();
  const out = [];
  if (lower.endsWith(".pdf") || file.type === "application/pdf") {
    const pdfjs = await ensurePdfJs();
    const buf = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: buf }).promise;
    const total = pdf.numPages;
    for (let p = 1; p <= total; p++) {
      if (onPageProgress) onPageProgress(p, total);
      const page = await pdf.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(2, Math.max(1.25, 1300 / baseVp.width));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      const blob = await new Promise(res => canvas.toBlob(res, "image/webp", 0.82) || canvas.toBlob(res, "image/jpeg", 0.86));
      out.push(new File([blob], `page_${String(p).padStart(3, "0")}.webp`, { type: blob.type || "image/webp" }));
      canvas.width = 1; canvas.height = 1;
    }
    return out;
  }

  if (typeof JSZip === "undefined") throw new Error("کتابخانه ZIP هنوز بارگذاری نشده است");
  const zip = await JSZip.loadAsync(file);
  const imgExts = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
  const entries = [];
  zip.forEach((relPath, entry) => {
    if (!entry.dir && !relPath.startsWith("__MACOSX") && imgExts.test(relPath)) {
      entries.push({ name: relPath, entry });
    }
  });
  entries.sort(naturalCompare);
  let extDone = 0;
  const extracted = await Promise.all(entries.map(async (item) => {
    const blob = await item.entry.async("blob");
    extDone++;
    if (onPageProgress && (extDone % 4 === 0 || extDone === entries.length)) onPageProgress(extDone, entries.length);
    const ext = (item.name.split(".").pop() || "jpg").toLowerCase();
    const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
    return new File([blob], item.name.split("/").pop(), { type: mime });
  }));
  out.push(...extracted);
  return out;
}

async function uploadBatchChaptersToGithub() {
  const cfg = getGhConfig();
  if (!cfg.token) {
    document.getElementById("gh-settings-body").style.display = "flex";
    showToast("اول در مرحله ۱ توکن گیت‌هاب رو وارد و ذخیره کن");
    return;
  }
  if (!batchQueue.length) {
    showToast("اول چند فایل چپتر انتخاب کن");
    return;
  }

  const m = getSelectedManga();
  const slug = slugifyManga(m);
  const convertWebp = document.getElementById("opt-webp").checked;
  const btn = document.getElementById("btn-upload-batch");
  const doneBox = document.getElementById("batch-done-link");
  btn.disabled = true;
  doneBox.style.display = "none";

  try {
    setBatchProgress(true, "در حال دریافت آخرین نسخه chapters.json...", 2);
    await loadChaptersRegistry(true);

    const useExternalChRepo = Boolean(cfg.chRepo && cfg.chRepo !== cfg.repo);
    const chCfg = useExternalChRepo ? { owner: cfg.owner, repo: cfg.chRepo, token: cfg.token } : cfg;
    let chBranch = "main";
    if (useExternalChRepo) {
      const chRepoInfo = await ghApi(chCfg, "GET", "");
      chBranch = chRepoInfo.default_branch || "main";
    }

    const idKey = String(m.id);
    if (!chaptersDb[idKey]) chaptersDb[idKey] = { slug, titles: {}, chapters: {} };
    chaptersDb[idKey].slug = slug;
    if (!chaptersDb[idKey].titles) chaptersDb[idKey].titles = {};
    if (!chaptersDb[idKey].chapters) chaptersDb[idKey].chapters = {};

    const allBlobItems = [];
    const totalChapters = batchQueue.length;
    const uploadedChNums = [];

    for (let c = 0; c < totalChapters; c++) {
      const item = batchQueue[c];
      const chNum = String(item.chNum || (c + 1)).trim();
      const basePct = 4 + (c / totalChapters) * 86;
      const slicePct = 86 / totalChapters;

      setBatchProgress(true, `چپتر ${chNum} (${c + 1} از ${totalChapters}): استخراج صفحات...`, basePct);
      const pageFiles = await extractChapterFileToFiles(item.file, (p, tot) => {
        setBatchProgress(true, `چپتر ${chNum} (${c + 1}/${totalChapters}): استخراج صفحه ${p} از ${tot}...`, basePct + (p / Math.max(1, tot)) * (slicePct * 0.35));
      });
      if (!pageFiles.length) continue;

      const chPaths = new Array(pageFiles.length);
      let donePages = 0;
      let nextIdx = 0;
      async function worker() {
        while (nextIdx < pageFiles.length) {
          const i = nextIdx++;
          const pageNumStr = String(i + 1).padStart(3, "0");
          const { base64, ext } = await fileToBase64(pageFiles[i], convertWebp);
          const relPath = `chapters/${slug}/${chNum}/${pageNumStr}.${ext}`;
          const sha = await ghCreateBlob(chCfg, base64);
          chPaths[i] = useExternalChRepo
            ? `https://cdn.jsdelivr.net/gh/${cfg.owner}/${cfg.chRepo}@${chBranch}/${relPath}`
            : relPath;
          allBlobItems.push({ path: relPath, sha });
          donePages++;
          setBatchProgress(
            true,
            `چپتر ${chNum} (${c + 1}/${totalChapters}): آپلود صفحه ${donePages} از ${pageFiles.length}...`,
            basePct + slicePct * (0.35 + (donePages / pageFiles.length) * 0.65)
          );
        }
      }
      await Promise.all(Array.from({ length: Math.min(8, pageFiles.length) }, () => worker()));

      if (!chaptersDb[idKey].dates) chaptersDb[idKey].dates = {};
      const nowBatchTs = Date.now();
      chaptersDb[idKey].dates[chNum] = nowBatchTs;
      chaptersDb[idKey].updatedAt = nowBatchTs;
      chaptersDb[idKey].chapters[chNum] = chPaths;
      uploadedChNums.push(chNum);
    }

    if (!uploadedChNums.length) throw new Error("هیچ صفحه‌ای در فایل‌های انتخاب‌شده پیدا نشد");

    if (useExternalChRepo) {
      setBatchProgress(true, `ثبت ${uploadedChNums.length} چپتر در ریپازیتوری انبار (${cfg.chRepo})...`, 93);
      await ghCommitMultipleFiles(
        chCfg,
        allBlobItems,
        `Batch add ${slug} chapters ${uploadedChNums[0]}-${uploadedChNums[uploadedChNums.length - 1]} (${uploadedChNums.length} chapters)`
      );
      setBatchProgress(true, "به‌روزرسانی فهرست چپترها در سایت اصلی...", 97);
      const jsonBlobSha = await ghCreateBlob(cfg, utf8ToBase64(JSON.stringify(chaptersDb, null, 2)));
      await ghCommitMultipleFiles(
        cfg,
        [{ path: "data/chapters.json", sha: jsonBlobSha }],
        `Register ${slug} chapters ${uploadedChNums[0]}-${uploadedChNums[uploadedChNums.length - 1]} via ${cfg.chRepo}`
      );
    } else {
      setBatchProgress(true, `ثبت نهایی همه ${uploadedChNums.length} چپتر در یک کامیت واحد...`, 95);
      const jsonBlobSha = await ghCreateBlob(cfg, utf8ToBase64(JSON.stringify(chaptersDb, null, 2)));
      allBlobItems.push({ path: "data/chapters.json", sha: jsonBlobSha });
      await ghCommitMultipleFiles(
        cfg,
        allBlobItems,
        `Batch add ${slug} chapters ${uploadedChNums[0]}-${uploadedChNums[uploadedChNums.length - 1]} (${uploadedChNums.length} chapters)`
      );
    }

    const lastNum = Number(uploadedChNums[uploadedChNums.length - 1]);
    if (!isNaN(lastNum)) {
      document.getElementById("adm-ch-num").value = lastNum + 1;
      document.getElementById("batch-start-num").value = lastNum + 1;
      updateTargetPathPreview();
    }

    setBatchProgress(true, `همه ${uploadedChNums.length} چپتر با فقط ۱ بار بیلد منتشر شدند!`, 100);
    showToast(`${uploadedChNums.length} چپتر یکجا روی گیت‌هاب ثبت شد!`);
    clearBatchQueue();
    renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();

    doneBox.innerHTML = `
      <a href="manga.html?id=${m.id}&tab=chapters" class="btn-secondary" style="width:100%;justify-content:center;border-color:rgba(34,197,94,.45);color:#86efac;">
        <i class="fa-solid fa-book-open-reader" aria-hidden="true"></i>
        <span>مشاهده ${uploadedChNums.length} چپتر جدید در صفحه‌ی «${m.titleFa}»</span>
      </a>`;
    doneBox.style.display = "block";
  } catch (err) {
    setBatchProgress(true, err.message || "خطا در آپلود گروهی", 0);
    showToast("آپلود گروهی متوقف شد؛ پیام خطا را ببین");
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Manual Offline Fallback (No Token Needed) ---------- */
function downloadChaptersJsonOnly() {
  const m = getSelectedManga();
  const slug = slugifyManga(m);
  const chNum = String(document.getElementById("adm-ch-num").value || "").trim();
  const chTitle = (document.getElementById("adm-ch-title").value || "").trim();
  const convertWebp = document.getElementById("opt-webp").checked;

  if (!chNum) { showToast("شماره چپتر را وارد کن"); return; }
  const count = selectedPages.length;
  if (!count) { showToast("اول عکس‌های صفحات چپتر رو انتخاب کن تا مسیرشون ثبت بشه"); return; }

  const idKey = String(m.id);
  if (!chaptersDb[idKey]) chaptersDb[idKey] = { slug, titles: {}, chapters: {} };
  chaptersDb[idKey].slug = slug;
  if (!chaptersDb[idKey].titles) chaptersDb[idKey].titles = {};
  if (!chaptersDb[idKey].chapters) chaptersDb[idKey].chapters = {};
  if (chTitle) chaptersDb[idKey].titles[chNum] = chTitle;

  chaptersDb[idKey].chapters[chNum] = selectedPages.map((p, i) => {
    const ext = convertWebp ? "webp" : ((p.name.split(".").pop() || "jpg").toLowerCase());
    return `chapters/${slug}/${chNum}/${String(i + 1).padStart(3, "0")}.${ext}`;
  });

  const blob = new Blob([JSON.stringify(chaptersDb, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "chapters.json";
  a.click();
  renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();
  showToast("فایل chapters.json دانلود شد؛ در پوشه data/ جایگزین کن");
}

/* ---------- Load & Manage Existing Chapters ---------- */
async function loadChaptersRegistry(preferGithub = false) {
  const cfg = getGhConfig();
  if (preferGithub && cfg.token) {
    try {
      const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/data/chapters.json?t=${Date.now()}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github+json" }
      });
      if (res.ok) {
        const j = await res.json();
        const bin = atob((j.content || "").replace(/\s/g, ""));
        const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        chaptersDb = JSON.parse(new TextDecoder().decode(bytes));
        renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();
        return;
      }
    } catch (e) {}
  }

  try {
    const r = await fetch("data/chapters.json?t=" + Date.now());
    chaptersDb = r.ok ? (await r.json()) || {} : {};
  } catch (e) {
    chaptersDb = {};
  }
  renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();
}

function renderExistingChapters() {
  const box = document.getElementById("existing-chapters-list");
  const m = getSelectedManga();
  if (!box || !m) return;
  const entry = chaptersDb[String(m.id)];
  const chMap = entry && entry.chapters ? entry.chapters : {};
  const nums = Object.keys(chMap).sort((a, b) => Number(b) - Number(a));

  if (!nums.length) {
    box.innerHTML = `<div style="font-size:.82rem;color:var(--text-secondary);padding:10px 4px;">هنوز چپتری برای «${m.titleFa}» ثبت نشده است.</div>`;
    return;
  }

  box.innerHTML = nums.map(num => {
    const val = chMap[num];
    const count = Array.isArray(val) ? val.length : Number(val || 0);
    const title = entry.titles && entry.titles[num] ? ` — ${entry.titles[num]}` : "";
    return `
      <div class="ch-list-item">
        <div style="min-width:0;">
          <div style="font-weight:800;font-size:.88rem;">چپتر ${num}${title}</div>
          <div style="font-size:.74rem;color:var(--text-secondary);">${count} صفحه</div>
        </div>
        <div style="display:flex;gap:8px;flex:none;">
          <a href="manga.html?id=${m.id}&tab=chapters" class="btn-secondary" style="min-height:34px;padding:0 10px;font-size:.74rem;">مشاهده</a>
          <button type="button" onclick="deleteChapterEntry('${m.id}', '${num}')" class="btn-secondary" style="min-height:34px;padding:0 10px;font-size:.74rem;color:#fca5a5;">حذف</button>
        </div>
      </div>`;
  }).join("");
}

async function deleteChapterEntry(mangaId, chNum) {
  if (!confirm(`چپتر ${chNum} از لیست حذف شود؟`)) return;
  const entry = chaptersDb[String(mangaId)];
  if (!entry || !entry.chapters) return;
  delete entry.chapters[String(chNum)];
  if (entry.titles) delete entry.titles[String(chNum)];

  const cfg = getGhConfig();
  if (cfg.token) {
    try {
      await ghPutFile(cfg, "data/chapters.json", utf8ToBase64(JSON.stringify(chaptersDb, null, 2)), `Remove chapter ${chNum} for manga #${mangaId}`);
      showToast(`چپتر ${chNum} از گیت‌هاب حذف شد`);
    } catch (e) {
      showToast("خطا در بروزرسانی گیت‌هاب");
    }
  } else {
    showToast("از لیست محلی حذف شد (برای ذخیره بدون توکن، دکمه دانلود chapters.json را بزن)");
  }
  renderExistingChapters(); if (typeof refreshRepoStorage === 'function') refreshRepoStorage();
}


/* ---------- Moving Background Builder (assets/backgrounds/<slug>/strip-a.webp & strip-b.webp) ---------- */
let bgSelectedFiles = [];
let backgroundsDb = {};

function switchAdminTab(tab) {
  const panels = {
    chapters: ["adm-panel-chapters", "adm-tab-ch"],
    backgrounds: ["adm-panel-backgrounds", "adm-tab-bg"],
    manga: ["adm-panel-manga", "adm-tab-mg"]
  };
  Object.entries(panels).forEach(([k, [pId, tId]]) => {
    const active = k === tab;
    const pEl = document.getElementById(pId);
    const tEl = document.getElementById(tId);
    if (pEl) pEl.style.display = active ? "flex" : "none";
    if (tEl) {
      tEl.classList.toggle("is-active", active);
      tEl.setAttribute("aria-selected", String(active));
    }
  });
  if (tab === "manga") renderManageMangaList();
}

function populateBgMangaSelect() {
  const sel = document.getElementById("bg-manga");
  if (!sel) return;
  sel.innerHTML = mangaDatabase.map(m =>
    `<option value="${m.id}">${m.titleFa} (${m.titleEn})</option>`
  ).join("");
  // Default to Vagabond if present, else first
  const vag = mangaDatabase.find(m => /vagabond/i.test(m.titleEn || ""));
  if (vag) sel.value = String(vag.id);
  onBgMangaChange();
}

function getSelectedBgManga() {
  const id = Number(document.getElementById("bg-manga")?.value || 0);
  return mangaDatabase.find(m => m.id === id) || mangaDatabase[0];
}

function onBgMangaChange() {
  const m = getSelectedBgManga();
  if (!m) return;
  const slug = slugifyManga(m);
  document.getElementById("bg-prev-cover").src = cv(m.cover);
  document.getElementById("bg-prev-cover").alt = m.titleFa;
  document.getElementById("bg-prev-title").textContent = `${m.titleFa} — ${m.titleEn}`;
  document.getElementById("bg-prev-path").textContent = `assets/backgrounds/${slug}/strip-a.webp & strip-b.webp`;
}

function handleBgFilesSelected(fileList) {
  if (!fileList || !fileList.length) return;
  const incoming = Array.from(fileList).filter(f => f.type.startsWith("image/")).sort(naturalCompare);
  for (const file of incoming) {
    bgSelectedFiles.push({ file, url: URL.createObjectURL(file), name: file.name });
  }
  document.getElementById("bg-files-input").value = "";
  renderBgGrid();
}

function renderBgGrid() {
  const grid = document.getElementById("bg-grid");
  const badge = document.getElementById("bg-count-badge");
  if (!grid) return;
  badge.textContent = `${bgSelectedFiles.length} تصویر`;
  grid.innerHTML = bgSelectedFiles.map((p, idx) => `
    <div class="page-tile">
      <span class="page-num-tag">${idx + 1}</span>
      <img src="${p.url}" alt="پنل ${idx + 1}" loading="lazy" />
      <div class="page-tile-actions">
        <button type="button" class="btn-del" onclick="removeBgFile(${idx})" aria-label="حذف"><i class="fa-solid fa-xmark"></i> حذف</button>
      </div>
    </div>
  `).join("");
}

function removeBgFile(idx) {
  const [rem] = bgSelectedFiles.splice(idx, 1);
  if (rem && rem.url) URL.revokeObjectURL(rem.url);
  renderBgGrid();
}

function clearBgFiles() {
  bgSelectedFiles.forEach(p => p.url && URL.revokeObjectURL(p.url));
  bgSelectedFiles = [];
  renderBgGrid();
}

function setBgProgress(visible, text, pct) {
  const box = document.getElementById("bg-progress-box");
  if (!box) return;
  box.classList.toggle("is-visible", visible);
  if (text !== undefined) document.getElementById("bg-progress-text").textContent = text;
  if (pct !== undefined) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    document.getElementById("bg-progress-pct").textContent = `${p}%`;
    document.getElementById("bg-progress-fill").style.width = `${p}%`;
  }
}

function loadImageObj(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const u = URL.createObjectURL(file);
    img.onload = () => { URL.revokeObjectURL(u); resolve(img); };
    img.onerror = e => { URL.revokeObjectURL(u); reject(e); };
    img.src = u;
  });
}

function drawRoundedImage(ctx, img, x, y, w, h, r) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.clip();
  // Cover-fit draw
  const srcRatio = (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
  const dstRatio = w / h;
  let sx = 0, sy = 0, sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  if (srcRatio > dstRatio) {
    sw = sh * dstRatio;
    sx = ((img.naturalWidth || img.width) - sw) / 2;
  } else {
    sh = sw / dstRatio;
    sy = ((img.naturalHeight || img.height) - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

async function composeSeamlessStripBase64(filesSubset) {
  const colW = 170;
  const targetH = 1280;
  const gap = 10;
  const radius = 10;
  const imgs = [];
  for (const item of filesSubset) {
    imgs.push(await loadImageObj(item.file));
  }
  // Ensure at least 5 tiles per strip by cycling if user selected fewer images
  const tiles = [];
  const count = Math.max(5, Math.min(6, imgs.length));
  for (let i = 0; i < count; i++) tiles.push(imgs[i % imgs.length]);

  const tileH = Math.floor((targetH - gap * count) / count);
  const canvas = document.createElement("canvas");
  canvas.width = colW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, colW, targetH);

  let y = 0;
  for (let i = 0; i < count; i++) {
    const h = i === count - 1 ? Math.max(80, targetH - y - gap) : tileH;
    drawRoundedImage(ctx, tiles[i], 0, y, colW, h, radius);
    y += h + gap;
  }
  const webp = canvas.toDataURL("image/webp", 0.72);
  if (webp.startsWith("data:image/webp")) return { base64: webp.split(",")[1], ext: "webp" };
  return { base64: canvas.toDataURL("image/jpeg", 0.8).split(",")[1], ext: "jpg" };
}

async function loadBackgroundsRegistry(cfg) {
  if (cfg && cfg.token) {
    try {
      const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/data/backgrounds.json?t=${Date.now()}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github+json" }
      });
      if (res.ok) {
        const j = await res.json();
        const bin = atob((j.content || "").replace(/\s/g, ""));
        const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        backgroundsDb = JSON.parse(new TextDecoder().decode(bytes)) || {};
        return;
      }
    } catch (e) {}
  }
  try {
    const r = await fetch("data/backgrounds.json?t=" + Date.now());
    backgroundsDb = r.ok ? (await r.json()) || {} : {};
  } catch (e) {
    backgroundsDb = {};
  }
}

async function uploadBackgroundToGithub() {
  const cfg = getGhConfig();
  if (!cfg.token) {
    document.getElementById("gh-settings-body").style.display = "flex";
    showToast("اول در مرحله ۱ توکن گیت‌هاب رو وارد و ذخیره کن");
    return;
  }
  if (bgSelectedFiles.length < 2) {
    showToast("حداقل ۲ تصویر (پیشنهادی ۶ تا ۱۲ پنل) برای ساخت بگراند متحرک انتخاب کن");
    return;
  }

  const m = getSelectedBgManga();
  const slug = slugifyManga(m);
  const btn = document.getElementById("btn-upload-bg");
  const doneBox = document.getElementById("bg-done-link");
  btn.disabled = true;
  doneBox.style.display = "none";

  try {
    setBgProgress(true, "در حال ساخت نوار اول بگراند (WebP)...", 15);
    const half = Math.ceil(bgSelectedFiles.length / 2);
    const setA = bgSelectedFiles.slice(0, half);
    const setB = bgSelectedFiles.slice(half);
    const stripA = await composeSeamlessStripBase64(setA);

    setBgProgress(true, "در حال ساخت نوار دوم بگراند (WebP)...", 35);
    const stripB = await composeSeamlessStripBase64(setB.length ? setB : setA.slice().reverse());

    setBgProgress(true, "در حال آپلود نوارها داخل پوشه اختصاصی مانگا...", 60);
    await loadBackgroundsRegistry(cfg);

    const pathA = `assets/backgrounds/${slug}/strip-a.${stripA.ext}`;
    const pathB = `assets/backgrounds/${slug}/strip-b.${stripB.ext}`;
    const [shaA, shaB] = await Promise.all([
      ghCreateBlob(cfg, stripA.base64),
      ghCreateBlob(cfg, stripB.base64)
    ]);

    backgroundsDb[String(m.id)] = [pathA, pathB];
    const regSha = await ghCreateBlob(cfg, utf8ToBase64(JSON.stringify(backgroundsDb, null, 2)));

    setBgProgress(true, "ثبت نهایی در یک کامیت واحد...", 88);
    await ghCommitMultipleFiles(
      cfg,
      [
        { path: pathA, sha: shaA },
        { path: pathB, sha: shaB },
        { path: "data/backgrounds.json", sha: regSha }
      ],
      `Add moving background for ${slug}`
    );

    setBgProgress(true, `بگراند متحرک «${m.titleFa}» در assets/backgrounds/${slug}/ ثبت شد!`, 100);
    showToast("بگراند متحرک با موفقیت آپلود شد!");
    clearBgFiles();

    doneBox.innerHTML = `
      <a href="manga.html?id=${m.id}" class="btn-secondary" style="width:100%;justify-content:center;border-color:rgba(34,197,94,.45);color:#86efac;">
        <i class="fa-solid fa-eye" aria-hidden="true"></i>
        <span>مشاهده بگراند متحرک در صفحه‌ی «${m.titleFa}» (پس از ~۱ دقیقه)</span>
      </a>`;
    doneBox.style.display = "block";
  } catch (err) {
    setBgProgress(true, err.message || "خطا در آپلود بگراند", 0);
    showToast("آپلود بگراند متوقف شد");
  } finally {
    btn.disabled = false;
  }
}


/* ---------- Manage Manga Catalog (Add New Manga + Delete Manga directly in js/data.js) ---------- */
let newMangaCoverFile = null;
let newMangaSourceFile = null;
let removeExistingSourceLogo = false;
let editingMangaId = null;

function startEditManga(mangaId) {
  const m = mangaDatabase.find(x => x.id === mangaId);
  if (!m) return;
  editingMangaId = m.id;
  newMangaCoverFile = null;
  document.getElementById("new-mg-cover-input").value = "";

  const prev = document.getElementById("new-mg-cover-prev");
  const icon = document.getElementById("new-mg-cover-icon");
  prev.src = cv(m.cover);
  prev.style.display = "block";
  icon.style.display = "none";

  document.getElementById("new-mg-fa").value = m.titleFa || "";
  document.getElementById("new-mg-en").value = m.titleEn || "";
  document.getElementById("new-mg-jp").value = m.jpTitle || "";
  document.getElementById("new-mg-author").value = m.author || "";
  document.getElementById("new-mg-type").value = workType(m);
  document.getElementById("new-mg-status").value = ["در حال انتشار", "پایان یافته", "متوقف"].includes(m.status) ? m.status : "در حال انتشار";
  const genreSel = document.getElementById("new-mg-genre");
  if (genreSel && Array.from(genreSel.options).some(o => o.value === m.mainGenre)) {
    genreSel.value = m.mainGenre;
  }
  document.getElementById("new-mg-year").value = m.year || 2025;
  document.getElementById("new-mg-rating").value = m.rating || 9.0;
  document.getElementById("new-mg-syn").value = m.synopsis || "";
  document.getElementById("new-mg-quote").value = m.quote || "";
  newMangaSourceFile = null;
  removeExistingSourceLogo = false;
  const sNameEl = document.getElementById("new-mg-source-name");
  if (sNameEl) sNameEl.value = m.sourceName || "";
  const sUrlEl = document.getElementById("new-mg-source-url");
  if (sUrlEl) sUrlEl.value = m.sourceUrl || "";
  const sInp = document.getElementById("new-mg-source-input");
  if (sInp) sInp.value = "";
  const sPrev = document.getElementById("new-mg-source-prev");
  const sIcon = document.getElementById("new-mg-source-icon");
  const sClr = document.getElementById("btn-clear-source-logo");
  if (m.sourceLogo && sPrev && sIcon) {
    sPrev.src = m.sourceLogo + (m.sourceLogo.includes("?") ? "&" : "?") + "t=" + Date.now();
    sPrev.style.display = "block";
    sIcon.style.display = "none";
    if (sClr) sClr.style.display = "inline-flex";
  } else if (sPrev && sIcon) {
    sPrev.style.display = "none";
    sPrev.removeAttribute("src");
    sIcon.style.display = "block";
    if (sClr) sClr.style.display = "none";
  }

  document.getElementById("mg-form-badge").textContent = "✎";
  document.getElementById("mg-form-title").textContent = `ویرایش اثر: ${m.titleFa}`;
  document.getElementById("btn-add-manga-lbl").textContent = "ذخیره تغییرات روی گیت‌هاب";
  document.getElementById("btn-cancel-edit").style.display = "inline-flex";
  document.getElementById("mg-form-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function cancelEditManga() {
  editingMangaId = null;
  newMangaCoverFile = null;
  newMangaSourceFile = null;
  removeExistingSourceLogo = false;
  const sInpC = document.getElementById("new-mg-source-input"); if (sInpC) sInpC.value = "";
  const sPrevC = document.getElementById("new-mg-source-prev"); if (sPrevC) { sPrevC.style.display = "none"; sPrevC.removeAttribute("src"); }
  const sIconC = document.getElementById("new-mg-source-icon"); if (sIconC) sIconC.style.display = "block";
  const sClrC = document.getElementById("btn-clear-source-logo"); if (sClrC) sClrC.style.display = "none";
  ["new-mg-fa", "new-mg-en", "new-mg-jp", "new-mg-author", "new-mg-syn", "new-mg-quote", "new-mg-source-name", "new-mg-source-url"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  document.getElementById("new-mg-year").value = "2025";
  document.getElementById("new-mg-rating").value = "9.0";
  document.getElementById("new-mg-type").value = "manga";
  document.getElementById("new-mg-cover-input").value = "";
  document.getElementById("new-mg-cover-prev").style.display = "none";
  document.getElementById("new-mg-cover-icon").style.display = "block";

  document.getElementById("mg-form-badge").textContent = "+";
  document.getElementById("mg-form-title").textContent = "افزودن مانگا یا مانهوای جدید";
  document.getElementById("btn-add-manga-lbl").textContent = "افزودن اثر و انتشار روی گیت‌هاب";
  document.getElementById("btn-cancel-edit").style.display = "none";
}

function handleNewMangaCover(fileList) {
  if (!fileList || !fileList.length) return;
  const f = fileList[0];
  if (!f.type.startsWith("image/")) return;
  newMangaCoverFile = f;
  const prev = document.getElementById("new-mg-cover-prev");
  const icon = document.getElementById("new-mg-cover-icon");
  prev.src = URL.createObjectURL(f);
  prev.style.display = "block";
  icon.style.display = "none";
}

function handleNewMangaSourceLogo(fileList) {
  if (!fileList || !fileList.length) return;
  const f = fileList[0];
  if (!f.type.startsWith("image/")) return;
  newMangaSourceFile = f;
  removeExistingSourceLogo = false;
  const prev = document.getElementById("new-mg-source-prev");
  const icon = document.getElementById("new-mg-source-icon");
  const clr = document.getElementById("btn-clear-source-logo");
  if (prev) { prev.src = URL.createObjectURL(f); prev.style.display = "block"; }
  if (icon) icon.style.display = "none";
  if (clr) clr.style.display = "inline-flex";
}

function clearNewMangaSourceLogo() {
  newMangaSourceFile = null;
  removeExistingSourceLogo = true;
  const inp = document.getElementById("new-mg-source-input"); if (inp) inp.value = "";
  const prev = document.getElementById("new-mg-source-prev"); if (prev) { prev.style.display = "none"; prev.removeAttribute("src"); }
  const icon = document.getElementById("new-mg-source-icon"); if (icon) icon.style.display = "block";
  const clr = document.getElementById("btn-clear-source-logo"); if (clr) clr.style.display = "none";
}

function resizeSquareWebp(file, size, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const u = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(u);
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const side = Math.min(iw, ih);
      const sx = Math.round((iw - side) / 2);
      const sy = Math.round((ih - side) / 2);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d").drawImage(img, sx, sy, side, side, 0, 0, size, size);
      const webp = canvas.toDataURL("image/webp", quality);
      if (webp.startsWith("data:image/webp")) resolve({ base64: webp.split(",")[1], ext: "webp" });
      else resolve({ base64: canvas.toDataURL("image/jpeg", 0.88).split(",")[1], ext: "jpg" });
    };
    img.onerror = e => { URL.revokeObjectURL(u); reject(e); };
    img.src = u;
  });
}

function setMgProgress(visible, text, pct) {
  const box = document.getElementById("mg-progress-box");
  if (!box) return;
  box.classList.toggle("is-visible", visible);
  if (text !== undefined) document.getElementById("mg-progress-text").textContent = text;
  if (pct !== undefined) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    document.getElementById("mg-progress-pct").textContent = `${p}%`;
    document.getElementById("mg-progress-fill").style.width = `${p}%`;
  }
}

function resizeImageToWebp(file, maxW, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const u = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(u);
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxW) { h = Math.round(h * (maxW / w)); w = maxW; }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      const webp = canvas.toDataURL("image/webp", quality);
      if (webp.startsWith("data:image/webp")) resolve({ base64: webp.split(",")[1], ext: "webp" });
      else resolve({ base64: canvas.toDataURL("image/jpeg", 0.85).split(",")[1], ext: "jpg" });
    };
    img.onerror = e => { URL.revokeObjectURL(u); reject(e); };
    img.src = u;
  });
}

function serializeDataJs(list) {
  const defPages = typeof defaultReadingPages !== "undefined"
    ? defaultReadingPages
    : ["panel_1_1.jpg", "panel_1_2.jpg", "panel_1_3.jpg"];
  return (
    "// داده‌ی مانگاها (مدیریت‌شده از پنل ادمین بلو مانگا)\n" +
    "const defaultReadingPages = " + JSON.stringify(defPages, null, 2) + ";\n\n" +
    "const initialMangaList = " + JSON.stringify(list, null, 2) + ";\n"
  );
}

function refreshAllMangaSelectors() {
  populateMangaSelect();
  populateBgMangaSelect();
  renderManageMangaList();
}


function loadUrlImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src + (src.includes("?") ? "&" : "?") + "t=" + Date.now();
  });
}

async function composeCoverWallStrip(imgs) {
  const colW = 150;
  const tileH = 225;
  const gap = 12;
  const count = 5;
  const totalH = (tileH + gap) * count; // 1185px — exact match with css/style.css .lb-strip
  const canvas = document.createElement("canvas");
  canvas.width = colW;
  canvas.height = totalH;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, colW, totalH);
  for (let i = 0; i < count; i++) {
    const im = imgs[i % imgs.length];
    drawRoundedImage(ctx, im, 0, i * (tileH + gap), colW, tileH, 12);
  }
  const webp = canvas.toDataURL("image/webp", 0.72);
  if (webp.startsWith("data:image/webp")) return webp.split(",")[1];
  return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
}

async function rebuildHomeWallBlobs(cfg, updatedList, newCoverFile) {
  const loaded = [];
  if (newCoverFile) {
    try { loaded.push(await loadImageObj(newCoverFile)); } catch (e) {}
  }
  // Load up to 9 additional covers from the catalog (newest first)
  for (const m of updatedList) {
    if (loaded.length >= 10) break;
    if (newCoverFile && m === updatedList[0]) continue;
    try {
      loaded.push(await loadUrlImage(thumbUrl(m.cover)));
    } catch (e) {
      try { loaded.push(await loadUrlImage(cv(m.cover))); } catch (e2) {}
    }
  }
  if (loaded.length < 2) return [];
  const stripA = await composeCoverWallStrip(loaded.slice(0, 5));
  const rest = loaded.slice(5, 10);
  const stripB = await composeCoverWallStrip(rest.length >= 2 ? rest : loaded.slice().reverse());
  const [shaA, shaB] = await Promise.all([
    ghCreateBlob(cfg, stripA),
    ghCreateBlob(cfg, stripB)
  ]);
  return [
    { path: "assets/thumbs/wall-a.webp", sha: shaA },
    { path: "assets/thumbs/wall-b.webp", sha: shaB }
  ];
}

async function addNewMangaToGithub() {
  const cfg = getGhConfig();
  if (!cfg.token) {
    document.getElementById("gh-settings-body").style.display = "flex";
    showToast("اول در مرحله ۱ توکن گیت‌هاب رو وارد و ذخیره کن");
    return;
  }

  const titleFa = (document.getElementById("new-mg-fa").value || "").trim();
  const titleEn = (document.getElementById("new-mg-en").value || "").trim();
  if (!titleFa || !titleEn) {
    showToast("نام فارسی و نام انگلیسی مانگا الزامی است");
    return;
  }

  const btn = document.getElementById("btn-add-manga");
  btn.disabled = true;

  try {
    const isEditing = editingMangaId !== null;
    const existing = isEditing ? mangaDatabase.find(x => x.id === editingMangaId) : null;
    const targetId = existing ? existing.id : (Math.max(200, ...mangaDatabase.map(m => Number(m.id) || 0)) + 1);
    const slug = slugifyManga({ id: targetId, titleEn });
    const filesToCommit = [];
    let coverFileName = existing ? existing.cover : "446996.jpg";

    if (newMangaCoverFile) {
      setMgProgress(true, "تبدیل کاور به WebP سبک...", 25);
      const [fullCov, thumbCov] = await Promise.all([
        resizeImageToWebp(newMangaCoverFile, 540, 0.84),
        resizeImageToWebp(newMangaCoverFile, 220, 0.72)
      ]);
      coverFileName = `${slug}.${fullCov.ext}`;
      setMgProgress(true, "آپلود کاور در assets/covers و assets/thumbs...", 55);
      const [covSha, thSha] = await Promise.all([
        ghCreateBlob(cfg, fullCov.base64),
        ghCreateBlob(cfg, thumbCov.base64)
      ]);
      filesToCommit.push({ path: `assets/covers/${coverFileName}`, sha: covSha });
      filesToCommit.push({ path: `assets/thumbs/${slug}.${thumbCov.ext}`, sha: thSha });
    }

    let sourceLogoPath = removeExistingSourceLogo ? "" : ((existing && existing.sourceLogo) || "");
    if (newMangaSourceFile) {
      setMgProgress(true, "تبدیل و آپلود عکس منبع ترجمه...", 62);
      const srcImg = await resizeSquareWebp(newMangaSourceFile, 256, 0.86);
      sourceLogoPath = `assets/sources/${slug}.${srcImg.ext}`;
      const srcSha = await ghCreateBlob(cfg, srcImg.base64);
      filesToCommit.push({ path: sourceLogoPath, sha: srcSha });
    }
    const sourceNameVal = (document.getElementById("new-mg-source-name")?.value || "").trim();
    const sourceUrlVal = (document.getElementById("new-mg-source-url")?.value || "").trim();

    const genre = document.getElementById("new-mg-genre").value;
    const workTypeVal = document.getElementById("new-mg-type")?.value || "manga";
    const entryObj = {
      ...(existing || {}),
      id: targetId,
      type: workTypeVal,
      cover: coverFileName,
      titleFa,
      titleEn,
      jpTitle: (document.getElementById("new-mg-jp").value || "").trim(),
      author: (document.getElementById("new-mg-author").value || "").trim() || "نامشخص",
      magazine: (existing && existing.magazine) || "بلو مانگا",
      year: Number(document.getElementById("new-mg-year").value) || new Date().getFullYear(),
      status: document.getElementById("new-mg-status").value || "در حال انتشار",
      rating: Number(document.getElementById("new-mg-rating").value) || 9.0,
      chaptersCount: (existing && existing.chaptersCount) || 1,
      mainGenre: genre,
      genres: Array.from(new Set([genre, ...((existing && existing.genres) ? existing.genres.filter(g => g !== existing.mainGenre) : [])])),
      synopsis: (document.getElementById("new-mg-syn").value || "").trim() || "داستان این اثر به‌زودی تکمیل می‌شود.",
      quote: (document.getElementById("new-mg-quote").value || "").trim() || "«آغاز یک ماجراجویی تازه...»",
      samplePages: (existing && existing.samplePages) || ["panel_1_1.jpg", "panel_1_2.jpg", "panel_1_3.jpg"],
      comments: (existing && existing.comments) || [],
      sourceName: sourceNameVal,
      sourceLogo: sourceLogoPath,
      sourceUrl: sourceUrlVal
    };

    const updatedList = existing
      ? mangaDatabase.map(x => (x.id === existing.id ? entryObj : x))
      : [entryObj, ...mangaDatabase];

    if (!existing || newMangaCoverFile) {
      setMgProgress(true, "در حال بروزرسانی دیوار پس‌زمینه صفحه اصلی...", 72);
      try {
        const wallBlobs = await rebuildHomeWallBlobs(cfg, updatedList, newMangaCoverFile);
        wallBlobs.forEach(b => filesToCommit.push(b));
      } catch (e) {}
    }

    setMgProgress(true, "در حال ثبت در js/data.js روی گیت‌هاب...", 86);
    const dataJsSha = await ghCreateBlob(cfg, utf8ToBase64(serializeDataJs(updatedList)));
    filesToCommit.push({ path: "js/data.js", sha: dataJsSha });

    await ghCommitMultipleFiles(
      cfg,
      filesToCommit,
      existing ? `Update manga: ${titleEn}` : `Add new manga: ${titleEn}`
    );

    mangaDatabase = updatedList;
    persistDatabase();
    refreshAllMangaSelectors();
    cancelEditManga();

    setMgProgress(true, existing ? `تغییرات «${titleFa}» ذخیره شد!` : `«${titleFa}» با موفقیت به سایت اضافه شد!`, 100);
    showToast(existing ? `تغییرات «${titleFa}» روی گیت‌هاب ذخیره شد!` : `«${titleFa}» روی گیت‌هاب منتشر شد!`);
  } catch (err) {
    setMgProgress(true, err.message || "خطا در افزودن مانگا", 0);
    showToast("ثبت مانگا ناموفق بود");
  } finally {
    btn.disabled = false;
  }
}

function renderManageMangaList() {
  const box = document.getElementById("manage-manga-list");
  const badge = document.getElementById("mg-total-badge");
  if (!box) return;
  const q = (document.getElementById("mg-search-input")?.value || "").trim().toLowerCase();
  const list = mangaDatabase.filter(m =>
    !q || (m.titleFa || "").toLowerCase().includes(q) || (m.titleEn || "").toLowerCase().includes(q)
  );
  if (badge) badge.textContent = String(mangaDatabase.length);

  box.innerHTML = list.map(m => `
    <div class="ch-list-item">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <img src="${cv(m.cover)}" alt="${m.titleFa}" style="width:36px;height:52px;object-fit:cover;border-radius:6px;flex:none;" loading="lazy" />
        <div style="min-width:0;">
          <div style="font-weight:800;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.titleFa}</div>
          <div style="font-size:.72rem;color:var(--text-secondary);">${workTypeLabel(m)} · ${m.titleEn} · ★ ${m.rating}</div>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex:none;">
        <button type="button" onclick="startEditManga(${m.id})" class="btn-secondary" style="min-height:34px;padding:0 10px;font-size:.74rem;color:#93c5fd;">ویرایش</button>
        <button type="button" onclick="deleteMangaFromGithub(${m.id})" class="btn-secondary" style="min-height:34px;padding:0 10px;font-size:.74rem;color:#fca5a5;">حذف</button>
      </div>
    </div>
  `).join("");
}

async function deleteMangaFromGithub(mangaId) {
  const m = mangaDatabase.find(x => x.id === mangaId);
  if (!m) return;
  if (!confirm(`مانگای «${m.titleFa}» به‌صورت کامل از لیست سایت حذف شود؟`)) return;

  const cfg = getGhConfig();
  if (!cfg.token) {
    document.getElementById("gh-settings-body").style.display = "flex";
    showToast("اول در مرحله ۱ توکن گیت‌هاب رو وارد کن");
    return;
  }

  try {
    const updatedList = mangaDatabase.filter(x => x.id !== mangaId);
    const dataJsSha = await ghCreateBlob(cfg, utf8ToBase64(serializeDataJs(updatedList)));
    await ghCommitMultipleFiles(cfg, [{ path: "js/data.js", sha: dataJsSha }], `Remove manga: ${m.titleEn}`);
    mangaDatabase = updatedList;
    persistDatabase();
    refreshAllMangaSelectors();
    showToast(`«${m.titleFa}» از سایت حذف شد!`);
  } catch (err) {
    showToast(err.message || "خطا در حذف مانگا از گیت‌هاب");
  }
}

/* ---------- Boot ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  initDatabase();
  loadSavedGhConfig();
  await loadChaptersRegistry(false);
  populateMangaSelect();
  populateBgMangaSelect();

  const dz = document.getElementById("drop-zone");
  if (dz) {
    dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("is-drag"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("is-drag"));
    dz.addEventListener("drop", e => {
      e.preventDefault();
      dz.classList.remove("is-drag");
      const files = Array.from(e.dataTransfer.files || []);
      const arch = files.find(f => /\.(zip|cbz|pdf)$/i.test(f.name));
      if (arch) handleArchiveSelected([arch]);
      else handleFilesSelected(files);
    });
  }
});


/* ==========================================================================
   v51: Visual 3-Column Poster Grid & Per-Manga Dedicated Workspace
   ========================================================================== */
let admActiveWorkId = null;

function renderAdminPosterGrid() {
  const grid = document.getElementById("adm-poster-grid");
  if (!grid || typeof mangaDatabase === "undefined") return;
  const q = (document.getElementById("adm-grid-search")?.value || "").trim().toLowerCase();
  const tFilter = document.getElementById("adm-grid-type")?.value || "all";

  const list = mangaDatabase.filter(m => {
    if (tFilter !== "all" && workType(m) !== tFilter) return false;
    if (!q) return true;
    const hay = `${m.titleFa || ""} ${m.titleEn || ""} ${m.mainGenre || ""}`.toLowerCase();
    return hay.includes(q);
  });

  if (!list.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;padding:28px;text-align:center;color:#94a3b8;font-size:.84rem;">اثری پیدا نشد.</div>';
    return;
  }

  grid.innerHTML = list.map(m => {
    const wt = workType(m);
    const wtLabel = workTypeLabel(m);
    const cfg = (typeof liveChapters !== "undefined" && liveChapters[String(m.id)]) ? liveChapters[String(m.id)] : null;
    const chNums = cfg && cfg.chapters ? Object.keys(cfg.chapters).map(Number).filter(n => !isNaN(n)) : [];
    const maxCh = chNums.length ? Math.max(...chNums) : null;
    return `
      <button type="button" class="adm-poster-card" onclick="openMangaWorkspace(${m.id})">
        <div class="adm-poster-frame">
          <img src="${cv(m.cover)}" alt="${String(m.titleFa || "").replace(/"/g, "&quot;")}" loading="lazy" decoding="async" />
          <span class="adm-poster-type is-${wt}">${wtLabel}</span>
          ${maxCh !== null ? `<span class="adm-poster-ch">چپتر ${maxCh}</span>` : ""}
        </div>
        <div class="adm-poster-title">${m.titleFa || ""}</div>
        <div class="adm-poster-meta">${m.mainGenre || ""} · ${m.year || ""}</div>
      </button>`;
  }).join("");
}

function openMangaWorkspace(mangaId) {
  const m = (typeof mangaDatabase !== "undefined" ? mangaDatabase : []).find(x => x.id === Number(mangaId));
  if (!m) return;
  admActiveWorkId = m.id;

  const gv = document.getElementById("adm-grid-view");
  const ws = document.getElementById("adm-workspace");
  if (gv) gv.style.display = "none";
  if (ws) ws.style.display = "flex";

  // Show all 3 tabs
  const tabsEl = document.querySelector(".admin-tabs");
  if (tabsEl) tabsEl.style.display = "grid";

  // Update workspace header bar
  const cov = document.getElementById("adm-ws-cover");
  if (cov) { cov.src = cv(m.cover); cov.style.display = "block"; }
  const tEl = document.getElementById("adm-ws-title");
  if (tEl) tEl.textContent = m.titleFa || "";
  const cfg = (typeof liveChapters !== "undefined" && liveChapters[String(m.id)]) ? liveChapters[String(m.id)] : null;
  const chCount = cfg && cfg.chapters ? Object.keys(cfg.chapters).length : 0;
  const sEl = document.getElementById("adm-ws-sub");
  if (sEl) sEl.textContent = `${workTypeLabel(m)} · ${chCount} چپتر آپلودشده · ${m.mainGenre || ""}`;

  // Lock chapter selector, background selector, and edit form to THIS manga
  const chSel = document.getElementById("adm-manga");
  if (chSel) { chSel.value = String(m.id); if (typeof onMangaChange === "function") onMangaChange(); }
  const bgSel = document.getElementById("bg-manga");
  if (bgSel) { bgSel.value = String(m.id); if (typeof onBgMangaChange === "function") onBgMangaChange(); }
  if (typeof startEditManga === "function") startEditManga(m.id);

  // Switch to Chapters tab by default
  if (typeof switchAdminTab === "function") switchAdminTab("chapters");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openNewMangaWorkspace() {
  admActiveWorkId = null;
  const gv = document.getElementById("adm-grid-view");
  const ws = document.getElementById("adm-workspace");
  if (gv) gv.style.display = "none";
  if (ws) ws.style.display = "flex";

  const tabsEl = document.querySelector(".admin-tabs");
  if (tabsEl) tabsEl.style.display = "none";

  const cov = document.getElementById("adm-ws-cover");
  if (cov) cov.style.display = "none";
  const tEl = document.getElementById("adm-ws-title");
  if (tEl) tEl.textContent = "افزودن مانگا / مانهوای جدید";
  const sEl = document.getElementById("adm-ws-sub");
  if (sEl) sEl.textContent = "مشخصات و کاور اثر جدید را وارد کن و منتشر کن";

  if (typeof cancelEditManga === "function") cancelEditManga();
  if (typeof switchAdminTab === "function") switchAdminTab("manga");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function closeMangaWorkspace() {
  admActiveWorkId = null;
  const gv = document.getElementById("adm-grid-view");
  const ws = document.getElementById("adm-workspace");
  if (ws) ws.style.display = "none";
  if (gv) gv.style.display = "flex";
  renderAdminPosterGrid();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Re-render poster grid automatically once DOM & liveChapters are ready
document.addEventListener("DOMContentLoaded", () => {
  setTimeout(renderAdminPosterGrid, 150);
  setTimeout(renderAdminPosterGrid, 1200);
});


/* ==========================================================================
   v53: Live GitHub Repository Storage Meter (1000 MB GitHub Pages Soft Limit)
   ========================================================================== */
async function refreshRepoStorage() {
  const txt = document.getElementById("adm-storage-text");
  const fill = document.getElementById("adm-storage-fill");
  const pctEl = document.getElementById("adm-storage-pct");
  const stEl = document.getElementById("adm-storage-status");
  if (!txt) return;
  try {
    const owner = (document.getElementById("gh-owner")?.value || "gchghhvdb").trim();
    const chRepoVal = (document.getElementById("gh-ch-repo")?.value || "").trim();
    const repo = chRepoVal || (document.getElementById("gh-repo")?.value || "blu-manga-pro").trim();
    const token = (document.getElementById("gh-token")?.value || "").trim();
    const headers = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}?t=${Date.now()}`, {
      headers,
      cache: "no-store"
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const info = await res.json();
    const kb = Number(info.size) || 0;
    const mb = kb / 1024;
    const isStorageRepo = Boolean(chRepoVal && chRepoVal !== (document.getElementById("gh-repo")?.value || "blu-manga-pro").trim());
    const limitMb = isStorageRepo ? 5000 : 1000;
    const pct = Math.min(100, Math.round((mb / limitMb) * 100));
    txt.textContent = `${repo}: ${mb.toFixed(1)} MB / ${limitMb} MB`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (fill) {
      fill.style.width = `${Math.max(2, pct)}%`;
      if (pct >= 90) {
        fill.style.background = "linear-gradient(90deg,#dc2626,#f87171)";
        if (stEl) stEl.textContent = "هشدار: نزدیک سقف ۱ گیگابایت GitHub Pages!";
      } else if (pct >= 70) {
        fill.style.background = "linear-gradient(90deg,#d97706,#fbbf24)";
        if (stEl) stEl.textContent = "بیش از ۷۰٪ پر شده — به زودی به فضای ابری نیاز داری";
      } else {
        fill.style.background = "linear-gradient(90deg,#2563eb,#38bdf8)";
        if (stEl) stEl.textContent = `فضای خالی باقی‌مانده: ${(Math.max(0, limitMb - mb)).toFixed(0)} مگابایت (وضعیت عالی)`;
      }
    }
  } catch (e) {
    txt.textContent = "نامشخص";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  setTimeout(refreshRepoStorage, 300);
});


/* ==========================================================================
   v55: Auto-Populated Storage Repo Dropdown & Instant Storage Meter Switching
   ========================================================================== */
async function populateStorageRepoDropdown() {
  const sel = document.getElementById("adm-storage-select");
  if (!sel) return;
  const owner = (document.getElementById("gh-owner")?.value || "gchghhvdb").trim();
  const mainRepo = (document.getElementById("gh-repo")?.value || "blu-manga-pro").trim();
  const curChRepo = (document.getElementById("gh-ch-repo")?.value || "").trim();
  const token = (document.getElementById("gh-token")?.value || "").trim();

  try {
    const headers = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/users/${owner}/repos?per_page=100&sort=updated&t=${Date.now()}`, {
      headers,
      cache: "no-store"
    });
    if (res.ok) {
      const repos = await res.json();
      if (Array.isArray(repos) && repos.length) {
        const names = repos.map(r => r.name).filter(Boolean);
        // Put main repo first, then blu-chapters-* repos, then any others
        const others = names.filter(n => n !== mainRepo).sort((a, b) => {
          const ac = /chapter/i.test(a) ? 0 : 1;
          const bc = /chapter/i.test(b) ? 0 : 1;
          return ac !== bc ? ac - bc : a.localeCompare(b);
        });
        sel.innerHTML = `<option value="">${mainRepo} (ریپازیتوری اصلی — ۱ گیگ)</option>` +
          others.map(n => `<option value="${n}">${n} (انبار ۵ گیگ)</option>`).join("");
      }
    }
  } catch (e) {}

  // Ensure current saved value exists & is selected
  if (curChRepo && curChRepo !== mainRepo) {
    if (!Array.from(sel.options).some(o => o.value === curChRepo)) {
      const opt = document.createElement("option");
      opt.value = curChRepo;
      opt.textContent = `${curChRepo} (انبار ۵ گیگ)`;
      sel.appendChild(opt);
    }
    sel.value = curChRepo;
  } else {
    sel.value = "";
  }
}

function onStorageRepoSelectChange() {
  const sel = document.getElementById("adm-storage-select");
  const chInput = document.getElementById("gh-ch-repo");
  if (!sel) return;
  const val = sel.value.trim();
  if (chInput) chInput.value = val;

  // Persist immediately in saved GitHub config
  const cfg = getGhConfig();
  cfg.chRepo = val;
  if (cfg.token) {
    try { localStorage.setItem(GH_STORAGE_KEY, JSON.stringify(cfg)); } catch (e) {}
    setGhStatus(true, val && val !== cfg.repo ? `${cfg.repo} + ${val}` : `${cfg.owner}/${cfg.repo}`);
  }
  refreshRepoStorage();
  showToast(val ? `انبار فعال: ${val} (۵ گیگابایت)` : `انبار فعال: ${cfg.repo} (اصلی)`);
}

document.addEventListener("DOMContentLoaded", () => {
  setTimeout(async () => {
    await populateStorageRepoDropdown();
    refreshRepoStorage();
  }, 350);
});
