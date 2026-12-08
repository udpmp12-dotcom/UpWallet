-- Tarjeta con plantilla unica (v4). Los pases de Wallet ya guardados deben enterarse cuando cambia el diseno, y hasta
-- hoy solo "cambiaban" con un movimiento. Dos fechas nuevas entran al calculo de auth_wallet_updates:
--  - programs.updated_at: ultimo cambio de reglas o textos de la tarjeta
--  - tenants.brand_updated_at: ultimo cambio de color o logo
-- Al agregarlas con DEFAULT now(), TODAS las filas existentes quedan con la fecha de esta migracion: con el despliegue,
-- cada pase guardado se descarga de nuevo con el diseno nuevo (strip incluido). Un cambio futuro de la plantilla se
-- publica con otra migracion de datos: UPDATE programs SET updated_at = now().
ALTER TABLE "programs" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "brand_updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint

-- Misma firma y permisos que en 0007: solo cambia el calculo de la fecha
CREATE OR REPLACE FUNCTION auth_wallet_updates(p_device text, p_since timestamptz)
  RETURNS TABLE (card_id uuid, updated_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT x.card_id, date_trunc('milliseconds', x.updated_at) FROM (
      SELECT r.card_id,
             greatest(c.created_at, coalesce(max(t.created_at), c.created_at), pr.updated_at, tn.brand_updated_at) AS updated_at
      FROM wallet_registrations r
      JOIN cards c ON c.id = r.card_id
      JOIN programs pr ON pr.id = c.program_id
      JOIN tenants tn ON tn.id = c.tenant_id
      LEFT JOIN transactions t ON t.card_id = r.card_id
      WHERE r.device_id = p_device
      GROUP BY r.card_id, c.created_at, pr.updated_at, tn.brand_updated_at
    ) x
    -- Se trunca a ms porque la etiqueta que guarda el iPhone viaja como fecha de JS (ms)
    WHERE p_since IS NULL OR date_trunc('milliseconds', x.updated_at) > p_since
  $$;
