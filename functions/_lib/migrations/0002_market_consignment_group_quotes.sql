CREATE INDEX IF NOT EXISTS market_consignments_group_quotes ON market_consignments (
  period,
  json_extract(entry, '$.itemId'),
  COALESCE(json_extract(entry, '$.sizeTag'), ''),
  COALESCE(json_extract(entry, '$.shiny'), 0),
  json_extract(entry, '$.priceMin'),
  updated_at DESC,
  id DESC
);
