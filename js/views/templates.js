import {
  api, attempt, badge, busy, confirmDialog, emptyState, esc, fmtDateTime, icon, LABELS, pageHeader, session, toast,
} from "../core.js";

/* ============================================================ catalog */
export async function viewTemplates(el, { params, refresh }) {
  const showArchived = session.is("admin") && params.get("archived") === "1";
  const templates = await api(`/api/templates${showArchived ? "?include_inactive=true" : ""}`);
  const admin = session.is("admin");

  el.innerHTML = `
    ${pageHeader("Plantillas de proceso", "Definen las fases, los requisitos, los documentos y las reglas que el supervisor de IA verifica. Los cambios aplican a los procesos nuevos.",
      admin ? `<a class="btn" href="#/templates${showArchived ? "" : "?archived=1"}">${icon("archive", 16)}${showArchived ? "Ocultar archivadas" : "Ver archivadas"}</a>
        <a class="btn btn--primary" href="#/template/new">${icon("plus", 16)}Nueva plantilla</a>` : "")}
    <div class="template-grid">
      ${templates.map((t) => `
        <article class="template-card ${t.active ? "" : "is-archived"}">
          <div class="template-card__head">${badge(LABELS.category[t.category], "accent")}
            ${t.builtin ? badge("Predefinida", "neutral") : badge("Personalizada", "info")}${t.active ? "" : badge("Archivada", "warn")}</div>
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.description || "Sin descripción.")}</p>
          <ol class="mini-timeline">${t.phases.map((p) => `<li><span></span>${esc(p.name)}<small>${p.requirements} req · ${p.planned_days} d</small></li>`).join("")}</ol>
          <div class="template-card__meta">${t.processes} proceso(s) · actualizada ${fmtDateTime(t.updated_at)}</div>
          <div class="template-card__actions">
            <a class="btn btn--sm" href="#/template/${esc(t.key)}">${icon(admin ? "edit" : "eye", 14)}${admin ? "Editar" : "Ver"}</a>
            ${admin ? `<button class="btn btn--sm btn--ghost" data-duplicate="${esc(t.key)}">${icon("copy", 14)}Duplicar</button>
              ${t.active ? `<button class="btn btn--sm btn--ghost btn--danger-text" data-delete="${esc(t.key)}" data-used="${t.processes}">${icon("trash", 14)}${t.processes ? "Archivar" : "Eliminar"}</button>` : ""}` : ""}
          </div>
        </article>`).join("") || emptyState("Sin plantillas", "", "", "layers")}
    </div>`;

  el.querySelectorAll("[data-duplicate]").forEach((b) => b.addEventListener("click", () => busy(b, async () => {
    const copy = await attempt(() => api(`/api/templates/${b.dataset.duplicate}/duplicate`, { method: "POST" }));
    if (copy) { toast("Plantilla duplicada. Ajústela a su proceso.", "ok"); location.hash = `#/template/${copy.key}`; }
  }, "")));
  el.querySelectorAll("[data-delete]").forEach((b) => b.addEventListener("click", async () => {
    const used = Number(b.dataset.used);
    const ok = await confirmDialog({
      title: used ? "Archivar plantilla" : "Eliminar plantilla",
      message: used ? "La plantilla tiene procesos asociados: se archivará (no aparecerá para procesos nuevos) y los procesos existentes no cambian."
        : "La plantilla no tiene procesos asociados y se eliminará definitivamente.",
      confirmText: used ? "Archivar" : "Eliminar",
    });
    if (ok && await attempt(() => api(`/api/templates/${b.dataset.delete}`, { method: "DELETE" }))) {
      toast(used ? "Plantilla archivada." : "Plantilla eliminada.", "ok");
      refresh();
    }
  }));
}

/* ============================================================== editor */
const RULES = {
  date_order: { label: "Orden de fechas", help: "La fecha A debe ser anterior o igual a la fecha B (misma fase).", params: ["first", "second"] },
  max_ref: { label: "Valor máximo según referencia", help: "El número no puede superar el valor de referencia (puede ser de una fase anterior).", params: ["field", "ref"] },
  equals_ref: { label: "Igual a referencia", help: "El número debe coincidir con el valor de referencia (advertencia si difiere).", params: ["field", "ref"] },
  min_value: { label: "Valor mínimo", help: "El número debe ser mayor o igual al valor indicado.", params: ["field", "value"] },
  forbidden_value: { label: "Valor no permitido", help: "Si el campo toma este valor, la fase no puede avanzar.", params: ["field", "value"] },
  date_after_ref: { label: "Fecha posterior a referencia", help: "La fecha debe ser igual o posterior a la fecha de referencia.", params: ["field", "ref"] },
};
const PARAM_LABEL = { first: "Fecha A", second: "Fecha B", field: "Campo", ref: "Referencia", value: "Valor" };

