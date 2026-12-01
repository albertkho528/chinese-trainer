# Chinese Trainer release checklist

## Baseline
- [x] Check English Trainer v1.2.0 release history and live match behavior.
- [x] Recover three original illustrations, 27 Mandarin recordings and audio credits.
- [x] Decode all recordings and run the audio tests.

## Learning and live play
- [x] Pass automated checks for the course, skill-specific review, HSK drills and solo games.
- [ ] Verify two simultaneous players, the shared countdown, reload and final scores.
- [ ] Verify the production build and responsive browser layouts.

## Accounts and classrooms
- [x] Implement administrator-only role changes and test private administrator binding to a verified account.
- [ ] Bind the intended verified administrator in the production database.
- [x] Allow assigned teachers to create classrooms and students to join or leave.
- [x] Record signed-in first attempts, deduplicate retries and protect student data by classroom membership.
- [x] Show strengths, weaknesses and actionable recommendations for each student and the class.
- [x] Test revocation, member isolation and small or missing samples.

## Pilot scope and revisions
- [x] Ship three introductory units, 15 words and two six-question exam-style sections.
- [ ] Author and validate the rest of Level 1 before labeling it a complete HSK course.
- [ ] Trial practice recommendations with teachers. Reports use first attempts and require at least three distinct items per skill to identify a focus.

## Production
- [ ] Apply the migrations and configure Supabase Auth and the Cloudflare Worker.
- [ ] Verify sign-in, live play, classroom roles and reports on the deployed domain.
