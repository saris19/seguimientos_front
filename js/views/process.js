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
