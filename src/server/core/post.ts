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
  return { id: post.id, created: true };
};
