import { BellRing } from "lucide-react";

/**
 * Beside the publish button: how many followers will hear about this post in their weekly email. A number only,
 * never who. Shows nothing while nobody follows with emails on, so a new startup isn't greeted with a zero.
 */
export default function FollowerReach({ count, story = false, className = "" }: { count: number; story?: boolean; className?: string }) {
  if (!count || count < 1) return null;
  const people = `${count.toLocaleString("en-IN")} follower${count === 1 ? "" : "s"}`;
  return (
    <p className={`flex items-center gap-1.5 text-[13px] font-jakarta text-gray-600 dark:text-gray-400 sm:mr-auto ${className}`}>
      <BellRing className="h-3.5 w-3.5 shrink-0 text-green-600" aria-hidden />
      <span>{story ? `Once approved, this reaches ${people} in their weekly email.` : `Reaches ${people} in their weekly email.`}</span>
    </p>
  );
}
