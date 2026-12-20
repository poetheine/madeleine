CREATE TABLE "portal"."session_folders" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"persona" text,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "session_folders_id_rule" CHECK (("id" ~ '^[a-z][a-z0-9-]{0,23}$' or "id" ~ '^[0-9a-f]{2,3}$') and "id" not in ('manage', 'settings', 'new', 'archived')),
	CONSTRAINT "session_folders_name_rule" CHECK (char_length("name") between 1 and 40 and "name" is nfc normalized and "name" !~ '[\u0001-\u001f\u007f-\u00a0\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]' and "name" !~ '^ | $'),
	CONSTRAINT "session_folders_persona_rule" CHECK ("persona" is null or "persona" ~ '^[a-z0-9-]{1,40}$')
);
--> statement-breakpoint
CREATE TABLE "portal"."session_marks" (
	"root" text NOT NULL,
	"session_id" text NOT NULL,
	"folder" text,
	"state" text NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "session_marks_root_session_id_pk" PRIMARY KEY("root","session_id"),
	CONSTRAINT "session_marks_root_rule" CHECK ("root" ~ '^[a-z0-9][a-z0-9-]{0,40}$'),
	CONSTRAINT "session_marks_session_id_rule" CHECK ("session_id" ~ '^[A-Za-z0-9-]{1,80}$'),
	CONSTRAINT "session_marks_state_known" CHECK ("state" in ('live', 'archived')),
	CONSTRAINT "session_marks_archived_at" CHECK (("state" = 'archived') = ("archived_at" is not null)),
	CONSTRAINT "session_marks_not_default" CHECK ("state" = 'archived' or "folder" is not null)
);
--> statement-breakpoint
CREATE TABLE "portal"."session_repos" (
	"name" text PRIMARY KEY NOT NULL,
	"folder" text,
	"listed" boolean DEFAULT true NOT NULL,
	"record_dir" text,
	CONSTRAINT "session_repos_name_rule" CHECK ("name" ~ '^[a-z0-9][a-z0-9-]{0,40}$'),
	CONSTRAINT "session_repos_record_dir_rule" CHECK ("record_dir" is null or "record_dir" ~ '^[A-Za-z0-9-]{1,255}$')
);
--> statement-breakpoint
ALTER TABLE "portal"."session_marks" ADD CONSTRAINT "session_marks_folder_session_folders_id_fk" FOREIGN KEY ("folder") REFERENCES "portal"."session_folders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal"."session_repos" ADD CONSTRAINT "session_repos_folder_session_folders_id_fk" FOREIGN KEY ("folder") REFERENCES "portal"."session_folders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "session_folders_name_unique" ON "portal"."session_folders" USING btree ("name") WHERE "deleted_at" is null;--> statement-breakpoint
CREATE INDEX "session_marks_folder" ON "portal"."session_marks" USING btree ("folder");
--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code가 쓰는 읽기 전용 계정)은 이 표 셋을 읽지 못한다 (docs/security/security-session-folders.md SF3, 이슈 #138). 폴더 이름 · 세션 id · 기록 폴더 이름(맥의 사용자 이름이 들 수 있다)이 든다.
-- 0003의 기본 권한(ALTER DEFAULT PRIVILEGES … GRANT SELECT ON TABLES TO code)이 새 portal 표를 곧바로 읽게 하므로 여기서 거둔다. 시퀀스는 없다. 표를 다시 만드는 마이그레이션마다 다시
REVOKE ALL ON "portal"."session_folders" FROM code;
--> statement-breakpoint
REVOKE ALL ON "portal"."session_repos" FROM code;
--> statement-breakpoint
REVOKE ALL ON "portal"."session_marks" FROM code;
