# Glint — a daily light-bending puzzle for Reddit

One lamp. One beam. A handful of crystals. Every day, everyone in the community gets the same board:
place mirrors to bend the beam so it passes through every crystal, using as few mirrors as you can.

Built with [Devvit Web](https://developers.reddit.com/) (React + Hono + Redis) as an interactive post.

## How to play

1. Open today's **Glint** post and tap **Play today's Glint**.
2. The lamp on the edge of the board fires a single beam of light. Crystals it passes through light up.
3. **Tap a tile** to drop a mirror (`/`). Tap again to flip it (`\`). Tap a third time to remove it.
4. Dark hatched tiles block light. Crystals let light pass straight through.
5. When every crystal is lit, you can **Lock it in**, or keep trimming mirrors first.
   Your first locked answer is your score for the day.

**Par** is the proven minimum number of mirrors for that board (computed by a solver, so it is always
achievable). Stars: on or under par = 3, one over = 2, more = 1.

## Daily loop

- A new puzzle post appears every day at 00:05 UTC (scheduler). Puzzle numbers start at #1 on 2026-12-01.
- Difficulty follows the week: **Monday gentle (6×6, par 2–3) → Sunday fiendish (8×8, par 5–7)**.
- Boards are generated deterministically from the date, so every player gets the same puzzle and the
  server can re-check every submitted solution.
- Older posts stay playable as an archive. Archive solves go on that day's leaderboard but don't extend streaks.

## Community features

- **Result card**: stars, mirrors vs. par, time, your rank, streak, and a live histogram of how everyone did.
- **Daily leaderboard**: fewest mirrors first, then fastest time.
- **Post my result in comments**: one tap posts a spoiler-free result line as a comment (only when you tap it).
- **Wear streak as flair**: opt-in user flair showing your current and best streak in the community.
- **Share**: native share sheet with a compact result line.
- Your in-progress board is saved, so you can leave and come back.

## Fairness

The client never decides the score. `/api/solve` rebuilds the day's puzzle from the date, re-traces the
beam with the submitted mirrors, rejects anything that is not a full solve or that places mirrors on walls
or crystals, and records only the first solve per user per day.

## Project layout

```
src/shared/glint.ts      puzzle model, beam tracer, seeded generator, optimal solver (0-1 BFS)
src/shared/glint.test.ts generator/solver/validator tests (120 consecutive days)
src/server/              Hono routes: /api/init, /api/solve, /api/progress, /api/share-comment, /api/flair,
                         daily scheduler, install trigger, mod menu "Glint: post today's puzzle"
src/client/splash.tsx    inline feed view: board preview, stats, play button
src/client/game.tsx      expanded game view
```

## Commands

```bash
npm install
npm run check    # typecheck + lint + unit tests + build
npm run login    # devvit login (opens browser)
npm run dev      # playtest on your test subreddit
npm run deploy   # check + devvit upload (does NOT publish)
```

## Credits

Original game concept, code and art (all SVG drawn in code) by softkleenex. No third-party assets.
