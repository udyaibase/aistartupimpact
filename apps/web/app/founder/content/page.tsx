"use client";

import { useState, useEffect } from "react";
import ConfirmSheet from "@/components/ui/ConfirmSheet";
import { useRouter } from "next/navigation";
import {
  Megaphone, CheckCircle, Eye, Loader2, ChevronDown, Pencil, Trash2, Send, ArrowRight, ExternalLink, PenLine, Flag,
} from "lucide-react";
import { milestoneAmount, milestoneTypeLabel } from "@/lib/milestones/amount";
import { MilestoneIcon } from '@/components/milestones/MilestoneIcon';

/** Edit, delete and view: always on show (they used to appear only on hover, so not on a phone or by keyboard). */
const rowAction = "w-10 h-10 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800";

/** One icon style for this screen: a line icon in a quiet bordered tile, no colour per type. */
const iconTile = "flex items-center justify-center shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200";

type Tab = "all" | "updates" | "stories" | "milestones";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PUBLISHED: { label: "Published", cls: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" },
  DRAFT: { label: "Draft", cls: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" },
  IN_REVIEW: { label: "In review", cls: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" },
  ARCHIVED: { label: "Archived", cls: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-500" },
};

const MOD_BADGE: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: "Approved", cls: "text-green-600 dark:text-green-400" },
  PENDING_REVIEW: { label: "Pending review", cls: "text-amber-600 dark:text-amber-400" },
  REJECTED: { label: "Rejected", cls: "text-red-600 dark:text-red-400" },
  REVISION_REQUESTED: { label: "Needs revision", cls: "text-orange-600 dark:text-orange-400" },
};

export default function CreatePage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [articles, setArticles] = useState<any[]>([]);
  const [milestones, setMilestones] = useState<any[]>([]);
  const [startups, setStartups] = useState<any[]>([]);
  const [mentions, setMentions] = useState<any[]>([]);
  // Published pieces that tag this founder by name; they can take their own tag off.
  const [taggedIn, setTaggedIn] = useState<any[]>([]);
  const [toUntag, setToUntag] = useState<{ id: string; title: string } | null>(null);
  const [loading, setLoading] = useState(true);
  // Deleting is asked about in the app's own sheet; a draft isn't public, so the message says so.
  const [toDelete, setToDelete] = useState<{ id: string; type: "article" | "milestone"; title: string; isPublic: boolean } | null>(null);
  const [startupFilter, setStartupFilter] = useState("");
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => { fetchContent(); }, []);

  // "Milestone added" and the like, left by the form that sent the founder back here. Shown once.
  useEffect(() => {
    try {
      const flash = sessionStorage.getItem("founder-content-flash");
      if (flash) { setDone(flash); sessionStorage.removeItem("founder-content-flash"); }
    } catch {}
  }, []);

  const fetchContent = async () => {
    setLoading(true);
    try {
      const [artRes, msRes] = await Promise.all([
        fetch("/api/founder/content").then(r => r.json()).catch(() => ({ articles: [], startups: [] })),
        fetch("/api/founder/milestones").then(r => r.json()).catch(() => ({ milestones: [] })),
      ]);
      setArticles(artRes.articles || []);
      setMilestones(msRes.milestones || []);
      setMentions(artRes.mentions || []);
      setTaggedIn(artRes.taggedIn || []);
      setStartups(artRes.startups || msRes.startups || []);
    } catch {}
    setLoading(false);
  };

  const filtered = (() => {
    const arts = articles.filter(a => !startupFilter || a.startupId === startupFilter);
    const ms = milestones.filter(m => !startupFilter || m.startupId === startupFilter);
    if (tab === "updates") return { articles: arts.filter(a => a.type === "STARTUP_UPDATE"), milestones: [] };
    if (tab === "stories") return { articles: arts.filter(a => a.type === "FOUNDER_STORY"), milestones: [] };
    if (tab === "milestones") return { articles: [], milestones: ms };
    return { articles: arts, milestones: ms };
  })();

  const totalCount = filtered.articles.length + filtered.milestones.length;

  const handleDelete = (id: string, type: "article" | "milestone", title: string, isPublic = true) => {
    setNotice("");
    setToDelete({ id, type, title, isPublic });
  };

  /** Runs the confirmed delete; returns an error to show in the sheet. */
  const runDelete = async (): Promise<string | void> => {
    if (!toDelete) return;
    const url = toDelete.type === "article" ? `/api/founder/content/${toDelete.id}` : `/api/founder/milestones/${toDelete.id}`;
    try {
      const res = await fetch(url, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.success === false) return d.error || "Couldn’t delete that. Please try again in a minute.";
      fetchContent();
    } catch {
      return "Couldn’t delete that. Check your connection and try again.";
    }
  };

  const runUntag = async (): Promise<string | void> => {
    if (!toUntag) return;
    try {
      const res = await fetch(`/api/founder/mentions/${toUntag.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.success === false) return d.error || "Couldn’t remove the tag. Please try again in a minute.";
      setDone("Your tag was removed.");
      fetchContent();
    } catch {
      return "Couldn’t remove the tag. Check your connection and try again.";
    }
  };

  const CREATE_OPTIONS = [
    {
      icon: Megaphone,
      title: "Startup Update",
      desc: "Share news or progress. Shows on your startup’s profile straight away.",
      href: "/founder/content/new?type=STARTUP_UPDATE",
    },
    {
      icon: PenLine,
      title: "Founder Story",
      desc: "Tell your journey. Reviewed by our editors, then shown on Founder Stories.",
      href: "/founder/content/new?type=FOUNDER_STORY",
    },
    {
      icon: Flag,
      title: "Milestone",
      desc: "Record a funding round, launch, partnership or award on your startup’s profile.",
      href: "/founder/milestones/new",
    },
  ];

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "all", label: "All", count: articles.length + milestones.length },
    { key: "updates", label: "Updates", count: articles.filter(a => a.type === "STARTUP_UPDATE").length },
    { key: "stories", label: "Stories", count: articles.filter(a => a.type === "FOUNDER_STORY").length },
    { key: "milestones", label: "Milestones", count: milestones.length },
  ];

  return (
    <div>
      <div>

        {/* Create Options — LinkedIn-style cards */}
        <div className="mb-8">
          <h1 className="portal-title">Content</h1>
          <p className="portal-subtitle mb-5">Post an update, story or milestone, and manage what you’ve shared</p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {CREATE_OPTIONS.map(opt => (
              <button
                key={opt.title}
                onClick={() => router.push(opt.href)}
                className="group text-left p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl hover:border-gray-400 dark:hover:border-gray-600 transition-colors flex sm:block items-start gap-3"
              >
                <div className={`${iconTile} w-10 h-10 sm:mb-3 group-hover:border-gray-300 dark:group-hover:border-gray-600 group-hover:text-gray-900 dark:group-hover:text-white transition-colors`}>
                  <opt.icon className="w-5 h-5" strokeWidth={1.75} aria-hidden />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-sora font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-1.5">
                    {opt.title}
                    <ArrowRight className="w-3.5 h-3.5 text-gray-400 dark:text-gray-600 group-hover:text-gray-900 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all" aria-hidden />
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-jakarta leading-relaxed">{opt.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Your Content — Feed below */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-sora font-bold text-gray-900 dark:text-white">Your content</h2>
            <div className="flex items-center gap-2">
              {startups.length > 1 && (
                <div className="relative">
                  <select value={startupFilter} onChange={e => setStartupFilter(e.target.value)} className="appearance-none pl-3 pr-7 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-jakarta text-gray-600 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-brand/20">
                    <option value="">All startups</option>
                    {startups.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" />
                </div>
              )}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mb-4 bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5 w-fit max-w-full overflow-x-auto [scrollbar-width:none]">
            {tabs.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} className={`min-h-[36px] px-3 rounded-md text-[13px] sm:text-xs font-jakarta font-medium whitespace-nowrap transition-all ${tab === t.key ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"}`}>
                {t.label}
                <span className={`ml-1 text-[11px] ${tab === t.key ? "text-brand" : "text-gray-400"}`}>{t.count}</span>
              </button>
            ))}
          </div>

          {done && (
            <p role="status" className="mb-3 flex items-center justify-between gap-3 text-sm font-jakarta px-3 py-2 rounded-lg bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300">
              <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4 shrink-0" aria-hidden /> {done}</span>
              <button type="button" onClick={() => setDone("")} className="font-semibold underline shrink-0">Dismiss</button>
            </p>
          )}
          {notice && <p role="alert" className="mb-3 text-sm font-jakarta px-3 py-2 rounded-lg bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300">{notice}</p>}

          {/* Content Feed */}
          {loading ? (
            <div className="flex justify-center py-16"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>
          ) : totalCount === 0 ? (
            <div className="text-center py-12 px-4 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
              <Send className="w-8 h-8 text-gray-400 mx-auto mb-2" aria-hidden />
              <p className="text-[15px] font-semibold font-jakarta text-gray-900 dark:text-white">You haven’t posted anything yet</p>
              <p className="text-sm font-jakarta text-gray-600 dark:text-gray-400 mt-1 max-w-md mx-auto">Start with a short update, like a launch or a new customer. Updates publish straight away. Founder stories are reviewed by our editors first.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {/* Articles */}
              {filtered.articles.map(a => {
                const sb = STATUS_BADGE[a.status] || STATUS_BADGE.DRAFT;
                const mb = MOD_BADGE[a.moderationStatus];
                const isUpdate = a.type === "STARTUP_UPDATE";
                return (
                  <div key={a.id} className="group flex items-center gap-3 px-4 py-3.5 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl hover:border-gray-200 dark:hover:border-gray-700 transition-colors">
                    <div className={`${iconTile} w-9 h-9`}>
                      {isUpdate ? <Megaphone className="w-4 h-4" strokeWidth={1.75} aria-hidden /> : <PenLine className="w-4 h-4" strokeWidth={1.75} aria-hidden />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 mb-1 sm:mb-0.5">
                        <h3 className="w-full sm:w-auto text-sm font-jakarta font-semibold text-gray-900 dark:text-white line-clamp-2 sm:line-clamp-none sm:truncate">{a.title}</h3>
                        <span className={`text-[11px] px-1.5 py-0.5 rounded-full font-jakarta font-medium shrink-0 ${sb.cls}`}>{sb.label}</span>
                        {mb && mb.label !== "Approved" && <span className={`text-[11px] font-jakarta font-medium shrink-0 ${mb.cls}`}>{mb.label}</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400 font-jakarta [&>span]:whitespace-nowrap">
                        <span className="font-medium text-gray-600 dark:text-gray-300">{isUpdate ? "Update" : "Story"}</span>
                        <span>·</span>
                        {a.Startup && startups.length > 1 && <><span>{a.Startup.name}</span><span>·</span></>}
                        <span>{new Date(a.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        {a.viewCount > 0 && <><span>·</span><span className="flex items-center gap-0.5"><Eye className="w-3 h-3" />{a.viewCount}</span></>}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {a.status === "PUBLISHED" && (
                        <a href={`/stories/${a.slug}`} target="_blank" rel="noopener" className={rowAction} aria-label={`View “${a.title}” on the site`} title="View on the site">
                          <ExternalLink className="w-4 h-4" aria-hidden />
                        </a>
                      )}
                      <button onClick={() => router.push(`/founder/content/${a.id}/edit`)} className={rowAction} aria-label={`Edit “${a.title}”`} title="Edit">
                        <Pencil className="w-4 h-4" aria-hidden />
                      </button>
                      <button onClick={() => handleDelete(a.id, "article", a.title, a.status === "PUBLISHED")} className={`${rowAction} hover:text-red-600 dark:hover:text-red-400`} aria-label={`Delete “${a.title}”`} title="Delete">
                        <Trash2 className="w-4 h-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Milestones */}
              {filtered.milestones.map(m => (
                <div key={m.id} className="group flex items-center gap-3 px-4 py-3.5 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl hover:border-gray-200 dark:hover:border-gray-700 transition-colors">
                  <div className={`${iconTile} w-9 h-9`}>
                    <MilestoneIcon type={m.type} className="w-4 h-4" plain />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 mb-1 sm:mb-0.5">
                      <h3 className="w-full sm:w-auto text-sm font-jakarta font-semibold text-gray-900 dark:text-white line-clamp-2 sm:line-clamp-none sm:truncate">{m.title}</h3>
                      <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 font-jakarta font-medium shrink-0">{milestoneTypeLabel(m.type)}</span>
                      {m.verificationStatus === "PLATFORM_VERIFIED" && <CheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400 font-jakarta [&>span]:whitespace-nowrap">
                      <span className="font-medium text-gray-600 dark:text-gray-300">Milestone</span>
                      <span>·</span>
                      {m.startup && startups.length > 1 && <><span>{m.startup.name}</span><span>·</span></>}
                      <span>{new Date(m.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      {m.amount && <><span>·</span><span>{milestoneAmount(m.amount, m.currency)}</span></>}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button onClick={() => router.push(`/founder/milestones/${m.id}/edit`)} className={rowAction} aria-label={`Edit “${m.title}”`} title="Edit">
                      <Pencil className="w-4 h-4" aria-hidden />
                    </button>
                    <button onClick={() => handleDelete(m.id, "milestone", m.title)} className={`${rowAction} hover:text-red-600 dark:hover:text-red-400`} aria-label={`Delete “${m.title}”`} title="Delete">
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {taggedIn.length > 0 && (
            <section id="mentions" aria-labelledby="tagged-title" className="mt-8 scroll-mt-4">
              <h2 id="tagged-title" className="text-lg font-sora font-bold text-gray-900 dark:text-white">You’re tagged in</h2>
              <p className="text-sm font-jakarta text-gray-600 dark:text-gray-400 mt-0.5 mb-3">These link to your public page and show on it. Don’t want to be tagged in one? Remove your tag: your name stays in the text, without the link.</p>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900">
                {taggedIn.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
                    <a href={`/${a.type === "NEWS" ? "news" : a.type === "OPINION" ? "opinions" : "stories"}/${a.slug}`} target="_blank" rel="noopener" className="min-w-0 flex-1 py-1.5 text-sm font-medium font-jakarta text-gray-900 dark:text-white hover:text-brand">
                      {a.title}
                      {a.publishedAt && <span className="block text-xs font-normal text-gray-500">{new Date(a.publishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>}
                    </a>
                    <button type="button" onClick={() => setToUntag({ id: a.id, title: a.title })} className="shrink-0 min-h-[40px] px-3 rounded-lg border border-gray-300 dark:border-gray-700 text-[13px] font-semibold font-jakarta text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
                      Remove my tag
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {mentions.length > 0 && (
            <section aria-labelledby="mentions-title" className="mt-8">
              <h2 id="mentions-title" className="text-lg font-sora font-bold text-gray-900 dark:text-white">Stories that mention you</h2>
              <p className="text-sm font-jakarta text-gray-600 dark:text-gray-400 mt-0.5 mb-3">Written by the Udyaibase team. Share them with your network. Spotted a mistake? Contact Support.</p>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900">
                {mentions.map((a) => (
                  <li key={a.id}>
                    <a href={`/${a.type === "STORY" ? "stories" : "news"}/${a.slug}`} target="_blank" rel="noopener" className="flex items-center justify-between gap-3 px-4 py-3 min-h-[44px] hover:bg-gray-50 dark:hover:bg-gray-800">
                      <span className="text-sm font-medium font-jakarta text-gray-900 dark:text-white">{a.title}</span>
                      {a.publishedAt && <span className="shrink-0 text-xs font-jakarta text-gray-500">{new Date(a.publishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      <ConfirmSheet
        open={!!toUntag}
        title="Remove your tag?"
        message={<>“{toUntag?.title ?? ""}” will no longer link to your page or show on it. Your name stays in the text. This can&apos;t be undone from here.</>}
        confirmLabel="Remove my tag"
        onConfirm={runUntag}
        onClose={() => setToUntag(null)}
      />
      <ConfirmSheet
        open={!!toDelete}
        title={`Delete “${toDelete?.title ?? ""}”?`}
        message={toDelete?.isPublic
          ? <>It comes off your public pages straight away. This can&apos;t be undone.</>
          : <>It hasn&apos;t been published, so nothing changes on your public pages. This can&apos;t be undone.</>}
        confirmLabel="Delete"
        onConfirm={runDelete}
        onClose={() => setToDelete(null)}
      />
    </div>
  );
}
