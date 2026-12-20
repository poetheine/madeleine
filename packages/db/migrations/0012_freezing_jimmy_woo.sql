CREATE TABLE "portal"."local_builtin_overrides" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text,
	"cwd" text,
	"cmd" jsonb,
	"env" jsonb,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "local_builtin_overrides_key_rule" CHECK ("key" in ('builtin.author-web', 'builtin.author-api', 'builtin.team-web', 'builtin.team-api', 'builtin.docs')),
	CONSTRAINT "local_builtin_overrides_label_len" CHECK ("label" is null or char_length("label") between 1 and 60),
	CONSTRAINT "local_builtin_overrides_cwd_len" CHECK ("cwd" is null or char_length("cwd") between 1 and 1024),
	CONSTRAINT "local_builtin_overrides_cmd_object" CHECK ("cmd" is null or jsonb_typeof("cmd") = 'object'),
	CONSTRAINT "local_builtin_overrides_env_object" CHECK ("env" is null or jsonb_typeof("env") = 'object'),
	CONSTRAINT "local_builtin_overrides_note_len" CHECK ("note" is null or char_length("note") between 1 and 200),
	CONSTRAINT "local_builtin_overrides_not_empty" CHECK (num_nonnulls("label", "cwd", "cmd", "env", "note") > 0),
	CONSTRAINT "local_builtin_overrides_version_min" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "local_builtin_overrides_key_unique" ON "portal"."local_builtin_overrides" USING btree ("key");--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code의 psql)은 이 표를 읽지 못한다 (docs/security/security-services-db.md S3 · 12절 정할 것 28, 이슈 #120).
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES · SEQUENCES TO code)이 새 portal 표 · 시퀀스를 곧바로 읽게 하므로 여기서 거둔다. 표를 다시 만드는 마이그레이션마다 다시
REVOKE ALL ON "portal"."local_builtin_overrides" FROM code;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE "portal"."local_builtin_overrides_id_seq" FROM code;