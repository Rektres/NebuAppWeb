# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

NebuApp / "Rutinas del Bebé": a mobile web app (PWA, Chilean Spanish, CLT timezone) for two parents to share and log one baby's routines: leche, comidas, vitaminas, pañales (Bristol scale), sueño, bitácora, juegos, alertas, stats with MINSAL/OMS growth curves, and info/niño sano controls. **No build step, no framework, no bundler, no package.json on the frontend.** Plain HTML + CSS + vanilla JS served statically. The backend is 100% self-hosted on the private VPS (`nebuapp-postgres` PostgreSQL 16 on `127.0.0.1:5434` + `nebuapp-api` Node.js/Express on `127.0.0.1:3060`, exposed via Tailscale Funnel HTTPS at `https://rektressserver.tailda85b3.ts.net/nebu-api`), plus a WhatsApp gateway (Evolution API) on the same VPS. **Zero Supabase dependency.**

Code, comments, README and commit messages are in **Spanish**. Match that. Commit style: `feat|fix|chore(scope): descripción (vX.Y.Z)`.

## Commands

There is nothing to build, lint or test. Verify changes by opening the app in a browser.

- **Local dev**: `cp config.example.js config.js`, fill in `SUPABASE_URL` / `SUPABASE_ANON_KEY`, then serve the folder with any static server (all paths are relative). `app.js` falls back to a hardcoded production URL and anon key if `config.js` is missing or still has the placeholder. That is public by design: RLS protects the data.
- **Deploy**: pushing to `main` on `git@github.com:Rektres/NebuAppWeb.git` (`origin`) deploys automatically via `.github/workflows/deploy.yml`. The workflow writes `config.js` from repo Secrets and publishes to GitHub Pages (`https://rektres.github.io/NebuAppWeb/`). Branch `Master` on `origin` holds only the clean showcase `README.md`.
- **Cache busting (required on every release)**: `index.html` loads `styles.css`, `config.js`, `vps-client.js`, `whatsapp.js` and `app.js` with `?v=X.Y.Z`. Bump all five to the new version. It should match the version in the commit message.
- **Welcome PDF**: `python generar_bienvenida_pdf.py "Nombre1 y Nombre2" salida.pdf` (needs reportlab and Windows Segoe UI fonts). PDFs are gitignored.

## Database

- `supabase.sql` is the base schema for a fresh DB. Whitelist a sign-up email with `insert into whitelist (email) values ('correo@ejemplo.com');`.
- `migracion.sql` and `actualizacion-N.sql` (2–15) are historical, cumulative migrations, each run by hand in the Supabase SQL Editor. Older ones are **not idempotent**. `actualizacion-10.sql` drops obsolete modules (pastillas, controles, super/compras).
- `supabase.sql` is **not** fully up to date. A fresh DB also needs `actualizacion-11.sql` (`bebes.whatsapp_config`) and `actualizacion-12.sql` (the `obtener_informe_diario_bebe` RPC). For a schema change, add a new `actualizacion-N+1.sql` (additive, `if not exists`) and also update `supabase.sql`.
- RLS routes all access through the `security definer` function `mis_bebes()`, which avoids policy recursion. RPCs the frontend calls: `crear_bebe`, `unirse_bebe`, `email_autorizado`, `registrar_solicitud_acceso`. Sign-up is gated by `email_autorizado` (friendly error) plus the `validar_whitelist()` trigger on `auth.users` (hard block). `miembros` PK is `user_id`: one baby per user, at most two members per baby (madre/padre), linked through a 6-character `bebes.codigo`.

## Files

- `index.html`: all markup for every screen, tab and modal exists statically; JS only toggles `.hidden` / `.active`. Loads CDN deps (supabase-js, chart.js, hammerjs, chartjs-plugin-zoom, shepherd.js), then `config.js`, `whatsapp.js`, `app.js`.
- `app.js` (~7500 lines): the whole UI, all top-level globals, organized by `// ---------- Sección ----------` banners. Find code with `grep -n "^// ----------" app.js`.
- `whatsapp.js`: WhatsApp gateway client (Evolution API v2) loaded before `app.js`. Builds notification and daily-report messages, evaluates routine alerts (`evaluarAlertasRutina`) and dispatches them (`verificarYDespacharAlertasWhatsApp`). Only group JIDs (`@g.us`) are allowed as targets.
- `scripts/informe_diario.py`: runs from cron on the VPS at 23:00 CLT. Calls the `obtener_informe_diario_bebe` RPC and sends the daily summary to the WhatsApp group. It duplicates the sleep-splitting logic from JS, so keep the two in sync.
- `styles.css`: theming through CSS custom properties keyed off `data-theme` (dark/light) and `data-palette` (5 palettes) on `<html>`.

## Data flow

