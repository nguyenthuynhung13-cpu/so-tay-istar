/* Sổ tay ISTAR: sổ tay theo mục, viết tay hoặc nói thành chữ, đồng bộ Google Drive. */
(() => {
"use strict";

const CFG = window.SO_TAY_CONFIG || {};
const KEY = "so-tay-istar-v1";
const KEY_DRIVE = "so-tay-istar-drive";
const $ = (id) => document.getElementById(id);
const now = () => Date.now();
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Dữ liệu ---------- */
const DEFAULT_SECTIONS = ["Ghi chú", "Ý tưởng", "Nhật ký", "Việc cần làm"];

function freshData() {
  const t = now();
  return {
    sections: DEFAULT_SECTIONS.map((name, i) => ({ id: "s" + i, name, order: i, updatedAt: t, deleted: false })),
    pages: [],
  };
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.sections) return d; } catch (e) {}
  return freshData();
}
let data = load();
let ui = { section: null, page: null };

function save() { localStorage.setItem(KEY, JSON.stringify(data)); scheduleSync(); }
const liveSections = () => data.sections.filter((s) => !s.deleted).sort((a, b) => a.order - b.order);
const livePages = (sid) => data.pages.filter((p) => !p.deleted && p.sectionId === sid).sort((a, b) => b.updatedAt - a.updatedAt);
const findPage = (id) => data.pages.find((p) => p.id === id);
const findSection = (id) => data.sections.find((s) => s.id === id);

/* ---------- Tiện ích hiển thị ---------- */
function fmtDate(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())} · ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
let toastTimer;
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function esc(s) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/* Hộp thoại dùng chung: trả về {action, value} */
function dialog({ title, text = "", input = null, actions }) {
  return new Promise((resolve) => {
    const dlg = $("dlg");
    $("dlgTitle").textContent = title;
    $("dlgText").textContent = text; $("dlgText").hidden = !text;
    const inp = $("dlgInput");
    inp.hidden = input === null; inp.value = input || "";
    const box = $("dlgActions"); box.innerHTML = "";
    actions.forEach((a) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = a.label; if (a.cls) b.className = a.cls;
      b.onclick = () => { dlg.close(); resolve({ action: a.id, value: inp.value.trim() }); };
      box.appendChild(b);
    });
    $("dlgForm").onsubmit = (e) => { e.preventDefault(); const p = actions.find((a) => a.cls === "primary"); dlg.close(); resolve({ action: p ? p.id : null, value: inp.value.trim() }); };
    dlg.oncancel = () => resolve({ action: null, value: "" });
    dlg.showModal();
    if (input !== null) setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}

/* ---------- Màn danh sách ---------- */
function renderList() {
  const secs = liveSections();
  if (!secs.length) { data.sections.push({ id: uid(), name: "Ghi chú", order: 0, updatedAt: now(), deleted: false }); save(); return renderList(); }
  if (!ui.section || !secs.find((s) => s.id === ui.section)) ui.section = secs[0].id;

  const tabs = $("tabs"); tabs.innerHTML = "";
  secs.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "tab" + (s.id === ui.section ? " on" : ""); b.textContent = s.name;
    b.onclick = () => { ui.section = s.id; localStorage.setItem(KEY + "-tab", s.id); renderList(); };
    tabs.appendChild(b);
  });
  const add = document.createElement("button");
  add.type = "button"; add.className = "tab add"; add.textContent = "+ Mục";
  add.onclick = addSection; tabs.appendChild(add);
  const on = tabs.querySelector(".tab.on"); if (on) on.scrollIntoView({ inline: "nearest", block: "nearest" });

  $("sectionTitle").textContent = findSection(ui.section).name;
  const list = $("pageList"); list.innerHTML = "";
  const pages = livePages(ui.section);
  $("emptyHint").hidden = pages.length > 0;
  pages.forEach((p) => {
    const li = document.createElement("li"); li.className = "page-item";
    const excerpt = p.body.trim().replace(/\s+/g, " ").slice(0, 160);
    li.innerHTML = `<button type="button"><div class="t">${esc(p.title || "Trang chưa đặt tên")}</div>${excerpt ? `<div class="x">${esc(excerpt)}</div>` : ""}<div class="d">${fmtDate(p.updatedAt)}</div></button>`;
    li.querySelector("button").onclick = () => openPage(p.id);
    list.appendChild(li);
  });
}

