# kahk-orders — خدمة استقبال الطلبات والداشبورد

Cloudflare Worker + D1 (SQLite). المجاني بالكامل.

## الملفات
- `worker.js` — الـ API: استقبال طلب، تسجيل دخول الداشبورد، قراءة الطلبات، تغيير حالتها، صورة التحويل.
- `admin.html` — صفحة الداشبورد (بتتقدّم من الـ Worker نفسه).
- `schema.sql` — جداول الطلبات.
- `wrangler.toml` — إعدادات النشر.

## النشر لأول مرة
```bash
cd worker
npm install
npx wrangler login                      # أو CLOUDFLARE_API_TOKEN
npx wrangler d1 create kahk_orders      # خُد database_id وحطه في wrangler.toml
npx wrangler d1 execute kahk_orders --remote --file=schema.sql
npx wrangler secret put ADMIN_PASSWORD  # باسورد الداشبورد
npx wrangler secret put SESSION_SECRET  # نص عشوائي طويل
npx wrangler deploy
```

## بعد النشر
- حط رابط الـ Worker في `config.js` في `apiUrl` عند الموقع، وانشر السايت.
- الداشبورد: `https://<worker>.workers.dev/` — باسورد واحد، وجلسة ٣٠ يوم.

## تشغيل محلي
```bash
npx wrangler d1 execute kahk_orders --local --file=schema.sql
npx wrangler dev --local --port 8787
```
`.dev.vars` فيه `ADMIN_PASSWORD` و`SESSION_SECRET` للتجربة المحلية فقط.

## الأسعار
- تاب "الأسعار" في الداشبورد بيعدّل سعر الكيلو لكل صنف، ونسبة الخصم لكل وزن (٢، ٣، ٥، ١٠، ٢٠ كيلو).
- الأسعار متخزنة في D1 في جدولين: `products` (id, name, price_per_kg) و`tiers` (kg, pct).
- `GET /api/catalog` مفتوح للمتجر: بيرجّع الأصناف والأسعار والخصوم. `POST /api/admin/pricing` بيحفظ، ولازم جلسة الداشبورد.
- `schema.sql` بيزرع نفس أسعار وأخصام أول نشر بـ `INSERT OR IGNORE`، فتشغيله تاني عند أي نشر مبيلمسش تعديلات عمر.

## الحماية
- إنشاء طلب مفتوح لأي حد (POST /api/order) مع تحقق من الحقول.
- قراءة أي طلب أو صورة تحويل لازم جلسة الداشبورد (كوكي موقّع HMAC، HttpOnly، Secure).
- الباسورد نفسه مش موجود في الصفحة، وبيتقارن على السيرفر، مع حد لمحاولات الدخول الغلط.
