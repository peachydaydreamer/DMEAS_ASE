# DMEAS Portal (React + Vite + Tailwind + Supabase)

This folder contains the complete **Disaster Management & Emergency Alert System (DMEAS)** web & installable mobile PWA application, its PostgreSQL/Supabase schema migrations, and its external SMS/Email delivery Edge Function.

---

## 1. Local Setup

1. Open a terminal inside `portal/`:
   ```bash
   npm ci          # Windows PowerShell: npm.cmd ci
   ```
2. Copy `.env.example` to `.env.local` and set your Supabase browser credentials:
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
   *(Keep database passwords and `service_role` keys out of this folder — never commit `.env.local`.)*
3. In **Supabase Dashboard → Authentication → URL Configuration**, enable Email sign-in and add:
   - `http://127.0.0.1:5173/**` (local development)
   - `https://<your-vercel-domain>/**` (production Vercel site)
4. Start Vite:
   ```bash
   npm run dev     # Windows PowerShell: npm.cmd run dev
   ```
   Open `http://127.0.0.1:5173`.

---

## 2. Database Setup (Exact Run Order)

Run these SQL scripts in **Supabase Dashboard → SQL Editor** in order on a fresh Supabase project (all migrations after `setup.sql` are idempotent and safe to re-run):

| Order | SQL File | Purpose |
|---|---|---|
| 1 | `supabase/setup.sql` | Base `dmeas` schema (11 tables), RLS, private `dmeas-evidence` storage bucket, core workspace & change RPCs |
| 2 | `supabase/add-features.sql` | Multilingual SOS table, SMS outbox, and incident Assistance messages |
| 3 | `supabase/add-responders.sql` | 4th role (`responder`), 6-step field progress, team availability, and multi-team incident dispatch |
| 4 | `supabase/add-messages.sql` | Base Messages Hub tables (`dmeas.direct_messages`, `dmeas.dm_reads`) & read-receipt RPC (`dmeas_dm_read`) |
| 5 | `supabase/add-sos-workflow.sql` | SOS call-confirmation workflow & Authority SOS-to-incident dispatch |
| 6 | `supabase/add-profile-gamify.sql` | Editable user profiles (`phone`, `district`, `bio`) & Preparedness Readiness Hub XP/badges/streaks |
| 7 | `supabase/add-sos-media-auto-alerts.sql` | Photo/video uploads on SOS + automatic early-warning geo-targeted alerts on incident submission |
| 8 | `supabase/add-departments.sql` | 5th role (`department`) for the 5 official Government Department Portals & multi-department incident routing |
| 9 | `supabase/harden-nfr.sql` | Nationwide 25-district scalability indexes, full RLS audit, and role-scoped Realtime subscriptions |
| 10 | `supabase/add-officer-reporting.sql` | Real-time field disaster reporting RPC (`dmeas_report`) for Civilians, Authorities, and all 5 Department Portals |
| 11 | `supabase/add-verified-alerts.sql` | Automatic multi-channel alert broadcast upon verification (`dmeas.inbox`, `dmeas.sms`, `dmeas.email_outbox`) with hazard-specific safety steps |
| 12 | `supabase/harden-audit-and-rbac.sql` | Append-only tamper protection trigger on `dmeas.audit` + authenticated `login`/`logout` audit logging |
| 13 | `supabase/add-interagency-collab.sql` | Self-contained Messaging Hub upgrade adding the **Inter-Agency Command Room** (`coordination`) and **Internal Emergency Announcements** (`dmeas.announcements`) |
| 14 | `supabase/add-delivery-webhook.sql` | Delivery status tracking (`sent` / `failed` / `provider_ref`) and `service_role`-only RPC (`dmeas_mark_delivery`) for external SMS/Email delivery |

### Promote the First System Administrator
1. Register your administrator account on the website, confirm your email, and sign in once so your profile row is created.
2. Open `supabase/first-admin.sql`, copy it into the SQL Editor, replace `REPLACE_WITH_YOUR_EMAIL` with your email (keeping quotes), and run once.
3. Refresh the app — you now have full **Users** and **Activity log** access. From **Users → Manage access**, promote verified staff to **Authority**, **Department** (choosing one of the 5 departments), or **Emergency Responder** (linking a registered response team).

---

## 3. External SMS & Email Delivery (Edge Function)

When a disaster is verified or an SOS is received, PostgreSQL atomically queues rows in `dmeas.sms` and `dmeas.email_outbox`. The included Supabase Edge Function **`supabase/functions/dispatch-alerts/index.ts`** delivers them externally via **Resend** (Email) and **Notify.lk** (Sri Lanka SMS) or **Twilio** (Global SMS).