async function addSection() {
  const r = await dialog({ title: "Thêm mục mới", input: "", actions: [{ id: "no", label: "Huỷ" }, { id: "ok", label: "Thêm", cls: "primary" }] });
  if (r.action !== "ok" || !r.value) return;
  const order = Math.max(-1, ...liveSections().map((s) => s.order)) + 1;
  const s = { id: uid(), name: r.value, order, updatedAt: now(), deleted: false };
  data.sections.push(s); ui.section = s.id; save(); renderList();
}

async function sectionMenu() {
  const s = findSection(ui.section);
  const secs = liveSections(); const idx = secs.findIndex((x) => x.id === s.id);
  const actions = [{ id: "rename", label: "Đổi tên", cls: "primary" }];
  if (idx > 0) actions.push({ id: "left", label: "Chuyển sang trái" });
  if (idx < secs.length - 1) actions.push({ id: "right", label: "Chuyển sang phải" });
  if (secs.length > 1) actions.push({ id: "del", label: "Xoá mục", cls: "warn" });
  actions.push({ id: "no", label: "Đóng" });
  const r = await dialog({ title: `Mục "${s.name}"`, actions });
  if (r.action === "rename") {
    const n = await dialog({ title: "Đổi tên mục", input: s.name, actions: [{ id: "no", label: "Huỷ" }, { id: "ok", label: "Lưu", cls: "primary" }] });
    if (n.action === "ok" && n.value) { s.name = n.value; s.updatedAt = now(); livePages(s.id).forEach((p) => (p.exported = false)); }
  } else if (r.action === "left" || r.action === "right") {
    const other = secs[idx + (r.action === "left" ? -1 : 1)];
    [s.order, other.order] = [other.order, s.order]; s.updatedAt = other.updatedAt = now();
  } else if (r.action === "del") {
    const n = livePages(s.id).length;
    const c = await dialog({ title: "Xoá mục này?", text: n ? `Mục "${s.name}" đang có ${n} trang. Xoá mục thì các trang trong mục cũng bị xoá.` : `Mục "${s.name}" sẽ bị xoá.`, actions: [{ id: "no", label: "Huỷ" }, { id: "yes", label: "Xoá", cls: "warn" }] });
    if (c.action !== "yes") return;
    s.deleted = true; s.updatedAt = now();
    data.pages.forEach((p) => { if (p.sectionId === s.id && !p.deleted) { p.deleted = true; p.updatedAt = now(); } });
    ui.section = null;
  } else return;
  save(); renderList();
}

