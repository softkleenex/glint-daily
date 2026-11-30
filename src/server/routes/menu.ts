import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createCommunityPost, createDailyPost } from '../core/post';
import { todayUTC } from '../../shared/glint';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createDailyPost(undefined, true);
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

/** Mods can publish the current Forge leader right away instead of waiting for midnight. */
menu.post('/community-now', async (c) => {
  try {
    const today = todayUTC();
    const post = await createCommunityPost(today, today);
    if (!post)
      return c.json<UiResponse>(
        { showToast: 'No voted Forge board yet today' },
        200
      );
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating community post: ${error}`);
    return c.json<UiResponse>(
      { showToast: 'Failed to create community post' },
      400
    );
  }
});
