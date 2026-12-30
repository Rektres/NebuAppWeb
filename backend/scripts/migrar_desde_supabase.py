#!/usr/bin/env python3
"""
NebuApp — Migración Idempotente de Datos desde Supabase hacia PostgreSQL en VPS
Copia auth.users (con hashes bcrypt y UUIDs intactos) + las 12 tablas public.*
y sincroniza todas las secuencias IDENTITY para no perder continuidad.

Uso en la VPS (dentro de /home/matteo_admin/nebuapp-backend):
  python3 scripts/migrar_desde_supabase.py \
    --source "postgresql://postgres.<ref>:<password>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres" \
    --target "postgresql://nebuapp:<vps_pg_pass>@127.0.0.1:5434/nebuapp"
"""

import argparse
import json
import os
import sys

try:
    import psycopg2
    import psycopg2.extras
except ImportError:
    print("Error: falta psycopg2. Instala con: pip install psycopg2-binary", file=sys.stderr)
    sys.exit(1)


TABLAS_ORDEN = [
    ("whitelist", ["email"], "email"),
    (
        "bebes",
        [
            "id", "nombre", "foto_base64", "paleta", "codigo", "fecha_nacimiento",
            "peso_kg", "talla_cm", "perimetro_cefalico_cm", "sexo", "nombre_completo",
            "apodo", "grupo_sanguineo", "alergias", "rutinas", "lata_gramos",
            "lata_abierta_en", "latas_usadas", "es_admin", "wsp_desbloqueado",
            "modulos_desbloqueados", "modulos_visibles", "whatsapp_config", "created_at",
        ],
        "id",
    ),
    (
        "miembros",
        [
            "user_id", "bebe_id", "rol", "nombre_completo", "telefono",
            "correo_contacto", "grupo_sanguineo", "tutorial_inicial_completado", "created_at",
        ],
        "user_id",
    ),
    ("tomas", ["id", "bebe_id", "fecha_hora", "cantidad_ml", "created_at"], "id"),
    ("vitaminas", ["id", "bebe_id", "fecha_hora", "gotas", "created_at"], "id"),
    (
        "vitaminas_tipos",
        ["id", "bebe_id", "nombre", "gotas_default", "unidad", "hora_sugerida", "created_at"],
        "id",
    ),
    (
        "vitaminas_tipos_log",
        ["id", "bebe_id", "vitamina_id", "fecha", "hora", "gotas"],
        "id",
    ),
    ("panales", ["id", "bebe_id", "fecha_hora", "heces", "orina", "bristol", "created_at"], "id"),
    ("sueno", ["id", "bebe_id", "inicio", "fin", "created_at"], "id"),
    ("bitacora", ["id", "bebe_id", "titulo", "fecha", "notas", "created_at"], "id"),
    (
        "juegos",
        ["id", "bebe_id", "tipo", "nombre", "fecha", "duracion_seg", "observaciones", "fotos", "created_at"],
        "id",
    ),
    (
        "solicitudes_acceso",
        [
            "id", "nombre_bebe", "nombre_padre_1", "nombre_padre_2",
            "correo_padre_1", "correo_padre_2", "estado", "created_at",
        ],
        "id",
    ),
]

TABLAS_CON_SECUENCIA = [
    "tomas",
    "vitaminas",
    "vitaminas_tipos",
    "vitaminas_tipos_log",
    "panales",
    "sueno",
    "bitacora",
    "juegos",
    "solicitudes_acceso",
]

JSONB_COLS = {"modulos_desbloqueados", "modulos_visibles", "whatsapp_config", "fotos"}


def obtener_columnas_existentes(cur, schema, tabla):
    cur.execute(
        """
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = %s AND table_name = %s
        """,
        (schema, tabla),
    )
    return {r[0] for r in cur.fetchall()}


def tabla_existe(cur, schema, tabla):
    cur.execute(
        """
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = %s AND table_name = %s
        """,
        (schema, tabla),
    )
    return cur.fetchone() is not None


def serializar_valor(col, val):
    if val is None:
        return None
    if col in JSONB_COLS and not isinstance(val, str):
        return json.dumps(val, ensure_ascii=False)
    return val


