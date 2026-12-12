-- The measures each of the units a household starts with belongs to, and how
-- much one of it is, so that a recipe can be shown in US or metric measures
-- (Phase 5 plan, section 5.1). Hand-written seed data.
--
-- The household's own entries always win. A unit is found by its seeded ID,
-- so a unit the household made is never touched; its system is filled only
-- where it has none, and its standard only where neither its amount nor what
-- it is counted in was set. The other seeded units (a pinch, a can, a clove)
-- have no standard and are shown as written. Volumes are counted in
-- milliliters and weights in grams; US measures are the US customary ones.

-- teaspoon
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 4.92892159375 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000001';

-- tablespoon
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 14.78676478125 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000002';

-- cup
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 236.5882365 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000003';

-- fluid ounce
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 29.5735295625 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000004';

-- pint
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 473.176473 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000005';

-- quart
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 946.352946 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000006';

-- gallon
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 3785.411784 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000007';

-- milliliter
UPDATE units SET
  system = COALESCE(system, 'metric'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 1 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000008';

-- liter
UPDATE units SET
  system = COALESCE(system, 'metric'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 1000 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'ml' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-020000000009';

-- ounce
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 28.349523125 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'g' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-02000000000a';

-- pound
UPDATE units SET
  system = COALESCE(system, 'us'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 453.59237 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'g' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-02000000000b';

-- gram
UPDATE units SET
  system = COALESCE(system, 'metric'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 1 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'g' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-02000000000c';

-- kilogram
UPDATE units SET
  system = COALESCE(system, 'metric'),
  standard_quantity = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 1000 ELSE standard_quantity END,
  standard_unit = CASE WHEN standard_quantity IS NULL AND standard_unit IS NULL THEN 'g' ELSE standard_unit END
WHERE id = '00000000-0000-7000-8000-02000000000d';
