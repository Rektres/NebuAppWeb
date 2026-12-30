/* ============================================================
   NebuAppWeb — Cliente API Propio (Backend Self-Hosted en VPS)
   Interfaz 100% compatible con el flujo de auth, tablas y RPCs
   de NebuAppWeb, sin dependencias externas ni SDK de Supabase.
   ============================================================ */

(function () {
  const SESSION_STORAGE_KEY = 'nebu_vps_session_v1';

  function leerSesionGuardada() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.access_token || !parsed.user?.id) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function guardarSesion(session) {
    try {
      if (session && session.access_token) {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {}
  }

  function createVpsClient(baseUrl) {
    const apiBase = String(baseUrl || '').replace(/\/+$/, '');
    let currentSession = leerSesionGuardada();
    const authListeners = new Set();

    function notificarAuth(evento, session) {
      for (const cb of authListeners) {
        try {
          cb(evento, session);
        } catch (e) {
          console.error('[vps-client] Error en onAuthStateChange listener:', e);
        }
      }
    }

    async function apiFetch(path, { method = 'POST', body = null, auth = true } = {}) {
      const headers = { 'Content-Type': 'application/json' };
      if (auth && currentSession?.access_token) {
        headers.Authorization = `Bearer ${currentSession.access_token}`;
      }
      const opts = { method, headers };
      if (body !== null && method !== 'GET') {
        opts.body = JSON.stringify(body);
      }

      let res;
      try {
        res = await fetch(`${apiBase}${path}`, opts);
      } catch (err) {
        return { data: null, error: { message: err?.message || 'Failed to fetch', code: 'NETWORK' } };
      }

      let json = null;
      try {
        json = await res.json();
      } catch {
        if (!res.ok) {
          return { data: null, error: { message: `HTTP ${res.status}`, code: String(res.status) } };
        }
        return { data: null, error: null };
      }

      if (res.status === 401 && auth && currentSession) {
        currentSession = null;
        guardarSesion(null);
        notificarAuth('SIGNED_OUT', null);
      }

      if (json && typeof json === 'object' && ('data' in json || 'error' in json)) {
        return { data: json.data ?? null, error: json.error ?? null };
      }
      if (!res.ok) {
        return { data: null, error: { message: json?.message || `HTTP ${res.status}`, code: String(res.status) } };
      }
      return { data: json, error: null };
    }

    class QueryBuilder {
      constructor(tabla) {
        this.tabla = tabla;
        this.payload = {
          op: 'select',
          select: '*',
          filters: [],
          order: null,
          limit: null,
          single: false,
          maybeSingle: false,
          values: null,
          onConflict: null,
          returning: false,
        };
      }

      select(cols = '*') {
        this.payload.select = cols || '*';
        if (this.payload.op !== 'select') {
          this.payload.returning = true;
        }
        return this;
      }

      insert(values) {
        this.payload.op = 'insert';
        this.payload.values = values;
        return this;
      }

      upsert(values, opts = {}) {
        this.payload.op = 'upsert';
        this.payload.values = values;
        this.payload.onConflict = opts?.onConflict || null;
        return this;
      }

      update(values) {
        this.payload.op = 'update';
        this.payload.values = values;
        return this;
      }

      delete() {
        this.payload.op = 'delete';
        return this;
      }

      eq(col, val) {
        this.payload.filters.push({ col, op: 'eq', val });
        return this;
      }

      neq(col, val) {
        this.payload.filters.push({ col, op: 'neq', val });
        return this;
      }

      gte(col, val) {
        this.payload.filters.push({ col, op: 'gte', val });
        return this;
      }

      gt(col, val) {
        this.payload.filters.push({ col, op: 'gt', val });
        return this;
      }

      lte(col, val) {
        this.payload.filters.push({ col, op: 'lte', val });
        return this;
      }

      lt(col, val) {
        this.payload.filters.push({ col, op: 'lt', val });
        return this;
      }

      order(col, opts = {}) {
        this.payload.order = { col, ascending: opts?.ascending !== false };
        return this;
      }

      limit(n) {
        this.payload.limit = n;
        return this;
      }

      single() {
        this.payload.single = true;
        this.payload.maybeSingle = false;
        return this;
      }

      maybeSingle() {
        this.payload.maybeSingle = true;
        this.payload.single = false;
        return this;
      }

      async execute() {
        return apiFetch(`/rest/${encodeURIComponent(this.tabla)}/query`, {
          method: 'POST',
          body: this.payload,
          auth: true,
        });
      }

      then(resolve, reject) {
        return this.execute().then(resolve, reject);
      }

      catch(reject) {
        return this.execute().catch(reject);
      }

      finally(cb) {
        return this.execute().finally(cb);
      }
    }

    const auth = {
      async signInWithPassword({ email, password }) {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: { email, password },
          auth: false,
        });
        if (!res.error && res.data?.session) {
          currentSession = res.data.session;
          guardarSesion(currentSession);
          notificarAuth('SIGNED_IN', currentSession);
        }
        return res;
      },

      async signUp({ email, password }) {
        const res = await apiFetch('/auth/signup', {
          method: 'POST',
          body: { email, password },
          auth: false,
        });
        if (!res.error && res.data?.session) {
          currentSession = res.data.session;
          guardarSesion(currentSession);
          notificarAuth('SIGNED_IN', currentSession);
        }
        return res;
      },

      async signOut() {
        await apiFetch('/auth/logout', { method: 'POST', body: {}, auth: true });
        currentSession = null;
        guardarSesion(null);
        notificarAuth('SIGNED_OUT', null);
        return { error: null };
      },

      async getSession() {
        if (!currentSession?.access_token) {
          return { data: { session: null }, error: null };
        }
        const res = await apiFetch('/auth/session', { method: 'GET', auth: true });
        if (!res.error && res.data?.session) {
          currentSession = res.data.session;
          guardarSesion(currentSession);
          return { data: { session: currentSession }, error: null };
        }
        if (res.error?.code === 'NETWORK') {
          // Si hay pérdida momentánea de red, mantener sesión local sin desloguear
          return { data: { session: currentSession }, error: null };
        }
        currentSession = null;
        guardarSesion(null);
        return { data: { session: null }, error: res.error };
      },

      onAuthStateChange(callback) {
        authListeners.add(callback);
        // Validar sesión guardada al suscribirse (equivalente a INITIAL_SESSION en Supabase)
        Promise.resolve().then(async () => {
          const { data } = await auth.getSession();
          callback('INITIAL_SESSION', data?.session || null);
        });
        return {
          data: {
            subscription: {
              unsubscribe: () => authListeners.delete(callback),
            },
          },
        };
      },
    };

    return {
      apiBase,
      auth,
      from(tabla) {
        return new QueryBuilder(tabla);
      },
      async rpc(fnName, params = {}) {
        return apiFetch(`/rpc/${encodeURIComponent(fnName)}`, {
          method: 'POST',
          body: params || {},
          auth: true,
        });
      },
    };
  }

  window.createVpsClient = createVpsClient;
})();
