# Accounts and live friend matches

## Activate a production backend

1. Use a dedicated Supabase project. Apply `supabase/001_chinese_trainer.sql` once with its SQL editor. If this release includes later numbered migrations, apply them in ascending order.
2. Enable email/password authentication. Set Authentication → URL Configuration → Site URL to the Chinese Trainer origin. For external signups, configure a transactional SMTP sender in Supabase. Confirm the sender domain with the email provider.
3. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (publishable key or legacy anon key) on the Chinese Trainer Worker and redeploy. The asset binding is `ASSETS`. Use HTTPS for production. Keep secrets and service-role keys out of this repository.
4. Open Account on the published site, create an account, confirm the email, and sign in. Check cross-device lesson completion and play a match using two accounts. `GET /api/status` reports whether bindings exist. A signed-in profile verifies access to the database.

## Match rules

Share your eight-digit player ID (friend code), invite, and accept. Older ten-character friend codes are also accepted when present. Challenge an accepted friend to open an 8-character room. Only the invited pair can open that room. A 15-minute ready room leads to one shared three-second countdown. Both players receive the same shuffled sequence of six original Hanzi puzzles and have 60 seconds to answer. Each correct answer earns one point. Answers are recorded independently. Equal scores tie. Closing a tab does not pause the server clock. The main lobby lists recent rooms, and refreshing the same tab can reopen its active match.

The Worker forwards signed-in requests using the player’s session token. PostgreSQL verifies membership, timestamps, round order, and available choices, then computes the score. Each player and round accepts one answer. Repeating the same submission returns the current result. A row lock serializes both ready and answer actions. Friend requests and created rooms each have a daily cap of 20 per player. Nobody can fetch the private answer key or set a score through the client API.

The weekly friends leaderboard sums completed matches from Monday at 00:00 UTC. A started match finalizes at its deadline when one or both players leave. Unstarted rooms expire without points. Private tables have row-level security enabled and no authenticated table access. The authenticated RPC applies its participant checks and writes atomically.

## Pilot traffic

Static lessons and solo arcade rounds run in the browser. Cloud progress sync merges completed lesson IDs. HSK review schedules and encounters sync for signed-in accounts. The live arena polls only while the room is visible. A player in a ready room makes about 20 reads/minute, and during the one-minute match roughly 34 reads plus up to six answer submissions. The visible friend-duel lobby checks for incoming challenges about every 4.5 seconds. Completed matches stop room polling. Lobby duration and concurrent matches affect usage. Watch Cloudflare requests and Supabase database egress on the pilot alongside any other projects sharing those free quotas.

## Reproduce local QA

Run `npm ci`, `npm test`, and `npm run build`. Then run `node test-support/preview.mjs` and open `http://127.0.0.1:4174/#live` in two isolated browser profiles. Each profile can create its own test account and immediately sign in. The local server binds to loopback and uses ephemeral PGlite, the actual SQL migration and Worker, and a local authentication adapter. Restarting clears the fixture. Tests cover both-ready synchronization, early and late answers, server-held scoring, concurrent actions, private access, duplicate answers, shared standings, and a second device resuming a player's game.
