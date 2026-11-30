import type {
  ErrorResponse,
  ForgeResponse,
  ForgeSubmitResponse,
  ForgeVoteResponse,
  InitResponse,
  ShareResponse,
  SolveResponse,
} from '../../shared/api';
import type { ForgeDraft, Mirror } from '../../shared/glint';

const isError = (v: unknown): v is ErrorResponse =>
  typeof v === 'object' &&
  v !== null &&
  (v as { status?: unknown }).status === 'error';

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok || isError(data)) {
    throw new Error(isError(data) ? data.message : `HTTP ${res.status}`);
  }
  return data as T;
};

export const fetchInit = (start = false) =>
  call<InitResponse>(start ? '/api/init?start=1' : '/api/init');
export const postSolve = (mirrors: Mirror[], timeMs: number) =>
  call<SolveResponse>('/api/solve', { mirrors, timeMs });
export const postProgress = (mirrors: Mirror[]) =>
  call<{ ok: boolean }>('/api/progress', { mirrors });
export const postShareComment = () =>
  call<ShareResponse>('/api/share-comment', {});
export const postFlair = () => call<ShareResponse>('/api/flair', {});
export const fetchForge = () => call<ForgeResponse>('/api/forge');
export const postForgeSubmit = (draft: ForgeDraft) =>
  call<ForgeSubmitResponse>('/api/forge/submit', draft);
export const postForgeVote = (id: number) =>
  call<ForgeVoteResponse>('/api/forge/vote', { id });

export const formatTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/** Small wrapper so a blocked storage never breaks the game. */
export const store = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* storage unavailable */
    }
  },
};
