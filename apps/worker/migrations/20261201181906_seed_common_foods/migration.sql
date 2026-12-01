-- Foods a household starts with: common spices and seasonings, and dairy and
-- eggs, each with the other ways a recipe card writes it. Hand-written seed data,
-- asked for by the owner on 1 Dec 2026: without it "salt & pepper" and "salt and
-- pepper" became two foods, and every card's salt had to be confirmed as new.
--
-- The household's own entries always win. A food is added only when no food
-- already here has its name, its plural or any of its other spellings, as a
-- name, a plural or an alias of its own. So this changes nothing a household
-- has entered, on an install that already has recipes.
--
-- An alias is another spelling of the same thing, never a wider or a narrower
-- one: "basil" is not an alias of "dried basil", because on a card it may be
-- fresh. `name_key` is the name as the shared `nameKey()` function makes it.
-- IDs are fixed, so that every install has the same ones.

INSERT INTO labels (id, name, name_key, color, sort_order, created_at, updated_at)
SELECT '00000000-0000-7000-8000-080000000001', 'Spices and seasonings', 'spices and seasonings', NULL, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM labels), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM labels WHERE name_key = 'spices and seasonings');

INSERT INTO labels (id, name, name_key, color, sort_order, created_at, updated_at)
SELECT '00000000-0000-7000-8000-080000000002', 'Dairy and eggs', 'dairy and eggs', NULL, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM labels), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM labels WHERE name_key = 'dairy and eggs');

