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
