CREATE TABLE IF NOT EXISTS sales_profiles (
 workspace_id text NOT NULL REFERENCES workspaces(id), lead_id text PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
 facts jsonb NOT NULL DEFAULT '{}', checked_by text, checked_at timestamptz, evidence text,
 approved_by text, approved_at timestamptz, consent_at timestamptz, arjun_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sales_profiles_recent ON sales_profiles(workspace_id,updated_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sales_limits (
 workspace_id text PRIMARY KEY REFERENCES workspaces(id), daily int, monthly int, updated_by text NOT NULL, updated_at timestamptz DEFAULT now()
);
