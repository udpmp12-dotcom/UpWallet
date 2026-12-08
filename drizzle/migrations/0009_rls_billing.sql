-- subscriptions: aislada por tenant como el resto. Sin DELETE: la fila de un negocio solo desaparece con el negocio.
GRANT SELECT, INSERT, UPDATE ON subscriptions TO app_user;
--> statement-breakpoint

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY tenant_isolation ON subscriptions
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint

-- stripe_events: registro global de ids ya procesados (sin datos de negocio, sin RLS). Append-only.
GRANT SELECT, INSERT ON stripe_events TO app_user;
