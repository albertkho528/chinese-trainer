# Chinese Trainer

A Mandarin study desk for desktop, tablet and phone. The first course covers 15 words across introductions, the canteen and campus directions. Students can revisit words by skill, practise HSK-style reading and listening, build characters in Hanzi Workshop, or trace pitches in Tone Signal.

## Live play and classrooms

Friends share a player ID, accept an invitation and open a Hanzi Showdown room. Both players press Ready, then race on the same six character questions for one minute. The server keeps the clock, grades answers and stores progress through a reload. The weekly leaderboard counts completed duels. Visible match rooms refresh opponent state roughly every two seconds.

The administrator assigns teacher roles. Teachers create classrooms, share join codes and see practice accuracy and teaching suggestions for current members. The reports describe first attempts completed during enrollment. They show the number of questions behind each percentage. Guest practice stays on the device.

## Run

Use Node 24. Run `npm ci`, `npm test` and `npm run build`. For guest study, use `npm run dev`. To exercise accounts, live matches and classrooms locally, run `node test-support/preview.mjs` after building. It serves a loopback test site with ephemeral accounts and PostgreSQL in memory. The optional `LOCAL_OWNER_EMAIL` setting provisions a test administrator in this fixture only.

## Production

1. In a dedicated Supabase project, enable confirmed email/password accounts and configure the confirmation mail sender. Apply the numbered SQL files in `supabase/` in order.
2. Bind the administrator to a confirmed account following [the classroom setup instructions](docs/classrooms.md). Student is the default role. Store deployment-specific identity information privately.
3. Connect Cloudflare Workers Builds to this repository and branch `main`. Use `npm run build` for the build and `npx wrangler deploy` for deployment. Configure Worker variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` with the project URL and the public publishable or anon key. The Worker forwards each signed-in user's session to the database.
4. Open the deployed site in two browsers, sign in with separate accounts, accept a friend request and finish a match. Test a teacher promotion, class enrollment and reports with fresh student attempts.

## Asset credits

Campus, workshop and radio illustrations, UI icons and sound effects were drawn or synthesized for this project. The bundled [Noto Sans CJK subset](public/fonts/LICENSE.txt) covers the course glyphs on devices without a Mandarin font. The 27 bundled Mandarin recordings have individual attribution in [audio credits](public/audio/credits.txt). Third-party recordings retain their stated licenses. Original project material © 2026 Albert Kho. All rights reserved.

See [TODO.md](TODO.md) for tested milestones, production tasks and remaining course coverage.
