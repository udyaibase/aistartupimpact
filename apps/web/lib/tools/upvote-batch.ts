/**
 * One request for the upvote state of every tool card on the page.
 *
 * Each upvote button asks here for its tool. Requests made within a moment of each other (a page of cards
 * appearing together) are sent as one call to /api/tools/upvotes, and each button gets its own answer back.
 * Browser only.
 */

export interface UpvoteState { count: number; upvoted: boolean }

const WAIT_MS = 30;
const PER_REQUEST = 60;

let waiting = new Map<string, ((s: UpvoteState | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function send(batch: Map<string, ((s: UpvoteState | null) => void)[]>) {
  const slugs = [...batch.keys()];
  for (let i = 0; i < slugs.length; i += PER_REQUEST) {
    const part = slugs.slice(i, i + PER_REQUEST);
    let data: Record<string, UpvoteState> = {};
    try {
      const res = await fetch(`/api/tools/upvotes?slugs=${part.map(encodeURIComponent).join(',')}`);
      if (res.ok) data = await res.json();
    } catch { /* the buttons keep what the page came with */ }
    for (const slug of part) for (const done of batch.get(slug) ?? []) done(data[slug] ?? null);
  }
}

/** The tool's upvote count and whether the signed-in person upvoted it. Null when it could not be read. */
export function loadUpvoteState(slug: string): Promise<UpvoteState | null> {
  return new Promise((resolve) => {
    const list = waiting.get(slug);
    if (list) list.push(resolve); else waiting.set(slug, [resolve]);
    if (timer) return;
    timer = setTimeout(() => {
      const batch = waiting;
      waiting = new Map();
      timer = null;
      void send(batch);
    }, WAIT_MS);
  });
}
