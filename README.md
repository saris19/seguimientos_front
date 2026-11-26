# ProcesIA — Interfaz web (frontend)

Interfaz del sistema de seguimiento de procesos con IA: panel, procesos y fases, supervisor de IA,
asistente, alertas, reportes, motor de IA, editor de plantillas, bitácora y usuarios.
La API está en el repositorio [seguimientos_back](https://github.com/saris19/seguimientos_back).

Es una aplicación estática (HTML, CSS y JavaScript con módulos ES): no necesita compilación ni Node.js.

## Ejecución local

**Opción A — junto a la API (recomendada):** clone este repositorio con el nombre `frontend` al lado de
`seguimientos_back`; la API lo detecta y sirve todo en http://127.0.0.1:8000.

```
carpeta/
├── seguimientos_back/     # python run.py
└── frontend/              # git clone https://github.com/saris19/seguimientos_front.git frontend
```

**Opción B — por separado:** sirva esta carpeta con cualquier servidor estático y apunte a la API en
`config.js`:

```js
window.PROCESIA_CONFIG = { apiBaseUrl: "http://127.0.0.1:8000" };
```

```bash
python -m http.server 5500     # luego abra http://127.0.0.1:5500
```

(La API debe permitir ese origen en `ALLOWED_ORIGINS`; por defecto permite todos.)

## Despliegue en Vercel

1. Edite `vercel.json` y ponga la URL de la API en Render (3 líneas).
2. Vercel → **Add New → Project** → importe este repositorio · Framework `Other` · sin comando de build.
3. Vercel reenvía `/api/*` y `/docs` a la API, por lo que `apiBaseUrl` queda vacío.

`nginx.conf` es una configuración equivalente para servir la interfaz con nginx detrás de un proxy.

## Estructura

```
index.html      # documento base
config.js       # dirección de la API
styles.css      # estilos (tema claro/oscuro, adaptable a celular)
js/core.js      # API, sesión, iconos y componentes
js/main.js      # navegación, inicio de sesión, notificaciones y rutas
js/views/       # una vista por sección (panel, procesos, proceso, alertas, reportes, IA, plantillas, administración)
vercel.json     # despliegue en Vercel
nginx.conf      # servidor nginx (opcional)
```
