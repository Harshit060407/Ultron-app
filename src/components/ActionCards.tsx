"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lightbulb,
  MessageSquare,
  Send,
  TrendingUp,
  Volume2,
  Youtube,
} from "lucide-react";
import type {
  ActionCard,
  CalendarEventDraft,
  YouTubeReplyDraft,
} from "@/types/ultron";

interface ActionCardViewProps {
  card: ActionCard;
  onSpeak?: (text: string) => void;
  onCreateCalendarDraft?: (draft: CalendarEventDraft) => Promise<void>;
  onPostYouTubeReply?: (commentId: string, replyText: string) => Promise<boolean>;
}

function formatTime(iso: string): string {
  if (!iso) return "All day";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ActionCardView({
  card,
  onSpeak,
  onCreateCalendarDraft,
  onPostYouTubeReply,
}: ActionCardViewProps) {
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [createdDone, setCreatedDone] = useState(false);

  if (card.type === "calendar_list") {
    return (
      <div className="mt-3 rounded-2xl border border-cyan-400/25 bg-[#070b12]/90 p-4">
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
          <Calendar className="h-4 w-4" />
          Today&apos;s Google Calendar ({card.events.length})
        </div>
        {card.events.length === 0 ? (
          <p className="text-xs text-slate-400">
            Clear schedule today, Boss. No meetings on Google Calendar.
          </p>
        ) : (
          <ul className="space-y-2">
            {card.events.map((ev) => (
              <li
                key={ev.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-medium text-white">{ev.summary}</p>
                  <p className="text-slate-400">
                    {formatTime(ev.start)} – {formatTime(ev.end)}
                    {ev.location ? ` · ${ev.location}` : ""}
                  </p>
                </div>
                {ev.htmlLink && (
                  <a
                    href={ev.htmlLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 hover:text-cyan-300"
                    title="Open in Google Calendar"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (card.type === "calendar_event_created") {
    return (
      <div className="mt-3 rounded-2xl border border-emerald-400/35 bg-emerald-950/20 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-300 uppercase">
            <CheckCircle2 className="h-4 w-4" />
            Calendar Event Created
          </div>
          {card.event.htmlLink && (
            <a
              href={card.event.htmlLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        <p className="mt-1.5 text-sm font-medium text-white">{card.event.summary}</p>
        <p className="text-xs text-slate-300">
          {new Date(card.event.start).toLocaleString([], {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      </div>
    );
  }

  if (card.type === "calendar_event_draft") {
    return (
      <div className="mt-3 rounded-2xl border border-[#ff3046]/35 bg-[#12060b]/80 p-4">
        <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold tracking-wider text-[#ff6b7b] uppercase">
          <Calendar className="h-4 w-4" />
          Staged Meeting Draft
        </div>
        <p className="text-sm font-semibold text-white">{card.draft.summary}</p>
        <p className="mt-0.5 text-xs text-slate-300">
          {new Date(card.draft.startIso).toLocaleString([], {
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          –{" "}
          {new Date(card.draft.endIso).toLocaleTimeString([], {
            timeStyle: "short",
          })}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {createdDone ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> Locked into Google Calendar
            </span>
          ) : (
            <>
              <a
                href="/api/google/auth?mode=calendar_write&returnTo=/"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/60 bg-[#ff3046]/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-[#ff3046]/35 transition"
              >
                Authorize Calendar Write
              </a>
              {onCreateCalendarDraft && (
                <button
                  type="button"
                  disabled={creatingEvent}
                  onClick={async () => {
                    setCreatingEvent(true);
                    try {
                      await onCreateCalendarDraft(card.draft);
                      setCreatedDone(true);
                    } finally {
                      setCreatingEvent(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-400/20 transition disabled:opacity-50"
                >
                  {creatingEvent ? "Creating..." : "Create Now"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  if (card.type === "youtube_overview") {
    return (
      <YouTubeCard
        card={card}
        onPostYouTubeReply={onPostYouTubeReply}
      />
    );
  }

  if (card.type === "meeting_summary") {
    return (
      <div className="mt-3 rounded-2xl border border-amber-400/30 bg-[#0d0a04]/85 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-300 uppercase">
            <FileText className="h-4 w-4" />
            Meeting Intelligence · Saved to Memory
          </div>
          {onSpeak && (
            <button
              type="button"
              onClick={() =>
                onSpeak(
                  `${card.title}. ${card.summary}. Action items: ${card.actionItems.join(". ")}`
                )
              }
              className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
            >
              <Volume2 className="h-3 w-3" /> Speak
            </button>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white">{card.title}</h4>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            {card.summary}
          </p>
        </div>

        {card.takeaways.length > 0 && (
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              Key Takeaways
            </p>
            <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300">
              {card.takeaways.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        )}

        {card.actionItems.length > 0 && (
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#ff6b7b]">
              Action Items
            </p>
            <ul className="space-y-1 text-xs text-slate-200">
              {card.actionItems.map((a, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#ff3046]" />
                  <span>{a}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (card.type === "morning_brief") {
    return (
      <div className="mt-3 rounded-2xl border border-cyan-400/35 bg-[#060b14]/90 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
            <TrendingUp className="h-4 w-4" />
            Pre-Market Morning Brief
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
            <AlertTriangle className="h-3 w-3" />
            {card.disclaimer}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 mb-1">
              Calendar ({card.calendarEvents.length})
            </p>
            {card.calendarEvents.length === 0 ? (
              <p className="text-xs text-slate-400">No meetings scheduled or not linked.</p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-200">
                {card.calendarEvents.slice(0, 4).map((ev) => (
                  <li key={ev.id}>
                    <span className="text-cyan-300">{formatTime(ev.start)}</span>{" "}
                    {ev.summary}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#ff6b7b] mb-1">
              YouTube Telemetry
            </p>
            {card.youtubeChannel ? (
              <div className="text-xs text-slate-200 space-y-0.5">
                <p className="font-medium text-white">{card.youtubeChannel.title}</p>
                <p>
                  {Number(card.youtubeChannel.subscriberCount).toLocaleString()} subs ·{" "}
                  {Number(card.youtubeChannel.viewCount).toLocaleString()} views
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">YouTube account not linked.</p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/40 p-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            Watchlist Pulse ({card.watchlist.join(", ")})
          </p>
          <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
            {card.marketBrief}
          </div>
        </div>

        {card.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {card.sources.map((src, i) => (
              <a
                key={i}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-cyan-300 hover:border-cyan-400/50"
              >
                {src.title}
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-1 border-t border-white/10">
          <span className="text-[11px] text-amber-300/90 font-medium">
            {card.disclaimer}
          </span>
          {onSpeak && (
            <button
              type="button"
              onClick={() => onSpeak(card.spokenBrief)}
              className="inline-flex items-center gap-1 rounded-full border border-[#ff3046]/50 bg-[#ff3046]/15 px-3 py-1 text-xs text-white hover:bg-[#ff3046]/30"
            >
              <Volume2 className="h-3.5 w-3.5" /> Read Brief Aloud
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}

function YouTubeCard({
  card,
  onPostYouTubeReply,
}: {
  card: Extract<ActionCard, { type: "youtube_overview" }>;
  onPostYouTubeReply?: (commentId: string, replyText: string) => Promise<boolean>;
}) {
  const [drafts, setDrafts] = useState<YouTubeReplyDraft[]>(card.replyDrafts);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);

  async function handleApproveAndPost(draft: YouTubeReplyDraft) {
    if (!onPostYouTubeReply) return;
    setPostingId(draft.commentId);
    try {
      const ok = await onPostYouTubeReply(draft.commentId, draft.draftReply);
      if (ok) {
        setDrafts((prev) =>
          prev.map((d) =>
            d.commentId === draft.commentId ? { ...d, status: "posted" } : d
          )
        );
      } else {
        setNeedsAuth(true);
      }
    } finally {
      setPostingId(null);
    }
  }

  return (
    <div className="mt-3 rounded-2xl border border-[#ff3046]/35 bg-[#0c070c]/90 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#ff6b7b] uppercase">
          <Youtube className="h-4 w-4" />
          {card.channel.title}
        </div>
        <div className="flex gap-3 text-xs text-slate-300">
          <span>
            <strong className="text-white">
              {Number(card.channel.subscriberCount).toLocaleString()}
            </strong>{" "}
            subs
          </span>
          <span>
            <strong className="text-white">
              {Number(card.channel.viewCount).toLocaleString()}
            </strong>{" "}
            views
          </span>
        </div>
      </div>

      {card.videos.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Latest Videos
          </p>
          <div className="space-y-1.5">
            {card.videos.slice(0, 3).map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
              >
                <span className="truncate font-medium text-white">{v.title}</span>
                <span className="shrink-0 text-cyan-300">
                  {Number(v.viewCount).toLocaleString()} views
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {card.ideas.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
            <Lightbulb className="h-3.5 w-3.5" /> Video Ideas & Titles
          </p>
          <div className="space-y-2">
            {card.ideas.map((idea, i) => (
              <div
                key={i}
                className="rounded-xl border border-cyan-400/20 bg-cyan-950/15 p-2.5 text-xs"
              >
                <p className="font-semibold text-white">{idea.title}</p>
                <p className="mt-0.5 text-slate-300">Hook: {idea.hook}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {drafts.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#ff6b7b]">
            <MessageSquare className="h-3.5 w-3.5" /> Comment Reply Drafts (Approval Required)
          </p>
          {needsAuth && (
            <div className="mb-2 rounded-xl border border-amber-400/40 bg-amber-950/30 p-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
              <span>Grant YouTube reply permission once to post approved replies.</span>
              <a
                href="/api/google/auth?mode=youtube_write&returnTo=/"
                className="shrink-0 rounded-full bg-amber-400/20 border border-amber-400/50 px-3 py-1 font-medium text-amber-100 hover:bg-amber-400/30"
              >
                Authorize Reply Scope
              </a>
            </div>
          )}
          <div className="space-y-2.5">
            {drafts.map((d) => (
              <div
                key={d.commentId}
                className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs space-y-2"
              >
                <p className="text-slate-400">
                  <span className="font-medium text-slate-200">{d.author}</span> on{" "}
                  <em>{d.videoTitle}</em>: &ldquo;{d.originalComment}&rdquo;
                </p>
                {d.status === "posted" ? (
                  <p className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Reply posted with your approval
                  </p>
                ) : d.status === "dismissed" ? (
                  <p className="text-slate-500">Dismissed</p>
                ) : (
                  <>
                    <textarea
                      value={d.draftReply}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDrafts((prev) =>
                          prev.map((item) =>
                            item.commentId === d.commentId
                              ? { ...item, draftReply: val }
                              : item
                          )
                        );
                      }}
                      rows={2}
                      className="w-full rounded-lg border border-white/15 bg-white/[0.04] p-2 text-xs text-white focus:border-cyan-400/60 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={postingId === d.commentId}
                        onClick={() => handleApproveAndPost(d)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#ff3046]/60 bg-[#ff3046]/20 px-3 py-1 font-medium text-white hover:bg-[#ff3046]/35 disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" />
                        {postingId === d.commentId ? "Posting..." : "Approve & Post"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDrafts((prev) =>
                            prev.map((item) =>
                              item.commentId === d.commentId
                                ? { ...item, status: "dismissed" }
                                : item
                            )
                          )
                        }
                        className="rounded-full border border-white/10 px-3 py-1 text-slate-400 hover:text-white"
                      >
                        Skip
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
