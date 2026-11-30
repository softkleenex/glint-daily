import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import {
  FORGE_ENABLED,
  addDays,
  emojiBoard,
  isDate,
  stars,
  todayUTC,
  validate,
  type Mirror,
} from '../../shared/glint';
import type {
  ErrorResponse,
  InitResponse,
  ProgressRequest,
  ShareResponse,
  SolveRequest,
  SolveResponse,
} from '../../shared/api';
import {
  bumpStreak,
  getLeaders,
  getPostDate,
  getProgress,
  getResult,
  getStats,
  getStreak,
  getDailyPost,
  dailyPuzzle,
  claimComment,
  getThread,
  hasCommented,
  releaseComment,
  getStarted,
  markStarted,
  recordResult,
  saveProgress,
} from '../core/store';
import { boardCount, getBoard, getPostForge } from '../core/forge';
import type { Puzzle } from '../../shared/glint';

export const api = new Hono();

const fail = (message: string) =>
  ({ status: 'error', message }) as const satisfies ErrorResponse;

/** Which day's puzzle this post shows: postData first, then redis, then today. */
const resolveDate = async (postId: string): Promise<string> => {
  const fromData = context.postData?.date;
  if (isDate(fromData)) return fromData;
  const stored = await getPostDate(postId);
  if (isDate(stored)) return stored;
  return todayUTC();
};

type Resolved = {
  /** storage key for results/leaderboards: the date, or f<id> for a community board */
  key: string;
  date: string;
  puzzle: Puzzle;
  kind: 'daily' | 'community';
};

/** Resolve the board behind a post: a community (Forge) board or the day's generated one. */
const resolve = async (postId: string): Promise<Resolved> => {
  const date = await resolveDate(postId);
  const fromData = context.postData?.forgeId;
  const forgeId =
    typeof fromData === 'number' ? fromData : await getPostForge(postId);
  if (forgeId !== null) {
    const board = await getBoard(forgeId);
    if (board)
      return {
        key: `f${forgeId}`,
        date,
        puzzle: { ...board.puzzle, date },
        kind: 'community',
      };
  }
  return { key: date, date, puzzle: await dailyPuzzle(date), kind: 'daily' };
};

const formatTime = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) return c.json(fail('postId missing from context'), 400);
  try {
    const [r, username] = await Promise.all([
      resolve(postId),
      reddit.getCurrentUsername(),
    ]);
    const { date, key } = r;
    const today = todayUTC();
    // the expanded game view asks to start the clock (not the feed preview)
    if (username && c.req.query('start') === '1')
      await markStarted(key, username);
    const [
      result,
      progress,
      streak,
      stats,
      leaders,
      yesterdayPostId,
      commented,
      forgeCount,
    ] = await Promise.all([
      username ? getResult(key, username) : Promise.resolve(null),
      username ? getProgress(key, username) : Promise.resolve([]),
      username
        ? getStreak(username, today)
        : Promise.resolve({ current: 0, best: 0, last: null }),
      getStats(key),
      getLeaders(key),
      getDailyPost(addDays(date, -1)),
      username ? hasCommented(key, username) : Promise.resolve(false),
      FORGE_ENABLED ? boardCount(today) : Promise.resolve(0),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      date,
      puzzle: r.puzzle,
      kind: r.kind,
      pick:
        context.postData?.pick === 'votes' ||
        context.postData?.pick === 'solver'
          ? context.postData.pick
          : null,
      isToday: date === today,
      username: username ?? null,
      result,
      progress,
      streak,
      stats,
      leaders,
      yesterdayPostId: yesterdayPostId ?? null,
      subredditName: context.subredditName ?? null,
      commented,
      forgeCount,
    });
  } catch (error) {
    console.error('init failed', error);
    return c.json(fail('Could not load the puzzle'), 500);
  }
});

api.post('/progress', async (c) => {
  const { postId } = context;
  const username = await reddit.getCurrentUsername();
  if (!postId || !username) return c.json({ ok: false });
  const body = await c.req.json<ProgressRequest>().catch(() => null);
  const mirrors = Array.isArray(body?.mirrors) ? body.mirrors.slice(0, 64) : [];
  const { key, puzzle: p } = await resolve(postId);
  // only keep well-formed placements on empty tiles
  const clean: Mirror[] = mirrors.filter(
    (m) =>
      Number.isInteger(m?.x) &&
      Number.isInteger(m?.y) &&
      m.x >= 0 &&
      m.y >= 0 &&
      m.x < p.size &&
      m.y < p.size &&
      (m.k === '/' || m.k === '\\') &&
      p.tiles[m.y * p.size + m.x] === 'empty'
  );
  await Promise.all([
    saveProgress(key, username, clean),
    markStarted(key, username),
  ]);
  return c.json({ ok: true });
});

