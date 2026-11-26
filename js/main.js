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
