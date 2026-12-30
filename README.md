# NebuApp — Rutinas del Bebé 🍼

![Versión](https://img.shields.io/badge/versi%C3%B3n-v4.0.0-7c3aed)
![Tipo](https://img.shields.io/badge/tipo-PWA%20M%C3%B3vil%20Colaborativa-0ea5e9)
![Stack](https://img.shields.io/badge/stack-HTML5%20%7C%20CSS3%20%7C%20Vanilla%20JS-f59e0b)
![Backend](https://img.shields.io/badge/backend-VPS%20Self--Hosted%20(Node.js%20%2B%20PostgreSQL%2016)-10b981)

🌐 **Aplicación en producción:** [https://rektres.github.io/NebuAppWeb/](https://rektres.github.io/NebuAppWeb/)

---

## Descripción General

**NebuApp (Rutinas del Bebé)** es una **aplicación web progresiva (PWA)** diseñada en español chileno (`CLT`) para que **dos padres (madre y padre)** compartan, registren y supervisen en tiempo real el cuidado diario, la alimentación complementaria, el crecimiento nutricional según estándares oficiales **MINSAL / OMS** y los controles médicos de su bebé.

Construida con arquitectura **zero-build** (HTML5, CSS3 y JavaScript Vanilla puro) sobre un **backend 100% propio (self-hosted en VPS)** con **PostgreSQL 16 + API Node.js/Express (JWT + aislamiento multi-bebé)** e integrada con un gateway propio de **WhatsApp (Evolution API v2)** para alertas proactivas e informes diarios automáticos.

---

## Arquitectura General (`v4.0.0` Self-Hosted)

```mermaid
flowchart LR
    P1["👩 Madre (PWA Móvil)"] --> APP["NebuApp PWA\nHTML5 · CSS3 · Vanilla JS\nChart.js · Shepherd.js"]
    P2["👨 Padre (PWA Móvil)"] --> APP
    APP <-->|"HTTPS + JWT\n(Auto-sync cada 5 min)"| API["Backend Propio VPS\nNode.js API · PostgreSQL 16"]
    APP -->|"Alertas y notificaciones\nen tiempo real"| WSP["WhatsApp Gateway\nEvolution API v2"]
    CRON["Cron VPS (23:00 CLT)\nInforme Diario Automático"] -->|"Consulta local"| API
    CRON -->|"Resumen comparativo"| WSP
    WSP --> GRP["👥 Grupo Familiar WhatsApp"]
```

---

## Alcance Funcional Actual (`v4.0.0`)

### 1. Módulos Base (activos para todo nuevo usuario)

- **📊 Stats — Estadísticas de Rutina y Curvas de Crecimiento MINSAL/OMS**
  - **Rutinas interactivas:** Gráficos con Chart.js, zoom táctil (pinch/rueda), paneo con reinicio (`⟲`), rangos de **1 día, 7 días, 14 días y 1 mes**, y cambio individual entre **Barras 📊** y **Línea 📈** para Leche, Pañales y Sueño.
  - **Patrones de Crecimiento Infantil (MINSAL / OMS):** Submódulo dedicado con las curvas oficiales chilenas de **0 a 24 meses** (selector Niño/Niña) para **Peso/Edad (P/E)**, **Longitud/Edad (T/E)**, **Perímetro Cefálico/Edad (PCe/E)** y **Peso/Longitud (P/T)**, incluyendo calificación nutricional, estatural y cefálica automática según el último control.
- **🍼 Leche**
  - Registro rápido de tomas (`ml`), fecha/hora editable con acceso directo *Registrar ahora*, meta diaria configurable con barra de progreso y contador de tiempo desde la última toma.
- **🍽️ Comidas — Alimentación Complementaria Inteligente**
  - **Plato dinámico semanal:** Armado diario por 5 grupos (`Verdura`, `Fruta`, `Proteína`, `Grasa saludable`, `Cereal/Tubérculo`) + **Aliños opcionales**, con rotación que evita repetir ingredientes de la semana anterior y badge de semana editable.
  - **Modal multiselección por categoría:** Selección abierta de múltiples ingredientes por categoría, buscador con lupa, botón **`✓ Listo`** dinámico tras elegir, auto-scroll al primer ingrediente seleccionado y badge `✓` exclusivo sobre elementos seleccionados.
  - **Catálogo ilustrado con indicadores nutricionales:** Ilustraciones SVG por alimento, marcas de nutrientes (`🌾` alto en fibra, `🦷` alto en calcio, `🌿` alto en hierro, `❗` alérgeno), etiqueta `✨ Nuevo` por ingrediente, historial editable y **panel de reacciones alérgicas y síntomas**.
- **🧷 Pañales**
  - Registro de orina y/o heces con contador desde el último cambio y última feca.
  - **Escala de Bristol Pediátrica (tipos 1 al 7):** Selector visual con íconos, descripción del estado de la deposición y recomendación práctica al registrar heces.
- **😴 Sueño**
  - Botón de siesta activa en vivo (*Se durmió* / *Despertó*), cálculo automático de duración, indicador de tiempo dormido/despierto y **división exacta al cruzar medianoche** para computar correctamente las horas de cada día calendario.
- **👶 Info — Ficha Clínica, Controles de Niño Sano y Alergias**
  - **Ficha del bebé:** Sexo biológico, grupo sanguíneo, foto redimensionada en cliente, fecha de nacimiento fija tras su primer ingreso, y peso/talla sincronizados automáticamente desde los controles con soporte de **decimales separados por coma** (ej. `7,3 kg`, `65,1 cm`).
  - **Controles de Niño Sano (MINSAL):** Calendario completo (`Recién Nacido`, `10 días`, `15 días`, `1`, `2`, `3`, `4`, `5`, `6`, `8`, `10`, `12 meses / 1 año`, `18` y `24 meses`), con pop-ups automáticos **5 días antes** (para agendar fecha/hora) y **1 hora después** (para registrar mediciones y observaciones de hasta 1.000 caracteres), edición completa y limpieza de controles.
  - **Controles médicos adicionales (`＋`):** Separador interactivo con símbolo **`＋`** entre cada par de controles ministeriales para registrar consultas particulares, pediatras externos o urgencias con los mismos campos clínicos e integración automática en las curvas MINSAL.
  - **Alergias alimentarias visuales:** Selector por categorías con buscador e íconos que exhibe en la ficha clínica únicamente los alérgenos confirmados.
  - Ficha de contacto de madre/padre y sección de preguntas frecuentes (FAQ).

### 2. Módulos Avanzados (habilitables por administración)

- **💊 Vitaminas y Medicamentos**
  - Checklist diario con hora sugerida, 11 unidades configurables (`gotas`, `ml`, `mg`, `medida`, `pastilla`, `cápsula`, `porción`, `g`, `sobre`, `puff`, `unidad`) y soporte de **medidas decimales con coma** (ej. `2,5 ml`, `1,25 mg`).
  - **Programación 🔁 Recurrente:** Configuración *cada X horas por X días* con contador de tomas acumuladas y cálculo automático de la próxima dosis.
- **🚨 Alertas Proactivas & 💬 Integración WhatsApp**
  - Monitor en vivo de alertas de rutina (alimentación, hierro, B12, vitaminas, días sin feca, tiempo despierto y tiempo sin cambio de pañal).
  - Notificaciones colaborativas en tiempo real a grupo familiar de WhatsApp (`@g.us`) vía **Evolution API v2**, vinculación por QR e **Informe Diario automático a las 23:00 CLT** con comparativa frente al día anterior.
- **📖 Bitácora**
  - Registro cronológico de hitos del desarrollo, recuerdos y anotaciones libres.
- **🧸 Juegos y Estimulación**
  - Temporizador persistente de sesiones, álbum fotográfico y notas de observación.

---

## Experiencia de Usuario, Seguridad y Capacidades Técnicas

| Área | Detalle |
|---|---|
| **Backend Independiente (VPS)** | Infraestructura 100% propia en contenedores Docker (`PostgreSQL 16` + `Node.js/Express API`), sin dependencia de terceros ni costos recurrentes de BaaS, expuesta vía HTTPS seguro. |
| **Seguridad y Privacidad** | Autenticación JWT + bcrypt con **whitelist** estricta, aislamiento multi-bebé por `bebe_id`/`user_id` en cada endpoint (máximo 2 progenitores vinculados por código de 6 caracteres) y flujo de **Solicitud de acceso** en login. |
| **Onboarding Guiado** | Tutorial inicial obligatorio por los 6 módulos base + tutoriales interactivos bajo demanda por módulo construidos con **Shepherd.js**. |
| **Sincronización Confiable** | Auto-actualización cada 5 minutos mediante Web Worker (resistente a suspensión de pestañas en segundo plano), sin interrumpir modales abiertos. |
| **Interfaz Móvil-First** | 5 paletas de color (*Celeste, Rosa, Verde, Lila, Ámbar*), modo oscuro/claro por dispositivo, fondos animados en `<canvas>`, barra inferior reordenable, historiales colapsables por semana/mes y gestores de modales estables en PWA iOS/Android. |
| **Reportes y Onboarding PDF** | Generación automatizada de guías de bienvenida en PDF personalizadas para nuevas familias. |

---

## Stack Tecnológico

- **Frontend:** HTML5, CSS3 (Custom Properties, Grid/Flexbox, PWA Manifest), JavaScript ES6+ Vanilla (`zero-build`).
- **Visualización y UX:** Chart.js 4, `chartjs-plugin-zoom`, Hammer.js, Shepherd.js.
- **Backend y Datos (Self-Hosted VPS):** Node.js 20, Express, PostgreSQL 16, JWT (`jsonwebtoken`), `bcryptjs`, Docker Compose, Tailscale Funnel HTTPS.
- **Mensajería y Automatización:** Evolution API v2 (WhatsApp Gateway), Python 3 (cron de informe diario y generador de PDFs con ReportLab).
- **CI/CD:** GitHub Actions (pipeline desacoplado `build` → `deploy`).
