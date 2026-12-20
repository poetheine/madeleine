CREATE TABLE "portal"."proposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"received_id" uuid NOT NULL,
	"flow" text NOT NULL,
	"flow_rev" integer NOT NULL,
	"run" text NOT NULL,
	"kind" text NOT NULL,
	"body" jsonb NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"applied" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "proposals_state_known" CHECK ("state" in ('open', 'accepted', 'dismissed')),
	CONSTRAINT "proposals_kind_known" CHECK ("kind" in ('tags', 'link-card')),
	CONSTRAINT "proposals_run_rule" CHECK ("run" ~ '^[0-9]{1,20}$'),
	CONSTRAINT "proposals_body_size" CHECK (octet_length("body"::text) <= 8192),
	CONSTRAINT "proposals_applied_size" CHECK ("applied" is null or octet_length("applied"::text) <= 2048)
);
--> statement-breakpoint
ALTER TABLE "portal"."proposals" ADD CONSTRAINT "proposals_received_id_received_id_fk" FOREIGN KEY ("received_id") REFERENCES "portal"."received"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "proposals_received_flow_unique" ON "portal"."proposals" USING btree ("received_id","flow");
--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code가 쓰는 읽기 전용 계정)은 이 표를 읽지 못한다 (docs/security/security-n8n-proposals.md P4, 이슈 #125). 받은 것에서 나온 자료라 portal.received(0013)와 같게 닫는다.
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES · SEQUENCES TO code)이 새 portal 표 · 시퀀스를 곧바로 읽게 하므로 여기서 둘 다 거둔다. 표를 다시 만드는 마이그레이션마다 다시
REVOKE ALL ON "portal"."proposals" FROM code;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE "portal"."proposals_id_seq" FROM code;
