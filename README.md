# NebuAppWeb — Rutinas del Bebé 🍼

[![Despliegue GitHub Pages](https://github.com/Rektres/NebuApp-Privado/actions/workflows/deploy.yml/badge.svg)](https://github.com/Rektres/NebuApp-Privado/actions/workflows/deploy.yml)
![Versión](https://img.shields.io/badge/versi%C3%B3n-v3.10.1-7c3aed)
![Stack](https://img.shields.io/badge/stack-HTML5%20%7C%20CSS3%20%7C%20Vanilla%20JS-0ea5e9)
![Backend](https://img.shields.io/badge/backend-Supabase%20%2B%20Evolution%20API-10b981)

**Aplicación web móvil progresiva (PWA)** en español chileno (`CLT`) para que dos padres (**madre y padre**) registren, coordinen y monitoreen en tiempo real las rutinas diarias, alimentación complementaria, crecimiento MINSAL/OMS y controles médicos de su bebé.

Arquitectura **zero-build** (HTML + CSS + Vanilla JS puro, sin frameworks ni bundlers), lista para servirse estáticamente en **GitHub Pages**:
🌐 **Producción:** [https://rektres.github.io/NebuApp-Privado/](https://rektres.github.io/NebuApp-Privado/)
🔒 **Repositorio de desarrollo (privado, rama `main`):** [Rektres/NebuApp-Privado](https://github.com/Rektres/NebuApp-Privado) · 🌐 **Vitrina pública (rama `Master`):** [Rektres/NebuAppWeb](https://github.com/Rektres/NebuAppWeb)

---

## Características Destacadas

- **Sincronización colaborativa para 2 padres:** Aislamiento de datos por bebé mediante **Row Level Security (RLS)** en Supabase, vinculación con código único de 6 caracteres y **auto-actualización cada 5 minutos** (con Web Worker para sobrevivir pestañas en segundo plano).
- **Sistema de permisos y visibilidad por módulo:** Todo usuario nuevo accede por defecto a los **6 módulos base** (`Stats`, `Leche`, `Pañales`, `Comidas`, `Sueño`, `Info`). Los módulos adicionales (`Vitaminas`, `Alertas`, `Bitácora`, `Juegos`) y la integración de **WhatsApp** se habilitan por bebé desde base de datos (los perfiles administradores cuentan con acceso completo y toggles de visibilidad).
- **Tutoriales interactivos con Shepherd.js:** Recorrido inicial obligatorio por los 6 módulos base en el primer ingreso, además de botón **🎓 Tutorial** individual en cada módulo y en Configuración.
- **Control de acceso seguro:** Registro restringido mediante `whitelist` (validación previa vía RPC + trigger en `auth.users`) y modal de **Solicitar acceso** en el login para registro manual por el administrador.
- **Diseño móvil-first y personalizable:** Modo oscuro/claro por dispositivo, 5 paletas de color (*Celeste, Rosa, Verde, Lila, Ámbar*), fondos animados en `<canvas>`, reordenamiento de pestañas en la barra inferior e historiales colapsables por semana y mes.

---

## Módulos de la Aplicación

### Módulos Base (activos para todos los usuarios)

- **📊 Stats (Estadísticas Interactivas y Crecimiento MINSAL/OMS):**
  - **Subpestaña Rutinas:** Gráficos interactivos con Chart.js (zoom táctil/rueda y paneo con botón `⟲`), rangos configurables (**1 día, 7 días, 14 días y 1 mes**) y alternancia entre **Barras 📊** y **Línea 📈** para Leche, Pañales y Sueño.
  - **Subpestaña Patrones de Crecimiento (MINSAL/OMS):** Curvas oficiales chilenas de **0 a 24 meses** (selector Niño/Niña) para **Peso/Edad (P/E)**, **Longitud/Edad (T/E)**, **Perímetro Cefálico/Edad (PCe/E)** y **Peso/Longitud (P/T)**, con diagnóstico nutricional automático según el último control registrado.
- **🍼 Leche:**
  - Registro rápido de tomas en `ml` con fecha/hora editable (y botón *Registrar ahora*), meta diaria configurable con barra de progreso y contador de tiempo desde la última toma.
- **🍽️ Comidas (Alimentación Complementaria):**
  - **Plato dinámico semanal:** Rotación sin repetir ingredientes de la semana anterior, número de semana editable, selección múltiple mediante **modal por categoría** (`Verdura`, `Fruta`, `Proteína`, `Grasa saludable`, `Cereal/Tubérculo`) y sección opcional de **Aliños y hierbas**.
  - **Catálogo ilustrado con indicadores nutricionales:** Imágenes SVG referenciales, buscador con lupa, marcas nutricionales al final del nombre (`🌾` fibra, `🦷` calcio, `🌿` hierro, `❗` alérgeno), botón `✨ Nuevo` por ingrediente y auto-scroll a la selección inicial.
  - **Historial y panel de alergias:** Edición completa de composición de platos y modal de detalle para registrar reacciones alérgicas y síntomas observados.
- **🧷 Pañales:**
  - Registro de orina y/o heces con contador desde el último cambio y fecha de la última feca.
  - **Escala de Bristol Pediátrica (tipos 1 al 7):** Desplegable al marcar heces con íconos referenciales, estado de la deposición y recomendación práctica.
- **😴 Sueño:**
  - Botón de siesta activa en vivo (*Se durmió* / *Despertó*), registro manual con cálculo de duración, indicador de tiempo despierto/dormido y **división automática al cruzar medianoche** para contabilizar las horas exactas de cada día.
- **👶 Info del Bebé, Controles de Niño Sano y Alergias:**
  - **Ficha clínica:** Nombre, sexo biológico (para curvas MINSAL), grupo sanguíneo, foto (redimensionada en cliente a 256 px en base64), fecha de nacimiento fija tras su primer guardado, y peso/talla actuales sincronizados desde los controles con soporte de **decimales separados por coma** (ej. `7,3 kg`, `65,1 cm`).
  - **Controles de Niño Sano (MINSAL):** Calendario completo (`Recién Nacido`, `10 días`, `15 días`, `1`, `2`, `3`, `4`, `5`, `6`, `8`, `10`, `12 meses / 1 año`, `18` y `24 meses`), con pop-ups automáticos (5 días antes para agendar cita y 1 hora después para registrar resultados), edición/limpieza de controles y observaciones de hasta 1.000 caracteres.
  - **Controles médicos adicionales (`＋`):** Botón **`＋`** entre cada par de controles ministeriales para intercalar consultas particulares o urgencias con los mismos campos clínicos, reflejando sus mediciones en las curvas MINSAL.
  - **Alergias con íconos por categoría:** Modal buscable por grupos de alimentos que muestra en la ficha clínica únicamente los alérgenos confirmados.
  - Datos de contacto de madre/padre y sección de preguntas frecuentes (FAQ).

### Módulos Adicionales (desbloqueables / administrador)

- **💊 Vitaminas y Medicamentos:**
  - Lista maestra por nombre con checklist diario, hora sugerida, unidades configurables (`gotas`, `ml`, `mg`, `medida`, `pastilla`, `cápsula`, `porción`, `g`, `sobre`, `puff`, `unidad`) y soporte de **dosis decimales con coma** (ej. `2,5 ml`, `1,25 mg`).
  - **Modo 🔁 Recurrente:** Programación cada `X` horas durante `X` días con contador de tomas y cálculo automático de la siguiente dosis.
- **🚨 Alertas Proactivas & 💬 WhatsApp Gateway:**
  - Monitor en vivo de alertas de rutina (alimentación, hierro, B12, vitaminas, días sin feca, tiempo despierto y tiempo sin cambio de pañal).
  - Integración no bloqueante con **Evolution API v2** (exclusivo para grupos `@g.us`), vinculación por QR en Configuración (con acceso directo al Evolution Manager en caso de bloqueo de red privada/Tailscale) e **Informe Diario automático a las 23:00 CLT** vía cron.
- **📖 Bitácora:** Registro cronológico de hitos, recuerdos y anotaciones libres.
- **🧸 Juegos y Estimulación:** Cronómetro persistente por sesión, álbum de fotos adjuntas y observaciones.

---

## Estructura del Repositorio

| Archivo / Carpeta | Descripción |
|---|---|
| [`index.html`](index.html) | Estructura estática completa de pantallas, pestañas, modales y carga de dependencias CDN (`supabase-js`, `chart.js`, `hammerjs`, `chartjs-plugin-zoom`, `shepherd.js`). |
| [`app.js`](app.js) | Lógica integral de interfaz, estado global, módulos, curvas MINSAL, Controles de Niño Sano, modales, auto-refresh y tutoriales Shepherd.js. |
| [`styles.css`](styles.css) | Sistema de estilos responsivos, variables CSS para `data-theme` (`dark`/`light`) y 5 paletas (`data-palette`). |
| [`whatsapp.js`](whatsapp.js) | Cliente del gateway WhatsApp (Evolution API v2), construcción de alertas/mensajes, obtención de QR y evaluación de reglas de rutina. |
| [`config.example.js`](config.example.js) | Plantilla de configuración local para `SUPABASE_URL` y `SUPABASE_ANON_KEY`. |
| [`supabase.sql`](supabase.sql) | Esquema base PostgreSQL (tablas, RLS vía `mis_bebes()`, triggers de whitelist y RPCs). |
| `actualizacion-2.sql` .. [`actualizacion-16.sql`](actualizacion-16.sql) | Migraciones incrementales acumulativas para ejecutar en el SQL Editor de Supabase. |
| [`scripts/informe_diario.py`](scripts/informe_diario.py) | Script ejecutado por cron en VPS (23:00 CLT) que llama al RPC `obtener_informe_diario_bebe` y envía el resumen diario al grupo de WhatsApp. |
| [`generar_bienvenida_pdf.py`](generar_bienvenida_pdf.py) | Generador en Python (`reportlab`) de documento PDF de bienvenida personalizado para nuevos padres. |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | Pipeline CI/CD de GitHub Actions (`build` → `deploy`) que inyecta `config.js` desde Secrets y publica en GitHub Pages. |
| [`manifest.json`](manifest.json) | Manifiesto PWA para instalación en pantalla de inicio (iOS/Android). |

---

## Instalación y Configuración

### 1. Base de datos en Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com).
2. En **SQL Editor → New query**, ejecuta [`supabase.sql`](supabase.sql) para crear el esquema base, funciones y políticas RLS.
3. Aplica las migraciones recientes (aditivas e idempotentes) según las funcionalidades que necesites:
   - [`actualizacion-11.sql`](actualizacion-11.sql): columna `bebes.whatsapp_config` para sincronizar configuración de WhatsApp y alertas.
   - [`actualizacion-12.sql`](actualizacion-12.sql): RPC `obtener_informe_diario_bebe` para el reporte diario automático.
   - [`actualizacion-13.sql`](actualizacion-13.sql): soporte de Escala de Bristol (`panales.bristol`).
   - [`actualizacion-14.sql`](actualizacion-14.sql): campos de Controles de Niño Sano (`bebes.sexo`, `modulos_desbloqueados`, `modulos_visibles`, `wsp_desbloqueado`, `es_admin`).
   - [`actualizacion-15.sql`](actualizacion-15.sql): tabla `solicitudes_acceso` y RPC público `registrar_solicitud_acceso`.
   - [`actualizacion-16.sql`](actualizacion-16.sql): columnas `gotas_default` y `gotas` en tipo `numeric` para dosis decimales en Vitaminas.
4. En **Authentication → URL Configuration**, configura **Site URL** y **Redirect URLs** apuntando a tu URL de producción (ej. `https://rektres.github.io/NebuApp-Privado/`).

> **Nota para bases antiguas (v1/v2):** Si migras desde una versión que tenía módulos antiguos (*pastillas, controles antiguos, supermercado/compras*), ejecuta [`actualizacion-10.sql`](actualizacion-10.sql) para limpiar las tablas obsoletas.

### 2. Conexión de credenciales (`config.js`)
El archivo `config.js` está excluido en `.gitignore` y nunca se versiona:

- **Desarrollo local:**
  ```bash
  cp config.example.js config.js
  ```
  Completa `SUPABASE_URL` y `SUPABASE_ANON_KEY` (desde Supabase → **Project Settings → API**) y sirve la carpeta con cualquier servidor estático (ej. `python -m http.server 8000`).
- **GitHub Pages (CI/CD automático):**
  En el repositorio ve a **Settings → Secrets and variables → Actions** y agrega:
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`

  Cada `push` a `main` dispara [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), genera `config.js` en el job `build` y despliega en el job `deploy`.

### 3. Autorización de usuarios (Whitelist) y vinculación
Solo los correos presentes en `whitelist` pueden crear cuenta:

```sql
insert into whitelist (email) values ('madre@ejemplo.com'), ('padre@ejemplo.com');
```

**Flujo de vinculación:**
1. El primer progenitor inicia sesión, crea el perfil del bebé y obtiene un **código único de 6 caracteres** (disponible en ⚙️ con botones para copiar o compartir por WhatsApp / Web Share).
2. El segundo progenitor inicia sesión, elige su rol (`👩 Madre` / `👨 Padre`) y se une ingresando el código (máximo 2 miembros por bebé).
3. Para desbloquear módulos adicionales o WhatsApp a un bebé desde Supabase:
   ```sql
   update bebes
   set wsp_desbloqueado = true,
       modulos_desbloqueados = '["stats","leche","panales","comidas","sueno","info","vitaminas","alertas","bitacora","juegos"]'::jsonb
   where codigo = 'CODIGO';
   ```

---

## Scripts Auxiliares

### Informe Diario de WhatsApp (`23:00 CLT`)
En el servidor VPS que aloja Evolution API, configura una tarea `cron` diaria con [`scripts/informe_diario.py`](scripts/informe_diario.py):
```cron
0 23 * * * /usr/bin/python3 /home/matteo_admin/whatsapp-gateway/informe_diario.py >> /home/matteo_admin/whatsapp-gateway/informe_diario.log 2>&1
```

### Generación de PDF de Bienvenida
Requiere Python 3 con `reportlab` (los `.pdf` generados están ignorados por git):
```bash
python generar_bienvenida_pdf.py "Nombre1 y Nombre2" Bienvenida_Nombre1_y_Nombre2.pdf
```

---

## Guía Rápida de Releases (Cache-Busting)

Al publicar cambios en producción:
1. Actualiza el parámetro `?v=X.Y.Z` en [`index.html`](index.html) para los 4 activos: `styles.css`, `config.js`, `whatsapp.js` y `app.js`.
2. Si modificas el esquema de base de datos, crea `actualizacion-(N+1).sql` (aditivo con `if not exists`) y actualiza [`supabase.sql`](supabase.sql).
3. Usa commits descriptivos en español siguiendo el formato `feat|fix|docs|chore(alcance): descripción (vX.Y.Z)`.
