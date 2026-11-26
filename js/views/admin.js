import {
  api, attempt, avatar, badge, busy, emptyState, esc, fmtDateTime, icon, LABELS, openModal, pageHeader, session, toast,
} from "../core.js";

/* ============================================================ audit log */
const ACTIONS = {
  login: "Inicio de sesión", login_failed: "Intento de ingreso fallido", password_change: "Cambio de contraseña",
  user_create: "Usuario creado", user_update: "Usuario modificado",
  process_create: "Proceso creado", process_delete: "Proceso eliminado",
  evidence_save: "Evidencias guardadas", document_upload: "Documento adjuntado",
  ai_validate: "Validación con IA", phase_advance: "Fase aprobada", phase_blocked: "Avance bloqueado por la IA",
  alert_resolve: "Alerta resuelta", template_create: "Plantilla creada", template_update: "Plantilla modificada",
  template_duplicate: "Plantilla duplicada", template_deleted: "Plantilla eliminada", template_archived: "Plantilla archivada",
  model_retrain: "Modelo reentrenado", report_export: "Reporte exportado", report_generate: "Reporte archivado",
  monitor_run: "Monitor ejecutado",
  assistant_question: "Pregunta al asistente IA",
};
const ACTION_TONE = { login_failed: "err", phase_blocked: "err", process_delete: "err", phase_advance: "ok", ai_validate: "accent" };
const PAGE = 25;

export async function viewAudit(el, { params }) {
  const username = params.get("user") || "";
  const action = params.get("action") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const qs = new URLSearchParams(Object.entries({ username, action, limit: PAGE, offset: (page - 1) * PAGE }).filter(([, v]) => v !== ""));
  const data = await api(`/api/audit?${qs}`);
  const pages = Math.max(1, Math.ceil(data.total / PAGE));
  const link = (changes) => {
    const next = new URLSearchParams(Object.entries({ user: username, action, page: "", ...changes }).filter(([, v]) => v));
    return `#/audit${next.toString() ? `?${next}` : ""}`;
  };

  el.innerHTML = `
    ${pageHeader("Bitácora de auditoría", "Registro inalterable de quién hizo qué y cuándo: ingresos, evidencias, decisiones de la IA, reportes y cambios de configuración.")}
    <div class="toolbar">
      <label class="field field--inline"><span>Usuario</span><select id="f-user"><option value="">Todos</option>
        ${data.users.map((u) => `<option ${u === username ? "selected" : ""}>${esc(u)}</option>`).join("")}</select></label>
      <label class="field field--inline"><span>Acción</span><select id="f-action"><option value="">Todas</option>
        ${data.actions.map((a) => `<option value="${esc(a)}" ${a === action ? "selected" : ""}>${esc(ACTIONS[a] || a)}</option>`).join("")}</select></label>
      <span class="muted small toolbar__end">${data.total.toLocaleString("es-CO")} registro(s)</span>
    </div>
    <section class="card"><div class="card__flush">
      ${data.items.length ? `<div class="table-wrap"><table class="table table--compact">
        <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th class="hide-sm">Detalle</th></tr></thead>
        <tbody>${data.items.map((r) => `<tr>
          <td class="nowrap">${fmtDateTime(r.created_at)}</td>
          <td><strong>${esc(r.username)}</strong><div class="cell-sub">${esc(LABELS.role[r.role] || (r.role === "system" ? "Sistema" : r.role || "—"))}</div></td>
          <td>${badge(ACTIONS[r.action] || r.action, ACTION_TONE[r.action] || "neutral")}</td>
          <td class="hide-sm cell-detail">${esc(r.detail || "—")}</td></tr>`).join("")}</tbody></table></div>`
        : emptyState("Sin registros", "No hay acciones que coincidan con el filtro.", "", "shield")}
    </div></section>
    ${pages > 1 ? `<nav class="pagination" aria-label="Paginación">
      <a class="btn btn--sm ${page <= 1 ? "is-disabled" : ""}" href="${link({ page: page - 1 })}" ${page <= 1 ? 'aria-disabled="true" tabindex="-1"' : ""}>Anterior</a>
      <span>Página ${page} de ${pages}</span>
      <a class="btn btn--sm ${page >= pages ? "is-disabled" : ""}" href="${link({ page: page + 1 })}" ${page >= pages ? 'aria-disabled="true" tabindex="-1"' : ""}>Siguiente</a></nav>` : ""}`;

  el.querySelector("#f-user").addEventListener("change", (e) => { location.hash = link({ user: e.target.value }); });
  el.querySelector("#f-action").addEventListener("change", (e) => { location.hash = link({ action: e.target.value }); });
}

