import {
  api, attempt, badge, busy, esc, icon, LABELS, pageHeader, session, todayIso, toast,
} from "../core.js";
import { bindRowLinks, processTable } from "./shared.js";

export async function viewProcesses(el, { params }) {
  const status = params.get("status") || "";
  const category = params.get("category") || "";
  const q = params.get("q") || "";
  const query = new URLSearchParams(Object.entries({ status, category, q }).filter(([, v]) => v));
  const processes = await api(`/api/processes${query.toString() ? `?${query}` : ""}`);

  const link = (changes) => {
    const next = new URLSearchParams(Object.entries({ status, category, q, ...changes }).filter(([, v]) => v));
    return `#/processes${next.toString() ? `?${next}` : ""}`;
  };
  const chip = (value, current, text, key) =>
    `<a class="chip ${current === value ? "is-active" : ""}" href="${link({ [key]: value })}">${text}</a>`;

  el.innerHTML = `
    ${pageHeader("Procesos", q ? `Resultados para «${esc(q)}» · ${processes.length} encontrado(s)` : `${processes.length} proceso(s) ${session.is("owner") ? "a su cargo" : "en seguimiento"}`,
      session.is("admin", "owner") ? `<a class="btn btn--primary" href="#/new">${icon("plus", 16)}Nuevo proceso</a>` : "")}
    <div class="toolbar">
      <div class="chips" role="group" aria-label="Filtrar por estado">
        ${chip("", status, "Todos", "status")}${chip("active", status, "Activos", "status")}
        ${chip("blocked", status, "Bloqueados", "status")}${chip("completed", status, "Finalizados", "status")}
      </div>
      <div class="chips" role="group" aria-label="Filtrar por tipo">
        ${chip("", category, "Todos los tipos", "category")}${chip("academic", category, "Académicos", "category")}
        ${chip("administrative", category, "Administrativos", "category")}${chip("business", category, "Empresariales", "category")}
      </div>
      ${q ? `<a class="chip chip--clear" href="${link({ q: "" })}">${icon("x", 14)}Quitar búsqueda</a>` : ""}
    </div>
    <section class="card"><div class="card__flush">${processTable(processes, {
      emptyAction: session.is("admin", "owner") ? `<a class="btn btn--primary" href="#/new">${icon("plus", 16)}Nuevo proceso</a>` : "",
    })}</div></section>`;
  bindRowLinks(el);
}

export async function viewNewProcess(el) {
  const requests = [api("/api/templates")];
  if (session.is("admin")) requests.push(api("/api/users/owners"));
  const [templates, owners = []] = await Promise.all(requests);
  let selected = templates[0]?.key;

  el.innerHTML = `
    ${pageHeader("Nuevo proceso", "Elija una plantilla: define las fases, los requisitos y las reglas que la IA verificará.", "",
      `<a href="#/processes">Procesos</a> ${icon("chevronRight", 12)} Nuevo`)}
    <ol class="steps-indicator"><li class="is-active"><span>1</span>Plantilla</li><li><span>2</span>Datos del proceso</li></ol>
    <div class="template-picker" role="radiogroup" aria-label="Plantillas">
      ${templates.map((t) => `
        <button type="button" class="template-option" role="radio" data-tpl="${esc(t.key)}" aria-checked="${t.key === selected}">
          <div class="template-option__head">${badge(LABELS.category[t.category], "accent")}<span class="template-option__check">${icon("check", 14)}</span></div>
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.description || "Plantilla personalizada.")}</p>
          <ol class="mini-timeline">${t.phases.map((p) => `<li><span></span>${esc(p.name)}<small>${p.planned_days} d</small></li>`).join("")}</ol>
          <div class="template-option__foot">${t.phases.length} fases · ${t.phases.reduce((s, p) => s + p.requirements, 0)} requisitos · ${t.phases.reduce((s, p) => s + p.planned_days, 0)} días</div>
        </button>`).join("")}
    </div>
    <form id="new-form" class="card form-card" novalidate>
      <div class="card__head"><h2 class="card__title">Datos del proceso</h2></div>
      <div class="card__body form-grid">
        <label class="field field--wide"><span>Nombre del proceso</span>
          <input name="name" required minlength="3" maxlength="200" placeholder="Ej. Trabajo de grado — App de tutorías"></label>
        <label class="field"><span>Área o dependencia <em class="field__hint">opcional</em></span>
          <input name="area" maxlength="120" placeholder="Ej. Facultad de Ingeniería"></label>
        <label class="field"><span>Fecha de inicio</span><input name="start_date" type="date" value="${todayIso()}"></label>
        ${session.is("admin") ? `<label class="field"><span>Responsable</span><select name="owner_id">
          ${owners.map((o) => `<option value="${o.id}" ${o.id === session.user.id ? "selected" : ""}>${esc(o.full_name)} · ${esc(LABELS.role[o.role])}</option>`).join("")}</select></label>`
          : `<div class="field"><span>Responsable</span><div class="static-value">${esc(session.user.full_name)}</div></div>`}
        <label class="field field--wide"><span>Descripción <em class="field__hint">opcional</em></span>
          <textarea name="description" rows="3" placeholder="Objetivo o contexto del proceso"></textarea></label>
      </div>
      <div class="card__foot"><a class="btn" href="#/processes">Cancelar</a>
        <button class="btn btn--primary" type="submit" data-loading="Creando…">Crear proceso ${icon("chevronRight", 16)}</button></div>
    </form>`;

  el.querySelectorAll("[data-tpl]").forEach((btn) => btn.addEventListener("click", () => {
    selected = btn.dataset.tpl;
    el.querySelectorAll("[data-tpl]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tpl === selected)));
    el.querySelector(".steps-indicator li:nth-child(2)").classList.add("is-active");
  }));

  const form = el.querySelector("#new-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll(".field").forEach((f) => { f.classList.remove("has-error"); f.querySelector(".field__error")?.remove(); });
    if ((data.name || "").trim().length < 3) {
      const field = form.name.closest(".field");
      field.classList.add("has-error");
      field.insertAdjacentHTML("beforeend", `<span class="field__error">Escriba al menos 3 caracteres.</span>`);
      form.name.focus();
      return;
    }
    await busy(e.submitter, async () => {
      const payload = { template_key: selected, name: data.name.trim(), area: (data.area || "").trim(),
        description: data.description || "", start_date: data.start_date || null };
      if (data.owner_id) payload.owner_id = Number(data.owner_id);
      const p = await attempt(() => api("/api/processes", { method: "POST", json: payload }));
      if (p) { toast("Proceso creado. La fase 1 está en curso.", "ok"); location.hash = `#/process/${p.id}`; }
    });
  });
}