### Setup Steps
1. Run `supabase/add-delivery-webhook.sql` in Supabase SQL Editor.
2. Deploy the Edge Function from the `portal/` folder using the Supabase CLI:
   ```bash
   supabase functions deploy dispatch-alerts --no-verify-jwt
   ```
3. In **Supabase Dashboard → Edge Functions → Secrets**, add:
   - `WEBHOOK_SECRET` — any strong random string
   - **Email (Resend):** `RESEND_API_KEY`, `ALERT_FROM_EMAIL` (e.g. `DMEAS Alerts <onboarding@resend.dev>`)
   - **SMS (Notify.lk for Sri Lanka):** `NOTIFYLK_USER_ID`, `NOTIFYLK_API_KEY`, `NOTIFYLK_SENDER_ID`
   - *(Or for Twilio instead of Notify.lk)*: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
4. In **Supabase Dashboard → Database → Webhooks**, create two webhooks on **Insert** pointing to your deployed `dispatch-alerts` function URL with HTTP header `x-dmeas-webhook-secret: <YOUR_WEBHOOK_SECRET>`:
   - Webhook 1: Table `dmeas.email_outbox` → Event `INSERT`
   - Webhook 2: Table `dmeas.sms` → Event `INSERT`

*(If no provider API keys are set yet, the function safely marks rows `queued_no_provider` instead of failing.)*

---

## 4. File Guide

| Path | Responsibility |
|---|---|
| `src/main.jsx`, `src/App.jsx` | App shell, role navigation (5 roles / 5 department portals), multi-role Realtime push, offline snapshot cache, connection health pill, auth audit hooks |
| `src/api.js` | Per-tab isolated Supabase Auth client, exponential-backoff retries, client-side photo compression, private signed evidence URLs, Sri Lanka 25-district & department constants |
| `src/Incidents.jsx` | Real-time disaster reporting (25 districts, live media preview, GPS lock), Authority verification & multi-department routing, incident timeline & coordination chat |
| `src/Department.jsx` | Dedicated dashboard for the 5 official Government Department Portals (routed incident queue, department team management & dispatch) |
| `src/Responder.jsx` | Emergency Responder portal (6-step response progress, continuous live GPS `watchPosition` tracking, completion notes, availability status) |
| `src/Geo.jsx` | Interactive Leaflet/OpenStreetMap + Satellite map with toggleable layers (*Affected zones, Evacuation routes, Shelters, Hospitals, Live response units*) and Sri Lanka pin picker |
| `src/Operations.jsx` | Verified Alerts with hazard-specific safety & evacuation actions, saved civilian location, Shelters & Hospitals management, Admin Users (with role filters) & exportable Activity Log |
| `src/Messages.jsx` | Live Messages Hub: Internal Emergency Announcements & linked incident briefings, Inter-Agency Command Room, Team Dispatch channels, and Civilian Help Desk |
| `src/Help.jsx` | Floating multilingual Emergency SOS & Help drawer (English, සිංහල, தமிழ்) with photo/video upload, Authority SOS call-confirmation queue, and Assistance chat |
| `src/Analytics.jsx` | Executive dashboard: disaster trend line chart, verification/arrival/resolution response times, high-risk district scoring, shelter/hospital & team utilization, CSV & Print/PDF export |
| `src/Profile.jsx`, `src/Preparedness.jsx` | Editable user profiles and interactive Readiness Hub gamification (checklists, quizzes, badges, streaks) |
| `src/ui.jsx`, `src/index.css` | Shared accessible UI components (`48 px` tap targets) and Tailwind CSS v4 styles |
| `public/manifest.webmanifest`, `public/icon.svg` | Installable Mobile Web App (PWA) manifest & home-screen icon |
| `vercel.json` | Production security headers (`HSTS`, `X-Frame-Options: DENY`, `Permissions-Policy`) & SPA routing |
| `supabase/*.sql` | Complete, idempotent PostgreSQL schema, RLS policies, indexes, triggers, and `SECURITY DEFINER` RPCs |
| `supabase/functions/dispatch-alerts/index.ts` | Supabase Edge Function for external Email (Resend) & SMS (Notify.lk / Twilio) delivery |

---

## 5. Deploy on Vercel

1. Import your GitHub repository in Vercel and configure:
   - **Root Directory:** `portal`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. Under **Settings → Environment Variables (Production)**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
3. Deploy (or **Redeploy** with *Use existing Build Cache* unchecked after editing env vars).
4. Add your live Vercel domain to **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`).

---

*DMEAS is developed as an academic disaster management coursework project. In any real life-threatening emergency in Sri Lanka, dial **119**, **1990**, **110**, or **117** directly.*