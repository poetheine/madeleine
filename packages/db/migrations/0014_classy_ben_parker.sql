CREATE TABLE "portal"."place_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"what" text NOT NULL,
	"where" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"lens" text[] DEFAULT '{}' NOT NULL,
	"label_ids" integer[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "place_notes_what_len" CHECK (char_length("what") between 1 and 200),
	CONSTRAINT "place_notes_where_len" CHECK (char_length("where") between 1 and 500),
	CONSTRAINT "place_notes_note_len" CHECK (char_length("note") <= 500)
);
--> statement-breakpoint
CREATE TABLE "portal"."shortcuts" (
	"id" serial PRIMARY KEY NOT NULL,
	"app" text NOT NULL,
	"app_key" text NOT NULL,
	"keys" text[] NOT NULL,
	"os" text DEFAULT 'mac' NOT NULL,
	"action" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"lens" text[] DEFAULT '{}' NOT NULL,
	"label_ids" integer[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "shortcuts_app_len" CHECK (char_length("app") between 1 and 50),
	CONSTRAINT "shortcuts_app_key_len" CHECK (char_length("app_key") >= 1),
	CONSTRAINT "shortcuts_keys_count" CHECK (cardinality("keys") between 1 and 4),
	CONSTRAINT "shortcuts_os_rule" CHECK ("os" in ('mac', 'windows', 'any')),
	CONSTRAINT "shortcuts_action_len" CHECK (char_length("action") between 1 and 200),
	CONSTRAINT "shortcuts_note_len" CHECK (char_length("note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "portal"."links" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."links" ADD COLUMN "lens" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."links" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- 손으로 더함: 옛 링크 줄의 고친 때는 만든 때로 (마이그레이션 때의 "지금"으로 한꺼번에 묶이지 않게 — 이슈 #116)
UPDATE "portal"."links" SET "updated_at" = "created_at";--> statement-breakpoint
CREATE UNIQUE INDEX "shortcuts_app_os_keys_unique" ON "portal"."shortcuts" USING btree ("app_key","os","keys");--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code의 psql)은 자리 메모 표와 그 시퀀스를 읽지 못한다 (docs/security/security-cue-store.md C1 · plan-cue-store.md 정한 것 5 (나), 이슈 #116).
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES · SEQUENCES TO code)이 새 portal 표 · 시퀀스를 곧바로 읽게 하므로 여기서 거둔다. 표를 다시 만드는 마이그레이션마다 다시
-- (표 줄은 0013, 시퀀스 줄은 0011 · 0012 꼴. portal.shortcuts는 거두지 않는다 — 정한 것 5 (나))
REVOKE ALL ON "portal"."place_notes" FROM code;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE "portal"."place_notes_id_seq" FROM code;