# Exam Library

Static website: sign up / log in, upload exam files, browse & download.

## Try it now (Local demo mode)
No install needed. Open a terminal in this folder and serve it (ES modules don't work from `file://`):

- Windows (nothing to install): `powershell -ExecutionPolicy Bypass -File serve.ps1`
- Or, if you have Node: `npx serve .`

Then open http://localhost:8080.

In demo mode, accounts and files are saved **only in your own browser**. Nobody else can see them.

## Make it real (shared accounts & files, free)
1. Create a free project at https://supabase.com
2. SQL Editor -> paste `supabase-setup.sql` -> Run.
3. Project Settings -> API: copy **Project URL** and **anon public key** into `js/config.js`.
4. (Optional) Authentication -> Providers -> Email: turn off "Confirm email" for instant sign-up.
5. Deploy this folder for free on Vercel / Netlify / GitHub Pages / Cloudflare Pages to get a public link.

The anon key is safe to publish; access is protected by the Row Level Security policies in the SQL file.
