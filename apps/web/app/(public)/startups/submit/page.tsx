import { redirect } from 'next/navigation';

/**
 * This used to be a form anyone could fill in without signing in. Startups are now added only from the founder
 * portal, where the founder has proven their company domain and every field is checked. Old links land there.
 */
export default function SubmitStartupRedirect() {
  redirect('/submit-startup');
}
