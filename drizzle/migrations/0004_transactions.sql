CREATE TYPE "public"."transaction_type" AS ENUM('stamp', 'redeem', 'adjust');
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"type" "transaction_type" NOT NULL,
	"amount" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_tenant_idem_uq" UNIQUE("tenant_id","idempotency_key"),
	CONSTRAINT "transactions_amount_sign" CHECK (("transactions"."type" = 'stamp' and "transactions"."amount" > 0) or ("transactions"."type" = 'redeem' and "transactions"."amount" < 0) or ("transactions"."type" = 'adjust' and "transactions"."amount" <> 0))
);
--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_id_tenant_uq" UNIQUE("id","tenant_id");
--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_id_tenant_uq" UNIQUE("id","tenant_id");
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_card_tenant_fk" FOREIGN KEY ("card_id","tenant_id") REFERENCES "public"."cards"("id","tenant_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_staff_tenant_fk" FOREIGN KEY ("staff_id","tenant_id") REFERENCES "public"."staff"("id","tenant_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "transactions_card_idx" ON "transactions" USING btree ("tenant_id","card_id","created_at");
