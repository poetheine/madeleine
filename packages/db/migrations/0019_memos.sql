CREATE TABLE "portal"."memos" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" uuid NOT NULL,
	"persona" text,
	"text" text NOT NULL,
	"rev" integer DEFAULT 1 NOT NULL,
	"origin" text DEFAULT 'hand' NOT NULL,
	"label_ids" integer[] DEFAULT '{}' NOT NULL,
	"made" text[] DEFAULT '{}' NOT NULL,
	"home_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "memos_uid_unique" UNIQUE("uid"),
	CONSTRAINT "memos_persona_rule" CHECK ("persona" ~ '^[a-z][a-z0-9-]{0,31}$'),
	CONSTRAINT "memos_text_len" CHECK (char_length("text") between 1 and 100000),
	CONSTRAINT "memos_rev_min" CHECK ("rev" >= 1),
	CONSTRAINT "memos_origin_known" CHECK ("origin" in ('hand', 'received')),
	CONSTRAINT "memos_made_max" CHECK (cardinality("made") <= 20)
);

--> statement-breakpoint
-- 손으로 더함: code 계정(에이전트가 쓰는 읽기 전용 계정)은 이 표를 읽지 못한다 (docs/security/security-memos.md M1, 이슈 #170).
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES · SEQUENCES TO code)이 새 portal 표 · 시퀀스를 곧바로 읽게 하므로 같은 파일에서 둘 다 거둔다. 표를 다시 만드는 마이그레이션마다 다시
REVOKE ALL ON "portal"."memos" FROM code;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE "portal"."memos_id_seq" FROM code;
