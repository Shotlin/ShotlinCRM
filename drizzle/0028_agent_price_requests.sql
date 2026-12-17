CREATE TABLE IF NOT EXISTS "agent_price_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"lead_id" text NOT NULL REFERENCES "leads"("id") ON DELETE cascade,
	"requirement" text NOT NULL,
	"answer" text,
	"sent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone
);
