import Link from 'next/link';
import { Building2 } from 'lucide-react';

/** Shown, with a 404 answer, when no startup has this address. */
export default function StartupNotFound() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-20 text-center">
      <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-4" aria-hidden />
      <h1 className="font-sora font-bold text-xl text-navy dark:text-white mb-2">Startup not found</h1>
      <p className="text-gray-500 font-jakarta text-sm mb-6">We couldn&apos;t find a startup with this address.</p>
      <Link href="/startups" className="btn-brand">Browse all startups</Link>
    </div>
  );
}
