CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  fiat_amount REAL NOT NULL,
  fiat_currency TEXT NOT NULL,
  settlement_asset TEXT NOT NULL,
  settlement_amount REAL NOT NULL,
  usd_amount REAL NOT NULL,
  description TEXT NOT NULL,
  seller_address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  paid_at TEXT,
  tx_signature TEXT,
  payer_mint TEXT,
  payer_symbol TEXT,
  payer_amount REAL,
  historical_fiat_value REAL,
  price_source_url TEXT NOT NULL,
  price_fetched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_seller ON invoices(seller_address, created_at DESC);
