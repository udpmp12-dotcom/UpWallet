-- RLS para los dispositivos registrados en Apple Wallet, y dos funciones SECURITY DEFINER para los
-- endpoints que Apple llama SIN sesion (el iPhone solo conoce el serial = id de tarjeta y el token).

GRANT SELECT, INSERT, UPDATE, DELETE ON wallet_registrations TO app_user;
--> statement-breakpoint

ALTER TABLE wallet_registrations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY tenant_isolation ON wallet_registrations
  FOR ALL TO app_user
  USING (tenant_id = app_tenant_id())
  WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint

-- Tenant de una tarjeta. Se usa solo DESPUES de verificar el token HMAC de esa tarjeta.
CREATE FUNCTION auth_tenant_id_by_card(p_card_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT tenant_id FROM cards WHERE id = p_card_id $$;
--> statement-breakpoint

-- Protocolo de Apple: "dame los pases de este dispositivo que cambiaron desde X". El dispositivo puede
-- tener pases de varios negocios, asi que la consulta cruza tenants; solo devuelve ids y fechas, y cada pase
-- se descarga luego con su propio token.
CREATE FUNCTION auth_wallet_updates(p_device text, p_since timestamptz)
  RETURNS TABLE (card_id uuid, updated_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT x.card_id, date_trunc('milliseconds', x.updated_at) FROM (
      SELECT r.card_id,
             greatest(c.created_at, coalesce(max(t.created_at), c.created_at)) AS updated_at
      FROM wallet_registrations r
      JOIN cards c ON c.id = r.card_id
      LEFT JOIN transactions t ON t.card_id = r.card_id
      WHERE r.device_id = p_device
      GROUP BY r.card_id, c.created_at
    ) x
    -- Se trunca a ms porque la etiqueta que guarda el iPhone viaja como fecha de JS (ms)
    WHERE p_since IS NULL OR date_trunc('milliseconds', x.updated_at) > p_since
  $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION auth_tenant_id_by_card(uuid), auth_wallet_updates(text, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION auth_tenant_id_by_card(uuid), auth_wallet_updates(text, timestamptz) TO app_user;
