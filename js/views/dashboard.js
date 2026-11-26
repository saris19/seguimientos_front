import {
  api, card, donut, emptyState, esc, fmtDate, fmtPct, icon, kpiCard, LABELS, pageHeader, progressBar,
  riskLevel, session, stackedBar, todayIso, TONE,
} from "../core.js";
import { alertList, bindRowLinks, processTable } from "./shared.js";

const CATEGORY_COLORS = { academic: "var(--c1)", administrative: "var(--c2)", business: "var(--c3)" };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

export async function viewDashboard(el) {
  const [d, processes] = await Promise.all([api("/api/dashboard"), api("/api/processes")]);
  const k = d.kpis;
  const firstName = session.user.full_name.split(" ")[0];
  const longDate = new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  const today = longDate.charAt(0).toUpperCase() + longDate.slice(1);

  const phaseData = [
    { label: "Cumplidas", value: d.phase_status.approved, color: "var(--chart-ok)" },
    { label: "En curso", value: d.phase_status.in_progress, color: "var(--chart-info)" },
    { label: "Bloqueadas", value: d.phase_status.blocked, color: "var(--chart-err)" },
    { label: "Pendientes", value: d.phase_status.pending, color: "var(--neutral-chart)" },
  ];
  const categoryData = Object.entries(d.by_category).map(([key, value]) =>
    ({ label: LABELS.category[key], value, color: CATEGORY_COLORS[key] }));
  const alertKinds = [
    { label: "Errores", value: d.alerts_by_kind.error, color: "var(--chart-err)" },
    { label: "Inconsistencias", value: d.alerts_by_kind.inconsistency, color: "var(--c4)" },
    { label: "Retrasos", value: d.alerts_by_kind.delay, color: "var(--chart-warn)" },
    { label: "Riesgo", value: d.alerts_by_kind.risk, color: "var(--c2)" },
  ];

  el.innerHTML = `
    ${pageHeader(`${greeting()}, ${esc(firstName)}`,
      `${esc(today)} · ${session.is("owner") ? "Resumen de sus procesos" : "Resumen de todos los procesos supervisados"}`)}

    <div class="kpi-grid">
      ${kpiCard("Procesos", k.total, `${k.completed} finalizados`, "", "folder")}
      ${kpiCard("Activos", k.active, "en ejecución", "", "play")}
      ${kpiCard("Bloqueados", k.blocked, k.blocked ? "detenidos por la IA" : "ninguno", k.blocked ? "err" : "", "lock")}
      ${kpiCard("Con fase vencida", k.overdue, "fuera del plazo planeado", k.overdue ? "warn" : "", "clock")}
      ${kpiCard("Alertas críticas", k.critical_alerts, `${k.open_alerts} alertas abiertas`, k.critical_alerts ? "err" : "", "alert")}
      ${kpiCard("Cumplimiento IA", k.avg_score == null ? "—" : Math.round(k.avg_score), "promedio de las fases validadas", "", "target")}
    </div>

    <div class="grid grid--3">
      ${card("Estado de las fases", stackedBar(phaseData), { sub: "Todas las fases de los procesos visibles" })}
      ${card("Procesos por tipo", donut(categoryData, { centerLabel: "procesos" }))}
      ${card("Alertas abiertas por tipo", donut(alertKinds, { centerLabel: "alertas" }), { actions: `<a class="link" href="#/alerts">Ver todas</a>` })}
    </div>

    <div class="grid grid--2-1">
      ${card("Riesgo de retraso estimado por la IA", d.at_risk.length ? `<ul class="risk-list">${d.at_risk.map((p) => `
          <li><a href="#/process/${p.id}">
            <div class="risk-list__main"><strong>${esc(p.name)}</strong><small>Fase ${p.current_phase_order}/${p.total_phases}: ${esc(p.current_phase)} · ${esc(p.owner)}</small></div>
            <div class="risk-list__bar">${progressBar(p.current_risk, TONE[riskLevel(p.current_risk)])}</div>
            <span class="risk-list__value tone-${TONE[riskLevel(p.current_risk)]}">${fmtPct(p.current_risk)}</span></a></li>`).join("")}</ul>`
        : emptyState("Sin procesos en riesgo", "Ningún proceso supera el 40% de probabilidad de retraso.", "", "trend"),
        { sub: "Modelo de aprendizaje automático · probabilidad de terminar la fase con retraso", flush: !!d.at_risk.length })}
      ${card("Alertas recientes", alertList(d.recent_alerts.slice(0, 5), { compact: true }), { actions: `<a class="link" href="#/alerts">Ver todas</a>`, flush: true })}
    </div>

    ${card("Procesos", processTable(processes.slice(0, 8)), {
      actions: `<a class="link" href="#/processes">Ver todos (${processes.length})</a>`, flush: true,
      sub: `Actualizado ${fmtDate(todayIso())}`,
    })}`;
  bindRowLinks(el);
}
