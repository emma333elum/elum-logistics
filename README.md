# Elum Logistics

A responsive logistics website starter with real photography, shipment booking, tracking, customer accounts, and an admin shipment-management API.

## Stack

- Frontend: HTML, CSS, vanilla JavaScript
- Backend: Cloudflare Worker
- Database: Cloudflare D1 (SQLite)
- Hosting: Cloudflare Workers static assets
- Authentication: PBKDF2 password hashing + opaque server-side sessions in HttpOnly cookies

## Important before deployment

This is a working starter project, not a fully audited production logistics platform. It does not connect to real drivers, maps, SMS, payment providers, route calculation, or courier networks. Delivery estimates are illustrative. Add operational processes and security review before accepting real customer shipments.

## 1. Install

Install Node.js on your computer, then in this project folder run:

```bash
npm install
npx wrangler login
```

## 2. Create the D1 database

```bash
npx wrangler d1 create elum-logistics-db
```

Cloudflare prints a `database_id`. Copy it into `wrangler.toml`, replacing:

```toml
database_id = "REPLACE_WITH_YOUR_D1_DATABASE_ID"
```

Initialize the remote database:

```bash
npm run db:init
```

For local development database:

```bash
npm run db:init:local
```

## 3. Run locally

```bash
npm run dev
```

Open the local URL Wrangler prints. Use the same origin for the website and API.

## 4. Deploy

```bash
npm run deploy
```

Wrangler will publish the Worker and the `public/` static website. The D1 binding is configured in `wrangler.toml`.

## 5. Create an administrator

New sign-ups are always customers. Do not expose an admin registration form.

First create an account through the website. Then find its email and promote it using a D1 query:

```bash
npx wrangler d1 execute elum-logistics-db --remote --command="UPDATE users SET role='admin' WHERE email='YOUR-ADMIN-EMAIL';"
```

Replace the email with the account you created. Log out and log back in after promotion.

The admin API endpoint for status updates is:

```http
PATCH /api/admin/shipments/ELM-TRACKINGCODE
Content-Type: application/json

{"status":"In transit","admin_note":"Departed sorting centre"}
```

Allowed statuses: `Pending`, `Confirmed`, `Picked up`, `In transit`, `Out for delivery`, `Delivered`, `Cancelled`.

The current starter includes the secure admin API, but not a polished admin dashboard screen yet. Admin users can see all shipments in the account dashboard; add a dedicated admin status editor before operating at scale.

## API overview

- `GET /api/health` — health check
- `POST /api/auth/register` — create customer account
- `POST /api/auth/login` — sign in
- `POST /api/auth/logout` — sign out
- `GET /api/auth/me` — current account
- `POST /api/shipments` — create shipment (login required)
- `GET /api/shipments` — list own shipments; admin sees all
- `GET /api/track?code=ELM-...` — public tracking lookup
- `PATCH /api/admin/shipments/:trackingCode` — update status (admin only)

## Production checklist

Before real public use:
- Add rate limiting / bot protection to registration, login and tracking.
- Add email verification and password reset.
- Add an admin UI with audit history and role-management safeguards.
- Add CSRF protection appropriate to your final domain and deployment setup.
- Add privacy policy, terms, retention rules and a support contact.
- Add phone verification or another delivery-contact verification process.
- Validate package restrictions and operational delivery zones.
- Integrate real courier status events before promising live tracking.
- Confirm image licences and replace demo imagery with licensed brand assets.
- Configure a custom domain and test HTTPS, cookies, backups and D1 migrations.

## Images

The demo uses remote Unsplash image URLs. They require an internet connection and should be replaced with licensed images selected for your final brand.
