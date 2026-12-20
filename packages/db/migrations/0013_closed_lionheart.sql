CREATE TABLE "portal"."received" (
	"id" uuid PRIMARY KEY NOT NULL,
	"text" text,
	"url" text,
	"title" text,
	"device" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"relayed_at" timestamp with time zone NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"moved_to" text,
	CONSTRAINT "received_has_body" CHECK ("text" is not null or "url" is not null),
	CONSTRAINT "received_text_len" CHECK ("text" is null or char_length("text") between 1 and 10000),
	CONSTRAINT "received_url_rule" CHECK ("url" is null or (char_length("url") <= 2048 and "url" ~ '^https?://[^[:space:]]+$')),
	CONSTRAINT "received_title_len" CHECK ("title" is null or char_length("title") <= 300),
	CONSTRAINT "received_device_rule" CHECK ("device" ~ '^[a-z0-9][a-z0-9_-]{0,31}$')
);
--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code의 psql)은 이 표를 읽지 못한다 (docs/plan/plan-vps-relay.md 4-2 · 15-1 "code 계정은 못 읽게", 이슈 #43 덩이 3).
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES · SEQUENCES TO code)이 새 portal 표를 곧바로 읽게 하므로 여기서 거둔다. 표를 다시 만드는 마이그레이션마다 다시
-- (id가 uuid라 시퀀스는 없다 — 0011 · 0012와 달리 거둘 시퀀스 줄이 없음)
REVOKE ALL ON "portal"."received" FROM code;