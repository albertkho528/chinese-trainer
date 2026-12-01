# Chinese Trainer release checklist

## Baseline
- [x] Check English Trainer v1.2.0 release history and live match behavior.
- [x] Recover three original illustrations, 27 Mandarin recordings and audio credits.
- [x] Decode all recordings and run the audio tests.

## Learning and live play
- [ ] Test the course, skill-specific review, HSK drills and both solo games.
- [ ] Verify two simultaneous players, the shared countdown, reload and final scores.
- [ ] Verify the production build and responsive browser layouts.

## Accounts and classrooms
- [ ] Provision the owner privately from a confirmed account; restrict role changes to the administrator.
- [ ] Allow assigned teachers to create classrooms and students to join or leave.
- [ ] Record signed-in first attempts, deduplicate retries and protect student data by classroom membership.
- [ ] Show strengths, weaknesses and actionable recommendations for each student and the class.
- [ ] Test revocation, member isolation and small or missing samples.

## Production
- [ ] Apply the migrations and configure Supabase Auth and the Cloudflare Worker.
- [ ] Verify sign-in, live play, classroom roles and reports on the deployed domain.
