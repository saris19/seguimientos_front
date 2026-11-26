import { api, attempt, badge, emptyState, esc, fmtDateTime, icon, pageHeader, session, timeAgo } from "../core.js";
// Ask the app shell to refresh the counters (avoids importing main.js from a view).
const updateBadges = () => window.dispatchEvent(new Event("procesia:badges"));

const STATUS = {
  pending: ["Pendiente de envío", "neutral"], sent: ["Enviado por correo", "ok"], simulated: ["Solo en la plataforma", "info"],
  failed: ["Error de envío", "err"], skipped: ["Sin correo", "neutral"],
};

export async function viewNotifications(el, { params, refresh }) {
  const tab = session.is("admin") && params.get("tab") === "outbox" ? "outbox" : "inbox";
  const data = tab === "outbox" ? { items: await api("/api/notifications/outbox") } : await api("/api/notifications");

  el.innerHTML = `
    ${pageHeader("Notificaciones", tab === "outbox"
      ? "Bandeja de salida de correos generados por la plataforma (alertas críticas, bloqueos, cierres y reportes programados)."
      : "Avisos de alertas críticas, bloqueos y cierres de sus procesos.",
      tab === "inbox" && data.unread ? `<button class="btn" id="read-all">${icon("check", 16)}Marcar todas como leídas</button>` : "")}
    ${session.is("admin") ? `<div class="tabs" role="tablist">
      <a role="tab" class="tab ${tab === "inbox" ? "is-active" : ""}" href="#/notifications">Mis notificaciones</a>
      <a role="tab" class="tab ${tab === "outbox" ? "is-active" : ""}" href="#/notifications?tab=outbox">Bandeja de salida</a></div>` : ""}
    <section class="card"><div class="card__flush">
      ${data.items.length ? `<ul class="notif-page">${data.items.map((n) => `
        <li class="${n.read || tab === "outbox" ? "" : "is-unread"}">
          <span class="dot dot--${n.level}"></span>
          <div class="notif-page__body">
            <div class="notif-page__head"><strong>${esc(n.subject)}</strong>
              ${tab === "outbox" ? badge(STATUS[n.status][0], STATUS[n.status][1]) : ""}</div>
            <p>${esc(n.body).replace(/\n/g, "<br>")}</p>
            <div class="notif-page__meta"><time title="${esc(fmtDateTime(n.created_at))}">${timeAgo(n.created_at)}</time>
              ${tab === "outbox" ? `<span>Para: ${esc(n.recipient)} &lt;${esc(n.email || "sin correo")}&gt;</span>` : ""}
              ${n.error ? `<span class="tone-err">${esc(n.error)}</span>` : ""}
              ${n.link ? `<a href="${esc(n.link)}" data-read="${tab === "inbox" ? n.id : ""}">Abrir ${icon("chevronRight", 12)}</a>` : ""}</div>
          </div>
        </li>`).join("")}</ul>` : emptyState("Sin notificaciones", "Cuando la IA detecte algo importante en sus procesos, se lo avisaremos aquí y por correo.", "", "bell")}
    </div></section>`;

  el.querySelector("#read-all")?.addEventListener("click", async () => {
    await attempt(() => api("/api/notifications/read-all", { method: "POST" }));
    updateBadges();
    refresh();
  });
  el.querySelectorAll("[data-read]").forEach((a) => a.addEventListener("click", () => {
    if (a.dataset.read) api(`/api/notifications/${a.dataset.read}/read`, { method: "POST" }).then(updateBadges).catch(() => {});
  }));
}
