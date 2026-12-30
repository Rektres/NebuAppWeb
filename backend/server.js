/* ============================================================
   NebuApp API — Backend propio en VPS (PostgreSQL + JWT + REST/RPC)
   Reemplazo 100% compatible e independiente de Supabase.
   ============================================================ */

const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool, types } = require('pg');

// Mantener tipos idénticos a PostgREST / Supabase JSON:
// 1082 = DATE -> 'YYYY-MM-DD' sin desfase de zona horaria
// 1700 = NUMERIC -> Number
// 20   = INT8 (bigint) -> Number
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

const PORT = Number(process.env.PORT || 3060);
const DATABASE_URL = process.env.DATABASE_URL;
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_DAYS = Number(process.env.JWT_EXPIRES_DAYS || 30);

if (!DATABASE_URL || !JWT_SECRET) {
  console.error('[FATAL] Faltan variables de entorno DATABASE_URL o JWT_SECRET');
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 12,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));

// ---------- CORS + Private Network Access (Chrome/Brave + Tailscale) ----------
app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, apikey, Prefer, x-client-info'
  );
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

// ---------- Allowlist estricto de tablas y columnas ----------
const TABLAS_REST = {
  bebes: {
    mode: 'bebes',
    columns: new Set([
      'id', 'nombre', 'foto_base64', 'paleta', 'codigo', 'fecha_nacimiento',
      'peso_kg', 'talla_cm', 'perimetro_cefalico_cm', 'sexo', 'nombre_completo',
      'apodo', 'grupo_sanguineo', 'alergias', 'rutinas', 'lata_gramos',
      'lata_abierta_en', 'latas_usadas', 'es_admin', 'wsp_desbloqueado',
      'modulos_desbloqueados', 'modulos_visibles', 'whatsapp_config', 'created_at',
    ]),
    jsonbCols: new Set(['modulos_desbloqueados', 'modulos_visibles', 'whatsapp_config']),
  },
  miembros: {
    mode: 'miembros',
    columns: new Set([
      'user_id', 'bebe_id', 'rol', 'nombre_completo', 'telefono',
      'correo_contacto', 'grupo_sanguineo', 'tutorial_inicial_completado', 'created_at',
    ]),
    jsonbCols: new Set(),
  },
  tomas: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'fecha_hora', 'cantidad_ml', 'created_at']),
    jsonbCols: new Set(),
  },
  vitaminas: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'fecha_hora', 'gotas', 'created_at']),
    jsonbCols: new Set(),
  },
  vitaminas_tipos: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'nombre', 'gotas_default', 'unidad', 'hora_sugerida', 'created_at']),
    jsonbCols: new Set(),
  },
  vitaminas_tipos_log: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'vitamina_id', 'fecha', 'hora', 'gotas']),
    jsonbCols: new Set(),
    upsertTargets: new Set(['vitamina_id,fecha']),
  },
  panales: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'fecha_hora', 'heces', 'orina', 'bristol', 'created_at']),
    jsonbCols: new Set(),
  },
  sueno: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'inicio', 'fin', 'created_at']),
    jsonbCols: new Set(),
  },
  bitacora: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'titulo', 'fecha', 'notas', 'created_at']),
    jsonbCols: new Set(),
  },
  juegos: {
    mode: 'bebe_scoped',
    columns: new Set(['id', 'bebe_id', 'tipo', 'nombre', 'fecha', 'duracion_seg', 'observaciones', 'fotos', 'created_at']),
    jsonbCols: new Set(['fotos']),
  },
};

function emitirToken(user) {
  const expiresInSec = Math.max(3600, JWT_EXPIRES_DAYS * 86400);
  const access_token = jwt.sign(
    { sub: user.id, email: user.email, role: 'authenticated' },
    JWT_SECRET,
    { expiresIn: expiresInSec }
  );
  const expires_at = Math.floor(Date.now() / 1000) + expiresInSec;
  return {
    access_token,
    token_type: 'bearer',
    expires_in: expiresInSec,
    expires_at,
    user: { id: user.id, email: user.email },
  };
}

function extraerUsuarioOpcional(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const token = h.slice(7).trim();
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (!payload?.sub) return null;
    return { id: payload.sub, email: payload.email || '' };
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const user = extraerUsuarioOpcional(req);
  if (!user) {
    return res.status(401).json({ data: null, error: { message: 'No autenticado', code: '401' } });
  }
  req.user = user;
  return next();
}

