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

## Accounts with Neon

1. Create a Neon project.
2. Turn on **Neon Auth** for the branch. Under email and password, require email verification and choose the **code** method.
3. Turn on the **Data API** for the same database, using Neon Auth, without the default grants. The migration grants exactly what is needed.
4. Open the **SQL Editor** and run `db/migrations/20260101000000_init.sql`. Run it after step 2, because it refers to the users table that Neon Auth creates. Then refresh the Data API's schema cache.
5. In Neon Auth, add your address (`https://your-domain`) as a trusted domain, and turn off localhost for a production branch.
6. Set these variables and redeploy. Whether accounts exist is decided at build time, so a rebuild is required.

| Variable | Value |
| --- | --- |
| `NEON_AUTH_BASE_URL` | The Auth URL, ending in `/neondb/auth` |
| `NEON_DATA_API_URL` | The Data API URL, ending in `/neondb/rest/v1` |
| `NEON_AUTH_COOKIE_SECRET` | Random text, for example from `openssl rand -base64 48`. Mark it as sensitive |

No database password or connection string is needed. Do not add one.

Use a separate Neon branch for development. If sign-in says the account service could not be reached on your own computer, your router may be refusing `neon.tech` names. Set your DNS server to 1.1.1.1 or 8.8.8.8.

### Check it before sharing

- [ ] Create an account and enter the emailed code.
- [ ] Add an expense, sign in from another browser, and see it there.
- [ ] Scan a receipt and open the full image.
- [ ] Create a second account and confirm it sees none of the first account's data.
- [ ] Delete all data in Settings and confirm the tables are empty.

Emails come from Neon's shared sender, which is rate limited. For more than a few sign-ups, add your own mail server in the Neon Auth settings.

**Delete all my data** removes every row and image but keeps the sign-in. To remove the sign-in too, delete the user in the Neon console. That also deletes anything they still had stored.

## Another host

Any Node.js 20.9+ host works:

```bash
npm ci
npm run build
npm start
```

Serve it over HTTPS, which offline support and secure cookies require. Make sure your proxy sets `X-Forwarded-For` itself, because rate limits rely on it.