- Single Supabase client `db` (also `window.db`). Global mutable state: `cache` (one array per table), `bebe`, `miRol`, `usuario`, `currentTab`, `statsDirty`.
- `loadData(tabla)` / `loadAll()`: SELECT filtered by `bebe_id`, ordered by `ORDEN[tabla]` (default `fecha_hora`), limit 500. `insertar(tabla, valores)` injects `bebe_id`, re-fetches that table, sets `statsDirty`, sends the WhatsApp notification (if unlocked) and refreshes alerts. `eliminar` works the same way. After any write, the affected table is re-fetched as a whole.
- Auth: `db.auth.onAuthStateChange` → `entrar(session)` → look up the `miembros` row. If there is none, show `#linkScreen`; otherwise load `bebes` → `iniciarApp()`.
- Auto-refresh: `recargarDatos` runs every 5 min (Worker-based timer so it survives background tabs; it skips while a modal is open), plus a separate alert-check interval.

## Non-obvious patterns

- **`bitacora` doubles as a key-value store.** Rows whose `titulo` starts with `__` are system records holding JSON in `notas`, used instead of schema migrations: `__vitaminas_meta__`, `__bristol_map__` (Bristol type per pañal id), `__comida_plato__` (one row per dish), `__comida_custom__`, `__controles_nino_sano__`, `__system_alert_state__` (alert cooldowns shared between both parents). The Bitácora view filters these out (`!titulo.startsWith('__')`). The `comidas` table from `actualizacion-13.sql` exists but the app does not use it.
- **Modules and permissions**: tabs are listed in `ORDEN_DEFAULT`. Which ones are available comes from `bebes.modulos_desbloqueados` and `bebes.modulos_visibles` (with a fallback in `whatsapp_config`). The admin baby is the one with `codigo` `5D5005` or `es_admin` (`esAdminBebe()`). WhatsApp and alerts require `wsp_desbloqueado` (`tieneWspYAlertasDesbloqueado()`). Users can reorder tabs; tabs that don't fit go into a "Más" menu.
- **Tabs**: all sections live in the DOM. `renderTab(tab)` re-renders only the active one. Stats charts rebuild only when `statsDirty` is set, and are destroyed and recreated on each render.
- **History tables**: one generic builder renders them all, grouped by day and collapsible by week (current month) or by month (past months). ✏️/🗑 buttons carry `data-tabla`/`data-id`. A single document-level click delegator dispatches to `abrirEdicion` / `eliminar` (`cargarJuego` for juegos). The edit modal builds different fields per table.
- **Sleep across midnight**: sessions are split at each midnight so each day counts only its own hours. A nap in progress is a `sueno` row with `fin` null.
- **Dates**: inputs default to now but accept any date, so records can land on past days and re-group automatically.
- **Photo**: resized client-side to 256 px and stored as a base64 JPEG in `bebes.foto_base64` (there is no storage bucket).
- **Tutorials**: Shepherd.js tours exist per module, plus a mandatory first-run tutorial for the base modules (its completion is persisted in `whatsapp_config`). When a module's UI changes, update its tour steps as well.
- `AGENTS.md` (Codex) mirrors this file; `GEMINI.md` holds the workspace protocol below. Keep them in sync when either changes.

## Protocolo de Trabajo y Directorio de Proyectos (traído de GEMINI.md)

### 1. Regla del Disparador "Lista"
Cada vez que el usuario escriba la palabra **`Lista`** (o solicite saber en qué proyectos trabajar):
1. **Desplegar de inmediato el Checklist / Selector de Proyectos** listado a continuación.
2. **Consultar al usuario** en cuál de los proyectos se va a trabajar en esta sesión.
3. Una vez que el usuario seleccione o indique el proyecto objetivo:
   - Establecer el contexto activo (rutas locales, rutas en el servidor `rektressserver`, puertos y repositorios).
   - Dirigir todas las modificaciones de código, pruebas, despliegues y comandos exclusivamente a dicho proyecto.

---

### 2. Directorio Maestro de Proyectos del Servidor (`rektressserver`)

