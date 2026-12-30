CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  ts INTEGER NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  notes TEXT,
  items TEXT NOT NULL,
  weight REAL NOT NULL,
  subtotal REAL NOT NULL,
  pct REAL NOT NULL,
  discount REAL NOT NULL,
  total REAL NOT NULL,
  payment TEXT NOT NULL,
  payment_label TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  fee REAL NOT NULL DEFAULT 0,
  shot TEXT,
  updated INTEGER
);
CREATE INDEX IF NOT EXISTS orders_ts ON orders(ts DESC);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE TABLE IF NOT EXISTS loginfail (k TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  ua TEXT,
  created INTEGER NOT NULL
);
