ALTER TABLE "agent_meetings" ADD COLUMN IF NOT EXISTS "outcome" text;--> statement-breakpoint
ALTER TABLE "agent_meetings" ADD COLUMN IF NOT EXISTS "outcome_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_meetings" ADD COLUMN IF NOT EXISTS "outcome_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_meetings" ADD COLUMN IF NOT EXISTS "proposal_id" text;
