-- Aislamiento multi-tenant con Row Level Security.
--
-- Modelo de roles:
--   * dueno de las tablas (el que corre migraciones): bypasea RLS. NO usarlo en la app.
--   * app_user: rol de la app, sujeto a RLS. DATABASE_URL debe usar este rol.
-- Tras migrar, el operador habilita el login una vez:
--   ALTER ROLE app_user LOGIN PASSWORD '<secreto>';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO app_user;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON tenants TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON staff TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON sessions TO app_user;
--> statement-breakpoint

-- Tenant de la transaccion actual (la fija withTenant()). Sin valor => NULL => ninguna fila visible.
CREATE FUNCTION app_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY tenant_isolation ON tenants
  FOR ALL TO app_user
  USING (id = app_tenant_id())
  WITH CHECK (id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON staff
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON sessions
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint

-- Unicos puntos donde se necesita leer ANTES de conocer el tenant.
-- SECURITY DEFINER corre como el dueno (bypasea RLS) y solo expone lo minimo.

CREATE FUNCTION auth_tenant_id_by_slug(p_slug text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT id FROM tenants WHERE slug = p_slug $$;
--> statement-breakpoint

CREATE FUNCTION auth_owner_by_email(p_email text)
  RETURNS TABLE (id uuid, tenant_id uuid, secret_hash text, active boolean, failed_attempts integer, locked_until timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT s.id, s.tenant_id, s.secret_hash, s.active, s.failed_attempts, s.locked_until
    FROM staff s WHERE s.email = lower(p_email) AND s.role = 'owner'
  $$;
--> statement-breakpoint

CREATE FUNCTION auth_session_lookup(p_token_hash text)
  RETURNS TABLE (staff_id uuid, tenant_id uuid, role staff_role)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT s.staff_id, s.tenant_id, st.role
    FROM sessions s JOIN staff st ON st.id = s.staff_id
    WHERE s.token_hash = p_token_hash AND s.expires_at > now() AND st.active
  $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION auth_tenant_id_by_slug(text), auth_owner_by_email(text), auth_session_lookup(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION auth_tenant_id_by_slug(text), auth_owner_by_email(text), auth_session_lookup(text) TO app_user;
