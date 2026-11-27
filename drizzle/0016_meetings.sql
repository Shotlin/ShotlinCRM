CREATE TABLE "meetings" (
  "id" text PRIMARY KEY,
  "workspace_id" text NOT NULL REFERENCES "workspaces" ("id") ON DELETE CASCADE,
  "lead_id" text NOT NULL REFERENCES "leads" ("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "provider_id" text NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "state" text NOT NULL DEFAULT 'open',
  "invite_expires_at" timestamptz NOT NULL,
  "invite_revoked_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "meetings_workspace_lead_idx" ON "meetings" ("workspace_id", "lead_id", "created_at");
--> statement-breakpoint
CREATE TABLE "meeting_guests" (
  "secret_hash" text PRIMARY KEY,
  "meeting_id" text NOT NULL REFERENCES "meetings" ("id") ON DELETE CASCADE,
  "id" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "state" text NOT NULL DEFAULT 'waiting',
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "meeting_guests_lobby_idx" ON "meeting_guests" ("meeting_id", "state", "expires_at");
--> statement-breakpoint
CREATE TABLE "meeting_recordings" (
  "id" text PRIMARY KEY,
  "meeting_id" text NOT NULL REFERENCES "meetings" ("id") ON DELETE CASCADE,
  "state" text NOT NULL,
  "object_key" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "meeting_recordings_meeting_idx" ON "meeting_recordings" ("meeting_id", "created_at");
