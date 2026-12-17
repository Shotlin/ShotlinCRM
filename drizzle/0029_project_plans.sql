CREATE TABLE IF NOT EXISTS project_plans (
 project_id text PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
 monthly integer NOT NULL CHECK(monthly > 0),
 purchase integer NOT NULL CHECK(purchase > 0),
 gst integer NOT NULL CHECK(gst BETWEEN 0 AND 28),
 history jsonb NOT NULL DEFAULT '[]'::jsonb
);
