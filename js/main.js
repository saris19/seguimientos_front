/* ==========================================================================
   ProcesIA application shell: session, navigation, notifications and routing
   ========================================================================== */
import {
  api, attempt, avatar, busy, esc, icon, LABELS, openModal, session, skeleton, timeAgo, toast, emptyState,
} from "./core.js";
import { viewDashboard } from "./views/dashboard.js";
import { viewProcesses, viewNewProcess } from "./views/processes.js";
import { viewProcess } from "./views/process.js";
import { viewAlerts } from "./views/alerts.js";
import { viewReports } from "./views/reports.js";
import { viewAI } from "./views/ai.js";
import { viewTemplates, viewTemplateEditor } from "./views/templates.js";
import { viewAudit, viewUsers } from "./views/admin.js";
import { viewNotifications } from "./views/notifications.js";

const app = document.getElementById("app");

/* ------------------------------------------------------------------ theme */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("procesia.theme", theme); } catch (_) { /* storage unavailable */ }
}
function currentTheme() {
  return document.documentElement.dataset.theme
    || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}
try { const saved = localStorage.getItem("procesia.theme"); if (saved) applyTheme(saved); } catch (_) { /* */ }

/* ----------------------------------------------------------------- login */
const DEMO_ACCOUNTS = [
  { username: "admin", password: "Admin2026!", role: "admin", name: "Administrador" },
  { username: "revisor", password: "Clave2026!", role: "reviewer", name: "Patricia Rojas" },
  { username: "lgomez", password: "Clave2026!", role: "owner", name: "Laura Gómez" },
  { username: "amunoz", password: "Clave2026!", role: "owner", name: "Andrés Muñoz" },
];

async function viewLogin() {
  let demo = false;
  try { demo = (await api("/api/health")).demo; } catch (_) { /* server unavailable */ }
  document.title = "Ingresar · ProcesIA";
  app.innerHTML = `
    <div class="login">
      <aside class="login__brand">
        <div class="brand brand--light">${brandMark()}<span>ProcesIA</span></div>
        <div class="login__pitch">
          <h1>Cada fase, validada<br>antes de avanzar.</h1>
          <p>Seguimiento de procesos académicos, administrativos y empresariales con un supervisor de inteligencia artificial que verifica requisitos, lee los documentos, detecta retrasos e inconsistencias y recomienda acciones.</p>
          <ol class="login__flow" aria-label="Cómo funciona">
            <li><span>1</span><div><strong>Registre evidencias</strong><small>Campos y documentos de cada fase</small></div></li>
            <li><span>2</span><div><strong>La IA verifica</strong><small>Reglas, contenido y riesgo de retraso</small></div></li>
            <li><span>3</span><div><strong>Avance con respaldo</strong><small>Solo continúa lo que cumple</small></div></li>
          </ol>
        </div>
        <small class="login__foot">Plataforma de supervisión inteligente de procesos · v1.0</small>
      </aside>
      <main class="login__main" id="main">
        <form class="login__form" id="login-form" novalidate>
          <h2>Ingresar</h2>
          <p class="muted">Use sus credenciales para continuar.</p>
          <label class="field"><span>Usuario</span><input name="username" autocomplete="username" required autofocus></label>
          <label class="field"><span>Contraseña</span>
            <div class="input-group"><input name="password" type="password" autocomplete="current-password" required>
            <button type="button" class="icon-btn" id="toggle-pw" aria-label="Mostrar contraseña">${icon("eye", 16)}</button></div></label>
          <div class="form-error" id="login-error" hidden></div>
          <button class="btn btn--primary btn--block btn--lg" type="submit" data-loading="Ingresando…">Ingresar ${icon("chevronRight", 16)}</button>
          ${demo ? `<div class="demo-accounts">
            <div class="demo-accounts__title">Cuentas de demostración</div>
            ${DEMO_ACCOUNTS.map((a) => `<button type="button" class="demo-account" data-user="${a.username}" data-pass="${a.password}">
              ${avatar(a.name, "sm")}<span><strong>${esc(a.name)}</strong><small>${esc(LABELS.role[a.role])} · ${esc(a.username)}</small></span></button>`).join("")}
          </div>` : ""}
        </form>
      </main>
    </div>`;

  const form = document.getElementById("login-form");
  document.getElementById("toggle-pw").addEventListener("click", () => {
    const input = form.password;
    input.type = input.type === "password" ? "text" : "password";
  });
  form.querySelectorAll(".demo-account").forEach((b) => b.addEventListener("click", () => {
    form.username.value = b.dataset.user;
    form.password.value = b.dataset.pass;
    form.requestSubmit();
  }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const error = document.getElementById("login-error");
    error.hidden = true;
    const username = form.username.value.trim();
    const password = form.password.value;
    if (!username || !password) { error.textContent = "Escriba su usuario y contraseña."; error.hidden = false; return; }
    await busy(form.querySelector("[type=submit]"), async () => {
      try {
        const res = await api("/api/auth/login", { method: "POST", json: { username, password } });
        session.save(res.token, res.user);
        if (location.hash === "#/") router(); else location.hash = "#/";
      } catch (err) { error.textContent = err.message; error.hidden = false; }
    });
  });
}

