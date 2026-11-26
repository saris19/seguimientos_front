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
