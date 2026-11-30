import { context, reddit } from '@devvit/web/server';
import { difficultyFor, generatePuzzle, todayUTC } from '../../shared/glint';
import { getDailyPost, setDailyPost, setPostDate } from './store';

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
  const p = generatePuzzle(date);
  const diff = difficultyFor(date);
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName!,
    title: `Glint #${p.number} · ${formatDate(date)} · ${diff.label} — light every crystal in ${p.par} mirrors`,
    entry: 'default',
    postData: { date },
    textFallback: {
      text: `Glint #${p.number}: today's light-bending puzzle. Open on new Reddit or the app to play.`,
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
  par: number
) => {
  try {
    const comment = await reddit.submitComment({
      id: postId,
      text: [
        `**Glint #${number} route thread** · par ${par}`,
        '',
        'Solved it? Tap **Post my result** on the result card to drop your score here.',
        'Your route is hidden behind a spoiler, so others can peek only when they want to.',
        '',
        'Stuck? Ask for a nudge, not the answer.',
      ].join('\n'),
      runAs: 'APP',
    });
    await comment.distinguish(true);
  } catch (error) {
    console.error('pin route thread failed', error);
  }
};
