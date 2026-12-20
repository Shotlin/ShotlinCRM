ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "auto_sign_documents" boolean NOT NULL DEFAULT true;--> statement-breakpoint
ALTER TABLE "deal_documents" ADD COLUMN IF NOT EXISTS "unsigned_file_key" text;--> statement-breakpoint
ALTER TABLE "deal_documents" ADD COLUMN IF NOT EXISTS "company_signed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deal_documents" ADD COLUMN IF NOT EXISTS "company_signed_by" text NOT NULL DEFAULT '';
