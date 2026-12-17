import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Closed. This endpoint let anyone add a startup without signing in, with almost no checks on what was sent.
 * Startups are added from the founder portal (app/founder/startups/actions.ts), after the access gate.
 */
export async function POST() {
  return NextResponse.json(
    { error: 'Startups are now added from the founder portal. Sign in to add yours.', redirect: '/submit-startup' },
    { status: 410 },
  );
}
