-- Color de marca por defecto: negro puro (antes #1e1e1e). Solo cambia el valor de los negocios NUEVOS: los que ya existen
-- conservan su color (cambiarlo movería brand_updated_at y refrescaría todos los pases guardados sin que el dueño lo pidiera).
ALTER TABLE "tenants" ALTER COLUMN "brand_color" SET DEFAULT '#000000';
