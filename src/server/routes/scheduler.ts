import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createCommunityPost, createDailyPost } from '../core/post';

export const scheduler = new Hono();

/**
 * Runs hourly. The first run of a UTC day creates the posts; later runs are no-ops
 * (both creators are idempotent per day), so a skipped 00:00 run heals within the hour.
 */
scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createDailyPost();
    const community = await createCommunityPost();
    if (post.created || community?.created) {
      console.log(`daily post ${post.id} created=${post.created}`);
      console.log(`community post ${community?.id ?? 'none (no voted board)'}`);
    }
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (error) {
    console.error('daily post failed', error);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  }
});
