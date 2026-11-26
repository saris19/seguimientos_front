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
