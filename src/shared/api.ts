import type { Mirror, Puzzle } from './glint';

export type MyResult = {
  mirrors: number;
  timeMs: number;
  stars: 1 | 2 | 3;
  rank: number | null;
  solution: Mirror[];
};

export type Streak = { current: number; best: number; last: string | null };

export type DayStats = {
  solvers: number;
  /** count of solvers per mirror total, e.g. { "4": 12, "5": 30 } */
  distribution: Record<string, number>;
  atPar: number;
};

export type LeaderRow = {
  rank: number;
  username: string;
  mirrors: number;
  timeMs: number;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  date: string;
  /** the board this post shows (daily or community) */
  puzzle: Puzzle;
  kind: 'daily' | 'community';
  /** how a community board was chosen */
  pick: 'votes' | 'solver' | null;
  isToday: boolean;
  username: string | null;
  result: MyResult | null;
  progress: Mirror[];
  streak: Streak;
  stats: DayStats;
  leaders: LeaderRow[];
  yesterdayPostId: string | null;
  subredditName: string | null;
  /** the player already posted their result comment */
  commented: boolean;
  /** boards submitted to today's Forge */
  forgeCount: number;
};

export type SolveRequest = { mirrors: Mirror[]; timeMs: number };
export type SolveResponse = {
  type: 'solve';
  result: MyResult;
  streak: Streak;
  stats: DayStats;
  leaders: LeaderRow[];
  firstSolve: boolean;
};

export type ProgressRequest = { mirrors: Mirror[] };
export type ShareResponse = { type: 'share'; ok: boolean; message: string };
export type ErrorResponse = { status: 'error'; message: string };

export type ForgeEntry = {
  id: number;
  author: string;
  votes: number;
  puzzle: Puzzle;
  routesNearPar: number;
};
export type ForgeResponse = {
  type: 'forge';
  enabled: boolean;
  day: string;
  entries: ForgeEntry[];
  mySubmission: number | null;
  myVote: number | null;
  username: string | null;
};
export type ForgeSubmitResponse = {
  type: 'forge-submit';
  ok: boolean;
  message: string;
  id?: number;
};
export type ForgeVoteResponse = {
  type: 'forge-vote';
  ok: boolean;
  message: string;
};
