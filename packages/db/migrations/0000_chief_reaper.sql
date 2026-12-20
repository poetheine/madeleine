CREATE SCHEMA IF NOT EXISTS "writer"; -- bootstrap.sql이 code 읽기 권한을 걸려고 먼저 만든다
--> statement-breakpoint
CREATE TABLE "writer"."books" (
	"id" text PRIMARY KEY NOT NULL,
	"position" integer NOT NULL,
	"title" text,
	"status" text,
	"version" text,
	"path" text,
	"manifest" text,
	"keys" text[] NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "writer"."groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"position" integer NOT NULL,
	"title" text,
	"kind" text,
	"slug" text,
	"url" text,
	"include" boolean,
	"description" text,
	"keys" text[] NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "writer"."manifests" (
	"book_id" text PRIMARY KEY NOT NULL,
	"title" text,
	"credit" text,
	"description" text,
	"source" jsonb,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source_hash" text NOT NULL,
	"keys" text[] NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "writer"."posts" (
	"book_id" text NOT NULL,
	"key" text NOT NULL,
	"group_id" integer NOT NULL,
	"position" integer NOT NULL,
	"title" text,
	"episode" integer,
	"brunch" jsonb,
	"brunch_no" integer,
	"published" timestamp with time zone,
	"file" text,
	"authorship" text,
	"authorship_hint" text,
	"author_parts" text[],
	"ai_marked" boolean,
	"correction" jsonb,
	"checks" jsonb,
	"description" text,
	"keys" text[] NOT NULL,
	"extra" jsonb,
	CONSTRAINT "posts_book_id_key_pk" PRIMARY KEY("book_id","key")
);
--> statement-breakpoint
ALTER TABLE "writer"."groups" ADD CONSTRAINT "groups_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "writer"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writer"."manifests" ADD CONSTRAINT "manifests_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "writer"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writer"."posts" ADD CONSTRAINT "posts_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "writer"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writer"."posts" ADD CONSTRAINT "posts_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "writer"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE VIEW "writer"."post_locks" AS (select "book_id", "key", (coalesce("authorship", '') <> 'ai-draft' and coalesce("correction"->>'approved', '') = '') as "locked" from "writer"."posts");