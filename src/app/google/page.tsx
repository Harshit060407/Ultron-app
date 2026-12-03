"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Globe,
  LogOut,
  RefreshCw,
  Shield,
  Youtube,
} from "lucide-react";
import { ActionCardView } from "@/components/ActionCards";
import { loadMemories } from "@/lib/storage";
import type {
  ActionCard,
  CalendarEventItem,
  GoogleConnectionStatus,
} from "@/types/ultron";

export default function GoogleHubPage() {
  const [status, setStatus] = useState<GoogleConnectionStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [ytCard, setYtCard] = useState<Extract<
    ActionCard,
    { type: "youtube_overview" }
  > | null>(null);
  const [loadingCal, setLoadingCal] = useState(false);
  const [loadingYt, setLoadingYt] = useState(false);
  const [banner, setBanner] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/google/status");
      const data = (await res.json()) as GoogleConnectionStatus;
      setStatus(data);
      return data;
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadTodayCalendar = useCallback(async () => {
    setLoadingCal(true);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch(`/api/google/calendar?timeZone=${encodeURIComponent(tz)}`);
      const data = (await res.json()) as {
        events?: CalendarEventItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Calendar fetch failed");
      setEvents(data.events ?? []);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Calendar fetch error",
      });
    } finally {
      setLoadingCal(false);
    }
  }, []);

  const loadYouTube = useCallback(async () => {
    setLoadingYt(true);
    try {
      const res = await fetch("/api/google/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "overview",
          memories: loadMemories(),
        }),
      });
      const data = (await res.json()) as {
        channel?: Extract<ActionCard, { type: "youtube_overview" }>["channel"];
        videos?: Extract<ActionCard, { type: "youtube_overview" }>["videos"];
        comments?: Extract<ActionCard, { type: "youtube_overview" }>["comments"];
        ideas?: Extract<ActionCard, { type: "youtube_overview" }>["ideas"];
        replyDrafts?: Extract<ActionCard, { type: "youtube_overview" }>["replyDrafts"];
        error?: string;
      };
      if (!res.ok || !data.channel) {
        throw new Error(data.error || "YouTube fetch failed");
      }
      setYtCard({
        type: "youtube_overview",
        channel: data.channel,
        videos: data.videos ?? [],
        comments: data.comments ?? [],
        ideas: data.ideas ?? [],
        replyDrafts: data.replyDrafts ?? [],
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "YouTube fetch error",
      });
    } finally {
      setLoadingYt(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus().then((st) => {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const err = params.get("google_error");
        const connected = params.get("google_connected");
        if (err) {
          setBanner({
            type: "error",
            text: `Google OAuth error: ${err}. Verify Authorized Redirect URI includes ${window.location.origin}/api/google/callback and your email is added as a Test User.`,
          });
        } else if (connected === "1" || st?.connected) {
          if (connected === "1") {
            setBanner({
              type: "success",
              text: "Google connected! Read-only Calendar & YouTube telemetry synced below.",
            });
          }
          if (st?.hasCalendarRead) loadTodayCalendar();
          if (st?.hasYoutubeRead) loadYouTube();
        }
      }
    });
  }, [fetchStatus, loadTodayCalendar, loadYouTube]);

  async function handlePostReply(
    commentId: string,
    replyText: string
  ): Promise<boolean> {
    const res = await fetch("/api/google/youtube", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post_reply",
        commentId,
        replyText,
      }),
    });
    if (res.status === 401 || res.status === 403) return false;
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      setBanner({ type: "error", text: d.error || "Reply failed" });
      return false;
    }
    return true;
  }

  async function handleDisconnect() {
    await fetch("/api/google/disconnect", { method: "POST" });
    setEvents([]);
    setYtCard(null);
    fetchStatus();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-wide text-white">
          <Globe className="h-5 w-5 text-cyan-400" />
          Google OAuth &amp; Workspace Hub
        </h1>
        <p className="text-xs text-slate-400">
          Least-privilege OAuth: starts with read-only YouTube &amp; Calendar scopes.
          Write permissions are only requested when you approve creating events or posting replies.
        </p>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            banner.type === "success"
              ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-100"
              : "border-[#ff3046]/50 bg-[#ff3046]/15 text-red-100"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Connection Status Card */}
      <section className="rounded-2xl border border-white/10 bg-[#080b12]/90 p-5 space-y-4">
        {loadingStatus ? (
          <p className="text-xs text-slate-400">Checking encrypted Google session...</p>
        ) : !status?.configured ? (
          <div className="space-y-2 text-xs text-amber-200">
            <p className="font-semibold">
              Google OAuth credentials are not configured yet.
            </p>
            <p className="text-slate-300">
              Add <code className="text-cyan-300">GOOGLE_CLIENT_ID</code> and{" "}
              <code className="text-cyan-300">GOOGLE_CLIENT_SECRET</code> to{" "}
              <code className="text-cyan-300">.env.local</code> (or Vercel Env Vars) and set
              your redirect URI to{" "}
              <code className="text-cyan-300">
                http://localhost:3000/api/google/callback
              </code>
              .
            </p>
          </div>
        ) : status.connected ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-400/15 text-cyan-300">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {status.name || "Google Account Connected"}
                  </p>
                  <p className="text-xs text-cyan-300">{status.email}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/50 bg-[#ff3046]/15 px-3.5 py-1.5 text-xs font-medium text-red-100 hover:bg-[#ff3046]/30"
              >
                <LogOut className="h-3.5 w-3.5" /> Disconnect
              </button>
            </div>

            {/* Scope Badges */}
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span
                className={`rounded-full border px-3 py-1 ${
                  status.hasCalendarRead
                    ? "border-cyan-400/40 bg-cyan-400/10 text-cyan-200"
                    : "border-white/10 text-slate-500"
                }`}
              >
                Calendar Read-Only: {status.hasCalendarRead ? "Active" : "Off"}
              </span>
              <span
                className={`rounded-full border px-3 py-1 ${
                  status.hasYoutubeRead
                    ? "border-cyan-400/40 bg-cyan-400/10 text-cyan-200"
                    : "border-white/10 text-slate-500"
                }`}
              >
                YouTube Read-Only: {status.hasYoutubeRead ? "Active" : "Off"}
              </span>
              <span
                className={`rounded-full border px-3 py-1 ${
                  status.hasCalendarWrite
                    ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                    : "border-white/10 text-slate-400"
                }`}
              >
                Calendar Write: {status.hasCalendarWrite ? "Granted" : "Optional"}
              </span>
              <span
                className={`rounded-full border px-3 py-1 ${
                  status.hasYoutubeWrite
                    ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                    : "border-white/10 text-slate-400"
                }`}
              >
                YouTube Reply Post: {status.hasYoutubeWrite ? "Granted" : "Optional"}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {!status.hasCalendarWrite && (
                <a
                  href="/api/google/auth?mode=calendar_write&returnTo=/google"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50"
                >
                  <Calendar className="h-3.5 w-3.5 text-cyan-300" />
                  Enable Calendar Event Creation
                </a>
              )}
              {!status.hasYoutubeWrite && (
                <a
                  href="/api/google/auth?mode=youtube_write&returnTo=/google"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs text-slate-200 hover:border-[#ff3046]/50"
                >
                  <Youtube className="h-3.5 w-3.5 text-[#ff6b7b]" />
                  Enable Approved YouTube Replies
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-white">
                <Shield className="h-4 w-4 text-cyan-400" />
                Connect Google (Read-Only Scopes First)
              </p>
              <p className="text-xs text-slate-400">
                Requests only <code className="text-slate-200">youtube.readonly</code> and{" "}
                <code className="text-slate-200">calendar.readonly</code> on initial sign-in.
              </p>
            </div>
            <a
              href="/api/google/auth?mode=readonly&returnTo=/google"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#ff3046]/70 bg-[#ff3046]/20 px-5 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_rgba(255,48,70,0.3)] hover:bg-[#ff3046]/35 transition"
            >
              Sign in with Google
            </a>
          </div>
        )}
      </section>

      {/* Interactive Controls when connected */}
      {status?.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Calendar Inspector */}
          <section className="rounded-2xl border border-cyan-400/25 bg-[#070b12]/90 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Calendar className="h-4 w-4" />
                Today&apos;s Meetings
              </h2>
              <button
                type="button"
                disabled={loadingCal}
                onClick={loadTodayCalendar}
                className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${loadingCal ? "animate-spin" : ""}`} />
                Sync Today
              </button>
            </div>

            {events.length === 0 ? (
              <p className="text-xs text-slate-400">
                Tap &ldquo;Sync Today&rdquo; to inspect today&apos;s Google Calendar schedule.
              </p>
            ) : (
              <ul className="space-y-2">
                {events.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-white">{ev.summary}</p>
                      <p className="text-slate-400">
                        {new Date(ev.start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-cyan-300"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* YouTube Studio Telemetry */}
          <section className="rounded-2xl border border-[#ff3046]/25 bg-[#0d060a]/85 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#ff6b7b]">
                <Youtube className="h-4 w-4" />
                YouTube Channel Intelligence
              </h2>
              <button
                type="button"
                disabled={loadingYt}
                onClick={loadYouTube}
                className="inline-flex items-center gap-1 rounded-full border border-[#ff3046]/50 bg-[#ff3046]/15 px-3 py-1 text-xs text-white hover:bg-[#ff3046]/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${loadingYt ? "animate-spin" : ""}`} />
                Fetch &amp; Draft
              </button>
            </div>

            {!ytCard ? (
              <p className="text-xs text-slate-400">
                Tap &ldquo;Fetch &amp; Draft&rdquo; to pull channel stats, latest videos,
                top comments, AI video ideas, and reply drafts for your approval.
              </p>
            ) : (
              <ActionCardView
                card={ytCard}
                onPostYouTubeReply={handlePostReply}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