def migrar(source_uri, target_uri):
    print("🔌 Conectando a Supabase (origen) y VPS PostgreSQL (destino)...")
    src = psycopg2.connect(source_uri)
    dst = psycopg2.connect(target_uri)
    src.set_session(readonly=True)

    resumen = []

    try:
        sc = src.cursor()
        dc = dst.cursor()

        # 1. Migrar auth.users -> auth_users (preservando UUID y bcrypt hash)
        print("👤 Migrando usuarios (auth.users -> auth_users)...")
        sc.execute(
            """
            SELECT id, email, encrypted_password, email_confirmed_at, created_at, updated_at
            FROM auth.users
            WHERE email IS NOT NULL AND encrypted_password IS NOT NULL
            """
        )
        users = sc.fetchall()
        for row in users:
            dc.execute(
                """
                INSERT INTO auth_users (id, email, encrypted_password, email_confirmed_at, created_at, updated_at)
                VALUES (%s, lower(%s), %s, coalesce(%s, now()), coalesce(%s, now()), coalesce(%s, now()))
                ON CONFLICT (id) DO UPDATE SET
                  email = EXCLUDED.email,
                  encrypted_password = EXCLUDED.encrypted_password,
                  updated_at = EXCLUDED.updated_at
                """,
                row,
            )
        dc.execute("SELECT count(*) FROM auth_users")
        cnt_dst_users = dc.fetchone()[0]
        resumen.append(("auth_users", len(users), cnt_dst_users))

        # 2. Migrar todas las tablas public.* en orden de integridad referencial
        for tabla, cols_esperadas, pk_col in TABLAS_ORDEN:
            if not tabla_existe(sc, "public", tabla):
                print(f"  ⚠️ Tabla public.{tabla} no existe en origen, omitiendo.")
                resumen.append((tabla, 0, 0))
                continue

            cols_src = obtener_columnas_existentes(sc, "public", tabla)
            cols_dst = obtener_columnas_existentes(dc, "public", tabla)
            cols = [c for c in cols_esperadas if c in cols_src and c in cols_dst]

            cols_sql = ", ".join(f'"{c}"' for c in cols)
            sc.execute(f'SELECT {cols_sql} FROM public."{tabla}"')
            rows = sc.fetchall()

            placeholders = ", ".join(
                "%s::jsonb" if c in JSONB_COLS else "%s" for c in cols
            )
            upd_cols = [c for c in cols if c != pk_col]
            if upd_cols:
                upd_sql = ", ".join(f'"{c}" = EXCLUDED."{c}"' for c in upd_cols)
                conflict_sql = f'ON CONFLICT ("{pk_col}") DO UPDATE SET {upd_sql}'
            else:
                conflict_sql = f'ON CONFLICT ("{pk_col}") DO NOTHING'

            insert_sql = f'INSERT INTO public."{tabla}" ({cols_sql}) VALUES ({placeholders}) {conflict_sql}'

            for r in rows:
                vals = [serializar_valor(c, v) for c, v in zip(cols, r)]
                dc.execute(insert_sql, vals)

            dc.execute(f'SELECT count(*) FROM public."{tabla}"')
            cnt_dst = dc.fetchone()[0]
            resumen.append((tabla, len(rows), cnt_dst))
            print(f"  ✓ {tabla}: origen={len(rows)} -> destino={cnt_dst}")

        # 3. Sincronizar secuencias IDENTITY para evitar colisiones en nuevos registros
        print("🔢 Sincronizando secuencias PostgreSQL...")
        for tabla in TABLAS_CON_SECUENCIA:
            dc.execute(
                f"""
                SELECT setval(
                  pg_get_serial_sequence('public.{tabla}', 'id'),
                  GREATEST((SELECT COALESCE(MAX(id), 1) FROM public."{tabla}"), 1),
                  (SELECT COUNT(*) > 0 FROM public."{tabla}")
                )
                """
            )

        dst.commit()
        print("\n✅ MIGRACIÓN COMPLETADA CON ÉXITO\n")
        print(f"{'Tabla':24s} | {'Supabase':>8s} | {'VPS':>8s} | Estado")
        print("-" * 56)
        todo_ok = True
        for t, s_cnt, d_cnt in resumen:
            ok = d_cnt >= s_cnt
            if not ok:
                todo_ok = False
            print(f"{t:24s} | {s_cnt:8d} | {d_cnt:8d} | {'OK' if ok else 'DIFERENCIA'}")
        sys.exit(0 if todo_ok else 2)

    except Exception as e:
        dst.rollback()
        print(f"\n❌ Error durante la migración (rollback aplicado): {e}", file=sys.stderr)
        sys.exit(1)
    finally:
        src.close()
        dst.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Migrar NebuApp de Supabase a VPS PostgreSQL")
    parser.add_argument("--source", default=os.environ.get("SUPABASE_DB_URI"), help="PostgreSQL URI de Supabase")
    parser.add_argument("--target", default=os.environ.get("VPS_DB_URI"), help="PostgreSQL URI de destino en VPS")
    args = parser.parse_args()
    if not args.source or not args.target:
        parser.error("Debes proporcionar --source y --target (o variables SUPABASE_DB_URI / VPS_DB_URI)")
    migrar(args.source, args.target)
