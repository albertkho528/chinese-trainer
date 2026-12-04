# Chinese Trainer

A Mandarin study desk for desktop, tablet and phone. Three campus units introduce 15 words. The HSK 3.0 vocabulary path adds 10,969 entries across 689 lessons and 128 original word-order exercises. Levels 7–9 share one list. Students can revisit words by skill, practise HSK-style reading and listening, build characters in Hanzi Workshop, or trace pitches in Tone Signal.

## HSK curriculum and arcade

Choose a level in Learning path to study up to 16 words at a time. Skills checks alternate between reading pinyin, recognizing Hanzi and recalling meanings. Sentence Builder teaches one worked example before a tile-based practice round. Lessons pass at 80%. Completion syncs to a signed-in account; signed-in HSK reviews and word encounters also sync. Guests keep their review schedule on the device. Arcade offers each skill independently at the selected level.

The catalog uses the upstream `new` level tags for the 2021 HSK 3.0 standard. Sentence levels are editorial practice recommendations. Vocabulary attribution is in [the data credits](public/hsk/CREDITS.txt). To reproduce the snapshot run `python scripts/build-hsk.py`. After the numbered migrations, run `python scripts/seed-hsk.py LEVEL` for each level 1–7 and execute the emitted SQL against the project. The Worker serves read-only catalog packs from Supabase and falls back to the bundled snapshot.

Account shows the verified classroom role and a searchable word collection. Encounters are grouped by learning and arcade, including scored live rounds. [Contributor guide](CONTRIBUTING.md)

## Live play and classrooms

Friends share a player ID, accept an invitation and open a Hanzi Showdown room. Both players press Ready, then race on the same six HSK vocabulary questions at the host’s selected level for one minute. The server keeps the clock, grades answers and stores progress through a reload. The weekly leaderboard counts completed duels. Visible match rooms refresh opponent state roughly every two seconds.

The administrator assigns teacher roles. Teachers create classrooms, share join codes and see practice accuracy and teaching suggestions for current members. The reports describe first attempts completed during enrollment. They show the number of questions behind each percentage. Guest practice stays on the device.

## Run

Use Node 24. Run `npm ci`, `npm test` and `npm run build`. For guest study, use `npm run dev`. To exercise accounts, live matches and classrooms locally, run `node test-support/preview.mjs` after building. It serves a loopback test site with ephemeral accounts and PostgreSQL in memory. The optional `LOCAL_OWNER_EMAIL` setting provisions a test administrator in this fixture only.

## Production

1. The production hostname is `chinese.albertkho.com`. In the dedicated Supabase project, set Auth Site URL to `https://chinese.albertkho.com`, enable confirmed email/password accounts and configure custom SMTP for public signup. The numbered SQL files in `supabase/` are applied in order.
2. Bind the administrator to a confirmed account following [the classroom setup instructions](docs/classrooms.md). Student is the default role. Store deployment-specific identity information privately.
3. Connect Cloudflare Workers Builds to this repository and branch `main`. Use Node 24 and `npm test && npm run build` for the build, with `npx wrangler deploy` for deployment. Manage the custom hostname in the Worker’s Domains & Routes settings. Configure Worker variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` with the project URL and the public publishable or anon key. The Worker forwards each signed-in user's session to the database.
4. Confirm that `/api/status` returns `{"configured":true}` on the production hostname. Open the deployed site in two browsers, sign in with separate accounts, accept a friend request and finish a match. Test a teacher promotion, class enrollment and reports with fresh student attempts.

## Asset credits

Campus, workshop and radio illustrations, UI icons and sound effects were drawn or synthesized for this project. The bundled [Noto Sans CJK subset](public/fonts/LICENSE.txt) covers the course glyphs on devices without a Mandarin font. The 27 bundled Mandarin recordings have individual attribution in [audio credits](public/audio/credits.txt). Third-party recordings retain their stated licenses. Original project material © 2026 Albert Kho. All rights reserved.

See [TODO.md](TODO.md) for tested milestones, production tasks and remaining course coverage.

## Repository maintenance

[Security policy](SECURITY.md) · [Changelog](CHANGELOG.md) · [Rights and licensing](LICENSE)