| ID | Proyecto | Ruta Local (PC) | Ruta Servidor (`100.70.40.7`) | Contenedores / Servicios | Puertos | Descripción |
|---|---|---|---|---|---|---|
| **1** | **NebuAppWeb / WhatsApp Gateway** | `C:\Users\Matteo\Documents\Espacio de trabajo\NebuAppWeb` | `/home/matteo_admin/whatsapp-gateway` | `evolution-api`, `evolution-postgres`, `evolution-redis`, `cron (informe_diario.py)` | `8080` (API), `5432`, `6379` | PWA de rutina de bebé + gateway Baileys Evolution API para alertas y reportes diarios automáticos por WhatsApp. |
| **2** | **RC Estampa** | `C:\Users\Matteo\Documents\Espacio de trabajo\RC Estampa` | `/home/matteo_admin/rc-estampa` | `rc_estampa_frontend`, `rc_estampa_backend`, `rc_estampa_db` | `80` (Web), `8000` (API), `5432` (PG) | Plataforma de gestión y catálogo web para estampados. React + FastAPI + PostgreSQL. |
| **3** | **Servidor Status Dashboard** | `C:\Users\Matteo\Documents\Espacio de trabajo\Servidor\servidor-status-dashboard` | `/home/matteo_admin/servidor-status-dashboard` | `servidor-status-dashboard` | `4000` (Web + API) | Dashboard interactivo interno con visualización de topología, monitoreo de salud de servicios, Docker y métricas en tiempo real. |
| **4** | **Pila de Observabilidad** | N/A (Admin Servidor) | `/home/matteo_admin/observabilidad` | `observabilidad-grafana-1`, `observabilidad-prometheus`, `observabilidad-loki-1`, `observabilidad-node-exporter`, `observabilidad-promtail-1` | `3000` (Grafana), `9090` (Prometheus), `3100` (Loki), `9100` (Metrics) | Stack de telemetría, métricas de host, visualización gráfica y agregación de logs del sistema Linux. |
| **5** | **Portfolio Web** | `C:\Users\Matteo\Documents\Espacio de trabajo\Portfolio_MateoAraneda` | `/home/matteo_admin/portfolio` | Aplicación web en Node.js | Local / Servidor | Sitio web personal y portafolio profesional de Mateo Araneda. |
| **6** | **Contact API** | N/A | `/home/matteo_admin` | `contact-api-contact-api-1` | `3050 -> 3000` | Microservicio backend para recepción de formularios de contacto y envío transaccional de correos. |
| **7** | **Portainer CE** | N/A | `/home/matteo_admin` | `portainer` | `9443` (HTTPS), `8000`, `9000` | Interfaz gráfica web para administración y orquestación de contenedores, imágenes y redes Docker. |
| **8** | **GitHub Actions Runner** | N/A | `/home/matteo_admin/actions-runner` | Runner autoalojado de GitHub Actions (servicio systemd) | N/A | Agente de CI/CD para compilación, ejecución de pipelines y despliegues automatizados en el servidor. |
| **9** | **Orion Project** | `C:\Users\Matteo\Documents\Espacio de trabajo\Orion_Project` | `/home/matteo_admin/backups_orion_final` | Redes Docker `orion_preprod_orion_net`, `orionproducciones_orion_net` | Variable | Proyecto y servicios de producción/preproducción Orion con respaldos programados. |
| **10** | **Servidor / Diagnóstico SRE** | `C:\Users\Matteo\Documents\Espacio de trabajo\Servidor` | `/home/matteo_admin` | Scripts de diagnóstico (`diag.sh`), logs de hardware, kernel y reinicios | N/A | Scripts de administración, guías de operación y soporte SRE de la infraestructura del servidor Ubuntu. |

---

### 3. Regla Obligatoria de Entrega y Reporte (Flujo del Proyecto)
Antes de dar cualquier tarea por entregada, es obligatorio:
1. **Verificación en GitHub / CI:** Validar que el código esté en la rama remota y que los pipelines de integración continua (GitHub Actions) hayan finalizado con éxito (`conclusion: success`). Si hay errores, se debe iterar y corregir antes de dar por terminada la tarea.
2. **Despliegue y verificación en vivo:** Validar que los servicios en producción estén operativos (contenedores activos y respuestas HTTP correctas).
3. **Estructura del reporte punto por punto (5 secciones obligatorias):**
   - **Qué se solicitó:** Detalle de los requerimientos y alcances pedidos.
   - **Cómo se encontraba la app:** Diagnóstico técnico, errores detectados y análisis de causa raíz.
   - **Qué solución se implementó:** Estrategia técnica y decisiones adoptadas.
   - **Cómo se implementó:** Modificaciones específicas por archivo, componentes, hooks y configuraciones (con enlaces de archivo en formato `file://` y barras inclinadas `/`).
   - **Cómo quedó luego de implementado:** Validación de funcionamiento, pruebas y verificación en GitHub Actions / CI y producción.

---

### 4. Regla Obligatoria: Cero Tareas Colgadas y Control Anti-Bucles
1. **Higiene de tareas en segundo plano:** Antes de cerrar cualquier entrega —y cada vez que se descarte un comando que quedó en segundo plano para cambiar de enfoque— verificar `manage_task(Action: "list")` y cancelar con `manage_task(Action: "kill")` cualquier proceso huérfano, fallido o bloqueado en `stdin`.
2. **SSH seguro desde Windows PowerShell 5.1:** No usar comillas dobles anidadas (`\"`) dentro de `ssh host '...'`. Usar `ssh -n -o BatchMode=yes -o ConnectTimeout=8` para comandos simples o entubar un here-string (`@' ... '@ | ssh -o BatchMode=yes host python3 -`).
3. **Límite anti-bucles (máximo 5 iteraciones):** Si una misma ruta falla de forma repetida, cancelar sus procesos pendientes al llegar como máximo a 5 intentos y pivotar a una alternativa distinta.
