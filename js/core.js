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
