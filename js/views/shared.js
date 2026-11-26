/* Components shared by several views: process table and alert list. */
import {
  api, attempt, badge, busy, emptyState, esc, fmtDateTime, icon, LABELS, progressBar, riskBadge, statusBadge,
  timeAgo, toast,
} from "../core.js";

export function phaseDots(p) {
  return `<span class="phase-dots" aria-label="Fase ${p.current_phase_order} de ${p.total_phases}">${
    Array.from({ length: p.total_phases }, (_, i) => {
      const order = i + 1;
      let cls = "pending";
      if (p.status === "completed" || order < p.current_phase_order) cls = "approved";
      else if (order === p.current_phase_order) cls = p.status === "blocked" ? "blocked" : "in_progress";
      return `<span class="phase-dots__dot is-${cls}"></span>`;
    }).join("")}</span>`;
}

export function processTable(processes, { emptyAction = "" } = {}) {
  if (!processes.length) {
    return emptyState("No hay procesos para mostrar", "Cree un proceso a partir de una plantilla para empezar el seguimiento.", emptyAction, "folder");
  }
  return `<div class="table-wrap"><table class="table">
    <thead><tr><th>Proceso</th><th class="hide-md">Tipo</th><th>Estado</th><th>Fase actual</th>
      <th class="hide-sm">Avance</th><th class="num">Riesgo IA</th><th class="num hide-sm">Alertas</th></tr></thead>
    <tbody>${processes.map((p) => `
      <tr data-href="#/process/${p.id}">
        <td><a class="cell-title" href="#/process/${p.id}">${esc(p.name)}</a>
          <div class="cell-sub">${esc(p.owner)}${p.area ? ` · ${esc(p.area)}` : ""}</div></td>
        <td class="hide-md">${esc(LABELS.category[p.category] || p.category)}</td>
        <td>${statusBadge(p.status)}</td>
        <td>${p.current_phase ? `<div class="cell-phase">${phaseDots(p)}<span>${esc(p.current_phase)}</span></div>
          ${p.is_overdue && p.status !== "completed" ? `<div class="cell-sub tone-err">${icon("clock", 12)} Fase vencida</div>` : ""}` : `<span class="muted">Todas cumplidas</span>`}</td>
        <td class="hide-sm"><div class="cell-progress">${progressBar(p.progress / 100, p.status === "completed" ? "ok" : "accent")}<span>${Math.round(p.progress)}%</span></div></td>
        <td class="num">${riskBadge(p.current_risk)}</td>
        <td class="num hide-sm">${p.open_alerts ? `<span class="count count--${p.critical_alerts ? "err" : "warn"}">${p.open_alerts}</span>` : '<span class="muted">0</span>'}</td>
      </tr>`).join("")}</tbody></table></div>`;
}

/** Make the whole table row clickable. */
export function bindRowLinks(el) {
  el.querySelectorAll("tr[data-href]").forEach((tr) => tr.addEventListener("click", (e) => {
    if (!e.target.closest("a, button, input, select")) location.hash = tr.dataset.href;
  }));
}

const KIND_ICON = { error: "x", delay: "clock", inconsistency: "alert", risk: "trend", status: "check" };

export function alertList(alerts, { showProcess = true, resolvable = false, compact = false } = {}) {
  if (!alerts.length) {
    return emptyState("Sin alertas", "La IA no ha detectado errores, retrasos ni inconsistencias pendientes.", "", "check");
  }
  return `<ul class="alert-list ${compact ? "alert-list--compact" : ""}">${alerts.map((a) => `
    <li class="alert-item alert-item--${a.level}">
      <span class="alert-item__icon">${icon(KIND_ICON[a.kind] || "alert", 16)}</span>
      <div class="alert-item__body">
        <div class="alert-item__msg">${esc(a.message)}</div>
        <div class="alert-item__meta">
          ${badge(LABELS.level[a.level], a.level === "critical" ? "err" : a.level === "warning" ? "warn" : "info")}
          <span>${esc(LABELS.kind[a.kind] || a.kind)}</span>
          ${showProcess ? `<a href="#/process/${a.process_id}">${esc(a.process_name)}</a>` : ""}
          <time datetime="${esc(a.created_at)}" title="${esc(fmtDateTime(a.created_at))}">${timeAgo(a.created_at)}</time>
          ${a.resolved && a.resolved_by ? `<span>Resuelta por ${esc(a.resolved_by)}</span>` : ""}
        </div>
      </div>
      ${resolvable && !a.resolved ? `<button class="btn btn--sm btn--ghost" data-resolve="${a.id}">${icon("check", 14)}Resolver</button>` : ""}
    </li>`).join("")}</ul>`;
}

export function bindResolveButtons(el, refresh) {
  el.querySelectorAll("[data-resolve]").forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const ok = await attempt(() => api(`/api/alerts/${b.dataset.resolve}/resolve`, { method: "POST" }));
    if (ok) { toast("Alerta marcada como resuelta.", "ok"); await refresh(); }
  }, "")));
}
