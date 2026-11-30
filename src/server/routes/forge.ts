import { Hono } from 'hono';
import { reddit } from '@devvit/web/server';
import { FORGE_ENABLED, checkForge, todayUTC } from '../../shared/glint';
import type {
  ForgeResponse,
  ForgeSubmitResponse,
  ForgeVoteResponse,
} from '../../shared/api';
import {
  castVote,
  listBoards,
  mySubmission,
  myVote,
  submitBoard,
} from '../core/forge';

export const forge = new Hono();

forge.get('/', async (c) => {
  const day = todayUTC();
  const username = (await reddit.getCurrentUsername()) ?? null;
  if (!FORGE_ENABLED)
    return c.json<ForgeResponse>({
      type: 'forge',
      enabled: false,
      day,
      entries: [],
      mySubmission: null,
      myVote: null,
      username,
    });
  const [entries, mine, vote] = await Promise.all([
    listBoards(day),
    username ? mySubmission(day, username) : Promise.resolve(null),
    username ? myVote(day, username) : Promise.resolve(null),
  ]);
  return c.json<ForgeResponse>({
    type: 'forge',
    enabled: true,
    day,
    entries,
    mySubmission: mine,
    myVote: vote,
    username,
  });
});

forge.post('/submit', async (c) => {
  const reply = (ok: boolean, message: string, id?: number) =>
    c.json<ForgeSubmitResponse>({
      type: 'forge-submit',
      ok,
      message,
      ...(id ? { id } : {}),
    });
  if (!FORGE_ENABLED) return reply(false, 'The Forge is closed');
  const username = await reddit.getCurrentUsername();
  if (!username) return reply(false, 'Log in to submit a board');
  const body: unknown = await c.req.json().catch(() => null);
  const day = todayUTC();
  // the server re-runs the same checks as the editor, including the solver
  const check = checkForge(body, day);
  if (!check.ok) return reply(false, check.reason);
  const id = await submitBoard(
    day,
    username,
    check.puzzle,
    check.routesNearPar
  );
  if (id === null) return reply(false, 'You already forged a board today');
  return reply(true, 'Board submitted. Voting is open until 00:00 UTC', id);
});

forge.post('/vote', async (c) => {
  const reply = (ok: boolean, message: string) =>
    c.json<ForgeVoteResponse>({ type: 'forge-vote', ok, message });
  if (!FORGE_ENABLED) return reply(false, 'The Forge is closed');
  const username = await reddit.getCurrentUsername();
  if (!username) return reply(false, 'Log in to vote');
  const body = await c.req.json<{ id?: unknown }>().catch(() => null);
  const id = typeof body?.id === 'number' ? body.id : NaN;
  if (!Number.isInteger(id)) return reply(false, 'Bad vote');
  const err = await castVote(todayUTC(), username, id);
  return err ? reply(false, err) : reply(true, 'Vote saved');
});
