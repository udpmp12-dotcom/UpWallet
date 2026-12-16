CREATE TABLE "password_resets" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "password_resets_staff_idx" ON "password_resets" USING btree ("staff_id");--> statement-breakpoint

-- RLS igual que el resto: la app solo ve y crea los enlaces de SU negocio
GRANT SELECT, INSERT, DELETE ON password_resets TO app_user;
--> statement-breakpoint
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON password_resets
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint

-- Canjear el enlace: al abrirlo solo se conoce el token (no el negocio), asi que corre como el dueno de las tablas.
-- En UNA sola sentencia: borra el enlace vigente (un solo uso), cambia la contrasena del dueno activo, quita el bloqueo
-- por intentos fallidos y cierra todas sus sesiones abiertas. Devuelve false si el enlace no existe, ya se uso o vencio.
CREATE FUNCTION auth_password_reset_consume(p_token_hash text, p_secret_hash text) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_staff uuid;
BEGIN
  DELETE FROM password_resets WHERE token_hash = p_token_hash AND expires_at > now() RETURNING staff_id INTO v_staff;
  IF v_staff IS NULL THEN RETURN false; END IF;

  UPDATE staff SET secret_hash = p_secret_hash, failed_attempts = 0, locked_until = NULL
    WHERE id = v_staff AND role = 'owner' AND active;
  IF NOT FOUND THEN RETURN false; END IF;

  DELETE FROM sessions WHERE staff_id = v_staff;
  DELETE FROM password_resets WHERE staff_id = v_staff;
  RETURN true;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION auth_password_reset_consume(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION auth_password_reset_consume(text, text) TO app_user;