/* ----------------------------------------------------------------- shell */
const brandMark = () => `<span class="brand__mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h4l3 10 3-10h6"/><circle cx="4" cy="7" r="1.6" fill="currentColor"/><circle cx="20" cy="7" r="1.6" fill="currentColor"/></svg></span>`;

function navItems() {
  const items = [
    { group: "Operación" },
    { route: "dashboard", href: "#/", label: "Panel", icon: "dashboard" },
    { route: "processes", href: "#/processes", label: "Procesos", icon: "folder" },
    { route: "alerts", href: "#/alerts", label: "Alertas", icon: "alert", badge: "nav-alerts" },
    { group: "Análisis" },
    { route: "reports", href: "#/reports", label: "Reportes", icon: "report" },
    { route: "ai", href: "#/ai", label: "Motor de IA", icon: "cpu" },
    { group: "Configuración" },
    { route: "templates", href: "#/templates", label: "Plantillas", icon: "layers" },
  ];
  if (session.is("admin", "reviewer")) items.push({ route: "audit", href: "#/audit", label: "Bitácora", icon: "shield" });
  if (session.is("admin")) items.push({ route: "users", href: "#/users", label: "Usuarios", icon: "users" });
  return items;
}

function renderShell() {
  const user = session.user;
  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="sidebar" aria-label="Navegación principal">
        <a class="brand" href="#/">${brandMark()}<span>ProcesIA</span></a>
        <nav class="sidenav">
          ${navItems().map((i) => i.group ? `<div class="sidenav__group">${i.group}</div>` :
            `<a href="${i.href}" data-route="${i.route}">${icon(i.icon)}<span>${i.label}</span>${i.badge ? `<span class="sidenav__badge" id="${i.badge}" hidden></span>` : ""}</a>`).join("")}
        </nav>
        <div class="sidebar__user">
          ${avatar(user.full_name)}
          <div class="sidebar__who"><strong>${esc(user.full_name)}</strong><small>${esc(LABELS.role[user.role])}</small></div>
          <button class="icon-btn" id="btn-account" aria-label="Mi cuenta" title="Mi cuenta">${icon("key", 16)}</button>
          <button class="icon-btn" id="btn-logout" aria-label="Cerrar sesión" title="Cerrar sesión">${icon("logout", 16)}</button>
        </div>
      </aside>
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
      <div class="workspace-area">
        <header class="topbar">
          <button class="icon-btn topbar__menu" id="btn-menu" aria-label="Abrir menú" aria-controls="sidebar" aria-expanded="false">${icon("menu")}</button>
          <form class="search" id="global-search" role="search">
            ${icon("search", 16)}<input type="search" name="q" placeholder="Buscar procesos, responsables o áreas…" aria-label="Buscar procesos">
          </form>
          <div class="topbar__actions">
            ${session.is("admin", "owner") ? `<a class="btn btn--primary btn--sm hide-xs" href="#/new">${icon("plus", 16)}Nuevo proceso</a>` : ""}
            <button class="icon-btn" id="btn-theme" aria-label="Cambiar tema">${icon(currentTheme() === "dark" ? "sun" : "moon")}</button>
            <div class="notif">
              <button class="icon-btn" id="btn-notif" aria-label="Notificaciones" aria-expanded="false" aria-haspopup="true">${icon("bell")}<span class="notif__count" id="notif-count" hidden></span></button>
              <div class="notif__panel" id="notif-panel" hidden></div>
            </div>
          </div>
        </header>
        <main id="main" class="main" tabindex="-1"></main>
      </div>
    </div>`;

  const sidebar = document.getElementById("sidebar");
  const toggleMenu = (open) => {
    sidebar.classList.toggle("is-open", open);
    document.getElementById("sidebar-backdrop").classList.toggle("is-open", open);
    document.getElementById("btn-menu").setAttribute("aria-expanded", String(open));
  };
  document.getElementById("btn-menu").addEventListener("click", () => toggleMenu(!sidebar.classList.contains("is-open")));
  document.getElementById("sidebar-backdrop").addEventListener("click", () => toggleMenu(false));
  sidebar.addEventListener("click", (e) => { if (e.target.closest("a")) toggleMenu(false); });

  document.getElementById("btn-logout").addEventListener("click", () => {
    session.clear();
    location.hash = "#/login";
  });
  document.getElementById("btn-account").addEventListener("click", accountDialog);
  document.getElementById("btn-theme").addEventListener("click", (e) => {
    applyTheme(currentTheme() === "dark" ? "light" : "dark");
    e.currentTarget.innerHTML = icon(currentTheme() === "dark" ? "sun" : "moon");
  });
  document.getElementById("global-search").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = e.currentTarget.q.value.trim();
    location.hash = q ? `#/processes?q=${encodeURIComponent(q)}` : "#/processes";
  });

  const notifBtn = document.getElementById("btn-notif");
  const panel = document.getElementById("notif-panel");
  notifBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    const open = panel.hidden;
    panel.hidden = !open;
    notifBtn.setAttribute("aria-expanded", String(open));
    if (open) await renderNotifPanel();
  });
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !e.target.closest(".notif")) { panel.hidden = true; notifBtn.setAttribute("aria-expanded", "false"); }
  });
}
