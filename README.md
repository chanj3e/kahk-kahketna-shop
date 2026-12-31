# كحكتك كحكتنا — Kahk Kahketna

## What it is

A one-page Arabic (RTL) online shop for a home bakery in Kafr El-Sheikh, Egypt.

Customers browse four products (كحك، كحك ملبن، بسكوت، غريبة وبيتي فور), pick a weight, and the
discount is calculated automatically on the total cart weight. Checkout is a real order form:
name, phone, address and notes, plus a payment choice — cash on delivery, InstaPay or Vodafone
Cash — and for the two transfer methods the customer must upload the transfer screenshot.
Orders land in a password-protected dashboard the owner opens on his phone, where he accepts,
rejects, marks as delivered, adds a delivery fee and sees the transfer photo. The dashboard also
sends a push notification to his phone the moment an order arrives.

## Stack

| Part | What it is |
| --- | --- |
| Shop (`/`) | Static HTML + CSS + vanilla JavaScript. No framework, no build step. Self-hosted fonts, mobile-first RTL. |
| API + dashboard (`/worker`) | Cloudflare Worker (plain JavaScript, zero npm dependencies) with D1 (SQLite) for orders. |
| Alerts | Web Push with VAPID + a service worker (`/sw.js`), plus in-page beeps and vibration. |
| Hosting used | Site on a static host, API on Cloudflare Workers. Either side can move anywhere. |

## File map

```
site/                 what the browser gets; upload this folder to the static host
site/index.html       the shop page
site/styles.css       the design, mobile-first RTL
site/app.js           cart, discount, checkout, payment screens
site/config.js        prices, WhatsApp number, API address
site/assets/          photos and videos from the bakery
site/fonts/           Amiri + Almarai, self-hosted woff2
worker/               the API and the dashboard, deployed to Cloudflare as one unit
worker/worker.js      create order, login, list, status, transfer photo, push
worker/admin.html     the dashboard page the Worker serves
worker/schema.sql     D1 tables
worker/wrangler.toml  Worker config
worker/deploy.sh      one-shot deploy script
worker/README.md      how to deploy the Worker
social/               Instagram/Facebook post and story templates (HTML to PNG)
```

## Run the shop locally

```bash
python3 -m http.server 8000 --directory site
# open http://localhost:8000
```

With `apiUrl` empty in `config.js` the checkout falls back to a prefilled WhatsApp message, so the
site works with no backend at all.

## Run the worker locally

```bash
cd worker
npm install
npx wrangler d1 execute kahk_orders --local --file=schema.sql
printf 'ADMIN_PASSWORD=test1234\nSESSION_SECRET=local-dev-secret\n' > .dev.vars
npx wrangler dev --port 8787
```

Then set `apiUrl: "http://127.0.0.1:8787"` in `config.js` and add `http://127.0.0.1:8000` to the
`ALLOWED` list in `worker/worker.js` (CORS). Dashboard: <http://127.0.0.1:8787/admin>.

## Configure

Shop identity lives in `config.js`: brand, WhatsApp number, Vodafone Cash number, InstaPay handle and
payment link, product names and descriptions, the available weights (`sizes`), and the default
per-kilo prices (`pricePerKg`) with the default discount tiers (`tiers`, as `{ kg, pct }` on the
total cart weight).

Prices and discounts are changed by the owner from the dashboard, in the "الأسعار" tab, and stored
in D1: one price per kilo for each product and one discount percentage for each weight. The shop
reads them from `GET /api/catalog` on load and recomputes every weight's price from the current
per-kilo price and the current discount for that weight, so a change shows up without a deploy.
`config.js` keeps the same values as a fallback: if the API is slow or down the page still renders
at the last prices it knows, which are the ones in `config.js` or the last catalog saved in the
visitor's browser.

## Deploy

Shop: push the folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, Surge).

Worker:

```bash
cd worker
npm install
npx wrangler login                                   # or set CLOUDFLARE_API_TOKEN
npx wrangler d1 create kahk_orders                   # copy the id into wrangler.toml
npx wrangler d1 execute kahk_orders --remote --file=schema.sql
npx wrangler secret put ADMIN_PASSWORD               # dashboard password
npx wrangler secret put SESSION_SECRET               # long random string
npx wrangler secret put VAPID_JWK                    # private VAPID key (JSON), for push
npx wrangler deploy
```

Put the resulting `https://<worker>.workers.dev` in `config.js` as `apiUrl`, and set
`VAPID_PUBLIC` / `VAPID_SUB` in `wrangler.toml`. Generate a VAPID key pair once with any
web-push tool and keep the private half in the Worker secret only.

## Security notes

- Creating an order is open (that is the point), with server-side validation of every field.
- Reading orders, changing status and fetching a transfer photo all require the dashboard session
  (HMAC-signed, HttpOnly, Secure cookie, 30 days) and the password is compared on the server with
  a brute-force counter.
- The session cookie is signed with `SESSION_SECRET`, which has no default. If the secret is missing
  the Worker refuses every admin request and every login (503) and logs the reason, instead of
  falling back to a value that is printed in this file. Set it with
  `npx wrangler secret put SESSION_SECRET`; `deploy.sh` generates a random one for you.
- CORS answers only the origins in `ALLOWED`; any other origin gets no `access-control-allow-origin`
  header at all, so the browser blocks the response.
- This repo contains no secrets, no credentials, no database id, no customer data. `apiUrl` is
  blank and the Cloudflare ids and VAPID keys are placeholders.
