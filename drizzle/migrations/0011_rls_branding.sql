-- tenant_logos: aislada por tenant. La lectura publica del logo pasa por el slug (auth_tenant_id_by_slug) y
-- luego por withTenant, igual que el resto de paginas publicas.
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_logos TO app_user;
--> statement-breakpoint

ALTER TABLE tenant_logos ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY tenant_isolation ON tenant_logos
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint

-- El color de marca tiene que ser un #RRGGBB valido (la app tambien lo valida; esto protege ante bugs)
ALTER TABLE tenants ADD CONSTRAINT tenants_brand_color_hex CHECK (brand_color ~ '^#[0-9a-fA-F]{6}$');
