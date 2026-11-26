import {
  api, attempt, badge, busy, confirmDialog, daysBetween, downloadFile, emptyState, esc, fmtDate, fmtDateTime,
  icon, LABELS, openHtml, progressBar, ring, session, statusBadge, todayIso, toast, TONE,
} from "../core.js";
import { alertList, bindResolveButtons } from "./shared.js";

const SEVERITY_ICON = { error: "x", warning: "alert", info: "info" };

/* ------------------------------------------------------------ permissions */
const canEdit = (p) => session.is("admin") || (session.is("owner") && p.owner_id === session.user.id);
const canOperate = (p) => session.is("admin", "reviewer") || p.owner_id === session.user.id;

/* -------------------------------------------------------- form */
function fieldErrors(phase) {
  const map = {};
  (phase.last_validation?.findings || []).forEach((f) => {
    if (f.field && f.severity !== "info") (map[f.field] ||= []).push(f);
  });
  return map;
}

function requirementInput(req, phase, editable, errors) {
  const fields = phase.submission.fields || {};
  const docs = phase.submission.documents || {};
  const value = fields[req.key];
  const dis = editable ? "" : "disabled";
  const id = `f_${req.key}`;
  const errs = errors[req.key] || [];
  const blocking = errs.find((e) => e.severity === "error");
  const warning = errs.find((e) => e.severity === "warning");
  const message = blocking || warning;
  const msgHtml = message ? `<span class="field__error ${blocking ? "" : "is-warning"}">${icon(blocking ? "x" : "alert", 12)}${esc(message.message)}</span>` : "";
  const cls = `field ${blocking ? "has-error" : warning ? "has-warning" : ""}`;
  const hints = [];
  if (req.min_length) hints.push(`mín. ${req.min_length} caracteres`);
  if (req.min != null && req.max != null) hints.push(`entre ${req.min} y ${req.max}`);
  else if (req.min != null) hints.push(`mínimo ${req.min}`);
  const hint = hints.length ? `<em class="field__hint">${esc(hints.join(" · "))}</em>` : "";
  const star = req.required ? '<span class="req" aria-label="obligatorio">*</span>' : "";
  const label = `<span>${esc(req.label)}${star}${hint}</span>`;

  switch (req.type) {
    case "text": {
      const long = (req.min_length || 0) >= 50;
      const counter = req.min_length && long ? `<span class="counter" data-counter="${req.key}">${String(value || "").length}/${req.min_length}</span>` : "";
      return `<label class="${cls} ${long ? "field--wide" : ""}" for="${id}">${label}
        ${long ? `<textarea id="${id}" data-key="${req.key}" data-type="text" rows="4" ${dis}>${esc(value)}</textarea>`
               : `<input id="${id}" type="text" data-key="${req.key}" data-type="text" value="${esc(value)}" ${dis}>`}
        ${counter}${msgHtml}</label>`;
    }
    case "number":
      return `<label class="${cls}" for="${id}">${label}
        <input id="${id}" type="number" step="any" inputmode="decimal" data-key="${req.key}" data-type="number" value="${esc(value)}" ${dis}>${msgHtml}</label>`;
    case "date":
      return `<label class="${cls}" for="${id}">${label}
        <input id="${id}" type="date" data-key="${req.key}" data-type="date" value="${esc(value)}" ${dis}>${msgHtml}</label>`;
    case "select":
      return `<label class="${cls}" for="${id}">${label}
        <select id="${id}" data-key="${req.key}" data-type="select" ${dis}><option value="">Seleccione…</option>
        ${req.options.map((o) => `<option ${o === value ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>${msgHtml}</label>`;
    case "checklist":
      return `<div class="${cls} field--wide"><label class="check"><input type="checkbox" data-key="${req.key}" data-type="checklist" ${value ? "checked" : ""} ${dis}>
        <span class="check__box">${icon("check", 14)}</span><span>${esc(req.label)}${star}</span></label>${msgHtml}</div>`;
    case "document": {
      const doc = docs[req.key];
      const size = doc ? (doc.size < 1024 ? `${doc.size} B` : doc.size < 1048576 ? `${(doc.size / 1024).toFixed(1)} KB` : `${(doc.size / 1048576).toFixed(1)} MB`) : "";
      return `<div class="${cls} field--wide"><span class="field__label">${esc(req.label)}${star}<em class="field__hint">${esc((req.extensions || []).join(", "))}</em></span>
        <div class="dropzone ${doc ? "has-file" : ""} ${editable ? "" : "is-readonly"}" data-drop="${req.key}">
          <span class="dropzone__icon">${icon(doc ? "file" : "upload", 20)}</span>
          <div class="dropzone__text">${doc
            ? `<strong>${esc(doc.filename)}</strong><small>${size}${doc.pages ? ` · ${doc.pages} pág.` : ""}${doc.words != null ? ` · ${doc.words} palabras leídas` : ""} · ${fmtDateTime(doc.uploaded_at)}</small>`
            : `<strong>${editable ? "Arrastre el archivo o selecciónelo" : "Sin archivo adjunto"}</strong><small>${req.keywords?.length ? `La IA buscará: ${esc(req.keywords.join(", "))}` : "Documento soporte de la fase"}</small>`}</div>
          <div class="dropzone__actions">
            ${doc ? `<button type="button" class="btn btn--sm btn--ghost" data-download="${req.key}" data-name="${esc(doc.filename)}">${icon("download", 14)}<span class="hide-xs">Descargar</span></button>` : ""}
            ${editable ? `<label class="btn btn--sm">${icon("upload", 14)}${doc ? "Reemplazar" : "Adjuntar"}
              <input type="file" class="sr-only" data-doc="${req.key}" accept="${esc((req.extensions || []).join(","))}"></label>` : ""}
          </div>
        </div>${msgHtml}</div>`;
    }
    default:
      return "";
  }
}

function collectFields(form) {
  const fields = {};
  form.querySelectorAll("[data-key]").forEach((el) => {
    const t = el.dataset.type;
    if (t === "checklist") fields[el.dataset.key] = el.checked;
    else if (t === "number") fields[el.dataset.key] = el.value === "" ? null : Number(el.value);
    else fields[el.dataset.key] = el.value;
  });
  return fields;
}

/* -------------------------------------------------------- AI panel */
function documentAnalysis(docs) {
  if (!docs?.length) return "";
  return `<div class="ai-section"><h3>${icon("file", 15)}Análisis de documentos</h3>
    ${docs.map((d) => {
      const status = !d.valid_format ? ["err", "Formato inválido"] : !d.readable ? ["warn", "No legible"]
        : d.keywords_missing.length || d.fields_missing.length ? ["warn", "Con observaciones"] : ["ok", "Verificado"];
      return `<div class="doc-analysis">
        <div class="doc-analysis__head"><strong>${esc(d.label)}</strong>${badge(status[1], status[0], true)}</div>
        <div class="doc-analysis__meta">${esc(d.filename)}${d.pages ? ` · ${d.pages} pág.` : ""}${d.words != null ? ` · ${d.words} palabras` : ""}${d.relevance != null ? ` · relevancia ${Math.round(d.relevance * 100)}%` : ""}</div>
        ${d.keywords_found.length || d.keywords_missing.length ? `<div class="doc-analysis__row"><span>Términos</span><div class="tags">
          ${d.keywords_found.map((k) => `<span class="tag tag--ok">${icon("check", 11)}${esc(k)}</span>`).join("")}
          ${d.keywords_missing.map((k) => `<span class="tag tag--err">${icon("x", 11)}${esc(k)}</span>`).join("")}</div></div>` : ""}
        ${d.fields_matched.length || d.fields_missing.length ? `<div class="doc-analysis__row"><span>Datos del formulario</span><div class="tags">
          ${d.fields_matched.map((k) => `<span class="tag tag--ok">${icon("check", 11)}${esc(k)}</span>`).join("")}
          ${d.fields_missing.map((k) => `<span class="tag tag--err">${icon("x", 11)}${esc(k)}</span>`).join("")}</div></div>` : ""}
      </div>`;
    }).join("")}</div>`;
}

function aiPanel(v, history) {
  if (!v) {
    return `<section class="card ai-panel"><div class="card__head"><div><h2 class="card__title">${icon("sparkles", 16)} Supervisor de IA</h2></div></div>
      ${emptyState("Fase sin validar", "Diligencie los requisitos y pulse «Validar con IA» para obtener el diagnóstico: cumplimiento, análisis de documentos, riesgo de retraso y recomendaciones.", "", "sparkles")}</section>`;
  }
  const level = v.risk_level;
  const groups = ["error", "warning", "info"].map((sev) => [sev, v.findings.filter((f) => f.severity === sev)]).filter(([, list]) => list.length);
  return `<section class="card ai-panel">
    <div class="card__head"><div><h2 class="card__title">${icon("sparkles", 16)} Supervisor de IA</h2>
      <div class="card__sub">${v.trigger === "gate" ? "Validación al solicitar el avance" : "Revisión preliminar"} · ${fmtDateTime(v.created_at)}${v.created_by ? ` · ${esc(v.created_by)}` : ""}</div></div></div>
    <div class="card__body">
      <div class="ai-verdict ai-verdict--${v.passed ? "ok" : "err"}">${icon(v.passed ? "check" : "lock", 18)}
        <div><strong>${v.passed ? "La fase cumple y puede avanzar" : "La fase no puede avanzar todavía"}</strong><p>${esc(v.summary)}</p></div></div>
      <div class="ai-gauges">
        <div>${ring(v.score, { tone: v.score >= 70 ? "ok" : "err", label: "de 100" })}<small>Cumplimiento · mínimo 70 para avanzar</small></div>
        <div>${ring(v.risk_probability * 100, { tone: TONE[level], label: "retraso", suffix: "%" })}<small>Riesgo de retraso ${esc(LABELS.risk[level].toLowerCase())}</small></div>
      </div>
      <div class="ai-section"><h3>${icon("target", 15)}Hallazgos <span class="muted">(${v.findings.length})</span></h3>
        ${groups.length ? groups.map(([sev, list]) => list.map((f) => `
          <div class="finding finding--${sev}"><span class="finding__icon">${icon(SEVERITY_ICON[sev], 13)}</span>
            <div><span class="finding__cat">${esc(LABELS.findingCategory[f.category] || f.category)}</span>${esc(f.message)}</div></div>`).join("")).join("")
          : `<p class="muted small">Sin hallazgos: todos los requisitos se cumplen.</p>`}
      </div>
      ${v.ai_review ? `<div class="ai-section ai-generative"><h3>${icon("sparkles", 15)}Análisis con IA generativa</h3>
        <p>${esc(v.ai_review.analysis)}</p></div>` : ""}
      ${documentAnalysis(v.documents)}
      <div class="ai-section"><h3>${icon("sparkles", 15)}Recomendaciones</h3>
        ${v.recommendations.map((r) => `<div class="reco reco--${r.priority}"><span class="reco__priority">${esc(LABELS.priority[r.priority] || r.priority)}</span><span>${esc(r.text)}${r.source === "llm" ? ' <span class="tag tag--ai">IA generativa</span>' : ""}</span></div>`).join("")}</div>
      <div class="ai-section"><h3>${icon("trend", 15)}Factores de riesgo <span class="muted small">(modelo de aprendizaje automático)</span></h3>
        ${v.risk_factors.length ? v.risk_factors.map((f) => `<div class="factor"><span>${esc(f.label)}</span>${progressBar(Math.min(f.impact / 3, 1), "warn")}</div>`).join("")
          : `<p class="muted small">Ningún factor eleva significativamente el riesgo.</p>`}</div>
      ${history.length > 1 ? `<div class="ai-section"><h3>${icon("clock", 15)}Historial de validaciones</h3>
        <ol class="history">${history.slice(0, 6).map((h) => `<li>
          <span class="history__dot history__dot--${h.passed ? "ok" : "err"}"></span>
          <span class="history__score">${Math.round(h.score)}</span>
          <span>${h.trigger === "gate" ? "Avance" : "Revisión"} · ${h.passed ? "validada" : "no validada"}</span>
          <time>${fmtDateTime(h.created_at)}</time></li>`).join("")}</ol></div>` : ""}
    </div>
  </section>`;
}

/* ----------------------------------------------------- AI assistant */
const SUGGESTIONS = ["¿Por qué está bloqueado el proceso?", "¿Qué me falta para avanzar de fase?", "Resume el estado del proceso", "¿Qué riesgos tiene la fase actual?"];

function assistantCard(status) {
  return `<section class="card assistant">
    <div class="card__head"><div><h2 class="card__title">${icon("sparkles", 16)} Asistente con IA generativa</h2>
      <div class="card__sub">Pregunte sobre este proceso: el asistente conoce sus fases, evidencias, validaciones y alertas.</div></div>
      ${status.enabled ? badge("Activo", "ok", true) : badge("No configurado", "neutral", true)}</div>
    <div class="card__body">
      ${status.enabled ? `
        <div class="chat" id="chat" aria-live="polite"></div>
        <div class="chat__suggestions">${SUGGESTIONS.map((q) => `<button type="button" class="chip" data-suggest="${esc(q)}">${esc(q)}</button>`).join("")}</div>
        <form class="chat__form" id="chat-form">
          <input name="q" placeholder="Escriba su pregunta…" maxlength="2000" autocomplete="off" aria-label="Pregunta para el asistente">
          <button class="btn btn--primary" type="submit">${icon("chevronRight", 16)}<span class="hide-xs">Preguntar</span></button>
        </form>`
      : `<p class="muted small">Para activarlo, configure la variable <code>ANTHROPIC_API_KEY</code> en el archivo <code>.env</code> del proyecto y reinicie el servidor.</p>`}
    </div></section>`;
}

function bindAssistant(el, p) {
  const form = el.querySelector("#chat-form");
  if (!form) return;
  const chat = el.querySelector("#chat");
  const history = [];
  const bubble = (role, text) => {
    const div = document.createElement("div");
    div.className = `chat__msg chat__msg--${role}`;
    div.textContent = text;
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
    return div;
  };
  const ask = async (question) => {
    if (!question.trim()) return;
    bubble("user", question);
    const thinking = bubble("assistant", "Analizando el proceso…");
    thinking.classList.add("is-thinking");
    form.querySelector("button").disabled = true;
    try {
      const res = await api(`/api/processes/${p.id}/assistant`, { method: "POST", json: { question, history } });
      thinking.classList.remove("is-thinking");
      thinking.textContent = res.answer;
      history.push({ role: "user", content: question }, { role: "assistant", content: res.answer });
    } catch (err) {
      thinking.classList.remove("is-thinking");
      thinking.classList.add("is-error");
      thinking.textContent = err.message;
    } finally {
      form.querySelector("button").disabled = false;
    }
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); const q = form.q.value; form.q.value = ""; ask(q); });
  el.querySelectorAll("[data-suggest]").forEach((b) => b.addEventListener("click", () => ask(b.dataset.suggest)));
}

/* ---------------------------------------------------------------- view */
export async function viewProcess(el, { parts, params, refresh }) {
  const p = await api(`/api/processes/${parts[1]}`);
  const active = p.phases.find((ph) => ph.order === p.current_phase_order);
  const selectedOrder = Number(params.get("phase")) || active?.order || 1;
  const phase = p.phases.find((ph) => ph.order === selectedOrder) || active;
  const phaseOpen = p.status !== "completed" && ["in_progress", "blocked"].includes(phase.status);
  const editable = phaseOpen && canEdit(p);
  const operable = phaseOpen && canOperate(p);
  const errors = phaseOpen ? fieldErrors(phase) : {};
  const openAlerts = p.alerts.filter((a) => !a.resolved);
  const [history, aiStatus] = await Promise.all([
    phase.validations_count ? api(`/api/phases/${phase.id}/validations`) : Promise.resolve([]),
    api("/api/ai/status"),
  ]);

  let deadline = "";
  if (phase.due_date && phaseOpen) {
    const left = daysBetween(todayIso(), phase.due_date);
    deadline = left < 0 ? badge(`Vencida hace ${-left} d`, "err", true) : left <= 3 ? badge(`Vence en ${left} d`, "warn", true) : badge(`${left} días restantes`, "neutral");
  }
  const totalDays = p.phases.reduce((s, ph) => s + ph.planned_days, 0);

  el.innerHTML = `
    <div class="breadcrumbs"><a href="#/processes">Procesos</a>${icon("chevronRight", 12)}<span>${esc(p.name)}</span></div>
    <section class="process-hero card">
      <div class="process-hero__main">
        <div class="process-hero__badges">${statusBadge(p.status)}${badge(LABELS.category[p.category], "accent")}${p.is_overdue && p.status !== "completed" ? badge("Fase vencida", "err") : ""}</div>
        <h1>${esc(p.name)}</h1>
        ${p.description ? `<p class="muted">${esc(p.description)}</p>` : ""}
        <dl class="meta-list">
          <div><dt>Responsable</dt><dd>${esc(p.owner)}</dd></div>
          ${p.area ? `<div><dt>Área</dt><dd>${esc(p.area)}</dd></div>` : ""}
          <div><dt>Inicio</dt><dd>${fmtDate(p.start_date)}</dd></div>
          <div><dt>Duración planeada</dt><dd>${totalDays} días</dd></div>
          ${p.completed_at ? `<div><dt>Finalizado</dt><dd>${fmtDate(p.completed_at.slice(0, 10))}</dd></div>` : ""}
        </dl>
      </div>
      <div class="process-hero__side">
        ${ring(p.progress, { tone: p.status === "completed" ? "ok" : "accent", label: "avance", suffix: "%", size: 104 })}
        <div class="process-hero__actions">
          <div class="menu-btn">
            <button class="btn" id="btn-report" aria-haspopup="true" aria-expanded="false">${icon("report", 16)}Reporte${icon("chevronDown", 14)}</button>
            <div class="menu" id="report-menu" hidden>
              <button data-report="html">${icon("eye", 15)}Ver reporte imprimible</button>
              <button data-report="pdf">${icon("download", 15)}Descargar PDF</button>
              <button data-report="xlsx">${icon("download", 15)}Descargar Excel</button>
            </div>
          </div>
          ${session.is("admin") ? `<button class="icon-btn icon-btn--danger" id="btn-delete" aria-label="Eliminar proceso" title="Eliminar proceso">${icon("trash", 16)}</button>` : ""}
        </div>
      </div>
    </section>

    <ol class="stepper" aria-label="Fases del proceso">
      ${p.phases.map((ph) => `<li class="stepper__item is-${ph.status} ${ph.order === phase.order ? "is-selected" : ""}">
        <a href="#/process/${p.id}?phase=${ph.order}" ${ph.order === phase.order ? 'aria-current="step"' : ""}>
          <span class="stepper__marker">${ph.status === "approved" ? icon("check", 14) : ph.status === "blocked" ? icon("lock", 13) : ph.order}</span>
          <span class="stepper__text"><strong>${esc(ph.name)}</strong>
            <small>${esc(LABELS.phaseStatus[ph.status])}${ph.last_score != null ? ` · ${Math.round(ph.last_score)} pts` : ""}</small></span>
        </a></li>`).join("")}
    </ol>

    <div class="phase-layout">
      <form id="phase-form" class="card phase-card" novalidate>
        <div class="card__head">
          <div><div class="eyebrow">Fase ${phase.order} de ${p.phases.length}</div><h2 class="card__title card__title--lg">${esc(phase.name)}</h2>
            <div class="card__sub">${esc(phase.description)}</div></div>
          <div class="phase-card__status">${statusBadge(phase.status, LABELS.phaseStatus)}${deadline}</div>
        </div>
        <div class="phase-timing">
          <span>${icon("clock", 14)}Plazo: <strong>${phase.planned_days} días</strong></span>
          <span>Inicio: <strong>${fmtDate(phase.start_date)}</strong></span>
          <span>Límite: <strong>${fmtDate(phase.due_date)}</strong></span>
          ${phase.completed_at ? `<span>Cerrada: <strong>${fmtDate(phase.completed_at)}</strong></span>` : ""}
          <span>Rechazos de la IA: <strong>${phase.rejections}</strong></span>
        </div>
        <div class="card__body">
          ${phase.status === "pending" ? emptyState("Fase pendiente", "Se habilitará cuando la IA apruebe la fase anterior.", "", "lock") : `
          ${phaseOpen && !editable ? `<div class="notice">${icon("info", 16)}<span>${session.is("reviewer") ? "Como revisor puede validar la fase con la IA y aprobar su avance; las evidencias las registra el responsable." : "Solo el responsable del proceso puede registrar evidencias."}</span></div>` : ""}
          <div class="form-grid">${phase.requirements.map((r) => requirementInput(r, phase, editable, errors)).join("")}</div>`}
        </div>
        ${operable ? `<div class="action-bar">
          <span class="action-bar__hint" id="dirty-hint" hidden>${icon("edit", 14)}Cambios sin guardar</span>
          ${editable ? `<button type="button" class="btn" id="btn-save" data-loading="Guardando…">Guardar</button>` : ""}
          <button type="button" class="btn btn--soft" id="btn-validate" data-loading="Analizando…">${icon("sparkles", 16)}Validar con IA</button>
          <button type="button" class="btn btn--primary" id="btn-advance" data-loading="Verificando…">${p.phases.length === phase.order ? "Finalizar proceso" : "Avanzar de fase"}${icon("chevronRight", 16)}</button>
        </div>` : ""}
      </form>
      <div class="phase-layout__side">${aiPanel(phase.last_validation, history)}</div>
    </div>

    ${assistantCard(aiStatus)}

    <section class="card">
      <div class="card__head"><div><h2 class="card__title">Alertas del proceso</h2><div class="card__sub">${openAlerts.length} abierta(s)</div></div></div>
      <div class="card__flush">${alertList(openAlerts, { showProcess: false, resolvable: canOperate(p) })}</div>
    </section>`;

  /* ----- reports */
  const reportBtn = el.querySelector("#btn-report");
  const reportMenu = el.querySelector("#report-menu");
  reportBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    reportMenu.hidden = !reportMenu.hidden;
    reportBtn.setAttribute("aria-expanded", String(!reportMenu.hidden));
  });
  document.addEventListener("click", () => { reportMenu.hidden = true; }, { once: true });
  reportMenu.querySelectorAll("[data-report]").forEach((b) => b.addEventListener("click", () => attempt(async () => {
    const kind = b.dataset.report;
    reportMenu.hidden = true;
    if (kind === "html") await openHtml(`/api/processes/${p.id}/report.html`);
    else { await downloadFile(`/api/processes/${p.id}/report.${kind}`, `reporte.${kind}`); toast("Reporte descargado.", "ok"); }
  })));

  el.querySelector("#btn-delete")?.addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Eliminar proceso", message: `Se eliminará «${p.name}» con todas sus fases, validaciones y alertas. Esta acción no se puede deshacer.`, confirmText: "Eliminar" });
    if (ok && await attempt(() => api(`/api/processes/${p.id}`, { method: "DELETE" })) !== undefined) {
      toast("Proceso eliminado.", "ok");
      location.hash = "#/processes";
    }
  });

  bindResolveButtons(el, refresh);
  bindAssistant(el, p);
  el.querySelectorAll("[data-download]").forEach((b) => b.addEventListener("click", () =>
    attempt(() => downloadFile(`/api/phases/${phase.id}/documents/${b.dataset.download}`, b.dataset.name))));
  if (!operable) return;

  /* ----- phase actions */
  const form = el.querySelector("#phase-form");
  const dirtyHint = el.querySelector("#dirty-hint");
  form.addEventListener("input", (e) => {
    dirtyHint.hidden = false;
    const counter = e.target.dataset.key && form.querySelector(`[data-counter="${e.target.dataset.key}"]`);
    if (counter) counter.textContent = `${e.target.value.length}/${counter.textContent.split("/")[1]}`;
  });
  const save = () => editable ? api(`/api/phases/${phase.id}/submission`, { method: "PUT", json: { fields: collectFields(form) } }) : Promise.resolve();

  el.querySelector("#btn-save")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    if (await attempt(save) !== undefined) { dirtyHint.hidden = true; toast("Cambios guardados.", "ok"); }
  }));

  el.querySelector("#btn-validate").addEventListener("click", (e) => busy(e.currentTarget, async () => {
    const v = await attempt(async () => { await save(); return api(`/api/phases/${phase.id}/validate`, { method: "POST" }); });
    if (!v) return;
    toast(v.passed ? `La IA validó la fase (${Math.round(v.score)}/100).` : `La IA encontró ${v.findings.filter((f) => f.severity === "error").length} problema(s) bloqueante(s).`, v.passed ? "ok" : "err");
    await refresh();
  }));

  el.querySelector("#btn-advance").addEventListener("click", (e) => busy(e.currentTarget, async () => {
    const r = await attempt(async () => { await save(); return api(`/api/phases/${phase.id}/advance`, { method: "POST" }); });
    if (!r) return;
    if (r.advanced) {
      toast(r.process.status === "completed" ? "¡Proceso finalizado! Todas las fases fueron validadas." : "Fase aprobada por la IA. La siguiente fase está en curso.", "ok");
      if (params.get("phase")) location.hash = `#/process/${p.id}`; else await refresh();
    } else {
      toast("La IA bloqueó el avance: revise los hallazgos.", "err");
      await refresh();
    }
  }));

  /* ----- documents: file picker and drag & drop */
  const upload = async (key, file) => {
    if (!file) return;
    const zone = form.querySelector(`[data-drop="${key}"]`);
    zone.classList.add("is-uploading");
    const ok = await attempt(async () => {
      await save();
      const body = new FormData();
      body.append("key", key);
      body.append("file", file);
      return api(`/api/phases/${phase.id}/documents`, { method: "POST", body });
    });
    zone.classList.remove("is-uploading");
    if (ok) { toast(`Documento «${file.name}» adjuntado. La IA analizará su contenido al validar.`, "ok"); await refresh(); }
  };
  form.querySelectorAll("[data-doc]").forEach((input) => input.addEventListener("change", () => upload(input.dataset.doc, input.files[0])));
  if (editable) {
    form.querySelectorAll("[data-drop]").forEach((zone) => {
      zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("is-over"); });
      zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
      zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("is-over"); upload(zone.dataset.drop, e.dataTransfer.files[0]); });
    });
  }
}

