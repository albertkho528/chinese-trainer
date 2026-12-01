# Classroom setup

Apply `supabase/001_chinese_trainer.sql`, then `supabase/002_classrooms.sql` to the same Supabase project. The classroom RPC uses the signed-in learner's access token. The client uses only the publishable key and the user's session.

## Bind the owner

Sign in with the intended owner account and complete email verification. In the Supabase Authentication dashboard, copy its user UUID and check the current verified address. In the **private database SQL editor**, substitute these two values in the statement below. Keep the completed statement out of version control.

```sql
insert into ct_private.classroom_owner (user_id, expected_email)
select id, lower(trim(email))
from auth.users
where id = '<verified-owner-user-uuid>'::uuid
  and lower(trim(email)) = lower(trim('<verified-owner-email>'))
  and email_confirmed_at is not null
returning user_id;
```

Exactly one returned row confirms the binding. A zero-row result means the UUID, confirmed address or confirmation state requires attention. The singleton constraint prevents creating a second owner. Reassigning ownership or rebinding after a verified email change requires explicit operator action on this private table. Sign back in with the bound account to manage teachers. The authorization check uses both the current verified address and the user UUID on every request.

## Classroom use

1. A learner opens Account or Classroom to initialize their profile and obtain their player code.
2. The owner enters that code and grants the teacher role. Teachers can create up to 25 classrooms and share each class's 32-character join code privately.
3. Students enter that code to enroll. A student can join up to 25 classes, with up to 100 current students in each.
4. A teacher can open only their own class reports. A student sees their own skills and joined classes. Revoking the teacher role immediately removes class report access and prevents further joins with that teacher's codes. Restoring the role restores access to the teacher's existing classes.
5. Leaving removes the learner and their observations from the class report. Joining again starts a new reporting period.

## Practice evidence

The signed-in learner can send up to 64 observations per call. Each event identifies a stable practice item, one supported skill, and the first response's correctness. Only the earliest accepted event for each learner, skill and item counts. Each learner can retain up to 5,000 distinct observations. The queued batch must carry the learner's player code captured when the practice began. The server assigns the learner ID and timestamp.

Classroom reports include each member's first-attempt observations recorded since their latest enrollment. The class summary pools those observations across current members. Each skill shows the number attempted, the number correct, and a rounded percentage, or no percentage if the count is zero. Fewer than three answers yields an insufficient-evidence recommendation. With three or more answers, accuracy below 60% calls for focused practice, 60% to below 80% calls for further practice, and 80% or higher calls for revisiting the skill later. These are practice heuristics drawn from client-reported activity. They do not certify achievement or predict an HSK score.

The SQL regression suite exercises role grants, verification, overlapping classroom access, join and leave behavior, deduplication, account-bound observations, sparse data, and revocation. Run `node --test test/classrooms.test.mjs` from the repository root.
