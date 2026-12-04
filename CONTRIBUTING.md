# Contributing to Chinese Trainer

Start with the component that owns the learner action. The same public HSK packs supply the learning path, practice questions, solo games and vocabulary index used by friend duels.

| Component | Entry points | Contribution contract |
|---|---|---|
| Learning path and HSK practice | `public/app.js`, `public/hsk-practice.js` | Put study activities under the two Learning desk tabs. Keep existing lesson URLs and completion keys usable. A new activity needs a start, result and return path. |
| Vocabulary | `scripts/build-hsk.py`, `public/hsk/`, `scripts/seed-hsk.py` | Use tone-marked readings and glosses for the same sense. Check polyphonic characters and homophones. Preserve the order and membership of published packs because lesson IDs use level and pack number. Append new material or migrate progress when repacking. |
| Sentence builder | `scripts/sentences.json` | Each row contains a stable ID, English prompt, pipe-separated solution, explanation, then any accepted alternate word orders. Each alternative must use exactly the same tiles. Explain one grammar point. Rebuild the packs and reseed the affected levels. |
| Campus and exam sections | `public/curriculum.js`, `public/resources/campus.json`, `public/study.js` | Keep the bundled starter data and published resource in sync. Each current campus unit uses five words. For the recorded pilot, use the audio credits to identify the recording. |
| Solo arcade | `public/hsk-practice.js`, `public/workshop.js`, `public/tones.js` | Filter by the selected game level before sampling. Workshop requires a verified pair of side-by-side or stacked components. Tone Signal uses single-character, single-reading words with a marked tone. It offers a pinyin prompt when audio is unavailable. |
| Live duel and friends | `public/account.js`, `supabase/001_chinese_trainer.sql`, `supabase/004_learning_activity.sql` | The host chooses a level. Both players receive one server-generated deck. Keep answers, membership checks, time window, readiness and scoring in PostgreSQL. Retried answers count once. Preserve existing rooms when changing a deck format. |
| Word collection and review | `public/collection.js`, `public/study-state.js`, migration 004 | Record one encounter per target word per presentation. Reuse its UUID when retrying. Store learning and arcade sources separately. A scored duel records the target on the server. Ordinary redraws, repeated audio plays and answer retries must not inflate counts. |
| Account and classroom | `public/account.js`, `public/classroom.js`, `supabase/002_classrooms.sql` | Display the role returned by the verified profile. Nicknames are user-editable. Classroom recommendations use first attempts, while the collection includes repeat encounters. |
| Production and fixtures | `worker/index.js`, `test-support/local-backend.mjs`, `test/` | Allowlist each new Worker action. Add database changes as a numbered migration. Exercise the same SQL locally with two independently authenticated fixture users. |

## Refresh course data

1. Edit the source and regenerate the affected snapshots. Run `python scripts/build-hsk.py` for HSK data and `python scripts/workshop-data.py` for component mappings. Preserve source licenses under `public/hsk/` and `public/resources/`.
2. Apply numbered migrations in order. For each updated HSK level, `python scripts/seed-hsk.py LEVEL` emits an idempotent upsert. For campus and component data, `python scripts/seed-resources.py` emits the resource upserts. Execute the emitted SQL against the intended project. The database automatically refreshes the word index.
3. Run `npm ci`, `npm test`, `npm run build` and `npx wrangler deploy --dry-run`. To check the UI, run `node test-support/preview.mjs` after building. The fixture uses temporary accounts. Its small database deck keeps the two-player tests fast.
4. On release, verify `/api/hsk/1` through `/api/hsk/7` and `/api/resources/components` return the published data and the `x-catalog-source: database` header. Check a level change, a completed lesson, account collection, and a two-player duel.

## What the counts mean

The collection counts signed-in encounters from the introduction of migration 004. A vocabulary lesson presents each word in its study list and presents its target again during its skills check. Sentence exercises log recognized catalog terms. Workshop counts a board at its start. Tone Signal counts the target when a contour is answered. Duel counts the target after the server accepts the answer. The same word can therefore have multiple legitimate encounters in one session. Guest practice remains on the device. The older first-attempt classroom records cannot reconstruct how many times a word was presented.
