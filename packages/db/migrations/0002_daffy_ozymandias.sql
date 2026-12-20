CREATE TABLE "writer"."edits" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"book_id" text NOT NULL,
	"target" text NOT NULL,
	"field" text NOT NULL,
	"before" json,
	"after" json,
	"settled_at" timestamp with time zone,
	"outcome" text
);
--> statement-breakpoint
ALTER TABLE "writer"."edits" ADD CONSTRAINT "edits_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "writer"."books"("id") ON DELETE cascade ON UPDATE no action;