/* ---------- Màn viết ---------- */
function newPage() {
  const t = now();
  const p = { id: uid(), sectionId: ui.section, title: "", body: "", createdAt: t, updatedAt: t, deleted: false };
  data.pages.push(p); save(); openPage(p.id, true);
}
function openPage(id, isNew = false) {
  const p = findPage(id); if (!p) return;
  ui.page = id;
  $("pageTitle").value = p.title; $("pageBody").value = p.body;
  $("pageMeta").textContent = `${findSection(p.sectionId)?.name || ""} · tạo lúc ${fmtDate(p.createdAt)}`;
  $("savedState").textContent = "Đã lưu";
  $("viewList").hidden = true; $("viewEdit").hidden = false; document.body.classList.add("editing");
  history.pushState({ page: id }, "");
  window.scrollTo(0, 0);
  if (isNew) setTimeout(() => $("pageBody").focus(), 50);
}
function closePage() {
  stopMic();
  flushEdit();
  const p = findPage(ui.page);
  if (p && !p.deleted && !p.title.trim() && !p.body.trim()) { p.deleted = true; p.updatedAt = now(); save(); }
  ui.page = null;
  $("viewEdit").hidden = true; $("viewList").hidden = false; document.body.classList.remove("editing");
  renderList();
}
let editTimer;
function onEdit() {
  $("savedState").textContent = "Đang viết";
  clearTimeout(editTimer); editTimer = setTimeout(flushEdit, 600);
}
function flushEdit() {
  clearTimeout(editTimer);
  const p = findPage(ui.page); if (!p) return;
  const title = $("pageTitle").value, body = $("pageBody").value;
  if (title !== p.title || body !== p.body) {
    p.title = title; p.body = body; p.updatedAt = now(); p.exported = false; save();
  }
  $("savedState").textContent = "Đã lưu";
}
async function pageMenu() {
  const p = findPage(ui.page); if (!p) return;
  const others = liveSections().filter((s) => s.id !== p.sectionId);
  const actions = [];
  if (others.length) actions.push({ id: "move", label: "Chuyển sang mục khác" });
  actions.push({ id: "del", label: "Xoá trang", cls: "warn" }, { id: "no", label: "Đóng", cls: "primary" });
  const r = await dialog({ title: "Tuỳ chọn trang", actions });
  if (r.action === "move") {
    const m = await dialog({ title: "Chuyển trang sang mục", actions: others.map((s) => ({ id: s.id, label: s.name })).concat([{ id: "no", label: "Huỷ" }]) });
    if (m.action && m.action !== "no") { flushEdit(); p.sectionId = m.action; ui.section = m.action; p.updatedAt = now(); p.exported = false; save(); toast("Đã chuyển trang"); openPageMeta(p); }
  } else if (r.action === "del") {
    const c = await dialog({ title: "Xoá trang này?", text: "Trang sẽ bị xoá khỏi sổ tay và khỏi Drive ở lần đồng bộ sau.", actions: [{ id: "no", label: "Huỷ" }, { id: "yes", label: "Xoá", cls: "warn" }] });
    if (c.action === "yes") { stopMic(); $("pageTitle").value = ""; $("pageBody").value = ""; p.deleted = true; p.title = ""; p.body = ""; p.updatedAt = now(); save(); history.back(); }
  }
}
function openPageMeta(p) { $("pageMeta").textContent = `${findSection(p.sectionId)?.name || ""} · tạo lúc ${fmtDate(p.createdAt)}`; }

/* ---------- Nói thành chữ (Web Speech API của Chrome) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recOn = false;
function insertAtCursor(text) {
  const ta = $("pageBody");
  const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? ta.value.length;
  const before = ta.value.slice(0, start), after = ta.value.slice(end);
  let chunk = text.trim(); if (!chunk) return;
  chunk = chunk.charAt(0).toLocaleUpperCase("vi") + chunk.slice(1);
  const sep = before && !/\s$/.test(before) ? (/[.!?…]$/.test(before.trim()) ? " " : ". ") : "";
  ta.value = before + sep + chunk + after;
  const pos = (before + sep + chunk).length; ta.setSelectionRange(pos, pos);
  onEdit();
}
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function startMic() {
  if (IOS || !SR) {
    // iPhone: dùng đọc chính tả của bàn phím, ổn định hơn nhận giọng trong web app
    const ta = $("pageBody"); ta.focus(); const end = ta.value.length; ta.setSelectionRange(end, end);
    if (!localStorage.getItem(KEY + "-hint-dictation")) {
      localStorage.setItem(KEY + "-hint-dictation", "1");
      dialog({ title: "Nói thành chữ trên iPhone", text: IOS
        ? "Bàn phím đã mở. Bấm biểu tượng micro ở góc dưới bên phải bàn phím rồi nói, máy sẽ chép thành chữ. Nói xong bấm lại biểu tượng đó để dừng. Nếu máy chép sai tiếng, giữ nút quả địa cầu để chuyển sang bàn phím Tiếng Việt trước khi nói."
        : "Bấm biểu tượng micro trên bàn phím rồi nói, máy sẽ chép thành chữ.", actions: [{ id: "ok", label: "Đã hiểu", cls: "primary" }] });
    } else toast("Bấm micro trên bàn phím để nói");
    return;
  }
  rec = new SR();
  rec.lang = CFG.SPEECH_LANG || "vi-VN"; rec.continuous = true; rec.interimResults = true;
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) insertAtCursor(r[0].transcript); else interim += r[0].transcript;
    }
    $("interim").textContent = interim; $("interim").hidden = !interim;
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { recOn = false; toast("Chưa có quyền dùng micro. Chị cho phép micro trong cài đặt trang."); }
    else if (e.error === "network") { recOn = false; toast("Nói thành chữ cần có mạng."); }
    else if (e.error === "audio-capture") { recOn = false; toast("Không tìm thấy micro."); }
  };
  rec.onend = () => { if (recOn) { try { rec.start(); } catch (err) { setMicUI(false); } } else setMicUI(false); };
  recOn = true; setMicUI(true);
  try { rec.start(); } catch (err) { recOn = false; setMicUI(false); }
}
function stopMic() { recOn = false; if (rec) { try { rec.stop(); } catch (e) {} } setMicUI(false); }
function setMicUI(on) {
  $("btnMic").classList.toggle("rec", on); $("micLabel").textContent = on ? "Đang nghe, bấm để dừng" : "Nói";
  if (!on) { $("interim").hidden = true; $("interim").textContent = ""; }
}

/* ---------- Đồng bộ Google Drive ---------- */
const DATA_FILE = "so-tay-du-lieu.json";
let drive = JSON.parse(localStorage.getItem(KEY_DRIVE) || "{}"); // {folderId, dataFileId, lastSync}; mã file chữ của từng trang nằm ở page.fileId
let token = null, tokenExp = 0, tokenClient = null, syncing = false, syncTimer = null, pendingToken = null;
const saveDrive = () => localStorage.setItem(KEY_DRIVE, JSON.stringify(drive));

