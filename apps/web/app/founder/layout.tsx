import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { safeReturnPath } from '@/lib/safe-return';
import { getFounderSessionAnyAccess } from '@/lib/founder-auth';
import { founderFromCookies } from '@/lib/founder/account';
import { workspaceOwnerIds } from '@/lib/founder/access';
import FounderHeader from '@/components/founder/FounderHeader';
import FounderMobileNav from '@/components/founder/FounderMobileNav';
import { getFounderShell } from '@/lib/founder/portal';
import FounderSidebar from '@/components/founder/FounderSidebar';
import { SidebarProvider } from '@/components/ui/SidebarContext';
import { sql } from '@/lib/db';
import { isFirstStartupFlow } from '@/lib/founder/first-startup';
import { FocusProvider, HideInFocus } from '@/components/founder/FocusShell';
import DNSVerificationModal from '@/components/founder/DNSVerificationModal';
import CompanyEmailBanner from '@/components/CompanyEmailBanner';

export default async function FounderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Per-request rendering: the portal's CSP carries a fresh nonce on every page (lib/csp.ts, middleware.ts).
  await connection();
  const founderSession = await getFounderSessionAnyAccess();
  if (!founderSession) {
    // Signed in, but the account can't use the portal right now: say why. Otherwise, sign in.
    const account = await founderFromCookies();
    if (account && (account.status === 'SUSPENDED' || account.deactivatedAt)) redirect('/account/reactivate');
    // Signed in to Udyaibase but no founder workspace yet (e.g. just signed up from "Submit your startup"):
    // create it and continue, instead of a sign-in page they've already passed.
    const store = await cookies();
    if (!account && (store.has('unified_session') || store.has('user-token'))) {
      const wanted = safeReturnPath((await headers()).get('x-portal-path'), '/founder/dashboard');
      redirect(`/account/workspace-setup?workspace=founder&returnTo=${encodeURIComponent(wanted)}`);
    }
    redirect('/auth/login');
  }
  const here = (await headers()).get('x-portal-path') ?? '';
  // The access gate comes first: until this founder has proven a company domain (work-email code or DNS record)
  // the only portal screen is the one that asks for it. Pages, API routes and server actions all refuse them too
  // (lib/founder-auth.ts), so this redirect is the signpost, not the lock.
  const atGate = here === '/founder/verify' || here.startsWith('/founder/verify/') || here.startsWith('/founder/verify?');
  if (!founderSession.accessProven) {
    if (!atGate) {
      // Remember where they were going (e.g. onboarding, then "add your startup"), so the gate can send them on.
      const wanted = safeReturnPath(here, '');
      redirect(wanted.startsWith('/founder/') && wanted !== '/founder/dashboard' ? `/founder/verify?returnTo=${encodeURIComponent(wanted)}` : '/founder/verify');
    }
    return <>{children}</>;
  }
  if (atGate) return <>{children}</>;
  const at = (path: string) => here === path || here.startsWith(`${path}/`) || here.startsWith(`${path}?`);
  // The onboarding screen itself is always shown alone, whatever the session says: the sign-in can be older than
  // the profile's state (the page decides from the database), and nothing should pull attention from finishing it.
  if (at('/founder/onboarding')) return <>{children}</>;
  // Until the profile exists every portal page leads to onboarding. The middleware does this for people signed in
  // with the founder cookie; someone signed in through the main site has no such cookie, so it is done here too
  // (they used to land on a dashboard with no menu and never saw onboarding). The database is asked, because the
  // sign-in can be older than the profile; the profile page stays reachable, shown on its own.
  if (founderSession.onboardingCompleted === false) {
    const [profile] = await sql`SELECT "onboardingCompleted" FROM "FounderUser" WHERE id = ${founderSession.userId} LIMIT 1`;
    if (profile && profile.onboardingCompleted === false) {
      if (at('/founder/profile')) return <>{children}</>;
      redirect(`/founder/onboarding?returnTo=${encodeURIComponent(safeReturnPath(here, '/founder/dashboard'))}`);
    }
  }
  // One round trip's worth of waiting instead of three in a row.
  const [profileRows, unverifiedStartups, shell] = await Promise.all([
    sql`SELECT avatar FROM "FounderUser" WHERE id = ${founderSession.userId} LIMIT 1`,
    // Unverified startups owned by the founder, for the verification reminder.
    sql`
      SELECT id, name, slug FROM "Startup"
      WHERE "ownerId" = ${founderSession.userId} AND "isVerified" = false AND "deletedAt" IS NULL
    `,
    workspaceOwnerIds(founderSession)
      .then((ownerIds) => getFounderShell(founderSession.userId, founderSession.name, ownerIds))
      .catch(() => ({ workspaceName: founderSession.name, logoUrl: null, startupSlug: null, verified: false, listings: [] })),
  ]);
  const session = { ...founderSession, avatar: profileRows[0]?.avatar ?? null };
  // A founder's first startup is added on a screen of its own, like onboarding before it: decided here for the
  // first paint, and kept right by the page itself on in-app moves (components/founder/FocusShell.tsx).
  let focusFirstStartup = false;
  if (at('/founder/startups/new')) {
    const createdId = new URLSearchParams(here.split('?')[1] ?? '').get('created');
    focusFirstStartup = await isFirstStartupFlow(founderSession.userId, createdId).catch(() => false);
  }

  return (
    <FocusProvider initialFocus={focusFirstStartup}>
    <SidebarProvider storageKey="founder-sidebar-collapsed">
      <div className="founder-portal flex h-[100dvh] bg-page dark:bg-page-dark overflow-hidden">
        {/* Sidebar */}
        <HideInFocus>
          <div className="hidden md:block">
            <FounderSidebar shell={shell} />
          </div>
        </HideInFocus>

        {/* Main area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <HideInFocus><FounderHeader session={session} shell={shell} /></HideInFocus>
          <main className="relative flex-1 overflow-y-auto overscroll-contain px-4 md:px-8 lg:px-10 py-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-4">
            <HideInFocus><CompanyEmailBanner userType="founder" alreadyVerified={shell.verified} /></HideInFocus>
            {children}
          </main>
        </div>
        <HideInFocus><FounderMobileNav shell={shell} /></HideInFocus>

        {/* DNS Verification Reminder Modal */}
        <HideInFocus><DNSVerificationModal unverifiedStartups={unverifiedStartups as any[]} /></HideInFocus>
      </div>
    </SidebarProvider>
    </FocusProvider>
  );
}
