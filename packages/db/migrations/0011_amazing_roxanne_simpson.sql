CREATE TABLE "portal"."local_mine" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "local_mine_name_rule" CHECK ("name" ~ '^[A-Za-z0-9._+-]{1,40}$')
);
--> statement-breakpoint
CREATE TABLE "portal"."local_services" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"label" text,
	"port" integer NOT NULL,
	"cwd" text NOT NULL,
	"cmd" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"health" text,
	"env" jsonb,
	"autostart" jsonb,
	"note" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "local_services_name_rule" CHECK ("name" ~ '^[a-z0-9][a-z0-9-]{0,40}$' and "name" !~ '^(con|prn|aux|nul|com[1-9]|lpt[1-9])$'),
	CONSTRAINT "local_services_label_len" CHECK ("label" is null or char_length("label") between 1 and 60),
	CONSTRAINT "local_services_port_range" CHECK ("port" between 1 and 65535),
	CONSTRAINT "local_services_cwd_len" CHECK (char_length("cwd") between 1 and 1024),
	CONSTRAINT "local_services_cmd_object" CHECK (jsonb_typeof("cmd") = 'object'),
	CONSTRAINT "local_services_health_path" CHECK ("health" is null or ("health" like '/%' and char_length("health") <= 256)),
	CONSTRAINT "local_services_env_object" CHECK ("env" is null or jsonb_typeof("env") = 'object'),
	CONSTRAINT "local_services_autostart_object" CHECK ("autostart" is null or jsonb_typeof("autostart") = 'object'),
	CONSTRAINT "local_services_note_len" CHECK (char_length("note") <= 200),
	CONSTRAINT "local_services_version_min" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "local_mine_name_unique" ON "portal"."local_mine" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "local_services_name_unique" ON "portal"."local_services" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "local_services_port_unique" ON "portal"."local_services" USING btree ("port");--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code의 psql)은 이 두 표를 읽지 못한다 (docs/security/security-services-db.md S3, 이슈 #120).
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES · SEQUENCES TO code)이 새 portal 표 · 시퀀스를 곧바로 읽게 하므로 여기서 거둔다. 표를 다시 만드는 마이그레이션마다 다시
REVOKE ALL ON "portal"."local_services" FROM code;
--> statement-breakpoint
REVOKE ALL ON "portal"."local_mine" FROM code;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE "portal"."local_services_id_seq" FROM code;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE "portal"."local_mine_id_seq" FROM code;