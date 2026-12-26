CREATE TABLE IF NOT EXISTS automation_costs (
 workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 kind text NOT NULL,
 event_id text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 facts jsonb NOT NULL,
 PRIMARY KEY (workspace_id,kind,event_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_costs_period_idx ON automation_costs(workspace_id,occurred_at);
