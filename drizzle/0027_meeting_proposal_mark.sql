ALTER TABLE "agent_meetings" ADD COLUMN IF NOT EXISTS "proposal" text;--> statement-breakpoint
ALTER TABLE "agent_meetings" DROP COLUMN IF EXISTS "proposal_id";
