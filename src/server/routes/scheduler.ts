import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPost } from '../core/post';

export const scheduler = new Hono();

/** Runs every day at 00:00 UTC: one fresh puzzle post per day. */
scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createDailyPost();
    console.log(`daily post ${post.id} created=${post.created}`);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (error) {
    console.error('daily post failed', error);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  }
});
