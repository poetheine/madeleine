DROP INDEX "portal"."labels_name_key_unique";--> statement-breakpoint
ALTER TABLE "portal"."labels" ADD COLUMN "scope" text DEFAULT 'words' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "labels_scope_name_key_unique" ON "portal"."labels" USING btree ("scope","name_key");--> statement-breakpoint
ALTER TABLE "portal"."labels" ADD CONSTRAINT "labels_scope_known" CHECK ("scope" in ('words', 'books'));--> statement-breakpoint
-- 아래 둘은 손으로 적었다 (docs/plan/plan-bookshelf.md 15절): 책에 붙은 레이블마다 책 쪽에 하나를 새로 만들고, 책의 번호를 그것으로 바꾼다 (붙은 차례는 그대로). 휴지통의 책과 레이블도 같다. 원래 레이블과 다른 표는 건드리지 않는다
WITH made AS (
  INSERT INTO "portal"."labels" ("name", "name_key", "color", "description", "position", "deleted_at", "scope")
  SELECT l."name", l."name_key", l."color", l."description", l."position", l."deleted_at", 'books'
  FROM "portal"."labels" l
  WHERE EXISTS (SELECT 1 FROM "portal"."library" b WHERE l."id" = ANY (b."label_ids"))
  ORDER BY l."id"
  RETURNING *
)
INSERT INTO "portal"."edits" ("table", "row_id", "field", "before", "after")
SELECT 'portal.labels', m."id", '(new)', NULL, json_build_object('name', m."name", 'nameKey', m."name_key", 'color', m."color", 'description', m."description", 'position', m."position", 'scope', m."scope", 'copiedFrom', l."id")
FROM made m JOIN "portal"."labels" l ON l."name_key" = m."name_key" AND l."scope" = 'words'
ORDER BY m."id";--> statement-breakpoint
WITH moved AS (
  SELECT b."id", b."label_ids" AS was, ARRAY (
    SELECT n."id"
    FROM unnest(b."label_ids") WITH ORDINALITY u ("id", "at")
      JOIN "portal"."labels" o ON o."id" = u."id" AND o."scope" = 'words'
      JOIN "portal"."labels" n ON n."name_key" = o."name_key" AND n."scope" = 'books'
    GROUP BY n."id"
    ORDER BY min(u."at")
  ) AS fresh
  FROM "portal"."library" b
  WHERE cardinality(b."label_ids") > 0
), noted AS (
  INSERT INTO "portal"."edits" ("table", "row_id", "field", "before", "after")
  SELECT 'portal.library', "id", 'labelIds', array_to_json(was), array_to_json(fresh) FROM moved ORDER BY "id"
)
UPDATE "portal"."library" b SET "label_ids" = moved.fresh FROM moved WHERE b."id" = moved."id";