-- Spices and seasonings

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000001', 'salt', 'salt', NULL, '', '["table salt", "iodized salt"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('salt', 'table salt', 'iodized salt')
     OR lower(f.plural_name) IN ('salt', 'table salt', 'iodized salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('salt', 'table salt', 'iodized salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000002', 'kosher salt', 'kosher salt', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('kosher salt')
     OR lower(f.plural_name) IN ('kosher salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('kosher salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000003', 'sea salt', 'sea salt', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('sea salt')
     OR lower(f.plural_name) IN ('sea salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('sea salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000004', 'black pepper', 'black pepper', NULL, '', '["pepper", "ground black pepper", "ground pepper", "freshly ground black pepper", "freshly ground pepper"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('black pepper', 'pepper', 'ground black pepper', 'ground pepper', 'freshly ground black pepper', 'freshly ground pepper')
     OR lower(f.plural_name) IN ('black pepper', 'pepper', 'ground black pepper', 'ground pepper', 'freshly ground black pepper', 'freshly ground pepper')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('black pepper', 'pepper', 'ground black pepper', 'ground pepper', 'freshly ground black pepper', 'freshly ground pepper'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000005', 'white pepper', 'white pepper', NULL, '', '["ground white pepper"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('white pepper', 'ground white pepper')
     OR lower(f.plural_name) IN ('white pepper', 'ground white pepper')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('white pepper', 'ground white pepper'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000006', 'salt and pepper', 'salt and pepper', NULL, '', '["salt & pepper", "salt + pepper", "s & p", "s&p", "salt and black pepper", "salt & black pepper"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('salt and pepper', 'salt & pepper', 'salt + pepper', 's & p', 's&p', 'salt and black pepper', 'salt & black pepper')
     OR lower(f.plural_name) IN ('salt and pepper', 'salt & pepper', 'salt + pepper', 's & p', 's&p', 'salt and black pepper', 'salt & black pepper')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('salt and pepper', 'salt & pepper', 'salt + pepper', 's & p', 's&p', 'salt and black pepper', 'salt & black pepper'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000007', 'peppercorn', 'peppercorn', 'peppercorns', '', '["black peppercorn", "black peppercorns", "whole peppercorn", "whole peppercorns"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('peppercorn', 'peppercorns', 'black peppercorn', 'black peppercorns', 'whole peppercorn', 'whole peppercorns')
     OR lower(f.plural_name) IN ('peppercorn', 'peppercorns', 'black peppercorn', 'black peppercorns', 'whole peppercorn', 'whole peppercorns')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('peppercorn', 'peppercorns', 'black peppercorn', 'black peppercorns', 'whole peppercorn', 'whole peppercorns'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000008', 'garlic powder', 'garlic powder', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('garlic powder')
     OR lower(f.plural_name) IN ('garlic powder')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('garlic powder'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000009', 'onion powder', 'onion powder', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('onion powder')
     OR lower(f.plural_name) IN ('onion powder')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('onion powder'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000000a', 'garlic salt', 'garlic salt', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('garlic salt')
     OR lower(f.plural_name) IN ('garlic salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('garlic salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000000b', 'onion salt', 'onion salt', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('onion salt')
     OR lower(f.plural_name) IN ('onion salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('onion salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000000c', 'celery salt', 'celery salt', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('celery salt')
     OR lower(f.plural_name) IN ('celery salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('celery salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000000d', 'seasoned salt', 'seasoned salt', NULL, '', '["seasoning salt"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('seasoned salt', 'seasoning salt')
     OR lower(f.plural_name) IN ('seasoned salt', 'seasoning salt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('seasoned salt', 'seasoning salt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000000e', 'paprika', 'paprika', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('paprika')
     OR lower(f.plural_name) IN ('paprika')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('paprika'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000000f', 'smoked paprika', 'smoked paprika', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('smoked paprika')
     OR lower(f.plural_name) IN ('smoked paprika')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('smoked paprika'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000010', 'chili powder', 'chili powder', NULL, '', '["chilli powder", "chile powder"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('chili powder', 'chilli powder', 'chile powder')
     OR lower(f.plural_name) IN ('chili powder', 'chilli powder', 'chile powder')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('chili powder', 'chilli powder', 'chile powder'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000011', 'cayenne pepper', 'cayenne pepper', NULL, '', '["cayenne", "ground cayenne", "ground cayenne pepper"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cayenne pepper', 'cayenne', 'ground cayenne', 'ground cayenne pepper')
     OR lower(f.plural_name) IN ('cayenne pepper', 'cayenne', 'ground cayenne', 'ground cayenne pepper')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cayenne pepper', 'cayenne', 'ground cayenne', 'ground cayenne pepper'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000012', 'red pepper flakes', 'red pepper flakes', NULL, '', '["crushed red pepper", "crushed red pepper flakes", "chili flakes", "chilli flakes"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('red pepper flakes', 'crushed red pepper', 'crushed red pepper flakes', 'chili flakes', 'chilli flakes')
     OR lower(f.plural_name) IN ('red pepper flakes', 'crushed red pepper', 'crushed red pepper flakes', 'chili flakes', 'chilli flakes')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('red pepper flakes', 'crushed red pepper', 'crushed red pepper flakes', 'chili flakes', 'chilli flakes'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000013', 'ground cumin', 'ground cumin', NULL, '', '["cumin"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground cumin', 'cumin')
     OR lower(f.plural_name) IN ('ground cumin', 'cumin')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground cumin', 'cumin'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000014', 'cumin seed', 'cumin seed', 'cumin seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cumin seed', 'cumin seeds')
     OR lower(f.plural_name) IN ('cumin seed', 'cumin seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cumin seed', 'cumin seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000015', 'ground coriander', 'ground coriander', NULL, '', '["coriander"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground coriander', 'coriander')
     OR lower(f.plural_name) IN ('ground coriander', 'coriander')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground coriander', 'coriander'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000016', 'ground cinnamon', 'ground cinnamon', NULL, '', '["cinnamon"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground cinnamon', 'cinnamon')
     OR lower(f.plural_name) IN ('ground cinnamon', 'cinnamon')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground cinnamon', 'cinnamon'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000017', 'cinnamon stick', 'cinnamon stick', 'cinnamon sticks', '', '["stick cinnamon"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cinnamon stick', 'cinnamon sticks', 'stick cinnamon')
     OR lower(f.plural_name) IN ('cinnamon stick', 'cinnamon sticks', 'stick cinnamon')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cinnamon stick', 'cinnamon sticks', 'stick cinnamon'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000018', 'ground nutmeg', 'ground nutmeg', NULL, '', '["nutmeg"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground nutmeg', 'nutmeg')
     OR lower(f.plural_name) IN ('ground nutmeg', 'nutmeg')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground nutmeg', 'nutmeg'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000019', 'ground cloves', 'ground cloves', NULL, '', '["cloves"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground cloves', 'cloves')
     OR lower(f.plural_name) IN ('ground cloves', 'cloves')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground cloves', 'cloves'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000001a', 'whole clove', 'whole clove', 'whole cloves', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('whole clove', 'whole cloves')
     OR lower(f.plural_name) IN ('whole clove', 'whole cloves')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('whole clove', 'whole cloves'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000001b', 'ground ginger', 'ground ginger', NULL, '', '["powdered ginger"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground ginger', 'powdered ginger')
     OR lower(f.plural_name) IN ('ground ginger', 'powdered ginger')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground ginger', 'powdered ginger'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000001c', 'ground allspice', 'ground allspice', NULL, '', '["allspice"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground allspice', 'allspice')
     OR lower(f.plural_name) IN ('ground allspice', 'allspice')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground allspice', 'allspice'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000001d', 'ground cardamom', 'ground cardamom', NULL, '', '["cardamom"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground cardamom', 'cardamom')
     OR lower(f.plural_name) IN ('ground cardamom', 'cardamom')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground cardamom', 'cardamom'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000001e', 'ground turmeric', 'ground turmeric', NULL, '', '["turmeric"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground turmeric', 'turmeric')
     OR lower(f.plural_name) IN ('ground turmeric', 'turmeric')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground turmeric', 'turmeric'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000001f', 'ground mustard', 'ground mustard', NULL, '', '["dry mustard", "mustard powder", "powdered mustard"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ground mustard', 'dry mustard', 'mustard powder', 'powdered mustard')
     OR lower(f.plural_name) IN ('ground mustard', 'dry mustard', 'mustard powder', 'powdered mustard')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ground mustard', 'dry mustard', 'mustard powder', 'powdered mustard'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000020', 'mustard seed', 'mustard seed', 'mustard seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('mustard seed', 'mustard seeds')
     OR lower(f.plural_name) IN ('mustard seed', 'mustard seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('mustard seed', 'mustard seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000021', 'curry powder', 'curry powder', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('curry powder')
     OR lower(f.plural_name) IN ('curry powder')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('curry powder'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000022', 'dried oregano', 'dried oregano', NULL, '', '["oregano"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried oregano', 'oregano')
     OR lower(f.plural_name) IN ('dried oregano', 'oregano')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried oregano', 'oregano'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000023', 'dried basil', 'dried basil', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried basil')
     OR lower(f.plural_name) IN ('dried basil')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried basil'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000024', 'dried thyme', 'dried thyme', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried thyme')
     OR lower(f.plural_name) IN ('dried thyme')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried thyme'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000025', 'dried rosemary', 'dried rosemary', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried rosemary')
     OR lower(f.plural_name) IN ('dried rosemary')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried rosemary'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000026', 'dried sage', 'dried sage', NULL, '', '["rubbed sage", "ground sage"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried sage', 'rubbed sage', 'ground sage')
     OR lower(f.plural_name) IN ('dried sage', 'rubbed sage', 'ground sage')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried sage', 'rubbed sage', 'ground sage'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000027', 'dried parsley', 'dried parsley', NULL, '', '["parsley flakes", "dried parsley flakes"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried parsley', 'parsley flakes', 'dried parsley flakes')
     OR lower(f.plural_name) IN ('dried parsley', 'parsley flakes', 'dried parsley flakes')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried parsley', 'parsley flakes', 'dried parsley flakes'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000028', 'dried dill', 'dried dill', NULL, '', '["dill weed", "dried dill weed"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried dill', 'dill weed', 'dried dill weed')
     OR lower(f.plural_name) IN ('dried dill', 'dill weed', 'dried dill weed')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried dill', 'dill weed', 'dried dill weed'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000029', 'dried marjoram', 'dried marjoram', NULL, '', '["marjoram"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dried marjoram', 'marjoram')
     OR lower(f.plural_name) IN ('dried marjoram', 'marjoram')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dried marjoram', 'marjoram'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000002a', 'bay leaf', 'bay leaf', 'bay leaves', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('bay leaf', 'bay leaves')
     OR lower(f.plural_name) IN ('bay leaf', 'bay leaves')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('bay leaf', 'bay leaves'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000002b', 'Italian seasoning', 'italian seasoning', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('italian seasoning')
     OR lower(f.plural_name) IN ('italian seasoning')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('italian seasoning'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000002c', 'poultry seasoning', 'poultry seasoning', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('poultry seasoning')
     OR lower(f.plural_name) IN ('poultry seasoning')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('poultry seasoning'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000002d', 'pumpkin pie spice', 'pumpkin pie spice', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('pumpkin pie spice')
     OR lower(f.plural_name) IN ('pumpkin pie spice')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('pumpkin pie spice'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000002e', 'lemon pepper', 'lemon pepper', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('lemon pepper')
     OR lower(f.plural_name) IN ('lemon pepper')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('lemon pepper'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000002f', 'celery seed', 'celery seed', 'celery seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('celery seed', 'celery seeds')
     OR lower(f.plural_name) IN ('celery seed', 'celery seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('celery seed', 'celery seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000030', 'caraway seed', 'caraway seed', 'caraway seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('caraway seed', 'caraway seeds')
     OR lower(f.plural_name) IN ('caraway seed', 'caraway seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('caraway seed', 'caraway seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000031', 'fennel seed', 'fennel seed', 'fennel seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('fennel seed', 'fennel seeds')
     OR lower(f.plural_name) IN ('fennel seed', 'fennel seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('fennel seed', 'fennel seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000032', 'poppy seed', 'poppy seed', 'poppy seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('poppy seed', 'poppy seeds')
     OR lower(f.plural_name) IN ('poppy seed', 'poppy seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('poppy seed', 'poppy seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000033', 'sesame seed', 'sesame seed', 'sesame seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('sesame seed', 'sesame seeds')
     OR lower(f.plural_name) IN ('sesame seed', 'sesame seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('sesame seed', 'sesame seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000034', 'dill seed', 'dill seed', 'dill seeds', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('dill seed', 'dill seeds')
     OR lower(f.plural_name) IN ('dill seed', 'dill seeds')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('dill seed', 'dill seeds'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000035', 'vanilla extract', 'vanilla extract', NULL, '', '["vanilla", "pure vanilla extract", "vanilla flavoring"]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('vanilla extract', 'vanilla', 'pure vanilla extract', 'vanilla flavoring')
     OR lower(f.plural_name) IN ('vanilla extract', 'vanilla', 'pure vanilla extract', 'vanilla flavoring')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('vanilla extract', 'vanilla', 'pure vanilla extract', 'vanilla flavoring'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000036', 'almond extract', 'almond extract', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('almond extract')
     OR lower(f.plural_name) IN ('almond extract')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('almond extract'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000037', 'cream of tartar', 'cream of tartar', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cream of tartar')
     OR lower(f.plural_name) IN ('cream of tartar')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cream of tartar'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000038', 'saffron', 'saffron', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'spices and seasonings'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('saffron')
     OR lower(f.plural_name) IN ('saffron')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('saffron'))
);

-- Dairy and eggs

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000039', 'milk', 'milk', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('milk')
     OR lower(f.plural_name) IN ('milk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('milk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000003a', 'whole milk', 'whole milk', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('whole milk')
     OR lower(f.plural_name) IN ('whole milk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('whole milk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000003b', 'skim milk', 'skim milk', NULL, '', '["nonfat milk", "fat-free milk", "skimmed milk"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('skim milk', 'nonfat milk', 'fat-free milk', 'skimmed milk')
     OR lower(f.plural_name) IN ('skim milk', 'nonfat milk', 'fat-free milk', 'skimmed milk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('skim milk', 'nonfat milk', 'fat-free milk', 'skimmed milk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000003c', 'buttermilk', 'buttermilk', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('buttermilk')
     OR lower(f.plural_name) IN ('buttermilk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('buttermilk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000003d', 'evaporated milk', 'evaporated milk', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('evaporated milk')
     OR lower(f.plural_name) IN ('evaporated milk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('evaporated milk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000003e', 'sweetened condensed milk', 'sweetened condensed milk', NULL, '', '["condensed milk"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('sweetened condensed milk', 'condensed milk')
     OR lower(f.plural_name) IN ('sweetened condensed milk', 'condensed milk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('sweetened condensed milk', 'condensed milk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000003f', 'powdered milk', 'powdered milk', NULL, '', '["dry milk", "nonfat dry milk", "dry milk powder", "instant dry milk"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('powdered milk', 'dry milk', 'nonfat dry milk', 'dry milk powder', 'instant dry milk')
     OR lower(f.plural_name) IN ('powdered milk', 'dry milk', 'nonfat dry milk', 'dry milk powder', 'instant dry milk')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('powdered milk', 'dry milk', 'nonfat dry milk', 'dry milk powder', 'instant dry milk'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000040', 'heavy cream', 'heavy cream', NULL, '', '["heavy whipping cream", "whipping cream"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('heavy cream', 'heavy whipping cream', 'whipping cream')
     OR lower(f.plural_name) IN ('heavy cream', 'heavy whipping cream', 'whipping cream')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('heavy cream', 'heavy whipping cream', 'whipping cream'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000041', 'light cream', 'light cream', NULL, '', '["coffee cream", "table cream"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('light cream', 'coffee cream', 'table cream')
     OR lower(f.plural_name) IN ('light cream', 'coffee cream', 'table cream')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('light cream', 'coffee cream', 'table cream'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000042', 'half-and-half', 'half-and-half', NULL, '', '["half and half", "half & half"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('half-and-half', 'half and half', 'half & half')
     OR lower(f.plural_name) IN ('half-and-half', 'half and half', 'half & half')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('half-and-half', 'half and half', 'half & half'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000043', 'cream', 'cream', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cream')
     OR lower(f.plural_name) IN ('cream')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cream'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000044', 'whipped cream', 'whipped cream', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('whipped cream')
     OR lower(f.plural_name) IN ('whipped cream')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('whipped cream'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000045', 'sour cream', 'sour cream', NULL, '', '["dairy sour cream"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('sour cream', 'dairy sour cream')
     OR lower(f.plural_name) IN ('sour cream', 'dairy sour cream')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('sour cream', 'dairy sour cream'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000046', 'butter', 'butter', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('butter')
     OR lower(f.plural_name) IN ('butter')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('butter'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000047', 'unsalted butter', 'unsalted butter', NULL, '', '["sweet butter"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('unsalted butter', 'sweet butter')
     OR lower(f.plural_name) IN ('unsalted butter', 'sweet butter')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('unsalted butter', 'sweet butter'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000048', 'salted butter', 'salted butter', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('salted butter')
     OR lower(f.plural_name) IN ('salted butter')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('salted butter'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000049', 'margarine', 'margarine', NULL, '', '["oleo", "oleomargarine"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('margarine', 'oleo', 'oleomargarine')
     OR lower(f.plural_name) IN ('margarine', 'oleo', 'oleomargarine')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('margarine', 'oleo', 'oleomargarine'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000004a', 'cream cheese', 'cream cheese', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cream cheese')
     OR lower(f.plural_name) IN ('cream cheese')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cream cheese'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000004b', 'cottage cheese', 'cottage cheese', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cottage cheese')
     OR lower(f.plural_name) IN ('cottage cheese')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cottage cheese'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000004c', 'ricotta cheese', 'ricotta cheese', NULL, '', '["ricotta"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ricotta cheese', 'ricotta')
     OR lower(f.plural_name) IN ('ricotta cheese', 'ricotta')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ricotta cheese', 'ricotta'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000004d', 'cheddar cheese', 'cheddar cheese', NULL, '', '["cheddar"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('cheddar cheese', 'cheddar')
     OR lower(f.plural_name) IN ('cheddar cheese', 'cheddar')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('cheddar cheese', 'cheddar'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000004e', 'mozzarella cheese', 'mozzarella cheese', NULL, '', '["mozzarella"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('mozzarella cheese', 'mozzarella')
     OR lower(f.plural_name) IN ('mozzarella cheese', 'mozzarella')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('mozzarella cheese', 'mozzarella'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000004f', 'Parmesan cheese', 'parmesan cheese', NULL, '', '["parmesan"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('parmesan cheese', 'parmesan')
     OR lower(f.plural_name) IN ('parmesan cheese', 'parmesan')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('parmesan cheese', 'parmesan'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000050', 'Swiss cheese', 'swiss cheese', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('swiss cheese')
     OR lower(f.plural_name) IN ('swiss cheese')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('swiss cheese'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000051', 'American cheese', 'american cheese', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('american cheese')
     OR lower(f.plural_name) IN ('american cheese')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('american cheese'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000052', 'Monterey Jack cheese', 'monterey jack cheese', NULL, '', '["monterey jack", "jack cheese"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('monterey jack cheese', 'monterey jack', 'jack cheese')
     OR lower(f.plural_name) IN ('monterey jack cheese', 'monterey jack', 'jack cheese')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('monterey jack cheese', 'monterey jack', 'jack cheese'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000053', 'feta cheese', 'feta cheese', NULL, '', '["feta"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('feta cheese', 'feta')
     OR lower(f.plural_name) IN ('feta cheese', 'feta')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('feta cheese', 'feta'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000054', 'blue cheese', 'blue cheese', NULL, '', '["bleu cheese"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('blue cheese', 'bleu cheese')
     OR lower(f.plural_name) IN ('blue cheese', 'bleu cheese')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('blue cheese', 'bleu cheese'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000055', 'yogurt', 'yogurt', NULL, '', '["yoghurt"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('yogurt', 'yoghurt')
     OR lower(f.plural_name) IN ('yogurt', 'yoghurt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('yogurt', 'yoghurt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000056', 'plain yogurt', 'plain yogurt', NULL, '', '["plain yoghurt"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('plain yogurt', 'plain yoghurt')
     OR lower(f.plural_name) IN ('plain yogurt', 'plain yoghurt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('plain yogurt', 'plain yoghurt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000057', 'Greek yogurt', 'greek yogurt', NULL, '', '["greek yoghurt"]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('greek yogurt', 'greek yoghurt')
     OR lower(f.plural_name) IN ('greek yogurt', 'greek yoghurt')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('greek yogurt', 'greek yoghurt'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000058', 'egg', 'egg', 'eggs', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('egg', 'eggs')
     OR lower(f.plural_name) IN ('egg', 'eggs')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('egg', 'eggs'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-070000000059', 'egg white', 'egg white', 'egg whites', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('egg white', 'egg whites')
     OR lower(f.plural_name) IN ('egg white', 'egg whites')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('egg white', 'egg whites'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000005a', 'egg yolk', 'egg yolk', 'egg yolks', '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('egg yolk', 'egg yolks')
     OR lower(f.plural_name) IN ('egg yolk', 'egg yolks')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('egg yolk', 'egg yolks'))
);

INSERT INTO foods (id, name, name_key, plural_name, description, aliases, label_id, created_at, updated_at)
SELECT '00000000-0000-7000-8000-07000000005b', 'ice cream', 'ice cream', NULL, '', '[]',
  (SELECT id FROM labels WHERE name_key = 'dairy and eggs'), '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM foods AS f
  WHERE f.name_key IN ('ice cream')
     OR lower(f.plural_name) IN ('ice cream')
     OR EXISTS (SELECT 1 FROM json_each(f.aliases) AS a WHERE lower(a.value) IN ('ice cream'))
);
