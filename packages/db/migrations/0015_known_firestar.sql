-- 손으로 적음 (표 모양은 그대로, 권한만): 자리 메모를 키워드 · 링크와 같은 보통 Cue로 (docs/plan/plan-cue-store.md 11-6의 26 (나), 이슈 #116).
-- 0014가 code 계정(Claude Code의 psql)에게서 거둔 읽기를 돌려준다. 0003의 기본 권한이 다른 portal 표(portal.keywords 등)에 주는 것과 똑같이 표 · 시퀀스의 SELECT만 — 쓰기는 주지 않는다.
-- portal.received(0013) · 서비스 표(0011 · 0012)의 REVOKE는 건드리지 않는다
GRANT SELECT ON "portal"."place_notes" TO code;
--> statement-breakpoint
GRANT SELECT ON SEQUENCE "portal"."place_notes_id_seq" TO code;
