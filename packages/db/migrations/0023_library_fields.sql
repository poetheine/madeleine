ALTER TABLE "portal"."library" ADD COLUMN "translator" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD COLUMN "publisher" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD COLUMN "example_urls" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD COLUMN "keyword_ids" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD COLUMN "cover_color" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD COLUMN "ink_color" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD COLUMN "isbn" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_translator_len" CHECK (char_length("translator") <= 200);--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_publisher_len" CHECK (char_length("publisher") <= 200);--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_example_urls_count" CHECK (cardinality("example_urls") <= 5);--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_example_urls_len" CHECK (char_length(coalesce("example_urls"[1], '')) <= 2000 and char_length(coalesce("example_urls"[2], '')) <= 2000 and char_length(coalesce("example_urls"[3], '')) <= 2000 and char_length(coalesce("example_urls"[4], '')) <= 2000 and char_length(coalesce("example_urls"[5], '')) <= 2000);--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_keyword_ids_count" CHECK (cardinality("keyword_ids") <= 20);--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_cover_color_shape" CHECK ("cover_color" ~ '^(#[0-9a-f]{6})?$');--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_ink_color_shape" CHECK ("ink_color" ~ '^(#[0-9a-f]{6})?$');--> statement-breakpoint
ALTER TABLE "portal"."library" ADD CONSTRAINT "library_isbn_shape" CHECK ("isbn" ~ '^(97[89][0-9]{10})?$');