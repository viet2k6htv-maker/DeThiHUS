# Exam Library (Thư viện đề thi)

Static bilingual (`VI | EN`) exam library with sign up / log in, exam upload, moderation, and Admin user management.

- **Admin account:** `viet9a1k57@gmail.com` (automatically granted `admin` role upon registration).
- **Admin dashboard:** `admin.html` (appears as **Quản trị / Admin** in the header when signed in as Admin).
  - Approve or delete user-uploaded exams (regular user uploads start as *Pending approval*; Admin uploads are *Approved* immediately).
  - View all registered users and restrict/unrestrict (`Ban` / `Unban`) upload permissions.

## Try locally (Local demo mode)
- Windows (nothing to install): `powershell -ExecutionPolicy Bypass -File serve.ps1`
- Or, if you have Node: `npx serve .`

Then open http://localhost:8080.

## Connect Supabase (shared accounts, uploads & Admin management)
1. Create a free project at https://supabase.com
2. Open **SQL Editor → New query**, paste the full contents of `supabase-setup.sql`, and click **Run**.
3. Open **Authentication → Providers → Email** and turn off **Confirm email** if you want instant sign-up without email verification (or set **Authentication → URL Configuration → Site URL** to `https://viet2k6htv-maker.github.io/DeThiHUS/`).
4. Open **Project Settings → API** (or **Data API** / **API Keys**), copy **Project URL** and **anon / publishable public key** into `js/config.js`.
5. Sign up on the website using `viet9a1k57@gmail.com` to activate your Admin account.