function setSync(state, text) {
  document.querySelectorAll("[data-sync] .dot").forEach((d) => (d.className = "dot " + state));
  document.querySelectorAll("[data-sync] .sync-text").forEach((t) => (t.textContent = text));
}
async function syncChoice() {
  const r = await dialog({ title: drive.localOnly ? "Đang dùng riêng trên máy này" : "Nối Google Drive",
    text: drive.localOnly
      ? "Ghi chép chỉ lưu trong máy này, không đưa lên Drive. Chỉ bật Drive khi máy dùng tài khoản Google ISTAR của Jane."
      : "Đăng nhập Drive ISTAR thì ghi chép đồng bộ với các máy khác của cùng tài khoản. Nếu đây là máy của thành viên ê-kíp, chọn \"Chỉ dùng trên máy này\".",
    actions: drive.localOnly
      ? [{ id: "drive", label: "Bật Drive ISTAR" }, { id: "no", label: "Đóng", cls: "primary" }]
      : [{ id: "local", label: "Chỉ dùng trên máy này" }, { id: "drive", label: "Đăng nhập Drive ISTAR", cls: "primary" }, { id: "no", label: "Huỷ" }] });
  if (r.action === "local") { drive.localOnly = true; saveDrive(); initSyncBadge(); if (!$("viewBook").hidden) renderBook(); }
  else if (r.action === "drive") { drive.localOnly = false; saveDrive(); sync(true); }
}
function initSyncBadge() {
  if (drive.localOnly) return setSync("", "Trên máy");
  if (!CFG.GOOGLE_CLIENT_ID) return setSync("", "Chưa nối");
  setSync(drive.lastSync ? "ok" : "", drive.lastSync ? "Drive" : "Nối Drive");
}
function loadGIS() {
  return new Promise((res, rej) => {
    if (window.google?.accounts?.oauth2) return res();
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
}
async function getToken(interactive) {
  if (token && now() < tokenExp - 60000) return token;
  if (!interactive) return null;
  await loadGIS();
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CFG.GOOGLE_CLIENT_ID,
      scope: "https://www.googleapis.com/auth/drive.file",
      callback: (r) => {
        if (r.error) { pendingToken?.rej(r); return; }
        token = r.access_token; tokenExp = now() + r.expires_in * 1000; pendingToken?.res(token);
      },
      error_callback: (e) => pendingToken?.rej(e),
    });
  }
  return new Promise((res, rej) => { pendingToken = { res, rej }; tokenClient.requestAccessToken({ prompt: drive.lastSync ? "" : "consent" }); });
}
async function gapi(path, opts = {}) {
  const r = await fetch(path.startsWith("http") ? path : "https://www.googleapis.com" + path, { ...opts, headers: { Authorization: "Bearer " + token, ...(opts.headers || {}) } });
  if (r.status === 401) { token = null; throw new Error("auth"); }
  if (!r.ok && r.status !== 404) throw new Error("Drive " + r.status + ": " + (await r.text()).slice(0, 200));
  return r;
}
const q = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
async function findFile(name, parent, mime) {
  let query = `name='${q(name)}' and trashed=false`;
  if (parent) query += ` and '${parent}' in parents`;
  if (mime) query += ` and mimeType='${mime}'`;
  const r = await gapi("/drive/v3/files?fields=files(id)&q=" + encodeURIComponent(query));
  return (await r.json()).files?.[0]?.id || null;
}
async function ensureFolder() {
  const FOLDER = "application/vnd.google-apps.folder";
  const rename = async (fid, name) => { if (name !== CFG.DRIVE_FOLDER_NAME) await gapi(`/drive/v3/files/${fid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: CFG.DRIVE_FOLDER_NAME }) }); };
  if (drive.folderId) {
    const r = await gapi(`/drive/v3/files/${drive.folderId}?fields=id,name,trashed`);
    if (r.ok) { const f = await r.json(); if (!f.trashed) { await rename(f.id, f.name); return drive.folderId; } }
  }
  let id = await findFile(CFG.DRIVE_FOLDER_NAME, null, FOLDER);
  for (const old of CFG.OLD_FOLDER_NAMES || []) { if (id) break; id = await findFile(old, null, FOLDER); if (id) await rename(id, old); }
  if (!id) {
    const r = await gapi("/drive/v3/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: CFG.DRIVE_FOLDER_NAME, mimeType: FOLDER }) });
    id = (await r.json()).id;
  }
  if (drive.folderId && drive.folderId !== id) data.pages.forEach((p) => { p.fileId = null; p.exported = false; });
  drive.folderId = id; drive.dataFileId = null; drive.libFileId = null; saveDrive();
  return id;
}
async function upload(fileId, meta, content, mime) {
  const boundary = "sotay" + uid();
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
  const url = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id`;
  const r = await gapi(url, { method: fileId ? "PATCH" : "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
  if (r.status === 404) return null;
  return (await r.json()).id;
}
function merge(remote) {
  const mergeList = (a, b) => {
    const m = new Map(a.map((x) => [x.id, x]));
    b.forEach((x) => { const y = m.get(x.id); if (!y || x.updatedAt > y.updatedAt) m.set(x.id, x); else if (y && !y.fileId && x.fileId) y.fileId = x.fileId; });
    return [...m.values()];
  };
  data.sections = mergeList(data.sections, remote.sections || []);
  data.pages = mergeList(data.pages, remote.pages || []);
}
function pageText(p) {
  const sec = findSection(p.sectionId)?.name || "";
  return `${p.title || "Trang chưa đặt tên"}\n${sec} · tạo lúc ${fmtDate(p.createdAt)} · sửa lần cuối ${fmtDate(p.updatedAt)}\n\n${p.body}\n`;
}
function pageFileName(p) {
  const sec = findSection(p.sectionId)?.name || "Sổ tay";
  const t = (p.title || "Trang chưa đặt tên").replace(/[\\/:*?"<>|]/g, " ").slice(0, 80).trim();
  const d = new Date(p.createdAt); const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${sec} - ${ymd} - ${t}.txt`;
}
async function sync(interactive = false) {
  if (drive.localOnly) { if (interactive) return syncChoice(); return; }
  if (!CFG.GOOGLE_CLIENT_ID) {
    if (interactive) dialog({ title: "Chưa nối Google Drive", text: "App đang lưu ghi chú ngay trong điện thoại. Phần đồng bộ Drive sẽ chạy sau khi khoá đăng nhập Google của tài khoản ISTAR được điền vào app.", actions: [{ id: "ok", label: "Đã hiểu", cls: "primary" }] });
    return;
  }
  if (syncing || !navigator.onLine) { if (interactive && !navigator.onLine) toast("Đang không có mạng, ghi chú vẫn lưu trong máy."); return; }
  syncing = true; setSync("busy", "Đang tải");
  try {
    if (!(await getToken(interactive))) { setSync("", "Đồng bộ"); return; }
    flushEdit();
    const folder = await ensureFolder();
    // 1. Kéo dữ liệu trên Drive về rồi gộp, bản nào sửa sau thì giữ
    if (!drive.dataFileId) drive.dataFileId = await findFile(DATA_FILE, folder);
    if (drive.dataFileId) {
      const r = await gapi(`/drive/v3/files/${drive.dataFileId}?alt=media`);
      if (r.status === 404) drive.dataFileId = null; else merge(await r.json());
    }
    // 2. Mỗi trang một file chữ để đọc thẳng trên Drive
    for (const p of data.pages) {
      const fid = p.fileId;
      if (p.deleted) {
        if (fid) { await gapi(`/drive/v3/files/${fid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) }); p.fileId = null; }
        continue;
      }
      if (p.exported && fid) continue;
      if (!p.title.trim() && !p.body.trim()) continue;
      const meta = { name: pageFileName(p), mimeType: "text/plain" };
      let id = await upload(fid, fid ? meta : { ...meta, parents: [folder] }, pageText(p), "text/plain");
      if (!id) id = await upload(null, { ...meta, parents: [folder] }, pageText(p), "text/plain");
      p.fileId = id; p.exported = true;
    }
    // 2b. Thư viện đọc: bản nào mới hơn thì giữ
    await syncLibrary(folder);
    // 3. Đẩy bản gộp lên Drive
    const json = JSON.stringify({ app: "so-tay-istar", version: 1, sections: data.sections, pages: data.pages });
    let id = await upload(drive.dataFileId, drive.dataFileId ? { name: DATA_FILE } : { name: DATA_FILE, parents: [folder], mimeType: "application/json" }, json, "application/json");
    if (!id) id = await upload(null, { name: DATA_FILE, parents: [folder], mimeType: "application/json" }, json, "application/json");
    drive.dataFileId = id; drive.lastSync = now(); saveDrive();
    localStorage.setItem(KEY, JSON.stringify(data));
    setSync("ok", "Đã đồng bộ");
    if (ui.page) { const p = findPage(ui.page); if (p && document.activeElement !== $("pageBody") && document.activeElement !== $("pageTitle")) { $("pageTitle").value = p.title; $("pageBody").value = p.body; } }
    else renderList();
    if (!$("viewBook").hidden) renderBook();
    if (interactive) toast("Đã đồng bộ với Google Drive");
  } catch (e) {
    console.error(e);
    setSync("err", e.message === "auth" ? "Đồng bộ" : "Lỗi đồng bộ");
    if (interactive) toast(e.message === "auth" ? "Cần đăng nhập lại Google" : "Chưa đồng bộ được, ghi chú vẫn an toàn trong máy.");
  } finally { syncing = false; }
}
function scheduleSync() {
  if (!CFG.GOOGLE_CLIENT_ID) return;
  clearTimeout(syncTimer); syncTimer = setTimeout(() => sync(false), 8000);
}

