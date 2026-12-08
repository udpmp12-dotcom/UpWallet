-- Ledger append-only: app_user solo puede leer e insertar. Sin UPDATE ni DELETE a nivel de permisos,
-- un bug o un empleado malicioso no puede reescribir el historial. (El borrado en cascada al eliminar
-- una tarjeta lo ejecuta Postgres con los permisos del dueno de la tabla.)

GRANT SELECT, INSERT ON transactions TO app_user;
--> statement-breakpoint

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY tenant_isolation ON transactions
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
