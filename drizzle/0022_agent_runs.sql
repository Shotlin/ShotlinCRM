CREATE TABLE IF NOT EXISTS "agent_runs" (
  "id" text PRIMARY KEY,
  "workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "lead_id" text NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
  "message_id" text NOT NULL,
  "mode" text NOT NULL,
  "status" text NOT NULL,
  "question" text NOT NULL DEFAULT '',
  "reply" text NOT NULL DEFAULT '',
  "lead_group" text,
  "handover" boolean NOT NULL DEFAULT false,
  "reason" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "agent_runs_message_uidx" ON "agent_runs" ("workspace_id", "message_id");
CREATE INDEX IF NOT EXISTS "agent_runs_lead_idx" ON "agent_runs" ("lead_id", "created_at");
