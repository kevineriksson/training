# Min-Max Tracker

A mobile-first, self-hosted training tracker with one priority: **training consistency**. Did you do the sessions your program asks for this week? Everything else is secondary.

Single user, dark by default, designed to be used one-handed between sets in a gym with bad reception.

## Getting started

```bash
npm install
cp .env.example .env          # point DATABASE_URL at a Postgres database
npx prisma migrate deploy
npm run dev
```

No Postgres locally? One container is enough:

```bash
docker run -d --name minmax-pg -e POSTGRES_PASSWORD=minmax -e POSTGRES_DB=minmax -p 5432:5432 postgres:16
```

Then import your own purchased spreadsheet at `/settings/import`.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Vitest — every formula and parser has coverage |
| `npm run seed:demo` | 12 weeks of synthetic data so every chart is testable |
| `npm run seed:demo -- --clear` | Wipe logged data (keeps the imported program) |
| `npm run fetch:exercises` | Vendor the public-domain exercise library |
| `npm run backup` | Timestamped `pg_dump` into `data/backups/` (keeps 14) |

## Things worth remembering

These are easy to forget and expensive to get wrong:

- **Training consistency is the score.** Sessions done against sessions planned, per week (`lib/consistency.ts`). Runs and weigh-ins are shown but never scored.
- **It counts sessions, not weekdays.** Moving a workout costs nothing, and a missed day never changes which workout is next. A skipped session isn't a done one.
- **Read trend weight, never raw weight.** The scale is noisy; the 20% EMA is what the charts use.
- **This program is low-volume by design.** The volume screen uses the program's own 2–8 hard sets per muscle band. Generic volume advice will be wrong here.
- **Effort is the variable that matters most.** Log actual RIR honestly against the prescription, or the data is decorative.
- **The scale can stall for two weeks with everything going right.** Waist and e1RM are the tiebreakers.
- **Running is added to a lifting program, not the reverse.** If lifts slide, cut running first.
- **The program content belongs to its author.** It lives in your own imported file, never in this repo — `.gitignore` keeps `.xlsx` and `.pdf` out.

## How it's put together

- **Next.js 16** (App Router) + TypeScript, **Postgres via Prisma**
- **Every write goes to IndexedDB first**, then syncs (`lib/offline/`). Logging a set with no signal is instant and can't lose data; an "N unsynced" chip appears when the queue is non-empty.
- **`lib/formulas.ts`** holds the maths as pure functions — all of it unit-tested with worked examples and boundary cases.
- **`lib/import/minmax.ts`** parses the spreadsheet, including undoing Excel's silent mangling of rep ranges into dates (`1-2` → 2 Jan 2025). Anything decoding to more than 50 reps is rejected loudly rather than written.
- **Exercise images** are public domain from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), vendored to this origin on first use — never hotlinked. Auto-matching only accepts confident matches; the rest are mapped by hand at `/settings/exercise-images`, because a confidently wrong image is worse than none.

## Not medical advice

This is a personal tracking tool. Worth a word with a doctor before starting a new training block, especially one where most sets go to failure.
