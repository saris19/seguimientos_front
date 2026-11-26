import {
  api, attempt, badge, busy, card, downloadFile, esc, fmtDateTime, fmtPct, icon, kpiCard, pageHeader, progressBar,
  session, toast,
} from "../core.js";

const FEATURE_ES = {
  completion_ratio: "Cumplimiento de requisitos", time_ratio: "Tiempo consumido / planeado",
  rejections: "Rechazos previos de la IA", prev_delay_days: "Retraso acumulado de fases anteriores",
  phase_position: "Posición de la fase en el proceso", error_count: "Errores bloqueantes",
};

export async function viewAI(el, { refresh }) {
  const m = await api("/api/ai/model");
  const coefs = Object.entries(m.coefficients).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const maxCoef = Math.max(...coefs.map(([, c]) => Math.abs(c)), 0.01);

  el.innerHTML = `
    ${pageHeader("Motor de IA", "Supervisión híbrida: reglas expertas verifican lo que debe cumplirse, el análisis de documentos comprueba las evidencias y un modelo de aprendizaje automático estima lo que podría salir mal.", `
      ${session.is("admin", "reviewer") ? `<button class="btn" id="dl-history">${icon("download", 16)}Dataset CSV</button>` : ""}
      ${session.is("admin") ? `<button class="btn btn--primary" id="retrain" data-loading="Entrenando…">${icon("refresh", 16)}Reentrenar modelo</button>` : ""}`)}

    <div class="engine">
      <div class="engine__step"><span class="engine__icon">${icon("folder", 18)}</span><strong>Evidencias</strong><small>Campos y documentos de la fase</small></div>
      <span class="engine__arrow">${icon("chevronRight", 16)}</span>
      <div class="engine__stack">
        <div class="engine__step engine__step--ai"><span class="engine__icon">${icon("shield", 18)}</span><strong>Motor de reglas</strong><small>Requisitos, tipos, consistencia entre fases, plazos y calidad del texto</small></div>
        <div class="engine__step engine__step--ai"><span class="engine__icon">${icon("file", 18)}</span><strong>Análisis de documentos (PLN)</strong><small>Extracción de texto PDF/DOCX/XLSX, formato real, términos esperados, datos del formulario y relevancia</small></div>
        <div class="engine__step engine__step--ai"><span class="engine__icon">${icon("trend", 18)}</span><strong>Modelo de riesgo (ML)</strong><small>Regresión logística explicable: probabilidad de retraso y factores</small></div>
        <div class="engine__step engine__step--ai"><span class="engine__icon">${icon("sparkles", 18)}</span><strong>IA generativa (${m.llm.enabled ? esc(m.llm.model) : "Claude"}) ${m.llm.enabled ? badge("Activa", "ok", true) : badge("No configurada", "neutral", true)}</strong><small>Lee las evidencias como un experto: detecta contradicciones entre formulario y documentos, redacta el análisis y responde preguntas del asistente${m.llm.last_error ? ` · Último error: ${esc(m.llm.last_error)}` : ""}</small></div>
      </div>
      <span class="engine__arrow">${icon("chevronRight", 16)}</span>
      <div class="engine__step engine__step--out"><span class="engine__icon">${icon("target", 18)}</span><strong>Decisión</strong><small>Puntaje 0–100, alertas, recomendaciones. Avanza solo sin errores y con puntaje ≥ 70</small></div>
    </div>

    <div class="kpi-grid">
      ${kpiCard("Exactitud", fmtPct(m.accuracy), "conjunto de prueba", "", "target")}
      ${kpiCard("ROC AUC", m.roc_auc.toFixed(3), "capacidad de discriminación", "", "trend")}
      ${kpiCard("Registros reales", m.real_samples, `fases cerradas de la plataforma · peso ×${m.real_weight}`, "", "folder")}
      ${kpiCard("Entrenamiento", m.training_samples.toLocaleString("es-CO"), "ejecuciones de fase", "", "cpu")}
      ${kpiCard("Tasa de retraso", fmtPct(m.delay_rate), "en el histórico", "", "clock")}
      ${kpiCard("Exactitud con datos reales", m.real_accuracy == null ? "—" : fmtPct(m.real_accuracy), m.real_accuracy == null ? "se mide con ≥ 12 registros reales" : `${m.real_test_samples} casos de prueba`, "", "check")}
    </div>

    <div class="grid grid--2">
      ${card("Peso de cada variable", `${coefs.map(([f, c]) => `
        <div class="coef"><span>${esc(FEATURE_ES[f] || f)}</span>
          <div class="coef__bar ${c > 0 ? "is-up" : "is-down"}"><span style="width:${(Math.abs(c) / maxCoef) * 100}%"></span></div>
          <span class="coef__value">${c > 0 ? "+" : ""}${c.toFixed(2)}</span></div>`).join("")}
        <p class="muted small">Coeficientes estandarizados. Positivo (ámbar) aumenta la probabilidad de retraso; negativo (verde) la reduce.</p>`,
        { sub: esc(m.algorithm) })}
      ${card("Entrenamientos del modelo", `
        <p class="muted small">Fuente de datos: ${esc(m.data_source)}. Último entrenamiento: ${fmtDateTime(m.trained_at)}.
        ${m.pending_real !== m.real_samples ? `<strong>Hay ${m.pending_real} registros reales disponibles; reentrene para incorporarlos.</strong>` : ""}</p>
        <div class="table-wrap"><table class="table table--compact">
          <thead><tr><th>Fecha</th><th>Origen</th><th class="num">Reales</th><th class="num">Exactitud</th><th class="num">AUC</th></tr></thead>
          <tbody>${m.runs.map((r) => `<tr><td>${fmtDateTime(r.created_at)}</td>
            <td>${r.trigger === "manual" ? `Manual · ${esc(r.created_by)}` : r.trigger === "startup" ? "Inicio del sistema" : "Programado"}</td>
            <td class="num">${r.real_samples}</td><td class="num">${fmtPct(r.accuracy)}</td><td class="num">${r.roc_auc?.toFixed(3) ?? "—"}</td></tr>`).join("")}</tbody></table></div>`)}
    </div>

    ${card("Cómo decide la IA", `<div class="explain">
      <div><h3>${badge("Error", "err")} bloquea</h3><p>Requisito obligatorio faltante, valor fuera de rango, documento ausente o con formato falso, inconsistencia con fases anteriores (p. ej. valor cotizado mayor al presupuesto).</p></div>
      <div><h3>${badge("Advertencia", "warn")} resta 5 puntos</h3><p>Fase vencida, texto provisional, documento que no menciona los términos esperados o cuyos datos no coinciden con el formulario.</p></div>
      <div><h3>${badge("Riesgo", "info")} anticipa</h3><p>El modelo combina cumplimiento, tiempo consumido, rechazos y retrasos previos para estimar la probabilidad de terminar tarde, y explica qué factores la elevan.</p></div>
    </div>`)}`;

  el.querySelector("#retrain")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    const res = await attempt(() => api("/api/ai/retrain", { method: "POST" }));
    if (res) { toast(`Modelo reentrenado con ${res.real_samples} registros reales (AUC ${res.roc_auc}).`, "ok"); refresh(); }
  }));
  el.querySelector("#dl-history")?.addEventListener("click", () => attempt(() => downloadFile("/api/ai/history.csv", "historico_entrenamiento.csv")));
}


