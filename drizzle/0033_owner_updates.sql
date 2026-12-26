CREATE TABLE IF NOT EXISTS owner_updates (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  batch_key text,
  PRIMARY KEY (workspace_id,lead_id,event_key)
);
