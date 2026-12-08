-- El dueno elige el tamano de su logo en la tarjeta y los pases: % del maximo que cabe (el logo de Apple Wallet no puede
-- pasar de 160 x 50 pt, ni el de la tarjeta web de su cuadro). 100 = como hasta hoy: los negocios existentes no cambian.
-- brand_updated_at no se toca: el valor por defecto no cambia ninguna imagen, no hace falta refrescar los pases guardados.
ALTER TABLE "tenants" ADD COLUMN "logo_scale" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_logo_scale_check" CHECK ("logo_scale" BETWEEN 40 AND 100);
