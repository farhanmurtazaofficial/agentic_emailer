# Agentic Academic Outreach Tool v3 (Vercel Free)

## Included Features
- **Login / Register Modal** triggered when clicking `Go to Dashboard`
- **Admin Approval Workflow**: New registrations send Approve / Reject links to `farhanmurtaza54@gmail.com`
- **4-Step Setup Wizard**: Country, Target Count, Intake, Degree, Research Field, Professor Type, Email Tone, CV Upload (PDF/DOCX), Sending Gmail, Notification Email, and Test Mode Email
- **TEST MODE Pill Toggle Switch (ON/OFF)**: ON routes all sends only to your saved `test_email`; OFF sends directly to professors' `Official Email ID`
- **Exact Dashboard Columns**: Checkbox, Professor Name, Country, University, Research Paper, Official Email ID (unique key), Subject Line (+ Eye icon), Mail Content (+ Eye icon), Attachments (multi-file), Actions (`Schedule`, `Draft`, `Send`)
- **Country Breakdown & Filter** + **Agentic Auto-Schedule** (timezone-matched Mon–Fri slots)
- **Cloud Dispatch**: Vercel Cron + optional free GitHub Actions 30-min cron (`.github/workflows/scheduler.yml`)
- **Gemini AI Discovery**: `maxDuration = 300`, JSON mode, safe array parsing, `503`/`429` retry + `gemini-4-hydrogen` fallback

## Quick Live Deploy Steps
1. Run `supabase/schema.sql` in Supabase -> SQL Editor -> New Query -> Run.
2. Push this folder to your GitHub repo (`main` branch).
3. Add env vars from `.env.example` in Vercel -> Settings -> Environment Variables (Production).
4. Redeploy on Vercel.
5. (Optional) Add `APP_URL` and `CRON_SECRET` to GitHub Repo Secrets to enable every-30-min scheduled email dispatch even when your PC is offline.
# agentic_emailer
