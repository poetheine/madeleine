ALTER TABLE "portal"."keywords" ADD COLUMN "situation_ids" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."links" ADD COLUMN "situation_ids" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."memos" ADD COLUMN "situation_ids" text[] DEFAULT '{}' NOT NULL;