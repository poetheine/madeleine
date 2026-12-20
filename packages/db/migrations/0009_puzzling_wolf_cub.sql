CREATE TABLE "portal"."edits" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"table" text NOT NULL,
	"row_id" integer NOT NULL,
	"field" text NOT NULL,
	"before" json,
	"after" json
);
--> statement-breakpoint
CREATE TABLE "portal"."keyword_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"keyword_id" integer NOT NULL,
	"link_id" integer NOT NULL,
	"role" text DEFAULT 'saved' NOT NULL,
	"under" integer,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal"."keywords" (
	"id" serial PRIMARY KEY NOT NULL,
	"term" text NOT NULL,
	"term_key" text NOT NULL,
	"expansion" text DEFAULT '' NOT NULL,
	"search_with" text DEFAULT '' NOT NULL,
	"aliases" text[] DEFAULT '{}' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"lens" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "portal"."links" (
	"id" serial PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"origin" text DEFAULT 'hand' NOT NULL,
	"fetched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "portal"."keyword_links" ADD CONSTRAINT "keyword_links_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "portal"."keywords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal"."keyword_links" ADD CONSTRAINT "keyword_links_link_id_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "portal"."links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "keywords_term_key_unique" ON "portal"."keywords" USING btree ("term_key");--> statement-breakpoint
CREATE UNIQUE INDEX "links_url_unique" ON "portal"."links" USING btree ("url");