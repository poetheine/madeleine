CREATE TABLE "portal"."foods" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text DEFAULT '' NOT NULL,
	"name" text NOT NULL,
	"basis_grams" double precision DEFAULT 100 NOT NULL,
	"kcal" double precision,
	"carb_g" double precision,
	"protein_g" double precision,
	"fat_g" double precision,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_version" text DEFAULT '' NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parent"."recipe_ingredients" (
	"id" serial PRIMARY KEY NOT NULL,
	"recipe_id" integer NOT NULL,
	"name" text NOT NULL,
	"qty" text DEFAULT '' NOT NULL,
	"grams" integer,
	"food_id" integer,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parent"."recipes" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"servings" integer DEFAULT 1 NOT NULL,
	"steps" text DEFAULT '' NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parent"."meals" ADD COLUMN "recipes" text[] DEFAULT '{}' NOT NULL;