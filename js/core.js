/* ==========================================================================
   ProcesIA front-end core: API, session, helpers and components
   ========================================================================== */

/* ------------------------------------------------------------- labels */
export const LABELS = {
  processStatus: { active: "Activo", blocked: "Bloqueado", completed: "Finalizado" },
  phaseStatus: { pending: "Pendiente", in_progress: "En curso", blocked: "Bloqueada", approved: "Cumplida" },
  category: { academic: "Académico", administrative: "Administrativo", business: "Empresarial" },
  level: { critical: "Crítica", warning: "Advertencia", info: "Informativa" },
  kind: { error: "Error", delay: "Retraso", inconsistency: "Inconsistencia", risk: "Riesgo", status: "Estado" },
  severity: { error: "Error", warning: "Advertencia", info: "Observación" },
  risk: { low: "Bajo", medium: "Medio", high: "Alto" },
  priority: { high: "alta", medium: "media", low: "baja" },
  role: { admin: "Administrador", reviewer: "Revisor", owner: "Responsable" },
  reqType: { text: "Texto", number: "Número", date: "Fecha", select: "Lista de opciones", checklist: "Confirmación", document: "Documento" },
  findingCategory: {
    requirement: "Requisito", document: "Documento", content: "Contenido del documento",
    consistency: "Consistencia", deadline: "Plazo", quality: "Calidad del texto", generative: "IA generativa",
  },
};

export const TONE = {
  active: "info", blocked: "err", completed: "ok",
  pending: "neutral", in_progress: "info", approved: "ok",
  critical: "err", warning: "warn", info: "info", error: "err",
  low: "ok", medium: "warn", high: "err",
};

/* --------------------------------------------------------------- helpers */
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const fmtDate = (iso, opts = {}) => {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric", ...opts });
};
export const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString("es-CO",
  { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtPct = (v) => v == null ? "—" : `${Math.round(v * 100)}%`;
export const fmtNum = (v) => v == null ? "—" : Number(v).toLocaleString("es-CO");
export const riskLevel = (p) => p == null ? null : p >= 0.65 ? "high" : p >= 0.4 ? "medium" : "low";
export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
export const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const initials = (name = "") => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "hace un momento";
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 7) return `hace ${Math.floor(diff / 86400)} d`;
  return fmtDate(iso);
}

/* --------------------------------------------------------------- session */
const TOKEN_KEY = "procesia.token";
const USER_KEY = "procesia.user";

function storage(op, key, value) {
  try {
    if (op === "get") return localStorage.getItem(key);
    if (op === "set") localStorage.setItem(key, value);
    if (op === "del") localStorage.removeItem(key);
  } catch (_) { /* storage unavailable */ }
  return null;
}

export const session = {
  get token() { return storage("get", TOKEN_KEY); },
  get user() { try { return JSON.parse(storage("get", USER_KEY) || "null"); } catch (_) { return null; } },
  save(token, user) { storage("set", TOKEN_KEY, token); storage("set", USER_KEY, JSON.stringify(user)); },
  setUser(user) { storage("set", USER_KEY, JSON.stringify(user)); },
  clear() { storage("del", TOKEN_KEY); storage("del", USER_KEY); },
  is(...roles) { return roles.includes(this.user?.role); },
};

/* ------------------------------------------------------------------- API */
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

const API_BASE = String(window.PROCESIA_CONFIG?.apiBaseUrl || "").replace(/\/+$/, "");

async function request(path, options = {}) {
  const opts = { ...options, headers: { ...(options.headers || {}) } };
  if (opts.json !== undefined) {
    opts.body = JSON.stringify(opts.json);
    opts.headers["Content-Type"] = "application/json";
    delete opts.json;
  }
  if (session.token) opts.headers.Authorization = `Bearer ${session.token}`;
  const res = await fetch(`${API_BASE}${path}`, opts);
  if (res.status === 401 && !path.startsWith("/api/auth/login")) {
    session.clear();
    if (!location.hash.startsWith("#/login")) location.hash = "#/login";
  }
  if (!res.ok) {
    let detail = `Error ${res.status}`;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail
        : Array.isArray(body.detail) ? body.detail.map((d) => d.msg).join(" · ") : JSON.stringify(body.detail);
    } catch (_) { /* no body */ }
    throw new ApiError(detail, res.status);
  }
  return res;
}

export async function api(path, options = {}) {
  const res = await request(path, options);
  return res.status === 204 ? null : res.json();
}