async function obtenerMisBebes(userId) {
  const { rows } = await pool.query('SELECT bebe_id FROM miembros WHERE user_id = $1', [userId]);
  return rows.map((r) => r.bebe_id);
}

function filtrarColumnasSelect(selectParam, allowedCols) {
  if (!selectParam || selectParam.trim() === '*') return '*';
  const parts = selectParam
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return '*';
  for (const col of parts) {
    if (!allowedCols.has(col)) {
      throw Object.assign(new Error(`Columna no permitida: ${col}`), { status: 400 });
    }
  }
  return parts.map((c) => `"${c}"`).join(', ');
}

function normalizarValorColumna(col, val, jsonbCols) {
  if (val === undefined) return null;
  if (val === null) return null;
  if (jsonbCols && jsonbCols.has(col)) {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  return val;
}

function construirFiltros(filters, allowedCols, params) {
  const clauses = [];
  if (!Array.isArray(filters)) return clauses;
  for (const f of filters) {
    if (!f || !allowedCols.has(f.col)) {
      throw Object.assign(new Error(`Filtro inválido en columna: ${f?.col}`), { status: 400 });
    }
    const colSql = `"${f.col}"`;
    if (f.op === 'eq') {
      if (f.val === null) clauses.push(`${colSql} IS NULL`);
      else {
        params.push(f.val);
        clauses.push(`${colSql} = $${params.length}`);
      }
    } else if (f.op === 'neq') {
      if (f.val === null) clauses.push(`${colSql} IS NOT NULL`);
      else {
        params.push(f.val);
        clauses.push(`${colSql} <> $${params.length}`);
      }
    } else if (f.op === 'gte') {
      params.push(f.val);
      clauses.push(`${colSql} >= $${params.length}`);
    } else if (f.op === 'gt') {
      params.push(f.val);
      clauses.push(`${colSql} > $${params.length}`);
    } else if (f.op === 'lte') {
      params.push(f.val);
      clauses.push(`${colSql} <= $${params.length}`);
    } else if (f.op === 'lt') {
      params.push(f.val);
      clauses.push(`${colSql} < $${params.length}`);
    } else {
      throw Object.assign(new Error(`Operador no soportado: ${f.op}`), { status: 400 });
    }
  }
  return clauses;
}

function construirAlcanceRls(meta, op, userId, misBebes, params) {
  if (meta.mode === 'bebes') {
    if (!misBebes.length) return 'FALSE';
    params.push(misBebes);
    return `"id" = ANY($${params.length}::uuid[])`;
  }
  if (meta.mode === 'miembros') {
    if (op === 'select') {
      params.push(userId);
      const pUser = params.length;
      if (!misBebes.length) return `"user_id" = $${pUser}::uuid`;
      params.push(misBebes);
      return `("user_id" = $${pUser}::uuid OR "bebe_id" = ANY($${params.length}::uuid[]))`;
    }
    params.push(userId);
    return `"user_id" = $${params.length}::uuid`;
  }
  if (!misBebes.length) return 'FALSE';
  params.push(misBebes);
  return `"bebe_id" = ANY($${params.length}::uuid[])`;
}

// ---------- Healthcheck ----------
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      ok: true,
      db: 'up',
      service: 'nebuapp-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ ok: false, db: 'down', error: err.message });
  }
});

