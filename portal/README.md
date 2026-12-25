# DMEAS coursework portal

This folder contains the React and Tailwind website, the Vite setup and the SQL files for a new Supabase project. Start here even if the surrounding repository contains an earlier Express backend. Nothing in this build reads XAMPP, backend/.env, the old database or its passwords.

## Install and connect

1. Open a VS Code terminal inside this portal folder. With a current Node installation use `npm.cmd ci` in Windows PowerShell. Use `npm ci` on macOS or Linux.
2. Use one fresh Supabase project for the whole group. The owner should open the SQL Editor and run all of supabase/setup.sql once. The 11 tables live in the dmeas schema. Keep this schema outside the exposed Data API schemas. The public entry points are dmeas_workspace and dmeas_change. An existing dmeas schema or evidence bucket stops setup. Do not remove existing data.
3. In Supabase Authentication, make sure Email is enabled. Set Site URL and one allowed redirect URL to http://127.0.0.1:5173 for local work. Use a custom SMTP provider for confirmations outside your project team. See https://supabase.com/docs/guides/auth/auth-smtp.
4. If this folder came from GitHub, copy .env.example to .env.local first. Edit .env.local in this folder. Paste the Project URL after VITE_SUPABASE_URL= and the matching publishable key beginning sb_publishable_ after VITE_SUPABASE_PUBLISHABLE_KEY=. Both are browser values. Keep backend credentials, secret keys, service role keys and passwords out of this folder.
5. Run `npm.cmd run dev` in this folder. Open http://127.0.0.1:5173. Restart Vite after changing the environment. For another laptop, clone the GitHub repository and repeat steps 1, 4 and 5 only.
6. Register the designated administrator through the website, confirm the email and sign in to create a profile. In Supabase SQL Editor copy supabase/first-admin.sql, replace only REPLACE_WITH_YOUR_EMAIL in the editor, keep the quotes and run once. Refresh. Keep the template on disk unchanged.
7. New accounts start as civilian. Once someone has signed in, the administrator can open Users, Manage access, choose Authority, leave Allow access checked, record a reason and select Update access. Only assign this role to verified participants. Never share sign-in credentials or grant database access to give someone an app role.

## How the system works

- Civilian accounts save an optional alert location. Search sends terms to Photon and OpenStreetMap provides map tiles. GPS requires permission. Type a label after dragging the pin.
- Civilians and authorities can submit reports with an optional image or video up to 8 MB. Titles, public updates and locations may be shared with recipients. Avoid personal information. Attachments use private Storage and short-lived links.
- The database gives each report a department by category. All authorities share a desk and can filter the queue by department. No actual emergency services receive these reports.
- Verification creates an in-app alert for opted-in civilians within the selected severity radius for one hour. Default distances are coursework assumptions. The app subscribes to new inbox entries and refreshes other visible data every 15 seconds. This does not deliver SMS or background push notifications.
- Authorities register teams under Dispatch. A team can be assigned to one active report at a time. The team status and incident status are separate. Enter On scene to record the time of arrival. Finish or cancel dispatch, end active alerts and publish Under control before Resolved. Chat is restricted to authorities.
- Staff enter facilities and optional illustrative route points. These lines are not safe navigation advice. The map shows reported positions. There is no continuous vehicle tracking. Charts use district entries, Sri Lankan date boundaries and first recorded on-scene times. The dashboard is designed for a small group.

## File guide

| Source | What it does |
| --- | --- |
| src/main.jsx, src/App.jsx | Entry point, sessions, role menus, summaries, refresh and notifications |
| src/Geo.jsx | Leaflet map, pins, search, locations and route display |
| src/Incidents.jsx | Reporting, media, departmental queues, review, dispatch, updates and chat |
| src/Operations.jsx | Alert inbox, saved location, facilities, teams, accounts and activity log |
| src/Analytics.jsx | Charts, dates, response time, resource counts and CSV |
| src/api.js | Supabase connections, file uploads, RPCs and distance calculation |
| src/index.css, src/ui.jsx | Tailwind styles and reusable controls |
| supabase/setup.sql | Tables, storage policies, server-side validation and role-specific data |
| supabase/first-admin.sql | Initial administrator only |

## Deploy after the build

Choose the GitHub repository and set Root Directory to portal, framework Vite, command npm run build and output dist. Set the two browser variables in Vercel before deployment. Use the final HTTPS origin as the Supabase Site URL and an allowed redirect. Keep the local redirect. Redeploy after changing variables. A course site with participant data should be restricted to authorised users. This application is a teaching project, not an operational warning service.

This source is an AI-assisted starting point. Follow your course's rules, keep your own changes in Git and explain the parts you actually implement. No sample accounts, reports or recorded test outcomes are included.

## Emergency, language and help features
Run supabase/add-features.sql once in the SQL Editor after setup.sql. Then: the red Emergency button works without signing in (English, Sinhala, Tamil), officers see SOS reports on Overview, report pages have Assistance messages, and Forgot password emails a reset link. SMS messages are queued in dmeas.sms; no gateway is connected.
