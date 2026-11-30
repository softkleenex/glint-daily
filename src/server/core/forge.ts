import { redis } from '@devvit/web/server';
import type { Puzzle } from '../../shared/glint';
import type { ForgeEntry } from '../../shared/api';

// Forge: players build boards on day D; votes during D pick the board posted at 00:00 UTC of D+1.
const K = {
  seq: 'forge:seq',
  board: (id: number | string) => `forge:board:${id}`,
  votes: (day: string) => `forge:votes:${day}`, // zset id -> votes
  mine: (day: string) => `forge:mine:${day}`, // hash user -> id
  myVote: (day: string) => `forge:myvote:${day}`, // hash user -> id
  communityPost: (day: string) => `community:${day}:post`,
  postForge: (postId: string) => `post:${postId}:forge`,
};

type StoredBoard = {
  id: number;
  author: string;
  day: string;
  puzzle: Puzzle;
  routesNearPar?: number;
};

// Sorted-set score = votes * VOTE + tie-break, so ties go to the board submitted first.
const VOTE = 100_000;
const tieBreak = (id: number) => VOTE - 1 - (id % (VOTE - 1));
const votesOf = (score: number) => Math.floor(score / VOTE);
const MAX_LIST = 30;

export const getBoard = async (
  id: number | string
): Promise<StoredBoard | null> => {
  const raw = await redis.get(K.board(id));
  return raw ? (JSON.parse(raw) as StoredBoard) : null;
};

export const mySubmission = async (day: string, user: string) => {
  const id = await redis.hGet(K.mine(day), user);
  return id ? Number(id) : null;
};

export const myVote = async (day: string, user: string) => {
  const id = await redis.hGet(K.myVote(day), user);
  return id ? Number(id) : null;
};

/** One board per player per day. Returns the new id, or null if they already submitted. */
export const submitBoard = async (
  day: string,
  user: string,
  puzzle: Puzzle,
  routesNearPar: number
): Promise<number | null> => {
  if (await redis.hGet(K.mine(day), user)) return null;
  const id = await redis.incrBy(K.seq, 1);
  const claimed = await redis.hSetNX(K.mine(day), user, String(id));
  if (!claimed) return null;
  const stored: StoredBoard = {
    id,
    author: user,
    day,
    puzzle: { ...puzzle, forgeId: id, author: user },
    routesNearPar,
  };
  await redis.set(K.board(id), JSON.stringify(stored));
  await redis.zAdd(K.votes(day), { member: String(id), score: tieBreak(id) });
  return id;
};

export const listBoards = async (day: string): Promise<ForgeEntry[]> => {
  const rows = await redis.zRange(K.votes(day), 0, MAX_LIST - 1, {
    by: 'rank',
    reverse: true,
  });
  if (!rows.length) return [];
  const raws = await redis.mGet(rows.map((r) => K.board(r.member)));
  const out: ForgeEntry[] = [];
  rows.forEach((r, i) => {
    const raw = raws[i];
    if (!raw) return;
    const b = JSON.parse(raw) as StoredBoard;
    out.push({
      id: b.id,
      author: b.author,
      votes: votesOf(r.score),
      puzzle: b.puzzle,
      routesNearPar: b.routesNearPar ?? 0,
    });
  });
  return out;
};

/** One vote per player per day; voting again moves the vote. Own board can't be voted. */
export const castVote = async (
  day: string,
  user: string,
  id: number
): Promise<string | null> => {
  const board = await getBoard(id);
  if (!board || board.day !== day) return 'That board is not in today’s Forge';
  if (board.author === user) return 'You can’t vote for your own board';
  const prev = await redis.hGet(K.myVote(day), user);
  if (prev === String(id)) return null;
  await redis.hSet(K.myVote(day), { [user]: String(id) });
  if (prev) await redis.zIncrBy(K.votes(day), prev, -VOTE);
  await redis.zIncrBy(K.votes(day), String(id), VOTE);
  return null;
};

/** 0 when par+1 has 3-12 routes (room to golf, still shaped), else distance from that band. */
const golfScore = (b: StoredBoard) => {
  const r = b.routesNearPar ?? 0;
  return r < 3 ? 3 - r : r > 12 ? r - 12 : 0;
};

export type Pick = {
  board: StoredBoard;
  how: 'votes' | 'solver';
  votes: number;
  total: number;
};

/**
 * Board to publish for a day. With votes: the most-voted (ties go to the earliest submission).
 * With no votes at all: the solver's pick: highest par, then 3-12 routes at par+1, then earliest.
 * The caller labels which rule picked it, so nothing looks voted when it wasn't.
 */
export const pickBoard = async (day: string): Promise<Pick | null> => {
  const rows = await redis.zRange(K.votes(day), 0, MAX_LIST - 1, {
    by: 'rank',
    reverse: true,
  });
  const top = rows[0];
  if (!top) return null;
  if (votesOf(top.score) > 0) {
    const board = await getBoard(top.member);
    return board
      ? { board, how: 'votes', votes: votesOf(top.score), total: rows.length }
      : null;
  }
  const raws = await redis.mGet(rows.map((r) => K.board(r.member)));
  const boards = raws
    .filter((r): r is string => !!r)
    .map((r) => JSON.parse(r) as StoredBoard);
  // solver pick: the hardest board (par), then the most room for mirror golf, then the earliest
  boards.sort(
    (a, b) =>
      b.puzzle.par - a.puzzle.par || golfScore(a) - golfScore(b) || a.id - b.id
  );
  const board = boards[0];
  return board
    ? { board, how: 'solver', votes: 0, total: boards.length }
    : null;
};

export const boardCount = (day: string) => redis.zCard(K.votes(day));

export const getCommunityPost = (day: string) =>
  redis.get(K.communityPost(day));
export const setCommunityPost = (day: string, postId: string) =>
  redis.set(K.communityPost(day), postId);
export const setPostForge = (postId: string, id: number) =>
  redis.set(K.postForge(postId), String(id));
export const getPostForge = async (postId: string) => {
  const v = await redis.get(K.postForge(postId));
  return v ? Number(v) : null;
};