/* ---------- Thư viện đọc: Sổ tay Hoàng và WIKI ---------- */
const KEY_LIB = "so-tay-istar-thu-vien";
const LIB_FILE = "thu-vien.json";
let lib = null;
try { lib = JSON.parse(localStorage.getItem(KEY_LIB)); } catch (e) {}
ui.tab = "notes"; ui.chapter = null; ui.query = { hoang: "", wiki: "" };

const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const curBook = () => lib?.sach?.find((b) => b.id === ui.tab);

function showTab(tab) {
  if (ui.page || ui.chapter) return;
  ui.tab = tab;
  document.querySelectorAll("#bottomNav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $("viewList").hidden = tab !== "notes";
  $("viewBook").hidden = tab === "notes";
  if (tab === "notes") renderList(); else renderBook();
  window.scrollTo(0, 0);
}

function renderBook() {
  const box = $("bookBody"); box.innerHTML = "";
  $("bookName").textContent = ui.tab === "hoang" ? "Sổ tay Hoàng" : "Wiki";
  const book = curBook();
  if (!book) {
    const signedIn = !!drive.lastSync;
    if (drive.localOnly) {
      box.innerHTML = `<div class="locked"><h2>Tài liệu nội bộ</h2><p>Máy này dùng riêng, không nối Drive. Hãy nạp file tài liệu ISTAR đã được gửi cho bạn (tên file kết thúc bằng .json).</p>
        <button class="btn-main" type="button" id="btnImport">Nạp tài liệu từ file</button></div>`;
      $("btnImport").onclick = () => $("fileLib").click();
      return;
    }
    box.innerHTML = `<div class="locked"><h2>Tài liệu nội bộ</h2><p>${signedIn
      ? "Tài liệu chưa có trên máy này. Bấm đồng bộ để tải về từ Drive ISTAR."
      : "Phần này chỉ hiện sau khi đăng nhập tài khoản Google ISTAR, vì đây là tài liệu nội bộ."}</p>
      <button class="btn-main" type="button" id="btnLibSync">${signedIn ? "Đồng bộ ngay" : "Đăng nhập Drive ISTAR"}</button></div>
      <p class="lib-foot">Người quản lý nội dung: <button type="button" id="btnImport">nạp tài liệu từ file</button>.</p>`;
    $("btnLibSync").onclick = () => (signedIn ? sync(true) : syncChoice());
    $("btnImport").onclick = () => $("fileLib").click();
    return;
  }
  const intro = document.createElement("p"); intro.className = "book-intro"; intro.textContent = book.mo_ta; box.appendChild(intro);
  const inp = document.createElement("input");
  inp.className = "search"; inp.type = "search"; inp.placeholder = ui.tab === "wiki" ? "Tìm trong Wiki, ví dụ: màu, giá, Người hùng" : "Tìm trong sổ tay, ví dụ: giá, hoài nghi";
  inp.value = ui.query[ui.tab] || "";
  box.appendChild(inp);
  const list = document.createElement("div"); box.appendChild(list);
  const draw = () => {
    const q = fold(inp.value.trim()); ui.query[ui.tab] = inp.value;
    list.innerHTML = "";
    let lastGroup = null, count = 0;
    book.chuong.forEach((c, i) => {
      let snippet = "";
      if (q) {
        const hay = fold(c.tieu_de + " " + c.text); const at = hay.indexOf(q);
        if (at < 0) return;
        const tAt = fold(c.text).indexOf(q);
        if (tAt >= 0) {
          const a = Math.max(0, tAt - 50), b = Math.min(c.text.length, tAt + q.length + 70);
          snippet = (a ? "…" : "") + esc(c.text.slice(a, tAt)) + "<mark>" + esc(c.text.slice(tAt, tAt + q.length)) + "</mark>" + esc(c.text.slice(tAt + q.length, b)) + (b < c.text.length ? "…" : "");
        }
      }
      count++;
      const g = ui.tab === "wiki" ? c.nhom : "";
      if (g && g !== lastGroup) { const h = document.createElement("div"); h.className = "toc-group"; h.textContent = g; list.appendChild(h); lastGroup = g; }
      const b = document.createElement("button"); b.type = "button"; b.className = "toc-item";
      b.innerHTML = `${ui.tab === "hoang" && c.nhom ? `<div class="k">${esc(c.nhom)}</div>` : ""}<div class="t">${esc(c.tieu_de)}</div>${snippet ? `<div class="x">${snippet}</div>` : ""}`;
      b.onclick = () => openChapter(i);
      list.appendChild(b);
    });
    if (!count) list.innerHTML = `<p class="empty">Không tìm thấy mục nào có chữ "${esc(inp.value)}".</p>`;
  };
  inp.oninput = draw; draw();
  const foot = document.createElement("p"); foot.className = "lib-foot";
  foot.innerHTML = `Tài liệu cập nhật lúc ${fmtDate(lib.updatedAt)}. Người quản lý nội dung: <button type="button">nạp bản mới từ file</button>.`;
  foot.querySelector("button").onclick = () => $("fileLib").click();
  box.appendChild(foot);
}

function openChapter(i, push = true) {
  const book = curBook(); const c = book?.chuong[i]; if (!c) return;
  ui.chapter = { book: book.id, i };
  $("bookCss").textContent = book.css || "";
  const cls = c.id.startsWith("wg") ? "doc-md" : `doc-${book.id} doc-zoom`;
  $("reader").innerHTML = `${c.nhom ? `<p class="r-nhom">${esc(c.nhom)}</p>` : ""}<h1>${esc(c.tieu_de)}</h1>
    <div class="${cls}">${c.html}</div>${c.nguon ? `<p class="r-nguon">Nguồn: ${esc(c.nguon)}</p>` : ""}`;
  $("chapPos").textContent = `${i + 1} / ${book.chuong.length}`;
  $("btnPrev").style.visibility = i > 0 ? "visible" : "hidden";
  $("btnNext").style.visibility = i < book.chuong.length - 1 ? "visible" : "hidden";
  $("viewBook").hidden = true; $("viewChapter").hidden = false; document.body.classList.add("editing");
  if (push) history.pushState({ chapter: i }, "");
  window.scrollTo(0, 0);
}
function stepChapter(d) { if (ui.chapter) openChapter(ui.chapter.i + d, false); }
function closeChapter() {
  ui.chapter = null;
  $("viewChapter").hidden = true; $("viewBook").hidden = false; document.body.classList.remove("editing");
  renderBook();
}

function setLibrary(newLib) {
  lib = newLib; localStorage.setItem(KEY_LIB, JSON.stringify(lib));
  if (!$("viewBook").hidden) renderBook();
}
async function importLibrary(e) {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== "so-tay-istar-thu-vien" || !Array.isArray(d.sach)) throw new Error("sai");
    d.updatedAt = now(); setLibrary(d);
    if (drive.localOnly || !drive.lastSync) toast("Đã nạp tài liệu vào máy");
    else { toast("Đã nạp tài liệu, đang đưa lên Drive"); sync(true); }
  } catch (err) { toast("File này không phải thư viện của Sổ tay ISTAR."); }
}
async function syncLibrary(folder) {
  if (!drive.libFileId) { drive.libFileId = await findFile(LIB_FILE, folder); drive.libMod = null; }
  if (drive.libFileId) {
    const m = await gapi(`/drive/v3/files/${drive.libFileId}?fields=modifiedTime,trashed`);
    const meta = m.status === 404 ? null : await m.json();
    if (!meta || meta.trashed) { drive.libFileId = null; drive.libRemoteAt = 0; }
    else if (meta.modifiedTime !== drive.libMod || !lib) {
      const remote = await (await gapi(`/drive/v3/files/${drive.libFileId}?alt=media`)).json();
      drive.libMod = meta.modifiedTime; drive.libRemoteAt = remote.updatedAt || 0;
      if (!lib || drive.libRemoteAt > (lib.updatedAt || 0)) setLibrary(remote);
    }
  } else drive.libRemoteAt = 0;
  if (lib && (lib.updatedAt || 0) > (drive.libRemoteAt || 0)) {
    const body = JSON.stringify(lib);
    let id = await upload(drive.libFileId, drive.libFileId ? { name: LIB_FILE } : { name: LIB_FILE, parents: [folder], mimeType: "application/json" }, body, "application/json");
    if (!id) id = await upload(null, { name: LIB_FILE, parents: [folder], mimeType: "application/json" }, body, "application/json");
    drive.libFileId = id; drive.libRemoteAt = lib.updatedAt;
    drive.libMod = (await (await gapi(`/drive/v3/files/${id}?fields=modifiedTime`)).json()).modifiedTime;
  }
  saveDrive();
}

/* ---------- Gắn sự kiện ---------- */
$("btnNew").onclick = newPage;
$("btnSectionMenu").onclick = sectionMenu;
$("btnBack").onclick = () => history.back();
$("btnMore").onclick = pageMenu;
document.querySelectorAll("[data-sync]").forEach((b) => (b.onclick = () => (drive.localOnly || !drive.lastSync ? syncChoice() : sync(true))));
document.querySelectorAll("#bottomNav button").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$("btnChapBack").onclick = () => history.back();
$("btnPrev").onclick = () => stepChapter(-1);
$("btnNext").onclick = () => stepChapter(1);
$("fileLib").onchange = importLibrary;
$("pageTitle").addEventListener("input", onEdit);
$("pageBody").addEventListener("input", onEdit);
$("btnMic").onclick = () => (recOn ? stopMic() : startMic());
window.addEventListener("popstate", () => { if (ui.page) closePage(); else if (ui.chapter) closeChapter(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { flushEdit(); stopMic(); sync(false); } });
window.addEventListener("online", () => sync(false));

ui.section = localStorage.getItem(KEY + "-tab");
renderList();
initSyncBadge();
if (drive.lastSync) sync(false);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
