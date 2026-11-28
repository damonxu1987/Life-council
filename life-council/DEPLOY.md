# Put Life Council online

About 20 minutes. You need three free accounts: **Supabase** (sign-in and database), **Vercel** (hosting) and **Google AI Studio** (the Gemini AI key).

## 1. Supabase: database and sign-in
1. Go to https://supabase.com → **New project**. Pick a name and region, and save the database password somewhere.
2. Open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and press **Run**. You should see "Success".
3. Open **Project Settings → API** and copy two values:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Optional, for "Continue with Google": go to **Authentication → Providers → Google** and follow Supabase's steps.

## 2. Google Gemini: the AI key
1. Go to https://aistudio.google.com/apikey and create an API key → `GEMINI_API_KEY`.
2. Free tier: good for trying it out, but Google may use free-tier content to improve its products, and limits are low. For private conversations or more people, turn on billing for the key's Google Cloud project (paid tier), and set a budget alert in Google Cloud Billing.

## 3. Vercel: hosting
1. Go to https://vercel.com → **Add New → Project** and import this GitHub repository. Pick the branch the app is on.
2. Set **Root Directory** to `life-council`. The framework is detected as Next.js.
3. Under **Environment Variables**, add:

| Name | Value |
|---|---|
| `GEMINI_API_KEY` | your Gemini key |
| `GEMINI_MODEL` | optional, default `gemini-3.8-flash` |
| `NEXT_PUBLIC_SUPABASE_URL` | from step 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | from step 1 |
| `ALLOWED_EMAILS` | e.g. `me@x.com,friend@y.com`, or leave empty to let anyone sign in |
| `DAILY_REPLY_LIMIT` | e.g. `150` replies per person per day |
| `NEXT_PUBLIC_GOOGLE_AUTH` | `1` only if you enabled Google in step 1.4 |
| `ANDROID_CERT_SHA256` | optional, only for the Android app (step 6) |

4. Press **Deploy**. You'll get a link like `https://life-council-xxxx.vercel.app`.

## 4. Connect sign-in to your link
In Supabase, go to **Authentication → URL Configuration**:
- **Site URL**: your Vercel link
- **Redirect URLs**: add `https://YOUR-LINK.vercel.app/auth/callback`

## 5. Share it
Send people the link. They sign in with their email, get their own private bots and councils, and nobody sees anyone else's chats.

### Good to know
- **Costs:** every bot reply uses your Gemini key. A 5-bot council costs about 5 replies per message. `DAILY_REPLY_LIMIT` and `ALLOWED_EMAILS` keep this under control, and so does the budget alert from step 2.
- **Sign-in emails:** Supabase's built-in email service only sends a few emails per hour. For more than a handful of people, add your own email provider under **Authentication → Emails → SMTP settings** (Resend, Postmark and SendGrid all have free tiers), or turn on Google sign-in.
- **Models:** `GEMINI_MODEL` (default `gemini-3.8-flash`) answers Balanced and Deep bots (at low and high thinking) and writes summaries. `GEMINI_MODEL_FAST` (defaults to the same) answers Fast bots and runs the quick safety check. If replies fail with "The AI model setting is wrong", pick a model name from https://ai.google.dev/gemini-api/docs/models and update `GEMINI_MODEL`.
- **Run it on your own computer:** `cp .env.example .env.local`, fill it in, add `http://localhost:3000/auth/callback` to Supabase's redirect URLs, then `npm install && npm run dev`.

## 6. Android app (optional)
The Android app opens your Vercel site full screen. It uses Chrome underneath, so sign-in and accounts work the same as on the web. You need steps 1–4 done first.

1. **Make a signing key once** (on any computer with Java), and keep the file and passwords safe. Losing them means you can't update the app on Google Play:
   `keytool -genkeypair -v -keystore release.jks -alias lifecouncil -keyalg RSA -keysize 2048 -validity 10000`
2. In GitHub, go to **Settings → Secrets and variables → Actions**:
   - Under **Variables**, add `LIFE_COUNCIL_URL` = your Vercel link, e.g. `https://life-council-xxxx.vercel.app`.
   - Under **Secrets**, add `ANDROID_KEYSTORE_BASE64` (the output of `base64 -w0 release.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`lifecouncil`) and `ANDROID_KEY_PASSWORD`.
3. Go to **Actions → Life Council Android app → Run workflow**. When it finishes, download `life-council-android` from the run. It contains:
   - an `.apk` file, which you can install on a phone directly. Allow "install unknown apps" for your browser or Files app.
   - an `.aab` file, which you upload to the Google Play Console to publish.
4. The run's summary shows a line `ANDROID_CERT_SHA256=...`. Add it to Vercel as an environment variable and redeploy.
   Until you do, the app shows a small browser bar at the top. Afterwards it runs full screen and sign-in email links open in the app.
   If you publish on Google Play with Play App Signing, also add Play's fingerprint (Play Console → **Test and release → App integrity**), separated by a comma.

Without the signing secrets, the workflow builds a debug `.apk` for testing. Its fingerprint changes on every run, so it always shows the browser bar.
People can also install the website straight from Chrome with **⋮ → Add to Home screen**.