const blankRequirement = () => ({ key: "", label: "", type: "text", required: true, min_length: 10 });
const blankPhase = (n) => ({ name: `Fase ${n}`, description: "", planned_days: 10, requirements: [blankRequirement()], rules: [] });

function keyFrom(label) {
  return label.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "").replace(/^(\d)/, "c_$1").slice(0, 40);
}

export async function viewTemplateEditor(el, { parts }) {
  const key = parts[1];
  const isNew = key === "new";
  const readOnly = !session.is("admin");
  if (isNew && readOnly) { el.innerHTML = emptyState("Acceso restringido", "Solo los administradores crean plantillas.", "", "lock"); return; }

  const state = isNew
    ? { name: "", category: "administrative", description: "", phases: [blankPhase(1)] }
    : await api(`/api/templates/${key}`);
  const info = isNew ? null : { builtin: state.builtin, processes: state.processes, active: state.active };
  const dis = readOnly ? "disabled" : "";

  const fieldOptions = (phase, types, selected) => phase.requirements
    .filter((r) => r.key && (!types || types.includes(r.type)))
    .map((r) => `<option value="${esc(r.key)}" ${r.key === selected ? "selected" : ""}>${esc(r.label || r.key)}</option>`).join("");
  const refOptions = (phaseIndex) => state.phases.slice(0, phaseIndex + 1).flatMap((ph, i) =>
    ph.requirements.filter((r) => r.key && r.type !== "document").map((r) => {
      const value = i === phaseIndex ? r.key : `${i + 1}.${r.key}`;
      return `<option value="${esc(value)}">${i === phaseIndex ? "Esta fase" : `Fase ${i + 1}`} · ${esc(r.label || r.key)}</option>`;
    })).join("");

  function requirementRow(req, pi, ri) {
    const extra = {
      text: `<label class="field field--xs"><span>Longitud mínima</span><input type="number" min="0" data-r="min_length" value="${esc(req.min_length ?? 0)}" ${dis}></label>`,
      number: `<label class="field field--xs"><span>Mínimo</span><input type="number" step="any" data-r="min" value="${esc(req.min ?? "")}" ${dis}></label>
               <label class="field field--xs"><span>Máximo</span><input type="number" step="any" data-r="max" value="${esc(req.max ?? "")}" ${dis}></label>`,
      select: `<label class="field field--grow"><span>Opciones <em class="field__hint">separadas por coma</em></span><input data-r="options" data-list value="${esc((req.options || []).join(", "))}" ${dis}></label>`,
      document: `<label class="field field--sm"><span>Extensiones</span><input data-r="extensions" data-list value="${esc((req.extensions || [".pdf"]).join(", "))}" placeholder=".pdf, .docx" ${dis}></label>
                 <label class="field field--grow"><span>Términos que la IA buscará <em class="field__hint">coma</em></span><input data-r="keywords" data-list value="${esc((req.keywords || []).join(", "))}" placeholder="acta, aprobación" ${dis}></label>
                 <label class="field field--grow"><span>Campos que deben aparecer en el documento</span><select data-r="match_fields" multiple size="2" ${dis}>${refOptions(pi).replace(/<option value="([^"]+)">/g, (m, v) => `<option value="${v}" ${(req.match_fields || []).includes(v.replace(/&amp;/g, "&")) ? "selected" : ""}>`)}</select></label>`,
    }[req.type] || "";
    return `<div class="req-row" data-pi="${pi}" data-ri="${ri}">
      <div class="req-row__main">
        <label class="field field--grow"><span>Nombre visible</span><input data-r="label" value="${esc(req.label)}" placeholder="Ej. Valor aprobado" ${dis}></label>
        <label class="field field--sm"><span>Clave</span><input data-r="key" value="${esc(req.key)}" placeholder="valor_aprobado" class="mono" ${dis}></label>
        <label class="field field--sm"><span>Tipo</span><select data-r="type" data-rerender ${dis}>${Object.entries(LABELS.reqType).map(([v, l]) => `<option value="${v}" ${req.type === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="check check--inline"><input type="checkbox" data-r="required" ${req.required ? "checked" : ""} ${dis}><span class="check__box">${icon("check", 12)}</span><span>Obligatorio</span></label>
        ${readOnly ? "" : `<div class="req-row__tools">
          <button type="button" class="icon-btn icon-btn--sm" data-act="req-up" aria-label="Subir requisito" ${ri === 0 ? "disabled" : ""}>${icon("arrowUp", 14)}</button>
          <button type="button" class="icon-btn icon-btn--sm" data-act="req-down" aria-label="Bajar requisito">${icon("arrowDown", 14)}</button>
          <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-act="req-del" aria-label="Eliminar requisito">${icon("trash", 14)}</button></div>`}
      </div>
      ${extra ? `<div class="req-row__extra">${extra}</div>` : ""}
    </div>`;
  }

  function ruleRow(rule, pi, ui) {
    const meta = RULES[rule.type];
    const phase = state.phases[pi];
    const control = (param) => {
      const value = rule[param] ?? "";
      if (param === "first" || param === "second") return `<select data-u="${param}" ${dis}><option value="">Seleccione…</option>${fieldOptions(phase, ["date"], value)}</select>`;
      if (param === "field") {
        const types = rule.type === "date_after_ref" ? ["date"] : rule.type === "forbidden_value" ? ["select", "text"] : ["number"];
        return `<select data-u="field" ${dis}><option value="">Seleccione…</option>${fieldOptions(phase, types, value)}</select>`;
      }
      if (param === "ref") return `<select data-u="ref" ${dis}><option value="">Seleccione…</option>${refOptions(pi).replace(`value="${esc(value)}"`, `value="${esc(value)}" selected`)}</select>`;
      return `<input data-u="value" value="${esc(value)}" ${rule.type === "min_value" ? 'type="number" step="any"' : ""} ${dis}>`;
    };
    return `<div class="rule-row" data-pi="${pi}" data-ui="${ui}">
      <label class="field field--sm"><span>Regla</span><select data-u="type" data-rerender ${dis}>${Object.entries(RULES).map(([v, r]) => `<option value="${v}" ${rule.type === v ? "selected" : ""}>${r.label}</option>`).join("")}</select></label>
      ${meta.params.map((p) => `<label class="field field--sm"><span>${PARAM_LABEL[p]}</span>${control(p)}</label>`).join("")}
      <label class="field field--grow"><span>Mensaje de la IA</span><input data-u="message" value="${esc(rule.message || "")}" placeholder="${esc(meta.help)}" ${dis}></label>
      ${readOnly ? "" : `<button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-act="rule-del" aria-label="Eliminar regla">${icon("trash", 14)}</button>`}
    </div>`;
  }

  function phaseCard(phase, pi) {
    return `<section class="phase-editor card" data-pi="${pi}">
      <div class="phase-editor__head">
        <span class="phase-editor__num">${pi + 1}</span>
        <label class="field field--grow"><span>Nombre de la fase</span><input data-p="name" value="${esc(phase.name)}" ${dis}></label>
        <label class="field field--xs"><span>Días planeados</span><input type="number" min="1" max="365" data-p="planned_days" value="${esc(phase.planned_days)}" ${dis}></label>
        ${readOnly ? "" : `<div class="req-row__tools">
          <button type="button" class="icon-btn icon-btn--sm" data-act="phase-up" aria-label="Subir fase" ${pi === 0 ? "disabled" : ""}>${icon("arrowUp", 14)}</button>
          <button type="button" class="icon-btn icon-btn--sm" data-act="phase-down" aria-label="Bajar fase" ${pi === state.phases.length - 1 ? "disabled" : ""}>${icon("arrowDown", 14)}</button>
          <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-act="phase-del" aria-label="Eliminar fase" ${state.phases.length === 1 ? "disabled" : ""}>${icon("trash", 14)}</button></div>`}
      </div>
      <label class="field"><span>Descripción</span><input data-p="description" value="${esc(phase.description || "")}" placeholder="Qué se hace en esta fase" ${dis}></label>
      <h4 class="phase-editor__sub">Requisitos que la IA verifica <span class="muted">(${phase.requirements.length})</span></h4>
      ${phase.requirements.map((r, ri) => requirementRow(r, pi, ri)).join("")}
      ${readOnly ? "" : `<button type="button" class="btn btn--sm btn--ghost" data-act="req-add">${icon("plus", 14)}Agregar requisito</button>`}
      <h4 class="phase-editor__sub">Reglas de consistencia <span class="muted">(${phase.rules.length})</span></h4>
      ${phase.rules.length ? phase.rules.map((u, ui) => ruleRow(u, pi, ui)).join("") : `<p class="muted small">Sin reglas. Úselas para cruzar datos: fechas en orden, montos contra el presupuesto de otra fase, valores mínimos…</p>`}
      ${readOnly ? "" : `<button type="button" class="btn btn--sm btn--ghost" data-act="rule-add">${icon("plus", 14)}Agregar regla</button>`}
    </section>`;
  }

  function render() {
    const totalDays = state.phases.reduce((s, p) => s + (Number(p.planned_days) || 0), 0);
    el.innerHTML = `
      <div class="breadcrumbs"><a href="#/templates">Plantillas</a>${icon("chevronRight", 12)}<span>${isNew ? "Nueva plantilla" : esc(state.name)}</span></div>
      ${pageHeader(isNew ? "Nueva plantilla" : esc(state.name), readOnly ? "Vista de solo lectura." : "Diseñe las fases del proceso y lo que la IA debe verificar en cada una.",
        readOnly ? "" : `<a class="btn" href="#/templates">Cancelar</a><button class="btn btn--primary" id="save-tpl" data-loading="Guardando…">${icon("check", 16)}Guardar plantilla</button>`)}
      ${info?.processes ? `<div class="notice">${icon("info", 16)}<span>${info.processes} proceso(s) usan esta plantilla. Conservan la versión con la que iniciaron; los cambios aplican a procesos nuevos.</span></div>` : ""}
      <div class="form-error" id="tpl-error" hidden></div>
      <div class="editor-layout">
        <div class="editor-main">
          <section class="card"><div class="card__body form-grid">
            <label class="field field--wide"><span>Nombre de la plantilla</span><input id="t-name" value="${esc(state.name)}" placeholder="Ej. Solicitud de beca" ${dis}></label>
            <label class="field"><span>Tipo de proceso</span><select id="t-category" ${dis}>${Object.entries(LABELS.category).map(([v, l]) => `<option value="${v}" ${state.category === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
            <label class="field field--wide"><span>Descripción</span><textarea id="t-desc" rows="2" ${dis}>${esc(state.description || "")}</textarea></label>
          </div></section>
          ${state.phases.map(phaseCard).join("")}
          ${readOnly ? "" : `<button type="button" class="btn btn--dashed btn--block" data-act="phase-add">${icon("plus", 16)}Agregar fase</button>`}
        </div>
        <aside class="editor-side card">
          <div class="card__head"><h2 class="card__title">Resumen</h2></div>
          <div class="card__body">
            <dl class="summary-list"><div><dt>Fases</dt><dd>${state.phases.length}</dd></div>
              <div><dt>Requisitos</dt><dd>${state.phases.reduce((s, p) => s + p.requirements.length, 0)}</dd></div>
              <div><dt>Documentos</dt><dd>${state.phases.reduce((s, p) => s + p.requirements.filter((r) => r.type === "document").length, 0)}</dd></div>
              <div><dt>Reglas</dt><dd>${state.phases.reduce((s, p) => s + p.rules.length, 0)}</dd></div>
              <div><dt>Duración</dt><dd>${totalDays} días</dd></div></dl>
            <ol class="mini-timeline">${state.phases.map((p) => `<li><span></span>${esc(p.name || "Sin nombre")}<small>${p.planned_days} d</small></li>`).join("")}</ol>
            <p class="muted small">Consejo: en los documentos indique los términos esperados y los campos que deben aparecer; así la IA comprueba que el archivo corresponde a lo registrado.</p>
          </div>
        </aside>
      </div>`;
    bind();
  }

  /* Re-render keeping the focus (the editor is redrawn when its structure changes). */
  function focusPath() {
    const a = document.activeElement;
    if (!a || !el.contains(a)) return null;
    const attr = ["r", "p", "u", "act"].find((k) => a.dataset[k] !== undefined);
    return { pi: a.closest("[data-pi]")?.dataset.pi, ri: a.closest("[data-ri]")?.dataset.ri,
      ui: a.closest("[data-ui]")?.dataset.ui, attr, value: attr ? a.dataset[attr] : null, id: a.id };
  }
  function restoreFocus(path) {
    if (!path) return;
    let target = path.id ? el.querySelector(`#${path.id}`) : null;
    if (!target && path.attr) {
      let scope = el;
      if (path.pi != null) scope = el.querySelector(`.phase-editor[data-pi="${path.pi}"]`) || el;
      if (path.ri != null) scope = scope.querySelector(`[data-ri="${path.ri}"]`) || scope;
      if (path.ui != null) scope = scope.querySelector(`[data-ui="${path.ui}"]`) || scope;
      target = scope.querySelector(`[data-${path.attr}="${path.value}"]`);
    }
    target?.focus();
  }
  const rerenderSoon = () => setTimeout(() => { const path = focusPath(); render(); restoreFocus(path); }, 0);

  function bind() {
    if (readOnly) return;
    el.querySelector("#t-name").addEventListener("input", (e) => { state.name = e.target.value; });
    el.querySelector("#t-category").addEventListener("change", (e) => { state.category = e.target.value; });
    el.querySelector("#t-desc").addEventListener("input", (e) => { state.description = e.target.value; });

    el.querySelectorAll(".phase-editor").forEach((card) => {
      const phase = state.phases[Number(card.dataset.pi)];
      card.querySelectorAll(":scope > .phase-editor__head [data-p], :scope > .field [data-p]").forEach((input) => {
        input.addEventListener("input", () => { phase[input.dataset.p] = input.type === "number" ? Number(input.value) : input.value; });
        input.addEventListener("change", rerenderSoon);
      });
    });

    el.querySelectorAll(".req-row").forEach((row) => {
      const req = state.phases[Number(row.dataset.pi)].requirements[Number(row.dataset.ri)];
      row.querySelectorAll("[data-r]").forEach((input) => {
        const prop = input.dataset.r;
        const update = () => {
          if (input.type === "checkbox") req[prop] = input.checked;
          else if (input.multiple) req[prop] = [...input.selectedOptions].map((o) => o.value);
          else if (input.dataset.list !== undefined) req[prop] = input.value.split(",").map((s) => s.trim()).filter(Boolean);
          else if (input.type === "number") req[prop] = input.value === "" ? null : Number(input.value);
          else req[prop] = input.value;
          if (prop === "label" && (!req.key || req._autoKey)) {
            req.key = keyFrom(input.value);
            req._autoKey = true;
            row.querySelector('[data-r="key"]').value = req.key;
          }
          if (prop === "key") req._autoKey = false;
        };
        input.addEventListener(input.tagName === "SELECT" || input.type === "checkbox" ? "change" : "input", update);
        if (input.dataset.rerender !== undefined) input.addEventListener("change", rerenderSoon);
        if (prop === "label" || prop === "key") input.addEventListener("change", rerenderSoon);   // refresh the rule selectors
      });
    });

    el.querySelectorAll(".rule-row").forEach((row) => {
      const rule = state.phases[Number(row.dataset.pi)].rules[Number(row.dataset.ui)];
      row.querySelectorAll("[data-u]").forEach((input) => {
        input.addEventListener(input.tagName === "SELECT" ? "change" : "input", () => {
          rule[input.dataset.u] = input.value;
          if (input.dataset.u === "type") { for (const p of ["first", "second", "field", "ref", "value"]) delete rule[p]; rerenderSoon(); }
        });
      });
    });

    el.querySelectorAll("[data-act]").forEach((btn) => btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      const phaseEl = btn.closest("[data-pi]");
      const pi = phaseEl ? Number(phaseEl.dataset.pi) : -1;
      const phase = state.phases[pi];
      const ri = Number(btn.closest("[data-ri]")?.dataset.ri);
      const ui = Number(btn.closest("[data-ui]")?.dataset.ui);
      const move = (list, i, d) => { const j = i + d; if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]; };
      if (act === "phase-add") state.phases.push(blankPhase(state.phases.length + 1));
      if (act === "phase-del") state.phases.splice(pi, 1);
      if (act === "phase-up") move(state.phases, pi, -1);
      if (act === "phase-down") move(state.phases, pi, 1);
      if (act === "req-add") phase.requirements.push(blankRequirement());
      if (act === "req-del") phase.requirements.splice(ri, 1);
      if (act === "req-up") move(phase.requirements, ri, -1);
      if (act === "req-down") move(phase.requirements, ri, 1);
      if (act === "rule-add") phase.rules.push({ type: "max_ref", message: "" });
      if (act === "rule-del") phase.rules.splice(ui, 1);
      render();
    }));

    el.querySelector("#save-tpl").addEventListener("click", (e) => busy(e.currentTarget, async () => {
      const error = el.querySelector("#tpl-error");
      error.hidden = true;
      const payload = {
        name: state.name, category: state.category, description: state.description,
        phases: state.phases.map((p) => ({ ...p, requirements: p.requirements.map(({ _autoKey, ...r }) => r) })),
      };
      try {
        const saved = isNew ? await api("/api/templates", { method: "POST", json: payload })
          : await api(`/api/templates/${key}`, { method: "PUT", json: payload });
        toast("Plantilla guardada. Ya puede crear procesos con ella.", "ok");
        location.hash = isNew ? `#/template/${saved.key}` : "#/templates";
      } catch (err) {
        error.innerHTML = `${icon("alert", 16)}<span>${esc(err.message)}</span>`;
        error.hidden = false;
        error.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }));
  }

  render();
}
