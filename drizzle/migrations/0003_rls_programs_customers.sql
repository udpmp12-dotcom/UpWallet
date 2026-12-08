-- RLS y permisos para programs, customers y cards (mismo patron que 0001_rls.sql).

GRANT SELECT, INSERT, UPDATE ON programs TO app_user;
--> statement-breakpoint
-- DELETE en customers/cards: derecho de borrado de datos personales
GRANT SELECT, INSERT, UPDATE, DELETE ON customers TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON cards TO app_user;
--> statement-breakpoint

ALTER TABLE programs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE cards ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY tenant_isolation ON programs
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON customers
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON cards
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
