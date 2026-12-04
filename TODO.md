# Chinese Trainer release checklist

## Baseline
- [x] Check English Trainer v1.2.0 release history and live match behavior.
- [x] Recover three original illustrations, 27 Mandarin recordings and audio credits.
- [x] Decode all recordings and run the audio tests.

## Learning and live play
- [x] Pass automated checks for the course, skill-specific review, HSK drills and solo games.
- [x] Verify two simultaneous players, the shared countdown, reload and final scores.
- [x] Build the production site, package the Worker in a deployment dry run and check browser layouts at 390, 820 and 1440 px.

## Accounts and classrooms
- [x] Implement administrator-only role changes and test private administrator binding to a verified account.
- [x] Bind the intended verified administrator in the production database.
- [x] Allow assigned teachers to create classrooms and students to join or leave.
- [x] Record signed-in first attempts, deduplicate retries and protect student data by classroom membership.
- [x] Show strengths, weaknesses and actionable recommendations for each student and the class.
- [x] Test revocation, member isolation and small or missing samples.
- [x] Browser-test administrator promotion, teacher class creation, student enrollment, six reading attempts and the resulting roster and report.

## Pilot scope and revisions
- [x] Ship three introductory units, 15 words and two six-question exam-style sections.
- [x] Import and verify the HSK 3.0 vocabulary catalog, level-based solo games and 128 sentence-order exercises.
- [ ] Author and validate the rest of Level 1 before labeling it a complete HSK course.
- [ ] Trial practice recommendations with teachers. Reports use first attempts and require at least three distinct items per skill to identify a focus.

- [x] Unify learning and HSK practice, index arcade content by level, and record signed-in collections and reviews.

## Production
- [x] Apply both production Supabase migrations and verify the private tables and authenticated RPC grants.
- [x] Set the Supabase Auth Site URL to `https://chinese.albertkho.com`.
- [ ] Configure custom SMTP and verify signup confirmation delivery to an address outside the Supabase team.
- [x] Deploy the Worker through Cloudflare Workers Builds, configure its Supabase bindings and attach `chinese.albertkho.com`.
- [ ] Verify sign-in, live play, classroom roles and reports on the deployed domain.