/* ============================================================ users */
function userForm(user = null) {
  return `<form class="form-stack" id="user-form" novalidate>
    <label class="field"><span>Nombre completo</span><input name="full_name" value="${esc(user?.full_name || "")}" required minlength="3"></label>
    ${user ? "" : `<label class="field"><span>Usuario <em class="field__hint">letras, números, punto o guion</em></span><input name="username" required pattern="[a-zA-Z0-9._-]+" autocomplete="off"></label>`}
    <label class="field"><span>Correo electrónico <em class="field__hint">para notificaciones</em></span><input name="email" type="email" value="${esc(user?.email || "")}"></label>
    <label class="field"><span>Rol</span><select name="role">${Object.entries(LABELS.role).map(([v, l]) => `<option value="${v}" ${(user?.role || "owner") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <div class="role-help">
      <div><strong>Administrador</strong> gestiona usuarios, plantillas, el modelo de IA y todos los procesos.</div>
      <div><strong>Revisor</strong> ve todos los procesos, valida con la IA, aprueba avances y resuelve alertas.</div>
      <div><strong>Responsable</strong> crea sus procesos y registra las evidencias de cada fase.</div>
    </div>
    <label class="field"><span>${user ? "Nueva contraseña <em class=\"field__hint\">dejar vacío para no cambiarla</em>" : "Contraseña inicial <em class=\"field__hint\">mínimo 8 caracteres</em>"}</span>
      <input name="password" type="password" autocomplete="new-password" ${user ? "" : "required"} minlength="8"></label>
    ${user ? `<label class="check"><input type="checkbox" name="active" ${user.active ? "checked" : ""} ${user.id === session.user.id ? "disabled" : ""}><span class="check__box">${icon("check", 12)}</span><span>Usuario activo</span></label>` : ""}
  </form>`;
}

export async function viewUsers(el, { refresh }) {
  const users = await api("/api/users");
  el.innerHTML = `
    ${pageHeader("Usuarios y roles", `${users.length} usuario(s) · ${users.filter((u) => u.active).length} activo(s)`,
      `<button class="btn btn--primary" id="new-user">${icon("plus", 16)}Nuevo usuario</button>`)}
    <section class="card"><div class="card__flush"><div class="table-wrap"><table class="table">
      <thead><tr><th>Usuario</th><th>Rol</th><th class="hide-sm">Correo</th><th class="hide-md">Último ingreso</th><th>Estado</th><th></th></tr></thead>
      <tbody>${users.map((u) => `<tr>
        <td><div class="user-cell">${avatar(u.full_name, "sm")}<div><strong>${esc(u.full_name)}</strong><div class="cell-sub mono">${esc(u.username)}</div></div></div></td>
        <td>${badge(LABELS.role[u.role], u.role === "admin" ? "accent" : u.role === "reviewer" ? "info" : "neutral")}</td>
        <td class="hide-sm">${esc(u.email || "—")}</td>
        <td class="hide-md">${u.last_login ? fmtDateTime(u.last_login) : '<span class="muted">Nunca</span>'}</td>
        <td>${u.active ? badge("Activo", "ok", true) : badge("Inactivo", "neutral", true)}</td>
        <td class="num"><button class="btn btn--sm btn--ghost" data-edit="${u.id}">${icon("edit", 14)}Editar</button></td></tr>`).join("")}</tbody>
    </table></div></div></section>`;

  el.querySelector("#new-user").addEventListener("click", () => {
    const { el: modal, close } = openModal({
      title: "Nuevo usuario", body: userForm(),
      actions: `<button class="btn" data-close>Cancelar</button><button class="btn btn--primary" id="save-user">Crear usuario</button>`,
    });
    modal.querySelector("#save-user").addEventListener("click", (e) => busy(e.currentTarget, async () => {
      const data = Object.fromEntries(new FormData(modal.querySelector("#user-form")));
      if (await attempt(() => api("/api/users", { method: "POST", json: data }))) { toast("Usuario creado.", "ok"); close(); refresh(); }
    }));
  });

  el.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
    const user = users.find((u) => u.id === Number(b.dataset.edit));
    const { el: modal, close } = openModal({
      title: `Editar · ${esc(user.full_name)}`, body: userForm(user),
      actions: `<button class="btn" data-close>Cancelar</button><button class="btn btn--primary" id="save-user">Guardar cambios</button>`,
    });
    modal.querySelector("#save-user").addEventListener("click", (e) => busy(e.currentTarget, async () => {
      const form = modal.querySelector("#user-form");
      const data = Object.fromEntries(new FormData(form));
      const payload = { full_name: data.full_name, email: data.email, role: data.role };
      if (!form.active.disabled) payload.active = form.active.checked;
      if (data.password) payload.password = data.password;
      if (await attempt(() => api(`/api/users/${user.id}`, { method: "PATCH", json: payload }))) {
        toast("Usuario actualizado.", "ok");
        if (user.id === session.user.id) session.setUser({ ...session.user, full_name: payload.full_name, email: payload.email });
        close();
        refresh();
      }
    }));
  }));
}
