CREATE TABLE IF NOT EXISTS "payment_claims" (
  "id" serial PRIMARY KEY,
  "workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
  "lead_id" text NOT NULL REFERENCES "leads"("id") ON DELETE cascade,
  "message_id" text NOT NULL UNIQUE,
  "amount" integer NOT NULL DEFAULT 0,
  "utr" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'pending',
  "decided_by" text NOT NULL DEFAULT '',
  "invoice_id" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "decided_at" timestamp with time zone
);
