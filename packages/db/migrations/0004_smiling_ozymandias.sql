ALTER TABLE "portal"."members" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "parent"."meals" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "parent"."shopping" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
-- 손으로 더함: 숨긴 줄 → 지운 줄 (휴지통). 언제 숨겼는지 모르니 지금 시각으로
UPDATE "portal"."members" SET "deleted_at" = now() WHERE "hidden";
--> statement-breakpoint
UPDATE "parent"."meals" SET "deleted_at" = now() WHERE "hidden";
--> statement-breakpoint
UPDATE "parent"."shopping" SET "deleted_at" = now() WHERE "hidden";
