# farlings

A React and Vite app for keeping up with friends across time zones. Supabase handles authentication and account data.

## Local setup

Use Node.js 24. Copy `.env.example` to `.env.local` and set:

- `VITE_SUPABASE_URL` to your Supabase project URL.
- `VITE_SUPABASE_ANON_KEY` to your Supabase publishable key or legacy anon key.

Vite exposes these values to the browser. Keep Supabase secret and service-role keys out of Vite environment variables. Supabase Row Level Security controls access to account data.

```sh
npm ci
npm run dev
```

Run `npm run lint`, `node --test`, and `npm run build` to verify changes.

## Vercel deployment

1. Import the farlings repository in Vercel. Select the **Vite** framework preset and **Node.js 24.x**. The build command is `npm run build` and the output directory is `dist`.
2. Add the two required Supabase variables from `.env.example` to the Production environment. Configure Preview separately if you want preview builds to connect to Supabase.
3. Verify the target Supabase project has the original app schema, RLS policies, and the functions in `sql/save-owned-group.sql`, `sql/friend-requests.sql`, `sql/friend-invite-links.sql`, `sql/shared-groups.sql`, `sql/group-invite-links.sql`, `sql/group-membership-management.sql`, `sql/group-invitation-management.sql`, `sql/profile-timezone-sharing.sql`, `sql/connected-friend-details.sql`, `sql/friend-country-sharing.sql`, and `sql/connected-group-invitations.sql`. Apply a script only if its changes are missing. The SQL files are incremental and assume the original schema exists.
4. Deploy, then set **Supabase → Authentication → URL Configuration → Site URL** to the production URL. Enable email confirmation for email signup. Add any exact additional auth redirect URLs you use. Redeploy if you change the Vercel environment variables.
5. On the production URL, check sign-in, refresh, log out, and both invitation flows with test accounts. Copy friend invite links from the production URL so recipients can open them.

See the [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite) and [Supabase redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls).

In the Supabase database dashboard, open `connected_friend_details` to inspect accepted connections. It shows the current account display name, the opted-in country and time zone, and the effective clock time zone.

The friends map uses [public-domain Natural Earth coastlines](https://www.naturalearthdata.com/downloads/110m-physical-vectors/), rendered as a local map image.

Apply `sql/connected-group-invitations.sql` before deploying automatic connected-friend group invitations. Newly added reciprocal, accepted connections receive an invitation in Groups and join only after accepting. Existing group selections are unchanged. Re-saving a group does not resend declined or pending invitations. Owners can use the existing username invitation form to invite someone again.

Apply `sql/group-friend-invitation-status.sql` to show group invitation statuses. Connected friends appear as pending until they accept; declined invitations are hidden from the group member cards. Personal, manually added friends continue to appear without an invitation status.

Apply `sql/shared-group-member-details.sql` for accepted shared group pages. Owners and joined members see the same group roster. New users who choose a city review three preselected group sharing options before finishing setup. They can finish without sharing or adjust each value later in Settings. Friend sharing is separate. Reapply this script if you installed the earlier version. Personal friend notes, custom names, colors, and non-account friends are private to the owner.
