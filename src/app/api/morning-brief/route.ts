import { NextRequest, NextResponse } from "next/server";
import {
  extractGeminiErrorDetails,
  generateMorningBriefWithUltron,
} from "@/lib/gemini";
import { getTodayCalendarEvents, getYouTubeOverview } from "@/lib/google-api";
import { selectRelevantMemories } from "@/lib/memory-relevance";
import {
  getFreshGoogleSession,
  hasScope,
  setGoogleSessionCookie,
} from "@/lib/session";
import type {
  CalendarEventItem,
  MemoryItem,
  YouTubeChannelStats,
} from "@/types/ultron";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      watchlist?: string[];
      memories?: MemoryItem[];
      timeZone?: string;
    };

    const timeZone = body.timeZone || "Asia/Kolkata";
    const watchlist = (body.watchlist ?? [])
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const memories = selectRelevantMemories(
      body.memories ?? [],
      `morning brief ${watchlist.join(" ")}`,
      15
    );

    const { session, refreshed } = await getFreshGoogleSession();

    let calendarEvents: CalendarEventItem[] = [];
    let youtubeChannel: YouTubeChannelStats | null = null;

    if (session) {
      if (hasScope(session, "calendar")) {
        try {
          calendarEvents = await getTodayCalendarEvents(session.accessToken, timeZone);
        } catch {
          calendarEvents = [];
        }
      }
      if (hasScope(session, "youtube")) {
        try {
          const yt = await getYouTubeOverview(session.accessToken);
          youtubeChannel = yt.channel;
        } catch {
          youtubeChannel = null;
        }
      }
    }

    const brief = await generateMorningBriefWithUltron({
      watchlist,
      calendarEvents,
      youtubeChannel,
      memories,
      timeZone,
    });

    const res = NextResponse.json({
      generatedAt: new Date().toISOString(),
      disclaimer: "General info, not investment advice" as const,
      spokenBrief: brief.spokenBrief,
      marketBrief: brief.marketBrief,
      watchlist,
      calendarEvents,
      youtubeChannel,
      sources: brief.sources,
    });

    if (session && refreshed) {
      setGoogleSessionCookie(res, session);
    }

    return res;
  } catch (err) {
    const info = extractGeminiErrorDetails(err);
    console.error("[/api/morning-brief] Error:", info);
    return NextResponse.json(
      { error: info.message, details: info.details, status: info.status },
      { status: info.status }
    );
  }
}
