# Deployment

## Vercel

1. Push the repository to GitHub.
2. In Vercel, choose **Add New > Project** and import it. The default settings are correct.
3. Deploy. With no environment variables, the app runs in local mode with the full demo.

Then add either optional service under **Settings > Environment Variables** and redeploy.

## AI model

| Variable | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | A key from the Claude Console |
| `AI_REQUIRE_AUTH` | `true`, recommended for public sites. Needs accounts to be set up |
| `AI_HOURLY_LIMIT` | Optional limit per server instance, 300 by default |

Set a spending limit in the Claude Console as well. The app's own limits are per instance, so they do not cap total cost.

Vercel limits request bodies to about 4.5 MB. A larger photo cannot use AI vision there, so the scanner falls back to on-device recognition.

## Accounts with Supabase

1. Create a Supabase project.
2. Open the **SQL Editor** and run `supabase/migrations/20260101000000_init.sql`. With the Supabase CLI, `supabase link` and `supabase db push` do the same.
3. Under **Authentication > URL Configuration**, set the site URL to your domain and add `https://your-domain/auth/callback` as a redirect URL. For local work, add `http://localhost:3000/auth/callback`.
4. Copy the project URL and the anon key into `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Never use the service role key.
5. Redeploy. These two values are built into the app, so a rebuild is required.

### Check it before sharing

This setup has not been run against a live Supabase project, so test it once:

- [ ] Create an account and confirm the email.
- [ ] Add an expense, sign in from another browser, and see it there.
- [ ] Scan a receipt and open the original image.
- [ ] Create a second account and confirm it sees none of the first account's data.
- [ ] Delete all data in Settings and confirm the tables and bucket are empty.

**Delete all my data** removes every row and image but keeps the sign-in. To remove the sign-in too, delete the user in the Supabase dashboard.

## Another host

Any Node.js 20.9+ host works:

```bash
npm ci
npm run build
npm start
```

Serve it over HTTPS, which offline support and secure cookies require. Make sure your proxy sets `X-Forwarded-For` itself, because rate limits rely on it.