// ---------- Auth ----------
app.post('/auth/signup', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !email.includes('@')) {
      return res.status(400).json({ data: null, error: { message: 'Correo electrónico inválido' } });
    }
    if (password.length < 6) {
      return res.status(400).json({ data: null, error: { message: 'La contraseña debe tener al menos 6 caracteres' } });
    }

    const wl = await pool.query('SELECT 1 FROM whitelist WHERE lower(email) = lower($1) LIMIT 1', [email]);
    if (wl.rowCount === 0) {
      return res.status(403).json({
        data: null,
        error: { message: 'Este correo no está autorizado para registrarse.' },
      });
    }

    const dup = await pool.query('SELECT id FROM auth_users WHERE lower(email) = lower($1) LIMIT 1', [email]);
    if (dup.rowCount > 0) {
      return res.status(409).json({
        data: null,
        error: { message: 'Este correo ya está registrado. Inicia sesión con tu contraseña.' },
      });
    }

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO auth_users (email, encrypted_password, email_confirmed_at)
       VALUES ($1, $2, now())
       RETURNING id, email`,
      [email, hash]
    );
    const user = rows[0];
    const session = emitirToken(user);
    return res.status(200).json({ data: { user, session }, error: null });
  } catch (err) {
    return res.status(500).json({ data: null, error: { message: err.message } });
  }
});

app.post('/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) {
      return res.status(400).json({ data: null, error: { message: 'Invalid login credentials' } });
    }

    const { rows } = await pool.query(
      'SELECT id, email, encrypted_password FROM auth_users WHERE lower(email) = lower($1) LIMIT 1',
      [email]
    );
    if (!rows.length) {
      return res.status(401).json({ data: null, error: { message: 'Invalid login credentials' } });
    }

    const userRow = rows[0];
    // Compatibilidad con hashes bcrypt $2a$, $2b$ y $2y$ (Supabase GoTrue usa bcrypt $2a$)
    const storedHash = String(userRow.encrypted_password || '').replace(/^\$2y\$/, '$2a$');
    const ok = await bcrypt.compare(password, storedHash);
    if (!ok) {
      return res.status(401).json({ data: null, error: { message: 'Invalid login credentials' } });
    }

    const user = { id: userRow.id, email: userRow.email };
    const session = emitirToken(user);
    return res.json({ data: { user, session }, error: null });
  } catch (err) {
    return res.status(500).json({ data: null, error: { message: err.message } });
  }
});

app.get('/auth/session', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, email FROM auth_users WHERE id = $1 LIMIT 1', [req.user.id]);
    if (!rows.length) {
      return res.status(401).json({ data: { session: null }, error: { message: 'Sesión inválida' } });
    }
    const session = emitirToken(rows[0]);
    return res.json({ data: { session, user: rows[0] }, error: null });
  } catch (err) {
    return res.status(500).json({ data: null, error: { message: err.message } });
  }
});

app.post('/auth/refresh', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, email FROM auth_users WHERE id = $1 LIMIT 1', [req.user.id]);
    if (!rows.length) {
      return res.status(401).json({ data: null, error: { message: 'Sesión inválida' } });
    }
    const session = emitirToken(rows[0]);
    return res.json({ data: { session, user: rows[0] }, error: null });
  } catch (err) {
    return res.status(500).json({ data: null, error: { message: err.message } });
  }
});

app.post('/auth/logout', (_req, res) => {
  return res.json({ error: null });
});

// ---------- RPCs ----------
app.post('/rpc/:fn', async (req, res) => {
  const fn = req.params.fn;
  const body = req.body || {};

  try {
    if (fn === 'email_autorizado') {
      const correo = String(body.correo || '').trim().toLowerCase();
      if (!correo) return res.json({ data: false, error: null });
      const { rowCount } = await pool.query(
        'SELECT 1 FROM whitelist WHERE lower(email) = lower($1) LIMIT 1',
        [correo]
      );
      return res.json({ data: rowCount > 0, error: null });
    }

    if (fn === 'registrar_solicitud_acceso') {
      const {
        p_nombre_bebe,
        p_nombre_padre_1,
        p_nombre_padre_2,
        p_correo_padre_1,
        p_correo_padre_2,
      } = body;
      if (!p_nombre_bebe || !p_nombre_padre_1 || !p_nombre_padre_2 || !p_correo_padre_1 || !p_correo_padre_2) {
        return res.status(400).json({ data: null, error: { message: 'Faltan datos obligatorios en la solicitud' } });
      }
      const { rows } = await pool.query(
        `INSERT INTO solicitudes_acceso (nombre_bebe, nombre_padre_1, nombre_padre_2, correo_padre_1, correo_padre_2)
         VALUES ($1, $2, $3, lower($4), lower($5))
         RETURNING id`,
        [
          String(p_nombre_bebe).trim(),
          String(p_nombre_padre_1).trim(),
          String(p_nombre_padre_2).trim(),
          String(p_correo_padre_1).trim(),
          String(p_correo_padre_2).trim(),
        ]
      );
      return res.json({ data: rows[0].id, error: null });
    }

    if (fn === 'obtener_informe_diario_bebe') {
      const pCodigo = body.p_codigo ? String(body.p_codigo).trim() : null;
      const { rows } = await pool.query('SELECT obtener_informe_diario_bebe($1) AS res', [pCodigo]);
      return res.json({ data: rows[0]?.res || null, error: null });
    }

    // RPCs autenticados: crear_bebe y unirse_bebe
    const user = extraerUsuarioOpcional(req);
    if (!user) {
      return res.status(401).json({ data: null, error: { message: 'No autenticado' } });
    }

    if (fn === 'crear_bebe') {
      const pNombre = String(body.p_nombre || '').trim() || 'Mi bebé';
      const pRol = String(body.p_rol || '').trim();
      if (!['madre', 'padre'].includes(pRol)) {
        return res.status(400).json({ data: null, error: { message: 'Rol inválido' } });
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ex = await client.query('SELECT 1 FROM miembros WHERE user_id = $1', [user.id]);
        if (ex.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ data: null, error: { message: 'Ya estás vinculado a un bebé' } });
        }
        const codigo = crypto.randomBytes(3).toString('hex').toUpperCase();
        const { rows: bRows } = await client.query(
          'INSERT INTO bebes (nombre, codigo) VALUES ($1, $2) RETURNING *',
          [pNombre, codigo]
        );
        const bebe = bRows[0];
        await client.query(
          'INSERT INTO miembros (user_id, bebe_id, rol) VALUES ($1, $2, $3)',
          [user.id, bebe.id, pRol]
        );
        await client.query('COMMIT');
        return res.json({ data: bebe, error: null });
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }

    if (fn === 'unirse_bebe') {
      const pCodigo = String(body.p_codigo || '').trim().toUpperCase();
      const pRol = String(body.p_rol || '').trim();
      if (!['madre', 'padre'].includes(pRol)) {
        return res.status(400).json({ data: null, error: { message: 'Rol inválido' } });
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ex = await client.query('SELECT 1 FROM miembros WHERE user_id = $1', [user.id]);
        if (ex.rowCount > 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ data: null, error: { message: 'Ya estás vinculado a un bebé' } });
        }
        const { rows: bRows } = await client.query('SELECT * FROM bebes WHERE upper(codigo) = $1 LIMIT 1', [pCodigo]);
        if (!bRows.length) {
          await client.query('ROLLBACK');
          return res.status(404).json({ data: null, error: { message: 'Código no válido' } });
        }
        const bebe = bRows[0];
        const { rows: cRows } = await client.query('SELECT count(*)::int AS cnt FROM miembros WHERE bebe_id = $1', [bebe.id]);
        if (cRows[0].cnt >= 2) {
          await client.query('ROLLBACK');
          return res.status(400).json({ data: null, error: { message: 'Este bebé ya tiene a sus dos padres vinculados' } });
        }
        await client.query(
          'INSERT INTO miembros (user_id, bebe_id, rol) VALUES ($1, $2, $3)',
          [user.id, bebe.id, pRol]
        );
        await client.query('COMMIT');
        return res.json({ data: bebe, error: null });
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }

    return res.status(404).json({ data: null, error: { message: `RPC desconocido: ${fn}` } });
  } catch (err) {
    return res.status(500).json({ data: null, error: { message: err.message, code: err.code } });
  }
});

// Compatibilidad directa para scripts/informe_diario.py (misma ruta /rest/v1/rpc/obtener_informe_diario_bebe)
app.post('/rest/v1/rpc/obtener_informe_diario_bebe', async (req, res) => {
  try {
    const pCodigo = req.body?.p_codigo ? String(req.body.p_codigo).trim() : null;
    const { rows } = await pool.query('SELECT obtener_informe_diario_bebe($1) AS res', [pCodigo]);
    return res.json(rows[0]?.res || null);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Sincronización interna desde el cron informe_diario.py (solo localhost / red interna Docker o usuario autenticado)
app.post('/rpc/marcar_informe_diario_enviado', async (req, res) => {
  try {
    const ip = String(req.ip || req.socket?.remoteAddress || '');
    const esInterno = !req.headers['x-forwarded-for'] && /^(::ffff:)?(127\.|172\.|10\.|::1)/.test(ip);
    const user = extraerUsuarioOpcional(req);
    if (!esInterno && !user) {
      return res.status(403).json({ data: null, error: { message: 'Solo permitido desde el servidor interno' } });
    }
    const bebeId = String(req.body?.bebe_id || '').trim();
    const fecha = String(req.body?.fecha || '').trim();
    if (!bebeId || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return res.status(400).json({ data: null, error: { message: 'Parámetros inválidos' } });
    }
    await pool.query(
      `UPDATE bebes
       SET whatsapp_config = coalesce(whatsapp_config, '{}'::jsonb) || jsonb_build_object('ultimoInformeFecha', $2::text)
       WHERE id = $1::uuid`,
      [bebeId, fecha]
    );
    return res.json({ data: { ok: true, ultimoInformeFecha: fecha }, error: null });
  } catch (err) {
    return res.status(500).json({ data: null, error: { message: err.message } });
  }
});

// ---------- REST Genérico con Aislamiento Estricto por Bebé ----------
app.post('/rest/:tabla/query', requireAuth, async (req, res) => {
  const tabla = req.params.tabla;
  const meta = TABLAS_REST[tabla];
  if (!meta) {
    return res.status(404).json({ data: null, error: { message: `Tabla no disponible: ${tabla}` } });
  }

  try {
    const {
      op = 'select',
      select = '*',
      filters = [],
      order = null,
      limit = null,
      single = false,
      maybeSingle = false,
      values = null,
      onConflict = null,
      returning = false,
    } = req.body || {};

    const misBebes = await obtenerMisBebes(req.user.id);
    const params = [];

    if (op === 'select') {
      const colsSql = filtrarColumnasSelect(select, meta.columns);
      const rlsSql = construirAlcanceRls(meta, 'select', req.user.id, misBebes, params);
      const whereParts = [rlsSql, ...construirFiltros(filters, meta.columns, params)];

      let sql = `SELECT ${colsSql} FROM "${tabla}" WHERE ${whereParts.join(' AND ')}`;
      if (order && order.col) {
        if (!meta.columns.has(order.col)) {
          return res.status(400).json({ data: null, error: { message: `Columna de orden inválida: ${order.col}` } });
        }
        sql += ` ORDER BY "${order.col}" ${order.ascending === false ? 'DESC' : 'ASC'}`;
      }
      if (limit != null && Number.isFinite(Number(limit)) && Number(limit) > 0) {
        const lim = Math.min(1000, Math.floor(Number(limit)));
        sql += ` LIMIT ${lim}`;
      }

      const { rows } = await pool.query(sql, params);
      if (single) {
        if (rows.length !== 1) {
          return res.status(406).json({
            data: null,
            error: { message: `Se esperaba 1 fila y se obtuvieron ${rows.length}`, code: 'PGRST116' },
          });
        }
        return res.json({ data: rows[0], error: null });
      }
      if (maybeSingle) {
        return res.json({ data: rows[0] || null, error: null });
      }
      return res.json({ data: rows, error: null });
    }

    if (op === 'insert' || op === 'upsert') {
      if (meta.mode !== 'bebe_scoped') {
        return res.status(403).json({ data: null, error: { message: 'Inserción directa no permitida en esta tabla' } });
      }
      const rowsInput = Array.isArray(values) ? values : [values];
      if (!rowsInput.length || !rowsInput[0] || typeof rowsInput[0] !== 'object') {
        return res.status(400).json({ data: null, error: { message: 'Datos de inserción inválidos' } });
      }

      // Validar que cada registro pertenezca a un bebé del usuario autenticado
      for (const row of rowsInput) {
        if (!row.bebe_id || !misBebes.includes(String(row.bebe_id))) {
          return res.status(403).json({ data: null, error: { message: 'Sin permiso para escribir en este bebé' } });
        }
      }

      const cols = Object.keys(rowsInput[0]).filter((c) => meta.columns.has(c));
      if (!cols.length) {
        return res.status(400).json({ data: null, error: { message: 'Sin columnas válidas para insertar' } });
      }

      const placeholders = rowsInput.map((row) => {
        const tuple = cols.map((c) => {
          params.push(normalizarValorColumna(c, row[c], meta.jsonbCols));
          return meta.jsonbCols.has(c) ? `$${params.length}::jsonb` : `$${params.length}`;
        });
        return `(${tuple.join(', ')})`;
      });

      const colsSql = cols.map((c) => `"${c}"`).join(', ');
      let sql = `INSERT INTO "${tabla}" (${colsSql}) VALUES ${placeholders.join(', ')}`;

      if (op === 'upsert' && onConflict) {
        const cleanConflict = String(onConflict).replace(/\s+/g, '');
        if (!meta.upsertTargets || !meta.upsertTargets.has(cleanConflict)) {
          return res.status(400).json({ data: null, error: { message: `onConflict no permitido: ${cleanConflict}` } });
        }
        const conflictCols = cleanConflict.split(',').map((c) => `"${c}"`).join(', ');
        const updateSet = cols
          .filter((c) => !cleanConflict.split(',').includes(c) && c !== 'bebe_id')
          .map((c) => `"${c}" = EXCLUDED."${c}"`)
          .join(', ');
        sql += updateSet
          ? ` ON CONFLICT (${conflictCols}) DO UPDATE SET ${updateSet}`
          : ` ON CONFLICT (${conflictCols}) DO NOTHING`;
      }

      const retCols = returning ? filtrarColumnasSelect(select, meta.columns) : '*';
      sql += ` RETURNING ${retCols}`;

      const { rows } = await pool.query(sql, params);
      if (single) return res.json({ data: rows[0] || null, error: null });
      if (maybeSingle) return res.json({ data: rows[0] || null, error: null });
      return res.json({ data: rows, error: null });
    }

    if (op === 'update') {
      if (!values || typeof values !== 'object') {
        return res.status(400).json({ data: null, error: { message: 'Datos de actualización inválidos' } });
      }
      const cols = Object.keys(values).filter(
        (c) => meta.columns.has(c) && c !== 'id' && c !== 'user_id' && c !== 'created_at'
      );
      if (!cols.length) {
        return res.status(400).json({ data: null, error: { message: 'Sin columnas válidas para actualizar' } });
      }

      const setParts = cols.map((c) => {
        params.push(normalizarValorColumna(c, values[c], meta.jsonbCols));
        return meta.jsonbCols.has(c) ? `"${c}" = $${params.length}::jsonb` : `"${c}" = $${params.length}`;
      });

      const rlsSql = construirAlcanceRls(meta, 'update', req.user.id, misBebes, params);
      const whereParts = [rlsSql, ...construirFiltros(filters, meta.columns, params)];

      const retCols = returning ? filtrarColumnasSelect(select, meta.columns) : '*';
      const sql = `UPDATE "${tabla}" SET ${setParts.join(', ')} WHERE ${whereParts.join(' AND ')} RETURNING ${retCols}`;
      const { rows } = await pool.query(sql, params);

      if (single) {
        if (rows.length !== 1) {
          return res.status(406).json({
            data: null,
            error: { message: `Se esperaba 1 fila actualizada y se obtuvieron ${rows.length}`, code: 'PGRST116' },
          });
        }
        return res.json({ data: rows[0], error: null });
      }
      if (maybeSingle) return res.json({ data: rows[0] || null, error: null });
      return res.json({ data: rows, error: null });
    }

    if (op === 'delete') {
      if (meta.mode !== 'bebe_scoped') {
        return res.status(403).json({ data: null, error: { message: 'Eliminación directa no permitida en esta tabla' } });
      }
      const rlsSql = construirAlcanceRls(meta, 'delete', req.user.id, misBebes, params);
      const whereParts = [rlsSql, ...construirFiltros(filters, meta.columns, params)];
      if (whereParts.length < 2) {
        return res.status(400).json({ data: null, error: { message: 'Se requiere al menos un filtro para eliminar' } });
      }
      const sql = `DELETE FROM "${tabla}" WHERE ${whereParts.join(' AND ')} RETURNING id`;
      const { rows } = await pool.query(sql, params);
      return res.json({ data: rows, error: null });
    }

    return res.status(400).json({ data: null, error: { message: `Operación inválida: ${op}` } });
  } catch (err) {
    const status = err.status || 400;
    return res.status(status).json({
      data: null,
      error: { message: err.message, code: err.code || String(status) },
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[nebuapp-api] Escuchando en puerto ${PORT}`);
});
