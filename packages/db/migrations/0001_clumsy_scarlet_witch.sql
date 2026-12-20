-- 손으로 고침: post_locks 보기가 correction 칸에 걸려 있어 형을 바꾸기 전에 지우고, 끝에서 다시 만든다. jsonb → json은 USING으로
DROP VIEW "writer"."post_locks";--> statement-breakpoint
ALTER TABLE "writer"."books" ALTER COLUMN "extra" SET DATA TYPE json USING "extra"::json;--> statement-breakpoint
ALTER TABLE "writer"."groups" ALTER COLUMN "extra" SET DATA TYPE json USING "extra"::json;--> statement-breakpoint
ALTER TABLE "writer"."manifests" ALTER COLUMN "source" SET DATA TYPE json USING "source"::json;--> statement-breakpoint
ALTER TABLE "writer"."manifests" ALTER COLUMN "extra" SET DATA TYPE json USING "extra"::json;--> statement-breakpoint
ALTER TABLE "writer"."posts" ALTER COLUMN "brunch" SET DATA TYPE json USING "brunch"::json;--> statement-breakpoint
ALTER TABLE "writer"."posts" ALTER COLUMN "correction" SET DATA TYPE json USING "correction"::json;--> statement-breakpoint
ALTER TABLE "writer"."posts" ALTER COLUMN "checks" SET DATA TYPE json USING "checks"::json;--> statement-breakpoint
ALTER TABLE "writer"."posts" ALTER COLUMN "extra" SET DATA TYPE json USING "extra"::json;--> statement-breakpoint
CREATE VIEW "writer"."post_locks" AS (select "book_id", "key", (coalesce("authorship", '') <> 'ai-draft' and coalesce("correction"->>'approved', '') = '') as "locked" from "writer"."posts");
