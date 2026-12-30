# NebuAppWeb — Rutinas del Bebé 🍼

[![Despliegue GitHub Pages](https://github.com/Rektres/NebuAppWeb/actions/workflows/deploy.yml/badge.svg)](https://github.com/Rektres/NebuAppWeb/actions/workflows/deploy.yml)
![Versión](https://img.shields.io/badge/versi%C3%B3n-v4.0.0-7c3aed)
![Stack](https://img.shields.io/badge/stack-HTML5%20%7C%20CSS3%20%7C%20Vanilla%20JS-0ea5e9)
![Backend](https://img.shields.io/badge/backend-VPS%20Self--Hosted%20(Node.js%20%2B%20PostgreSQL%2016)-10b981)

**Aplicación web móvil progresiva (PWA)** en español chileno (`CLT`) para que dos padres (**madre y padre**) registren, coordinen y monitoreen en tiempo real las rutinas diarias, alimentación complementaria, crecimiento MINSAL/OMS y controles médicos de su bebé.

Frontend **zero-build** (HTML + CSS + Vanilla JS puro) en **GitHub Pages** conectado a un **backend 100% propio (self-hosted)** en VPS Ubuntu (`PostgreSQL 16` + `Node.js/Express API` + `Evolution API v2`), **sin dependencias ni costos de Supabase**:
🌐 **Producción:** [https://rektres.github.io/NebuAppWeb/](https://rektres.github.io/NebuAppWeb/)

---

## Arquitectura Self-Hosted (`v4.0.0`)

```mermaid
flowchart LR
    P1["👩 Madre (PWA)"] --> APP["NebuApp PWA\nGitHub Pages · Vanilla JS\nvps-client.js"]
    P2["👨 Padre (PWA)"] --> APP
    APP <-->|"HTTPS + JWT + PNA\n(Tailscale Funnel /nebu-api)"| API["nebuapp-api\nNode.js 20 · :3060"]
    API <--> PG[("nebuapp-postgres\nPostgreSQL 16 · :5434")]
    APP -->|"Alertas en tiempo real"| WSP["Evolution API v2\nWhatsApp Gateway · :8080"]
    CRON["Cron VPS (23:00 CLT)\ninforme_diario.py"] -->|"HTTP local :3060"| API
    CRON -->|"Resumen diario"| WSP
    WSP --> GRP["👥 Grupo Familiar WhatsApp"]
```

---

## Características Destacadas

- **Backend 100% propio en VPS (`~109 MiB` RAM totales):** Dos contenedores ligeros (`nebuapp-postgres` y `nebuapp-api`) con autenticación JWT + bcrypt, whitelist estricta, aislamiento multi-bebé equivalente a RLS en cada consulta y cabeceras `Access-Control-Allow-Private-Network: true`.
- **Sincronización colaborativa para 2 padres:** Vinculación por código único de 6 caracteres (máximo 2 progenitores por bebé) y **auto-actualización cada 5 minutos** mediante Web Worker.
- **Permisos y visibilidad por módulo:** 6 módulos base activos para todo usuario (`Stats`, `Leche`, `Pañales`, `Comidas`, `Sueño`, `Info`) + 4 módulos avanzados desbloqueables (`Vitaminas`, `Alertas`, `Bitácora`, `Juegos`) y WhatsApp.
- **Tutoriales interactivos con Shepherd.js:** Recorrido inicial obligatorio por los 6 módulos base y tutorial individual en cada módulo y Configuración.
- **Diseño móvil-first:** Modo oscuro/claro, 5 paletas de color, fondos animados `<canvas>`, barra inferior reordenable e historiales colapsables por semana y mes.

---

## Módulos de la Aplicación

### Módulos Base (activos para todos los usuarios)

- **📊 Stats (Rutinas y Curvas MINSAL/OMS):**
  - **Rutinas:** Gráficos interactivos con Chart.js (zoom táctil y paneo con `⟲`), rangos **1 día, 7 días, 14 días y 1 mes**, alternancia Barras/Línea para Leche, Pañales y Sueño.
  - **Crecimiento MINSAL/OMS:** Curvas oficiales chilenas de **0 a 24 meses** (Niño/Niña) para **Peso/Edad (P/E)**, **Longitud/Edad (T/E)**, **Perímetro Cefálico/Edad (PCe/E)** y **Peso/Longitud (P/T)** con calificación nutricional automática.
- **🍼 Leche:** Tomas en `ml`, meta diaria con barra de progreso y tiempo desde la última toma.
- **🍽️ Comidas (Alimentación Complementaria):** Plato dinámico semanal sin repetir ingredientes de la semana anterior, semana editable, modal multiselección por categoría con botón **`✓ Listo`** dinámico, auto-scroll en el primer ingrediente, buscador con lupa, marcas nutricionales (`🌾` fibra, `🦷` calcio, `🌿` hierro, `❗` alérgeno), etiqueta `✨ Nuevo`, aliños opcionales, historial editable y panel de reacciones alérgicas.
- **🧷 Pañales:** Orina/heces, contador desde último cambio/última feca y **Escala de Bristol Pediátrica** (tipos 1 al 7 con íconos, estado y tip práctico).
- **😴 Sueño:** Siesta en vivo (*Se durmió* / *Despertó*), duración automática y división exacta al cruzar medianoche.
- **👶 Info, Controles de Niño Sano y Alergias:** Ficha clínica (fecha de nacimiento fija, peso/talla sincronizados con decimales separados por coma), calendario completo de **Controles de Niño Sano** (`RN`, `10d`, `15d`, `1m`, `2m`, `3m`, `4m`, `5m`, `6m`, `8m`, `10m`, `12m / 1 año`, `18m`, `24m`) con pop-ups automáticos y **controles médicos adicionales (`＋`)** intercalados entre cualquier par de controles ministeriales, además del selector visual de alergias por categorías.

### Módulos Adicionales (desbloqueables / administrador)

- **💊 Vitaminas y Medicamentos:** Checklist diario con hora sugerida, 11 unidades (`gotas`, `ml`, `mg`, `medida`, `pastilla`, `cápsula`, `porción`, `g`, `sobre`, `puff`, `unidad`), **dosis decimales con coma** y modo **🔁 Recurrente** (*cada X horas por X días*).
- **🚨 Alertas Proactivas & 💬 WhatsApp Gateway:** Monitor de 7 reglas de rutina, notificaciones a grupo familiar (`@g.us`) vía **Evolution API v2** e **Informe Diario automático a las 23:00 CLT** desde `scripts/informe_diario.py`.
- **📖 Bitácora** y **🧸 Juegos y Estimulación** (cronómetro persistente + álbum de fotos).

---

## Estructura del Repositorio

| Archivo / Carpeta | Descripción |
|---|---|
| [`index.html`](index.html) | Estructura estática de pantallas, pestañas y modales (sin SDK de Supabase). |
| [`vps-client.js`](vps-client.js) | Cliente HTTP/JWT ligero del frontend que consume el backend propio en la VPS. |
| [`app.js`](app.js) | Lógica integral de UI, módulos, curvas MINSAL, controles, modales, auto-refresh y tutoriales Shepherd.js. |
| [`styles.css`](styles.css) | Sistema de estilos responsivos, modo oscuro/claro y 5 paletas. |
| [`whatsapp.js`](whatsapp.js) | Cliente de Evolution API v2, alertas proactivas y vinculación QR. |
| [`backend/`](backend/) | Stack Docker Compose del backend propio en VPS (`docker-compose.yml`, `Dockerfile`, `server.js`, `init.sql`, `.env.example`, `scripts/migrar_desde_supabase.js`). |
| [`scripts/informe_diario.py`](scripts/informe_diario.py) | Script cron en VPS (23:00 CLT) que consulta `http://127.0.0.1:3060` y despacha el resumen diario a WhatsApp. |
| [`generar_bienvenida_pdf.py`](generar_bienvenida_pdf.py) | Generador Python (`reportlab`) de PDFs de bienvenida personalizados para nuevos padres. |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | Pipeline CI/CD de GitHub Actions (`build` → `deploy`) hacia GitHub Pages. |

---

## Operación del Backend en VPS (`/home/matteo_admin/nebuapp-backend`)

### 1. Levantar contenedores y exponer HTTPS
```bash
cd ~/nebuapp-backend
cp .env.example .env   # Configurar POSTGRES_PASSWORD y JWT_SECRET
docker compose up -d --build
tailscale funnel --bg --set-path /nebu-api http://127.0.0.1:3060
```

### 2. Autorizar nuevos usuarios (Whitelist en PostgreSQL)
```bash
docker exec nebuapp-postgres psql -U nebuapp -d nebuapp -c \
  "INSERT INTO whitelist (email) VALUES ('madre@ejemplo.com'), ('padre@ejemplo.com') ON CONFLICT DO NOTHING;"
```

### 3. Desbloquear módulos avanzados y WhatsApp para un bebé
```bash
docker exec nebuapp-postgres psql -U nebuapp -d nebuapp -c \
  "UPDATE bebes SET wsp_desbloqueado = true, modulos_desbloqueados = '[\"stats\",\"alertas\",\"leche\",\"comidas\",\"vitaminas\",\"panales\",\"sueno\",\"info\",\"bitacora\",\"juegos\"]'::jsonb WHERE codigo = 'CODIGO';"
```

### 4. Respaldo rápido de la base de datos
```bash
docker exec nebuapp-postgres pg_dump -U nebuapp nebuapp > backup_nebuapp_$(date +%F).sql
```

### 5. Cache-Busting en Releases
Al publicar cambios en producción, incrementa `?v=X.Y.Z` en [`index.html`](index.html) para `styles.css`, `config.js`, `vps-client.js`, `whatsapp.js` y `app.js`.
