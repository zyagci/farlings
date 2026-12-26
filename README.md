# farlings

A React and Vite app for keeping up with friends across time zones. Supabase handles authentication and account data.

## Local setup

Use Node.js 24. Copy `.env.example` to `.env.local` and set:

- `VITE_SUPABASE_URL` to your Supabase project URL.
- `VITE_SUPABASE_ANON_KEY` to your Supabase publishable key or legacy anon key.
- Optional: `VITE_GOOGLE_CLIENT_ID` to the public Web OAuth client ID for **Create Google Meet**. Enable Google Calendar API and authorize the origin where farlings runs. Keep the OAuth client secret out of Vite variables.

Vite exposes these values to the browser. Keep Supabase secret and service-role keys out of Vite environment variables. Supabase Row Level Security controls access to account data.

```sh
npm ci
npm run dev
```

Run `npm run lint`, `node --test`, and `npm run build` to verify changes.

## Vercel deployment

1. Import the farlings repository in Vercel. Select the **Vite** framework preset and **Node.js 24.x**. The build command is `npm run build` and the output directory is `dist`.
2. Add the two required Supabase variables from `.env.example` to the Production environment. Add `VITE_GOOGLE_CLIENT_ID` there too if enabling automatic Meet creation. Configure Preview separately if you want preview builds to connect to Supabase or Google Calendar.
3. Verify the target Supabase project has the original app schema, RLS policies, and the functions in `sql/save-owned-group.sql`, `sql/friend-requests.sql`, `sql/friend-invite-links.sql`, `sql/shared-groups.sql`, `sql/group-invite-links.sql`, `sql/group-membership-management.sql`, `sql/group-invitation-management.sql`, `sql/profile-timezone-sharing.sql`, `sql/connected-friend-details.sql`, and `sql/friend-country-sharing.sql`. Apply a script only if its changes are missing. The SQL files are incremental and assume the original schema exists.
4. Deploy, then set **Supabase → Authentication → URL Configuration → Site URL** to the production URL. Enable email confirmation for email signup. Add any exact additional auth redirect URLs you use. Redeploy if you change the Vercel environment variables.
5. On the production URL, check sign-in, refresh, log out, and both invitation flows with test accounts. Copy friend invite links from the production URL so recipients can open them.

See the [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite) and [Supabase redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls).

In the Supabase database dashboard, open `connected_friend_details` to inspect accepted connections. It shows the current account display name, the opted-in country and time zone, and the effective clock time zone.

The friends map uses [public-domain Natural Earth coastlines](https://www.naturalearthdata.com/downloads/110m-physical-vectors/), rendered as a local map image.
