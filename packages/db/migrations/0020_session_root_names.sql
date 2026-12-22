-- 손으로 더함: 세션 자리의 이름 꼴을 넓힌다 — 소문자 41자까지 → 대소문자 · 숫자 · '-' 80자까지 (session-places.ts SESSION_ROOT_NAME과 같음, 받은 사람의 판의 config.json 이름 · "all"이 지은 이름).
-- 표를 다시 만들지 않고 제약만 바꾸므로 0017의 REVOKE(code 계정)는 그대로 남는다. 넓히기만 하므로 있던 줄은 모두 새 꼴에 맞는다
ALTER TABLE "portal"."session_marks" DROP CONSTRAINT "session_marks_root_rule";--> statement-breakpoint
ALTER TABLE "portal"."session_repos" DROP CONSTRAINT "session_repos_name_rule";--> statement-breakpoint
ALTER TABLE "portal"."session_marks" ADD CONSTRAINT "session_marks_root_rule" CHECK ("root" ~ '^[A-Za-z0-9-]{1,80}$');--> statement-breakpoint
ALTER TABLE "portal"."session_repos" ADD CONSTRAINT "session_repos_name_rule" CHECK ("name" ~ '^[A-Za-z0-9-]{1,80}$');