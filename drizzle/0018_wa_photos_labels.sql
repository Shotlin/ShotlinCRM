CREATE TABLE IF NOT EXISTS "lead_avatars" (
	"lead_id" text PRIMARY KEY NOT NULL REFERENCES "leads"("id") ON DELETE cascade,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"image_base64" text,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "whatsapp_labels" (
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"label_id" text NOT NULL,
	"name" text NOT NULL,
	"color" integer DEFAULT 0 NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "whatsapp_labels_pk" PRIMARY KEY ("workspace_id","label_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "whatsapp_chat_labels" (
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"label_id" text NOT NULL,
	"remote_jid" text NOT NULL,
	CONSTRAINT "whatsapp_chat_labels_pk" PRIMARY KEY ("workspace_id","label_id","remote_jid")
);
