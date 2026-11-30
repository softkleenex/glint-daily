import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import {
  addDays,
  emojiBoard,
  generatePuzzle,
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
  getStarted,
  markStarted,
  recordResult,
  saveProgress,
} from '../core/store';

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

const formatTime = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) return c.json(fail('postId missing from context'), 400);
  try {
    const [date, username] = await Promise.all([
      resolveDate(postId),
      reddit.getCurrentUsername(),
    ]);
    const today = todayUTC();
    const [result, progress, streak, stats, leaders, yesterdayPostId] =
      await Promise.all([
        username ? getResult(date, username) : Promise.resolve(null),
        username ? getProgress(date, username) : Promise.resolve([]),
        username
          ? getStreak(username, today)
          : Promise.resolve({ current: 0, best: 0, last: null }),
        getStats(date),
        getLeaders(date),
        getDailyPost(addDays(date, -1)),
      ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      date,
      isToday: date === today,
      username: username ?? null,
      result,
      progress,
      streak,
      stats,
      leaders,
      yesterdayPostId: yesterdayPostId ?? null,
      subredditName: context.subredditName ?? null,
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
  const date = await resolveDate(postId);
  const p = generatePuzzle(date);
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
    saveProgress(date, username, clean),
    markStarted(date, username),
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
  const date = await resolveDate(postId);
  const p = generatePuzzle(date);
  const v = validate(p, body.mirrors);
  if (!v.ok) return c.json(fail(`Solution rejected: ${v.reason}`), 400);
  // Time comes from the server's first sighting of the player's board when we have it;
  // the client value is only a fallback (e.g. a solve faster than the first progress save).
  const started = await getStarted(date, username);
  const clientMs = Number.isFinite(body.timeMs) ? body.timeMs : 86_400_000;
  const serverMs = started ? Date.now() - started : null;
  const timeMs = Math.max(
    1000,
    Math.min(
      serverMs !== null ? Math.max(serverMs, clientMs) : clientMs,
      86_400_000
    )
  );
  const today = todayUTC();
  const firstSolve = await recordResult(date, username, {
    mirrors: v.mirrors,
    timeMs,
    stars: stars(v.mirrors, p.par),
    par: p.par,
    solution: v.clean,
  });
  const streak =
    firstSolve && date === today
      ? await bumpStreak(username, date)
      : await getStreak(username, today);
  const [result, stats, leaders] = await Promise.all([
    getResult(date, username),
    getStats(date),
    getLeaders(date),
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
  const date = await resolveDate(postId);
  const [result, streak] = await Promise.all([
    getResult(date, username),
    getStreak(username, todayUTC()),
  ]);
  if (!result)
    return c.json<ShareResponse>({
      type: 'share',
      ok: false,
      message: 'Solve the puzzle first',
    });
  const p = generatePuzzle(date);
  const starText = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
  const delta = result.mirrors - p.par;
  const parText =
    delta === 0
      ? 'on par'
      : delta < 0
        ? `${-delta} under par!`
        : `${delta} over par`;
  const lines = [
    `**Glint #${p.number}** ${starText}`,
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
  try {
    await reddit.submitComment({
      id: postId,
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
      text: `✦ Glint streak ${streak.current} (best ${streak.best})`,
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
