/**
 * The one quiet line under a founder setup screen that has no menu: a way out that keeps the work, and help.
 * It sits at the bottom, like the "Signed in as … Sign out" line on the screens before it, so the top of the page
 * is only the task. Links are full page loads, so the portal's own menu is drawn fresh on the page they lead to.
 */
export default function FocusFooter({ exitLabel, note }: { exitLabel: string; /** A short reassurance shown before the links. */ note?: string }) {
  const link = 'font-semibold text-gray-900 dark:text-gray-100 hover:underline';
  return (
    <p className="max-w-3xl mx-auto text-center text-[13px] text-gray-600 dark:text-gray-400">
      {/* On a phone the reassurance is its own line, so the two links never break apart. */}
      {note && <span className="block sm:inline">{note} </span>}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load on purpose, see above */}
      <a href="/founder/dashboard" className={link}>{exitLabel}</a>
      <span aria-hidden> · </span>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/founder/support" className={link}>Help</a>
    </p>
  );
}
