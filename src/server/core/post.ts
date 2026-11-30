import { context, reddit } from '@devvit/web/server';
import { difficultyFor, todayUTC } from '../../shared/glint';
import {
  dailyPuzzle,
  getDailyPost,
  setDailyPost,
  setPostDate,
  setThread,
} from './store';
import {
  getCommunityPost,
  setCommunityPost,
  setPostForge,
  pickBoard,
} from './forge';
import { FORGE_ENABLED, addDays } from '../../shared/glint';

const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/** Creates the interactive post for a given day (idempotent unless `force`). */
export const createDailyPost = async (
  date: string = todayUTC(),
  force = false
) => {
  if (!force) {
    const existing = await getDailyPost(date);
    if (existing) return { id: existing, created: false };
  }
  const p = await dailyPuzzle(date); // freezes the board for this day
  const diff = difficultyFor(date);
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName!,
    title: `Mirrorsmith #${p.number} · ${formatDate(date)} · ${diff.label} — light every crystal in ${p.par} mirrors`,
    entry: 'default',
    postData: { date },
    textFallback: {
      text: `Mirrorsmith #${p.number}: today's light-bending puzzle. Open on new Reddit or the app to play.`,
    },
  });
  await Promise.all([setPostDate(post.id, date), setDailyPost(date, post.id)]);
  await pinRouteThread(post.id, p.number, p.par);
  return { id: post.id, created: true };
};

/** App-account sticky comment that turns the thread into the place to compare routes. */
const pinRouteThread = async (
  postId: Parameters<typeof reddit.submitComment>[0]['id'],
  number: number,
  par: number,
  pickLine?: string
) => {
  try {
    const comment = await reddit.submitComment({
      id: postId,
      text: [
        number > 0
          ? `**Mirrorsmith #${number} route thread** · par ${par}`
          : `**Community board route thread** · par ${par}`,
        ...(pickLine ? ['', pickLine] : []),
        '',
        'Solved it? Tap **Post my result** on the result card to drop your score here.',
        'Your route is hidden behind a spoiler, so others can peek only when they want to.',
        '',
        'Stuck? Ask for a nudge, not the answer.',
        '',
        'Want your own board here tomorrow? Open the game and tap **Forge** to build one; the community votes.',
      ].join('\n'),
      runAs: 'APP',
    });
    await comment.distinguish(true);
    await setThread(postId, comment.id);
  } catch (error) {
    console.error('pin route thread failed', error);
  }
};

/**
 * Posts yesterday's top-voted Forge board as today's Community Mirrorsmith, credited to its maker.
 * Idempotent per day. Returns null when there is no voted board.
 */
export const createCommunityPost = async (
  date: string = todayUTC(),
  fromDay: string = addDays(date, -1)
) => {
  if (!FORGE_ENABLED) return null;
  const existing = await getCommunityPost(date);
  if (existing) return { id: existing, created: false };
  const pick = await pickBoard(fromDay);
  if (!pick) return null;
  const { board, how, votes, total } = pick;
  const near = board.routesNearPar ?? 0;
  // say honestly how the board was chosen
  const howText =
    how === 'votes'
      ? `top-voted, ${votes} vote${votes === 1 ? '' : 's'}`
      : `picked by the solver (no votes): par ${board.puzzle.par}, ${near} near-par routes`;
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName!,
    title: `Community Mirrorsmith · ${formatDate(date)} · forged by u/${board.author} (${howText}) — par ${board.puzzle.par}`,
    entry: 'default',
    postData: { date, forgeId: board.id, pick: how },
    textFallback: {
      text: `A community-built Mirrorsmith board by u/${board.author}. Open on new Reddit or the app to play.`,
    },
  });
  await Promise.all([
    setPostDate(post.id, date),
    setPostForge(post.id, board.id),
    setCommunityPost(date, post.id),
  ]);
  const pickLine =
    how === 'votes'
      ? `Top-voted (${votes} vote${votes === 1 ? '' : 's'}) of ${total} board${total === 1 ? '' : 's'} forged yesterday.`
      : `No votes yesterday. The solver picked it from ${total} board${total === 1 ? '' : 's'} forged: highest par (${board.puzzle.par}), then a golfable number of near-par routes (${near}), then earliest.`;
  await pinRouteThread(post.id, 0, board.puzzle.par, pickLine);
  return { id: post.id, created: true };
};
