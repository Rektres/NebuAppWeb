#!/usr/bin/env node
/* ============================================================
   NebuApp — Migración Idempotente Supabase -> VPS PostgreSQL
   Ejecuta dentro de nebuapp-api (usa el paquete `pg` ya instalado):
     docker exec -e SUPABASE_DB_URI="postgresql://..." nebuapp-api \
       node /app/scripts/migrar_desde_supabase.js
   ============================================================ */

const { Client, types } = require('pg');

// Mantener DATE como string YYYY-MM-DD exacto durante la transferencia
types.setTypeParser(1082, (v) => v);

const TABLAS_ORDEN = [
  { tabla: 'whitelist', cols: ['email'], pk: 'email' },
  {
    tabla: 'bebes',
    cols: [
      'id', 'nombre', 'foto_base64', 'paleta', 'codigo', 'fecha_nacimiento',
      'peso_kg', 'talla_cm', 'perimetro_cefalico_cm', 'sexo', 'nombre_completo',
      'apodo', 'grupo_sanguineo', 'alergias', 'rutinas', 'lata_gramos',
      'lata_abierta_en', 'latas_usadas', 'es_admin', 'wsp_desbloqueado',
      'modulos_desbloqueados', 'modulos_visibles', 'whatsapp_config', 'created_at',
    ],
    pk: 'id',
  },
  {
    tabla: 'miembros',
    cols: [
      'user_id', 'bebe_id', 'rol', 'nombre_completo', 'telefono',
      'correo_contacto', 'grupo_sanguineo', 'tutorial_inicial_completado', 'created_at',
    ],
    pk: 'user_id',
  },
  { tabla: 'tomas', cols: ['id', 'bebe_id', 'fecha_hora', 'cantidad_ml', 'created_at'], pk: 'id' },
  { tabla: 'vitaminas', cols: ['id', 'bebe_id', 'fecha_hora', 'gotas', 'created_at'], pk: 'id' },
  {
    tabla: 'vitaminas_tipos',
    cols: ['id', 'bebe_id', 'nombre', 'gotas_default', 'unidad', 'hora_sugerida', 'created_at'],
    pk: 'id',
  },
  {
    tabla: 'vitaminas_tipos_log',
    cols: ['id', 'bebe_id', 'vitamina_id', 'fecha', 'hora', 'gotas'],
    pk: 'id',
  },
  { tabla: 'panales', cols: ['id', 'bebe_id', 'fecha_hora', 'heces', 'orina', 'bristol', 'created_at'], pk: 'id' },
  { tabla: 'sueno', cols: ['id', 'bebe_id', 'inicio', 'fin', 'created_at'], pk: 'id' },
  { tabla: 'bitacora', cols: ['id', 'bebe_id', 'titulo', 'fecha', 'notas', 'created_at'], pk: 'id' },
  {
    tabla: 'juegos',
    cols: ['id', 'bebe_id', 'tipo', 'nombre', 'fecha', 'duracion_seg', 'observaciones', 'fotos', 'created_at'],
    pk: 'id',
  },
  {
    tabla: 'solicitudes_acceso',
    cols: [
      'id', 'nombre_bebe', 'nombre_padre_1', 'nombre_padre_2',
      'correo_padre_1', 'correo_padre_2', 'estado', 'created_at',
    ],
    pk: 'id',
  },
];

const TABLAS_SECUENCIA = [
  'tomas', 'vitaminas', 'vitaminas_tipos', 'vitaminas_tipos_log',
  'panales', 'sueno', 'bitacora', 'juegos', 'solicitudes_acceso',
];

const JSONB_COLS = new Set(['modulos_desbloqueados', 'modulos_visibles', 'whatsapp_config', 'fotos']);

async function getCols(client, schema, tabla) {
  const { rows } = await client.query(
    'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
    [schema, tabla]
  );
  return new Set(rows.map((r) => r.column_name));
}

async function tableExists(client, schema, tabla) {
  const { rowCount } = await client.query(
    'SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = $2',
    [schema, tabla]
  );
  return rowCount > 0;
}

function serializeVal(col, val) {
  if (val === null || val === undefined) return null;
  if (JSONB_COLS.has(col)) return typeof val === 'string' ? val : JSON.stringify(val);
  return val;
}

