import type { DragState } from '../core/drag.ts';

/** What the drag strip's lights and boards show. The renderer hands the race over here once per frame; null outside a drag race. */
export const stripShow: { state: DragState | null; /** Speeds on the boards in miles per hour. */ mph: boolean } = { state: null, mph: false };