/** Download a protected file (PDF, Excel, CSV) with the session token. */
export async function downloadFile(path, fallbackName) {
  const res = await request(path);
  const blob = await res.blob();
  const match = /filename="?([^"]+)"?/.exec(res.headers.get("Content-Disposition") || "");
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: match ? match[1] : fallbackName });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Open a protected HTML page (printable report) in a new tab. */
export async function openHtml(path) {
  const win = window.open("", "_blank");
  try {
    const html = await (await request(path)).text();
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    if (win) win.location = url; else location.href = url;
  } catch (err) {
    win?.close();
    throw err;
  }
}

/* ----------------------------------------------------------------- icons */
const ICON_PATHS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  report: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  arrowUp: '<path d="m18 15-6-6-6 6"/>',
  arrowDown: '<path d="m6 9 6 6 6-6"/>',
  sparkles: '<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12"/><circle cx="12" cy="12" r="3"/>',
  play: '<path d="m6 4 14 8-14 8z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
};

export const icon = (name, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;

/* ------------------------------------------------------------ components */
export const badge = (text, tone = "neutral", withDot = false) =>
  `<span class="badge badge--${tone}">${withDot ? '<span class="badge__dot"></span>' : ""}${esc(text)}</span>`;

export const statusBadge = (status, dict = LABELS.processStatus) => badge(dict[status] || status, TONE[status] || "neutral", true);

export const riskBadge = (p) => p == null ? '<span class="muted">—</span>' : badge(fmtPct(p), TONE[riskLevel(p)]);

export const progressBar = (ratio, tone = "accent", label = "") =>
  `<div class="progress progress--${tone}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(ratio * 100)}" ${label ? `aria-label="${esc(label)}"` : ""}><span style="width:${Math.min(100, Math.max(0, ratio * 100))}%"></span></div>`;

export const pageHeader = (title, subtitle = "", actions = "", eyebrow = "") => `
  <header class="page-header">
    <div>
      ${eyebrow ? `<div class="eyebrow">${eyebrow}</div>` : ""}
      <h1>${title}</h1>
      ${subtitle ? `<p class="page-header__sub">${subtitle}</p>` : ""}
    </div>
    ${actions ? `<div class="page-header__actions">${actions}</div>` : ""}
  </header>`;

export const kpiCard = (label, value, note = "", tone = "", iconName = "") => `
  <div class="kpi ${tone ? `kpi--${tone}` : ""}">
    <div class="kpi__top"><span class="kpi__label">${esc(label)}</span>${iconName ? `<span class="kpi__icon">${icon(iconName, 16)}</span>` : ""}</div>
    <div class="kpi__value">${esc(value)}</div>
    ${note ? `<div class="kpi__note">${esc(note)}</div>` : ""}
  </div>`;

export const card = (title, body, { actions = "", flush = false, id = "", sub = "" } = {}) => `
  <section class="card" ${id ? `id="${id}"` : ""}>
    ${title ? `<div class="card__head"><div><h2 class="card__title">${title}</h2>${sub ? `<div class="card__sub">${sub}</div>` : ""}</div>${actions ? `<div class="card__actions">${actions}</div>` : ""}</div>` : ""}
    <div class="${flush ? "card__flush" : "card__body"}">${body}</div>
  </section>`;

export const emptyState = (title, text = "", action = "", iconName = "sparkles") => `
  <div class="empty">
    <div class="empty__icon">${icon(iconName, 22)}</div>
    <h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ""}
    ${action ? `<div class="empty__action">${action}</div>` : ""}
  </div>`;

export const avatar = (name, size = "md") => `<span class="avatar avatar--${size}" aria-hidden="true">${esc(initials(name))}</span>`;

/** SVG progress ring (0–100). */
export function ring(value, { size = 112, stroke = 10, tone = "accent", label = "", suffix = "" } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  return `<div class="ring ring--${tone}" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" class="ring__track"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" class="ring__value"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring__center"><strong>${value == null ? "—" : Math.round(value)}${value == null ? "" : suffix}</strong>${label ? `<span>${esc(label)}</span>` : ""}</div>
  </div>`;
}

/** SVG donut chart with legend. data: [{label, value, color}] */
export function donut(data, { size = 150, stroke = 22, center = "", centerLabel = "" } = {}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = total ? data.filter((d) => d.value > 0).map((d) => {
    const len = (d.value / total) * c;
    const gap = data.filter((x) => x.value > 0).length > 1 ? 2 : 0;
    const arc = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${d.color}" stroke-width="${stroke}"
      stroke-dasharray="${Math.max(len - gap, 0)} ${c}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(d.label)}: ${d.value}</title></circle>`;
    offset += len;
    return arc;
  }).join("") : "";
  return `<div class="donut">
    <div class="donut__chart" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(data.map((d) => `${d.label}: ${d.value}`).join(", "))}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" class="ring__track"/>${arcs}
      </svg>
      <div class="donut__center"><strong>${esc(center || total)}</strong><span>${esc(centerLabel)}</span></div>
    </div>
    <ul class="legend">${data.map((d) => `<li><span class="legend__swatch" style="background:${d.color}"></span><span>${esc(d.label)}</span><strong>${d.value}</strong></li>`).join("")}</ul>
  </div>`;
}

/** Horizontal stacked bar. data: [{label, value, color}] */
export function stackedBar(data) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return `<div class="stacked" role="img" aria-label="${esc(data.map((d) => `${d.label}: ${d.value}`).join(", "))}">
    ${data.filter((d) => d.value).map((d) => `<span style="flex:${d.value};background:${d.color}" title="${esc(d.label)}: ${d.value}"></span>`).join("")}
  </div>
  <ul class="legend legend--row">${data.map((d) => `<li><span class="legend__swatch" style="background:${d.color}"></span><span>${esc(d.label)}</span><strong>${d.value}</strong><span class="muted small">${Math.round((d.value / total) * 100)}%</span></li>`).join("")}</ul>`;
}

