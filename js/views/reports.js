import {
  api, attempt, badge, busy, card, downloadFile, emptyState, esc, fmtDateTime, fmtPct, icon, kpiCard, LABELS,
  pageHeader, progressBar, riskLevel, session, statusBadge, toast, TONE,
} from "../core.js";
import { bindRowLinks } from "./shared.js";

function groupTable(groups) {
  if (!groups.length) return emptyState("Sin datos", "No hay procesos para consolidar.", "", "report");
  const maxTotal = Math.max(...groups.map((g) => g.total), 1);
  return `<div class="table-wrap"><table class="table">
    <thead><tr><th>Grupo</th><th>Procesos</th><th class="num">Activos</th><th class="num">Bloqueados</th><th class="num">Finalizados</th>
      <th>Avance prom.</th><th class="num">Cumplim. IA</th><th class="num">Retraso</th><th class="num">Alertas</th></tr></thead>
    <tbody>${groups.map((g) => `<tr>
      <td><strong>${esc(g.name)}</strong></td>
      <td><div class="cell-progress">${progressBar(g.total / maxTotal, "accent")}<span>${g.total}</span></div></td>
      <td class="num">${g.active}</td><td class="num ${g.blocked ? "tone-err" : ""}">${g.blocked}</td><td class="num">${g.completed}</td>
      <td><div class="cell-progress">${progressBar(g.avg_progress / 100, "ok")}<span>${Math.round(g.avg_progress)}%</span></div></td>
      <td class="num">${g.avg_score == null ? "—" : Math.round(g.avg_score)}</td>
      <td class="num ${g.delay_days ? "tone-warn" : ""}">${g.delay_days} d</td>
      <td class="num">${g.open_alerts}${g.critical_alerts ? ` <span class="tone-err">(${g.critical_alerts})</span>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
}

export async function viewReports(el, { params, refresh }) {
  const category = params.get("category") || "";
  const staff = session.is("admin", "reviewer");
  const [r, archive, monitor] = await Promise.all([
    api(`/api/reports/summary${category ? `?category=${category}` : ""}`),
    staff ? api("/api/reports/archive") : Promise.resolve([]),
    staff ? api("/api/monitor") : Promise.resolve(null),
  ]);
  const t = r.totals;
  const qs = category ? `?category=${category}` : "";
  const chip = (value, text) => `<a class="chip ${category === value ? "is-active" : ""}" href="#/reports${value ? `?category=${value}` : ""}">${text}</a>`;

  el.innerHTML = `
    ${pageHeader("Reportes de cumplimiento", "Consolidado automático por tipo de proceso y por área, con las conclusiones de la IA.", `
      <button class="btn" data-export="xlsx">${icon("download", 16)}Excel</button>
      <button class="btn btn--primary" data-export="pdf">${icon("download", 16)}PDF</button>`)}
    <div class="toolbar"><div class="chips" role="group" aria-label="Filtrar por tipo">
      ${chip("", "Todos")}${chip("academic", "Académicos")}${chip("administrative", "Administrativos")}${chip("business", "Empresariales")}</div></div>
    <div class="kpi-grid">
      ${kpiCard("Procesos", t.processes, `${t.completed} finalizados`, "", "folder")}
      ${kpiCard("Avance promedio", `${Math.round(t.avg_progress)}%`, "fases cumplidas / totales", "", "trend")}
      ${kpiCard("Cumplimiento IA", t.avg_score == null ? "—" : Math.round(t.avg_score), "puntaje promedio 0–100", "", "target")}
      ${kpiCard("Bloqueados", t.blocked, "por la compuerta de IA", t.blocked ? "err" : "", "lock")}
      ${kpiCard("Días de retraso", t.delay_days, "acumulados", t.delay_days ? "warn" : "", "clock")}
      ${kpiCard("Alertas críticas", t.critical_alerts, `${t.open_alerts} abiertas`, t.critical_alerts ? "err" : "", "alert")}
    </div>
    ${card(`${icon("sparkles", 16)} Conclusiones de la IA`, `<ul class="conclusions">${r.conclusions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`)}
    ${card("Por tipo de proceso", groupTable(r.by_category), { flush: true })}
    ${card("Por área", groupTable(r.by_area), { flush: true })}
    ${card("Detalle de procesos", r.processes.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Proceso</th><th class="hide-md">Área</th><th>Estado</th><th class="hide-sm">Fase actual</th><th>Avance</th><th class="num">Cumplim.</th><th class="num">Riesgo</th><th class="num hide-sm">Retraso</th></tr></thead>
      <tbody>${r.processes.map((p) => `<tr data-href="#/process/${p.id}">
        <td><a class="cell-title" href="#/process/${p.id}">${esc(p.name)}</a><div class="cell-sub">${esc(p.owner)} · ${esc(p.category)}</div></td>
        <td class="hide-md">${esc(p.area || "—")}</td><td>${statusBadge(p.status_key)}</td><td class="hide-sm">${esc(p.current_phase)}</td>
        <td><div class="cell-progress">${progressBar(p.progress / 100, p.status_key === "completed" ? "ok" : "accent")}<span>${Math.round(p.progress)}%</span></div></td>
        <td class="num">${p.average_score == null ? "—" : Math.round(p.average_score)}</td>
        <td class="num">${p.risk == null ? "—" : badge(fmtPct(p.risk), TONE[riskLevel(p.risk)])}</td>
        <td class="num hide-sm">${p.delay_days} d</td></tr>`).join("")}</tbody></table></div>` : emptyState("Sin procesos", "", "", "folder"), { flush: true })}
    ${staff ? `<div class="grid grid--2-1">
      ${card("Archivo de reportes", archive.length ? `<ul class="archive-list">${archive.map((a) => `<li>
          <span class="archive-list__icon">${icon(a.kind === "scheduled" ? "clock" : "archive", 16)}</span>
          <div><strong>${esc(a.title)}</strong><small>${a.kind === "scheduled" ? "Generado por el programador" : `Generado por ${esc(a.created_by)}`} · ${fmtDateTime(a.created_at)} · ${a.summary.processes} procesos</small></div>
          <div class="archive-list__actions"><button class="btn btn--sm btn--ghost" data-archive="${a.id}" data-fmt="pdf">PDF</button>
            <button class="btn btn--sm btn--ghost" data-archive="${a.id}" data-fmt="xlsx">Excel</button></div></li>`).join("")}</ul>`
        : emptyState("Aún no hay reportes archivados", "El programador genera uno automáticamente cada periodo; también puede generarlo ahora.", "", "archive"),
        { flush: true, actions: `<button class="btn btn--sm" id="gen-report" data-loading="Generando…">${icon("plus", 14)}Generar ahora</button>` })}
      ${card("Monitor programado", `
        <dl class="monitor">
          <div><dt>Estado</dt><dd>${monitor.enabled ? badge("Activo", "ok", true) : badge("Desactivado", "neutral", true)}</dd></div>
          <div><dt>Frecuencia</dt><dd>Cada ${monitor.interval_minutes} min</dd></div>
          <div><dt>Reporte consolidado</dt><dd>Cada ${monitor.report_interval_days} día(s)</dd></div>
          <div><dt>Correo (SMTP)</dt><dd>${monitor.smtp_configured ? badge("Configurado", "ok") : badge("No configurado · solo en la plataforma", "warn")}</dd></div>
          <div><dt>Última ejecución</dt><dd>${monitor.last_run ? fmtDateTime(monitor.last_run) : "—"}</dd></div>
          <div><dt>Próxima ejecución</dt><dd>${monitor.next_run ? fmtDateTime(monitor.next_run) : "—"}</dd></div>
        </dl>
        <p class="muted small">El monitor detecta fases vencidas aunque nadie las valide, envía las notificaciones pendientes y genera el reporte consolidado periódico.</p>`,
        { actions: session.is("admin") ? `<button class="btn btn--sm" id="run-monitor" data-loading="Ejecutando…">${icon("play", 14)}Ejecutar ahora</button>` : "" })}
    </div>` : ""}`;

  bindRowLinks(el);
  el.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => busy(b, () => attempt(async () => {
    await downloadFile(`/api/reports/summary.${b.dataset.export}${qs}`, `reporte_consolidado.${b.dataset.export}`);
    toast("Reporte descargado.", "ok");
  }), "Generando…")));
  el.querySelectorAll("[data-archive]").forEach((b) => b.addEventListener("click", () =>
    attempt(() => downloadFile(`/api/reports/archive/${b.dataset.archive}/${b.dataset.fmt}`, `reporte.${b.dataset.fmt}`))));
  el.querySelector("#gen-report")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    if (await attempt(() => api("/api/reports/archive", { method: "POST" }))) { toast("Reporte generado y archivado.", "ok"); refresh(); }
  }));
  el.querySelector("#run-monitor")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    const res = await attempt(() => api("/api/monitor/run", { method: "POST" }));
    if (res) {
      const n = res.result.notifications;
      toast(`Monitor ejecutado: ${res.result.deadline_alerts} alerta(s) de plazo, ${n.sent + n.simulated} notificación(es) procesadas.`, "ok");
      refresh();
    }
  }));
}


