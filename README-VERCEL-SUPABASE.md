# ELUM LOGISTICS — Vercel + Supabase edition

This edition replaces the Cloudflare Worker/D1 backend with Supabase Auth + PostgreSQL and deploys the static site on Vercel.

## 1. Configure Supabase

1. In `public/supabase-config.js`, replace `PASTE_YOUR_SB_PUBLISHABLE_KEY_HERE` with your Supabase **publishable** key. Never put a secret/service-role key in browser code.
2. The existing SQL you ran creates `profiles` and `shipments` with RLS. Now run `supabase-migration.sql` in Supabase SQL Editor to add the safe public tracking RPC.
3. In Supabase Authentication settings, configure the Site URL and allowed redirect URLs for your Vercel domain after deployment.
4. For the first admin, register your own account, then in SQL Editor run:
   `update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR_EMAIL');`
   Replace the email with your own. Do not let users choose their own admin role.

## 2. Deploy on Vercel

1. Import the existing GitHub repository into Vercel.
2. Set Root Directory to the folder containing `package.json`, `vercel.json`, and `public/`. If those files are at repository root, use `.` or leave default.
3. Framework preset: Other. Build command: leave blank. Output directory: `public`.
4. Deploy. The site uses Supabase directly from the browser; no Vercel environment variables are required for this simple static setup because the public URL and publishable key are in `public/supabase-config.js`.

## Notes

- This is an early deployable migration, not a production-audited courier platform.
- Shipment ETAs are illustrative estimates, not live route calculations.
- Add email verification, abuse/rate limiting, privacy/legal pages, operational monitoring, and stronger admin audit controls before real customer use.
- The database policies from the initial SQL only allow customers to see their own records and admins to see/update all records. Public tracking returns a restricted set of fields via the RPC.
