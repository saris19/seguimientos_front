import { api, esc, icon, LABELS, pageHeader } from "../core.js";
import { alertList, bindResolveButtons } from "./shared.js";

export async function viewAlerts(el, { params, refresh }) {
  const resolved = params.get("resolved") === "1";
  const level = params.get("level") || "";
  const kind = params.get("kind") || "";
  const all = await api(`/api/alerts?resolved=${resolved}`);
  const alerts = all.filter((a) => (!level || a.level === level) && (!kind || a.kind === kind));

  const link = (changes) => {
    const next = new URLSearchParams(Object.entries({ resolved: resolved ? "1" : "", level, kind, ...changes }).filter(([, v]) => v));
    return `#/alerts${next.toString() ? `?${next}` : ""}`;
  };
  const count = (key, value) => all.filter((a) => a[key] === value).length;
  const chip = (key, value, current, text) =>
    `<a class="chip ${current === value ? "is-active" : ""}" href="${link({ [key]: value })}">${text}${value ? `<span class="chip__count">${count(key, value)}</span>` : ""}</a>`;

  el.innerHTML = `
    ${pageHeader("Alertas", resolved ? "Historial de alertas resueltas por la IA o por los usuarios."
      : "Generadas por la IA al validar fases y por el monitor programado de plazos.")}
    <div class="tabs" role="tablist">
      <a role="tab" class="tab ${resolved ? "" : "is-active"}" aria-selected="${!resolved}" href="#/alerts">Abiertas</a>
      <a role="tab" class="tab ${resolved ? "is-active" : ""}" aria-selected="${resolved}" href="#/alerts?resolved=1">Resueltas</a>
    </div>
    <div class="toolbar">
      <div class="chips" role="group" aria-label="Filtrar por nivel">
        ${chip("level", "", level, "Todos los niveles")}${chip("level", "critical", level, LABELS.level.critical)}
        ${chip("level", "warning", level, LABELS.level.warning)}${chip("level", "info", level, LABELS.level.info)}
      </div>
      <div class="chips" role="group" aria-label="Filtrar por tipo">
        ${chip("kind", "", kind, "Todos los tipos")}${["error", "inconsistency", "delay", "risk"].map((k) => chip("kind", k, kind, LABELS.kind[k])).join("")}
      </div>
    </div>
    <section class="card"><div class="card__flush">${alertList(alerts, { resolvable: !resolved })}</div></section>
    ${alerts.length >= 300 ? `<p class="muted small">${icon("info", 14)} Se muestran las ${esc(alerts.length)} alertas más recientes.</p>` : ""}`;
  bindResolveButtons(el, refresh);
}
