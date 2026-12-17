/**
 * The loading state for the focused one-task screens (company check, welcome, add your first startup, co-founder
 * link). These have no side menu, so the portal's outline of dashboard cards would flash a page that never comes.
 * Here the screen simply stays calm: nothing at all for the first half second (most loads finish by then), then
 * one small spinner so a slow load never looks frozen.
 */
export default function QuietLoading() {
  return (
    <div role="status" aria-live="polite" className="min-h-[60dvh] flex items-center justify-center">
      <span className="sr-only">Loading</span>
      <span aria-hidden className="h-5 w-5 rounded-full border-2 border-gray-300 dark:border-gray-700 border-t-gray-500 dark:border-t-gray-400 opacity-0 [animation:spin_1s_linear_infinite,quiet-in_.2s_ease_.5s_forwards] motion-reduce:[animation:quiet-in_.2s_ease_.5s_forwards]" />
    </div>
  );
}
