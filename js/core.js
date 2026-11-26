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
