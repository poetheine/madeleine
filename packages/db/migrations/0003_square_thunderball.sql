CREATE SCHEMA "portal";
--> statement-breakpoint
CREATE SCHEMA "parent";
--> statement-breakpoint
CREATE TABLE "portal"."members" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"relation" text DEFAULT 'child' NOT NULL,
	"birth_year" integer,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parent"."edits" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"table" text NOT NULL,
	"row_id" integer NOT NULL,
	"field" text NOT NULL,
	"before" json,
	"after" json
);
--> statement-breakpoint
CREATE TABLE "parent"."meals" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"slot" text NOT NULL,
	"menu" text DEFAULT '' NOT NULL,
	"who" text[] DEFAULT '{}' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parent"."settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"role" text,
	"areas" text[] DEFAULT '{"meals","kids","health","budget","house"}' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parent"."shopping" (
	"id" serial PRIMARY KEY NOT NULL,
	"item" text NOT NULL,
	"qty" text DEFAULT '' NOT NULL,
	"bought_on" date,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- 손으로 더함: code 계정(Claude Code의 psql)은 새 이름 공간도 읽기만 (bootstrap.sql의 writer와 같은 규칙)
GRANT USAGE ON SCHEMA "portal", "parent" TO code;
--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "portal", "parent" TO code;
--> statement-breakpoint
GRANT SELECT ON ALL SEQUENCES IN SCHEMA "portal", "parent" TO code;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neurolens IN SCHEMA "portal", "parent" GRANT SELECT ON TABLES TO code;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neurolens IN SCHEMA "portal", "parent" GRANT SELECT ON SEQUENCES TO code;
