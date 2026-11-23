-- Unit 17: typed fee schedule amounts (integer cents plus a currency).
--
-- No schema change. The fee schedule lives inside the template snapshot
-- JSON, and this migration only rewrites that JSON for DRAFT versions.
--
-- What is NOT touched, ever:
--   * published template versions ("publishedAt" IS NOT NULL): immutable;
--   * contracts: a generated contract reads its published version;
--   * the legacy "blocks" and "variables" columns.
-- The renderer and validator keep reading the old text shape for those.
--
-- What IS rewritten: in a draft version ("publishedAt" IS NULL), a
-- feeSchedule block in the old shape
--     { "kind": "feeSchedule", "items": [{ "label", "amount": "<text>", "dueOn" }] }
-- becomes
--     { "kind": "feeSchedule", "currency": "USD",
--       "items": [{ "label", "dueOn", "amountCents": <integer> }] }
-- only when EVERY amount in that block is a plain number: digits with at
-- most two decimals ("3600", "3600.5", "3600.50"). That conversion is
-- lossless. A block with any other amount (a {{variable}}, "$3,600.00",
-- "TBD", a blank) is left exactly as it is, and the whole block stays in the
-- old shape so its rows never mix shapes. The editor shows such a block with
-- "Use number amounts", and it blocks publishing until it is converted there.
-- The same rule is `convertLegacyFeeSchedule` in lib/contracts/fees.ts.
--
-- A plain number names no currency, so converted blocks take 'USD', the
-- payment gate default. The editor shows it and lets the admin change it.
--
-- To list the draft blocks this migration left in the old shape, run:
--   SELECT t."name", v."versionNumber", b.ord AS block
--   FROM "contract_template_versions" v
--   JOIN "contract_templates" t ON t."id" = v."contractTemplateId"
--   CROSS JOIN LATERAL jsonb_array_elements(v."snapshot"->'blocks')
--     WITH ORDINALITY AS b(block, ord)
--   WHERE v."publishedAt" IS NULL
--     AND jsonb_typeof(v."snapshot"->'blocks') = 'array'
--     AND b.block->>'type' = 'feeSchedule'
--     AND NOT (b.block->'data' ? 'currency');

-- True for an old-shape fee schedule block whose amounts are all plain numbers.
CREATE FUNCTION pg_temp.fee_block_converts(block jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT block->>'type' = 'feeSchedule'
    AND jsonb_typeof(block->'data') = 'object'
    AND block->'data'->>'kind' = 'feeSchedule'
    AND NOT (block->'data' ? 'currency')
    AND jsonb_typeof(block->'data'->'items') = 'array'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(block->'data'->'items') AS item
      WHERE jsonb_typeof(item) <> 'object'
        OR jsonb_typeof(item->'label') IS DISTINCT FROM 'string'
        OR jsonb_typeof(item->'dueOn') IS DISTINCT FROM 'string'
        OR jsonb_typeof(item->'amount') IS DISTINCT FROM 'string'
        OR item->>'amount' !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
    );
$$;

-- The typed payload for a block that converts.
CREATE FUNCTION pg_temp.fee_block_typed(block jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_set(
    block,
    '{data}',
    jsonb_build_object(
      'kind', 'feeSchedule',
      'currency', 'USD',
      'items', COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'label', item->'label',
              'dueOn', item->'dueOn',
              -- Exact: numeric arithmetic, and at most two decimals by the
              -- check above, so the product is a whole number of cents.
              'amountCents', ((item->>'amount')::numeric * 100)::bigint
            )
            ORDER BY ord
          )
          FROM jsonb_array_elements(block->'data'->'items')
            WITH ORDINALITY AS i(item, ord)
        ),
        '[]'::jsonb
      )
    )
  );
$$;

UPDATE "contract_template_versions" AS v
SET "snapshot" = jsonb_set(
  v."snapshot",
  '{blocks}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN pg_temp.fee_block_converts(b.block) THEN pg_temp.fee_block_typed(b.block)
        ELSE b.block
      END
      ORDER BY b.ord
    )
    FROM jsonb_array_elements(v."snapshot"->'blocks') WITH ORDINALITY AS b(block, ord)
  )
)
WHERE v."publishedAt" IS NULL
  AND jsonb_typeof(v."snapshot") = 'object'
  AND jsonb_typeof(v."snapshot"->'blocks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v."snapshot"->'blocks') AS b(block)
    WHERE pg_temp.fee_block_converts(b.block)
  );

DROP FUNCTION pg_temp.fee_block_typed(jsonb);
DROP FUNCTION pg_temp.fee_block_converts(jsonb);