api.post('/solve', async (c) => {
  const { postId } = context;
  if (!postId) return c.json(fail('postId missing'), 400);
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(fail('Log in to save your result'), 401);
  const body = await c.req.json<SolveRequest>().catch(() => null);
  if (!body) return c.json(fail('Bad request'), 400);
  const { key, date, kind, puzzle: p } = await resolve(postId);
  const v = validate(p, body.mirrors);
  if (!v.ok) return c.json(fail(`Solution rejected: ${v.reason}`), 400);
  // Time comes from the server's first sighting of the player's board when we have it;
  // the client value is only a fallback (e.g. a solve faster than the first progress save).
  const started = await getStarted(key, username);
  const clientMs = Number.isFinite(body.timeMs) ? body.timeMs : 86_400_000;
  const serverMs = started ? Date.now() - started : null;
  const timeMs = Math.max(
    1000,
    Math.min(
      // no server start at all is unexpected; don't trust the client blindly
      serverMs !== null
        ? Math.max(serverMs, clientMs)
        : Math.max(clientMs, 600_000),
      86_400_000
    )
  );
  const today = todayUTC();
  const firstSolve = await recordResult(key, username, {
    mirrors: v.mirrors,
    timeMs,
    stars: stars(v.mirrors, p.par),
    par: p.par,
    solution: v.clean,
  });
  const streak =
    firstSolve && kind === 'daily' && date === today
      ? await bumpStreak(username, date)
      : await getStreak(username, today);
  const [result, stats, leaders] = await Promise.all([
    getResult(key, username),
    getStats(key),
    getLeaders(key),
  ]);
  if (!result) return c.json(fail('Result not stored'), 500);
  return c.json<SolveResponse>({
    type: 'solve',
    result,
    streak,
    stats,
    leaders,
    firstSolve,
  });
});

/** Posts the player's result card as a comment, only when they tap the button. */
api.post('/share-comment', async (c) => {
  const { postId } = context;
  const username = await reddit.getCurrentUsername();
  if (!postId || !username)
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Log in first',
    });
  const { key, puzzle: p, kind } = await resolve(postId);
  const [result, streak] = await Promise.all([
    getResult(key, username),
    getStreak(username, todayUTC()),
  ]);
  if (!result)
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Solve the puzzle first',
    });
  const starText = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
  const delta = result.mirrors - p.par;
  const parText =
    delta === 0
      ? 'on par'
      : delta < 0
        ? `${-delta} under par!`
        : `${delta} over par`;
  const lines = [
    kind === 'community'
      ? `**Community Mirrorsmith** by u/${p.author ?? 'someone'} ${starText}`
      : `**Mirrorsmith #${p.number}** ${starText}`,
    '',
    `${p.crystals}/${p.crystals} crystals lit with **${result.mirrors} mirrors** (${parText}) in ${formatTime(result.timeMs)}`,
  ];
  if (streak.current > 1) lines.push('', `Streak: ${streak.current} days`);
  // the route, hidden behind spoilers row by row (Reddit spoilers don't span lines)
  lines.push(
    '',
    'My route:',
    '',
    emojiBoard(p, result.solution)
      .map((r) => `>!${r}!<`)
      .join('  \n')
  );
  if (!(await claimComment(key, username)))
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'You already posted your result here',
    });
  try {
    // reply under the pinned route thread when there is one, so routes collect in one place
    const thread = await getThread(postId);
    await reddit.submitComment({
      id: (thread ?? postId) as typeof postId,
      text: lines.join('\n'),
      runAs: 'USER',
    });
    return c.json<ShareResponse>({
      type: 'share',
      ok: true,
      message: 'Result posted to the comments',
    });
  } catch (error) {
    console.error('comment failed', error);
    await releaseComment(key, username);
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Could not post the comment',
    });
  }
});

/** Opt-in: show the current streak as user flair in this community. */
api.post('/flair', async (c) => {
  const username = await reddit.getCurrentUsername();
  const subredditName = context.subredditName;
  if (!username || !subredditName)
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Log in first',
    });
  const streak = await getStreak(username, todayUTC());
  if (streak.current < 1)
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Solve today first',
    });
  try {
    await reddit.setUserFlair({
      subredditName,
      username,
      text: `✦ Mirrorsmith streak ${streak.current} (best ${streak.best})`,
      backgroundColor: '#1b1f3b',
      textColor: 'light',
    });
    return c.json<ShareResponse>({
      type: 'share',
      ok: true,
      message: 'Flair updated',
    });
  } catch (error) {
    console.error('flair failed', error);
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Could not set flair here',
    });
  }
});
