CREATE TABLE IF NOT EXISTS "agent_meetings" (
  "lead_id" text PRIMARY KEY REFERENCES "leads"("id") ON DELETE CASCADE,
  "workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "at" timestamp with time zone NOT NULL,
  "brief" text NOT NULL DEFAULT '',
  "reminded_at" timestamp with time zone
);
