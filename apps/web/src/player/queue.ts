import { createQueueStore } from './queue-store.ts';

/**
 * The app's single queue. It lives at module level (outside React), so every
 * page sees the same queue and navigation never touches it.
 */
export const queueStore = createQueueStore();
