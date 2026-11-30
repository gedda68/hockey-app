# Training environment

A second copy of the app, with its own database and invented data, where staff can practise nominations, draws, registrations, transfers and the player draft without touching anything real.

## What makes it safe
- **Its own database.** `APP_MODE=training` makes the app refuse to start unless `DB_NAME` contains `training` or `sandbox` (and is not the live `hockey-app`). See `lib/dbName.ts`.
- **Nothing is sent.** Emails, SMS, WhatsApp and push messages are kept in the `training_outbox` collection and shown at `/admin/training-outbox`. Payments only ever use the pretend card flow.
- **Obvious.** An amber bar sits across every page; search engines are told to stay away.
- **Invented people.** Names are made up and emails end in `.invalid`, which can never be delivered.

## Set-up (once)
1. Create a second Vercel project from the same repository (for example `hockey-app-training`), with its own domain such as `training.yourdomain.org`.
2. Give it its own environment variables. Use the same names as live, with these differences:
   - `APP_MODE=training`
   - `DB_NAME=hockey-app-training`
   - `MONGODB_URI` pointing at the same cluster, **with `/hockey-app-training` as the database in the connection string** (some pages use the connection string's default database).
   - A different `SESSION_SECRET` and `NEXTAUTH_SECRET`, so a login on one site never works on the other.
   - Leave out `RESEND_API_KEY`, `TWILIO_*`, `WHATSAPP_*`, Stripe keys and VAPID keys. They are not used here.
   - `SEED_DEMO_PASSWORD` is optional; if unset the seed prints a random demo password once.
3. Build the data (from your computer, with the training values in `.env.local` or on the command line):
   ```
   DB_NAME=hockey-app-training npm run training:seed -- --yes
   ```
   It drops that database and rebuilds it, so run it again any time to reset training to a clean start (for example before each course).
4. Sign in with the demo logins the seed prints (`demo-bha`, `demo-all` and so on).

## Taking demo data out of live (roadmap C13)
Training now has its own database, so the live one doesn't need the seeded demo competitions:
```
npm run demo:remove              # shows what it would delete
npm run demo:remove -- --apply   # deletes it
```
It only touches records whose ids start with the demo prefixes, and refuses to run on a training database.
