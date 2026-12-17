import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { getFounderSession } from '@/lib/founder-auth';
import { getUnifiedSession } from '@/lib/unified-auth';

export default async function SubmitStartupPage() {
  // Try unified session first
  const unifiedSession = await getUnifiedSession();
  if (unifiedSession?.founderId) {
    redirect('/founder/startups/new');
  }

  // Fallback: legacy founder session
  const session = await getFounderSession();
  if (session) {
    redirect('/founder/startups/new');
  }

  // Signed in to the site but with no founder workspace yet: don't show them a sign-up form they have already
  // passed. The founder portal creates the workspace and carries on (app/founder/layout.tsx).
  const store = await cookies();
  if (store.has('unified_session') || store.has('user-token')) {
    redirect('/founder/startups/new');
  }

  // Not authenticated — redirect to signup with returnTo parameter
  redirect('/auth/signup?returnTo=/founder/startups/new');
}