async function main() {
  const srcUri = process.env.SUPABASE_DB_URI;
  const dstUri = process.env.DATABASE_URL;
  if (!srcUri || !dstUri) {
    console.error('[ERROR] Faltan SUPABASE_DB_URI o DATABASE_URL');
    process.exit(1);
  }

  const src = new Client({ connectionString: srcUri, ssl: { rejectUnauthorized: false } });
  const dst = new Client({ connectionString: dstUri });

  await src.connect();
  await dst.connect();
  console.log('Conectado a Supabase (origen) y VPS PostgreSQL (destino).');

  const resumen = [];

  try {
    await dst.query('BEGIN');

    // 1. Usuarios auth.users -> auth_users (mismo UUID y mismo hash bcrypt)
    const { rows: users } = await src.query(`
      SELECT id, email, encrypted_password, email_confirmed_at, created_at, updated_at
      FROM auth.users
      WHERE email IS NOT NULL AND encrypted_password IS NOT NULL
    `);
    for (const u of users) {
      await dst.query(
        `INSERT INTO auth_users (id, email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, lower($2), $3, coalesce($4, now()), coalesce($5, now()), coalesce($6, now()))
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           encrypted_password = EXCLUDED.encrypted_password,
           updated_at = EXCLUDED.updated_at`,
        [u.id, u.email, u.encrypted_password, u.email_confirmed_at, u.created_at, u.updated_at]
      );
    }
    const { rows: uDst } = await dst.query('SELECT count(*)::int AS c FROM auth_users');
    resumen.push(['auth_users', users.length, uDst[0].c]);

    // 2. Tablas public.*
    for (const item of TABLAS_ORDEN) {
      const { tabla, cols: colsEsp, pk } = item;
      if (!(await tableExists(src, 'public', tabla))) {
        resumen.push([tabla, 0, 0]);
        continue;
      }
      const colsSrc = await getCols(src, 'public', tabla);
      const colsDst = await getCols(dst, 'public', tabla);
      const cols = colsEsp.filter((c) => colsSrc.has(c) && colsDst.has(c));

      const colsSql = cols.map((c) => `"${c}"`).join(', ');
      const { rows } = await src.query(`SELECT ${colsSql} FROM public."${tabla}"`);

      const placeholders = cols.map((c, idx) => (JSONB_COLS.has(c) ? `$${idx + 1}::jsonb` : `$${idx + 1}`)).join(', ');
      const updCols = cols.filter((c) => c !== pk);
      const conflictSql = updCols.length
        ? `ON CONFLICT ("${pk}") DO UPDATE SET ${updCols.map((c) => `"${c}" = EXCLUDED."${c}"`).join(', ')}`
        : `ON CONFLICT ("${pk}") DO NOTHING`;

      const insertSql = `INSERT INTO public."${tabla}" (${colsSql}) VALUES (${placeholders}) ${conflictSql}`;
      for (const r of rows) {
        const vals = cols.map((c) => serializeVal(c, r[c]));
        await dst.query(insertSql, vals);
      }
      const { rows: dCnt } = await dst.query(`SELECT count(*)::int AS c FROM public."${tabla}"`);
      resumen.push([tabla, rows.length, dCnt[0].c]);
    }

    // 3. Sincronizar secuencias IDENTITY
    for (const tabla of TABLAS_SECUENCIA) {
      await dst.query(`
        SELECT setval(
          pg_get_serial_sequence('public.${tabla}', 'id'),
          GREATEST((SELECT COALESCE(MAX(id), 1) FROM public."${tabla}"), 1),
          (SELECT COUNT(*) > 0 FROM public."${tabla}")
        )
      `);
    }

    await dst.query('COMMIT');

    console.log('\nMIGRACION_OK');
    console.log('Tabla                    | Supabase |      VPS | Estado');
    console.log('--------------------------------------------------------');
    let ok = true;
    for (const [t, sc, dc] of resumen) {
      const match = dc >= sc;
      if (!match) ok = false;
      console.log(`${t.padEnd(24)} | ${String(sc).padStart(8)} | ${String(dc).padStart(8)} | ${match ? 'OK' : 'DIFF'}`);
    }
    process.exit(ok ? 0 : 2);
  } catch (err) {
    await dst.query('ROLLBACK');
    console.error('[MIGRACION_ERROR]', err.message);
    process.exit(1);
  } finally {
    await src.end().catch(() => {});
    await dst.end().catch(() => {});
  }
}

main();