/* ----------------------------------------------------------------- toast */
export function toast(message, tone = "info") {
  const host = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = `toast toast--${tone}`;
  el.setAttribute("role", tone === "err" ? "alert" : "status");
  el.innerHTML = `${icon(tone === "ok" ? "check" : tone === "err" ? "alert" : "info", 16)}<span>${esc(message)}</span>`;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add("is-visible"));
  setTimeout(() => { el.classList.remove("is-visible"); setTimeout(() => el.remove(), 300); }, 4200);
}

/* ----------------------------------------------------------------- modal */
export function openModal({ title, body, actions = "", size = "md" }) {
  const host = document.getElementById("modal-root");
  host.innerHTML = `
    <div class="modal-backdrop" data-close></div>
    <div class="modal modal--${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal__head"><h2 id="modal-title">${title}</h2>
        <button class="icon-btn" data-close aria-label="Cerrar">${icon("x")}</button></div>
      <div class="modal__body">${body}</div>
      ${actions ? `<div class="modal__foot">${actions}</div>` : ""}
    </div>`;
  host.hidden = false;
  const previous = document.activeElement;
  const close = () => { host.hidden = true; host.innerHTML = ""; document.removeEventListener("keydown", onKey); previous?.focus?.(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  host.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", close));
  setTimeout(() => host.querySelector("input, select, textarea, button:not([data-close])")?.focus(), 30);
  return { el: host.querySelector(".modal"), close };
}

export function confirmDialog({ title, message, confirmText = "Confirmar", tone = "danger" }) {
  return new Promise((resolve) => {
    const { el, close } = openModal({
      title, size: "sm", body: `<p class="muted">${esc(message)}</p>`,
      actions: `<button class="btn" data-close>Cancelar</button><button class="btn btn--${tone}" data-ok>${esc(confirmText)}</button>`,
    });
    let answered = false;
    el.querySelector("[data-ok]").addEventListener("click", () => { answered = true; close(); resolve(true); });
    el.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => { if (!answered) resolve(false); }));
    document.querySelector(".modal-backdrop")?.addEventListener("click", () => { if (!answered) resolve(false); });
  });
}

/* ------------------------------------------------------- busy button */
export async function busy(button, fn, text = "Procesando…") {
  if (!button) return fn();
  const original = button.innerHTML;
  button.disabled = true;
  button.classList.add("is-loading");
  button.innerHTML = `<span class="spinner" aria-hidden="true"></span>${esc(button.dataset.loading || text)}`;
  try { return await fn(); } finally {
    if (button.isConnected) { button.disabled = false; button.classList.remove("is-loading"); button.innerHTML = original; }
  }
}

/** Run an action and show any error as a toast. */
export async function attempt(fn) {
  try { return await fn(); } catch (err) { toast(err.message, "err"); return undefined; }
}

export const skeleton = () => `
  <div class="skeleton-page" aria-busy="true" aria-label="Cargando">
    <div class="sk sk--title"></div><div class="sk sk--text"></div>
    <div class="sk-grid">${'<div class="sk sk--card"></div>'.repeat(4)}</div>
    <div class="sk sk--block"></div>
  </div>`;
