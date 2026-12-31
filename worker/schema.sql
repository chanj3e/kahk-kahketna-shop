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

/* الأسعار: بتتعدل من تاب "الأسعار" في الداشبورد، والمتجر بيقراها من /api/catalog.
   INSERT OR IGNORE عشان تشغيل الملف تاني عند كل نشر ميمسحش تعديلات عمر. */
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_per_kg REAL NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  updated INTEGER
);
CREATE TABLE IF NOT EXISTS tiers (
  kg REAL PRIMARY KEY,
  pct REAL NOT NULL,
  updated INTEGER
);

INSERT OR IGNORE INTO products (id, name, price_per_kg, position) VALUES
  ('kahk', 'كحك', 200, 1),
  ('kahk-malban', 'كحك ملبن', 200, 2),
  ('biscuit', 'بسكوت', 200, 3),
  ('ghorayeba', 'غريبة وبيتي فور', 200, 4);

INSERT OR IGNORE INTO tiers (kg, pct) VALUES (2, 15), (3, 20), (5, 25), (10, 35), (20, 50);
