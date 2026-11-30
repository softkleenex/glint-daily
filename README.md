# Mirrorsmith — daily mirror golf, with boards forged by the community

One lamp. One beam. A handful of crystals. Every day, everyone in the community gets the same board:
place mirrors to bend the beam so it passes through every crystal, using as few mirrors as you can.

Built with [Devvit Web](https://developers.reddit.com/) (React + Hono + Redis) as an interactive post.

## How to play

1. Open today's **Mirrorsmith** post and tap **Play**.
2. The lamp on the edge of the board fires a single beam of light. Crystals it passes through light up.
3. **Tap a tile** to drop a mirror (`/`). Tap again to flip it (`\`). Tap a third time to remove it.
4. Dark hatched tiles block light. Crystals let light pass straight through.
5. When every crystal is lit, you can **Lock it in**, or keep trimming mirrors first.
   Your first locked answer is your score for the day.

**Par** is the proven minimum number of mirrors for that board (computed by a solver, so it is always
achievable). Stars: on or under par = 3, one over = 2, more = 1.

## The Forge: the community builds tomorrow's board

1. Tap **⚒** in the game header (or **Forge tomorrow's board** on the result card).
2. **Build**: pick Crystal or Wall and tap tiles; pick **Move lamp** and tap a slot on the edge.
   A live status line runs the solver on every change: it explains what's wrong or shows the proven par
   and how many routes are one mirror longer. Rules: 6×6, 3–6 crystals, up to 12 walls, par 2–7,
   the bare beam may not touch a crystal.
3. **Submit** (one board per player per day). The server re-runs the same checks.
4. **Vote**: one vote per day, movable, not for your own board.
5. At 00:00 UTC the top-voted board is posted as **Community Mirrorsmith, forged by u/maker**, with its
   own leaderboard and route thread. With no votes, the solver picks the board with the highest par, then one with
   3–12 routes one mirror over par (ties: earliest), and the title and pinned comment state that it was picked by the solver.
   Daily boards are frozen in Redis when first posted, so generator updates never change a posted board. Moderators can also post the current leader from the subreddit menu
   ("Mirrorsmith: post the Forge leader now").

The Forge sits behind a single flag (`FORGE_ENABLED` in `src/shared/glint.ts`).

## Daily loop

- A new puzzle post appears every day at 00:00 UTC (scheduler). Puzzle numbers start at #1 on 2026-11-30.
- Difficulty follows the week: **Monday gentle (6×6, 3 crystals, par 3) → Sunday fiendish (8×8, 6 crystals, par 5–6)**.
- Boards are generated deterministically from the date, so every player gets the same puzzle and the
  server can re-check every submitted solution.
- Older posts stay playable as an archive. Archive solves go on that day's leaderboard but don't extend streaks.

## Community features

- **Result card**: stars, mirrors vs. par, time, your rank, streak, and a live histogram of how everyone did.
- **Daily leaderboard**: fewest mirrors first, then fastest time.
- **Route thread**: every daily post gets a pinned app comment where players compare routes.
- **Post my result + hidden route**: one tap posts your score plus an emoji picture of your route,
  hidden behind spoiler tags so nobody gets spoiled by accident (only when you tap it).
- **Wear streak as flair**: opt-in user flair showing your current and best streak in the community.
- **Share**: native share sheet with a compact result line.
- Your in-progress board is saved, so you can leave and come back.

## Every board is a real mirror-golf hole

The generator only accepts a board when:

- the solver proves the minimum (par) and nothing below it exists,
- there are at least 3 different routes at par+1 and 8 at par+2 (counted exhaustively by walking the
  beam and branching only on tiles it crosses), so scores spread out and routes are worth comparing,
- the lamp's bare beam lights no crystal: the very first move is already a decision.

Generation uses only integer math and a seeded Fisher–Yates shuffle, and boards are pinned in tests,
so the server and every browser build the identical board.

## Fairness

The client never decides the score. `/api/solve` rebuilds the day's puzzle from the date, re-traces the
beam with the submitted mirrors, times the solve from the server's first sighting of your board, rejects anything that is not a full solve or that places mirrors on walls
or crystals, and records only the first solve per user per day.

## Project layout

```
src/shared/glint.ts      puzzle model, beam tracer, seeded generator, optimal solver (0-1 BFS)
src/shared/glint.test.ts generator/solver/validator tests (120 consecutive days)
src/server/              Hono routes: /api/init, /api/solve, /api/progress, /api/share-comment, /api/flair,
                         /api/forge (list, submit, vote), community post creation,
                         daily scheduler, install trigger, mod menu "Mirrorsmith: post today's puzzle"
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
