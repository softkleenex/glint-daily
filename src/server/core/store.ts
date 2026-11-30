import { redis } from '@devvit/web/server';
import {
  addDays,
  generatePuzzle,
  type Mirror,
  type Puzzle,
} from '../../shared/glint';
import type { DayStats, LeaderRow, MyResult, Streak } from '../../shared/api';

// Redis key layout (all scoped per subreddit installation by Devvit)
const K = {
  postDate: (postId: string) => `post:${postId}:date`,
  dailyPost: (date: string) => `daily:${date}:post`,
  result: (date: string) => `res:${date}`, // hash username -> JSON
  board: (date: string) => `lb:${date}`, // zset username -> mirrors*1e6 + seconds
  dist: (date: string) => `dist:${date}`, // hash mirrors -> count
  atPar: (date: string) => `par:${date}`, // counter
  progress: (date: string, user: string) => `prog:${date}:${user}`,
  started: (date: string, user: string) => `start:${date}:${user}`,
  streak: (user: string) => `streak:${user}`,
  commented: (key: string, user: string) => `commented:${key}:${user}`,
  thread: (postId: string) => `post:${postId}:thread`,
  puzzle: (date: string) => `puzzle:${date}`,
};

const TIME_CAP_S = 999_999;
const scoreOf = (mirrors: number, timeMs: number) =>
  mirrors * 1_000_000 + Math.min(TIME_CAP_S, Math.round(timeMs / 1000));
const timeOf = (score: number) => (score % 1_000_000) * 1000;

export const setPostDate = (postId: string, date: string) =>
  redis.set(K.postDate(postId), date);
export const getPostDate = (postId: string) => redis.get(K.postDate(postId));
export const getDailyPost = (date: string) => redis.get(K.dailyPost(date));
export const setDailyPost = (date: string, postId: string) =>
  redis.set(K.dailyPost(date), postId);

type StoredResult = {
  mirrors: number;
  timeMs: number;
  stars: 1 | 2 | 3;
  at: number;
  solution?: Mirror[];
};

export const getResult = async (
  date: string,
  user: string
): Promise<MyResult | null> => {
  const raw = await redis.hGet(K.result(date), user);
  if (!raw) return null;
  const r = JSON.parse(raw) as StoredResult;
  const rank = await redis.zRank(K.board(date), user);
  return {
    mirrors: r.mirrors,
    timeMs: r.timeMs,
    stars: r.stars,
    rank: rank === undefined ? null : rank + 1,
    solution: r.solution ?? [],
  };
};

/** Records the first solve of the day. Returns false if the user already had a result. */
export const recordResult = async (
  date: string,
  user: string,
  r: {
    mirrors: number;
    timeMs: number;
    stars: 1 | 2 | 3;
    par: number;
    solution: Mirror[];
  }
): Promise<boolean> => {
  const stored: StoredResult = {
    mirrors: r.mirrors,
    timeMs: r.timeMs,
    stars: r.stars,
    at: Date.now(),
    solution: r.solution,
  };
  const added = await redis.hSetNX(
    K.result(date),
    user,
    JSON.stringify(stored)
  );
  if (!added) return false;
  await Promise.all([
    redis.zAdd(K.board(date), {
      member: user,
      score: scoreOf(r.mirrors, r.timeMs),
    }),
    redis.hIncrBy(K.dist(date), String(r.mirrors), 1),
    r.mirrors <= r.par ? redis.incrBy(K.atPar(date), 1) : Promise.resolve(0),
    redis.del(K.progress(date, user)),
  ]);
  return true;
};

export const getStats = async (date: string): Promise<DayStats> => {
  const [dist, atPar] = await Promise.all([
    redis.hGetAll(K.dist(date)),
    redis.get(K.atPar(date)),
  ]);
  const distribution: Record<string, number> = {};
  let solvers = 0;
  for (const [k, v] of Object.entries(dist ?? {})) {
    const n = Number(v);
    distribution[k] = n;
    solvers += n;
  }
  return { solvers, distribution, atPar: atPar ? Number(atPar) : 0 };
};

export const getLeaders = async (
  date: string,
  limit = 10
): Promise<LeaderRow[]> => {
  const rows = await redis.zRange(K.board(date), 0, limit - 1, { by: 'rank' });
  return rows.map((row, i) => ({
    rank: i + 1,
    username: row.member,
    mirrors: Math.floor(row.score / 1_000_000),
    timeMs: timeOf(row.score),
  }));
};

export const getProgress = async (
  date: string,
  user: string
): Promise<Mirror[]> => {
  const raw = await redis.get(K.progress(date, user));
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as Mirror[]) : [];
  } catch {
    return [];
  }
};

export const saveProgress = async (
  date: string,
  user: string,
  mirrors: Mirror[]
) => {
  const key = K.progress(date, user);
  await redis.set(key, JSON.stringify(mirrors));
  await redis.expire(key, 60 * 60 * 24 * 3);
};

export const getStreak = async (
  user: string,
  today: string
): Promise<Streak> => {
  const h = await redis.hGetAll(K.streak(user));
  const last = h?.last ?? null;
  const best = Number(h?.best ?? 0);
  let current = Number(h?.cur ?? 0);
  // a streak survives until the end of the day after the last solve
  if (last && last !== today && last !== addDays(today, -1)) current = 0;
  return { current, best, last };
};

/** Only solving *today's* puzzle advances the streak; archive solves don't. */
export const bumpStreak = async (
  user: string,
  date: string
): Promise<Streak> => {
  const prev = await getStreak(user, date);
  if (prev.last === date) return prev;
  const current = prev.last === addDays(date, -1) ? prev.current + 1 : 1;
  const best = Math.max(prev.best, current);
  await redis.hSet(K.streak(user), {
    last: date,
    cur: String(current),
    best: String(best),
  });
  return { current, best, last: date };
};

/** First time the server saw this player touch the board (for honest timing). */
export const markStarted = async (date: string, user: string) => {
  const key = K.started(date, user);
  if (!(await redis.get(key))) {
    await redis.set(key, String(Date.now()));
    await redis.expire(key, 60 * 60 * 24 * 3);
  }
};

export const getStarted = async (
  date: string,
  user: string
): Promise<number | null> => {
  const v = await redis.get(K.started(date, user));
  return v ? Number(v) : null;
};

/** Result comments: at most one per player per board. Returns false if already claimed. */
export const claimComment = async (
  key: string,
  user: string
): Promise<boolean> => {
  const k = K.commented(key, user);
  if (await redis.get(k)) return false;
  await redis.set(k, '1');
  return true;
};
export const releaseComment = (key: string, user: string) =>
  redis.del(K.commented(key, user));
export const hasCommented = async (key: string, user: string) =>
  !!(await redis.get(K.commented(key, user)));

/** The pinned route-thread comment of a post, so results can be posted as replies to it. */
export const setThread = (postId: string, commentId: string) =>
  redis.set(K.thread(postId), commentId);
export const getThread = (postId: string) => redis.get(K.thread(postId));

/**
 * The daily board, frozen the first time the server needs it. Posted boards must never change
 * when the generator is updated: results, leaderboards and saved progress all refer to it.
 */
export const dailyPuzzle = async (date: string): Promise<Puzzle> => {
  const raw = await redis.get(K.puzzle(date));
  if (raw) return JSON.parse(raw) as Puzzle;
  const p = generatePuzzle(date);
  await redis.set(K.puzzle(date), JSON.stringify(p));
  return p;
};
