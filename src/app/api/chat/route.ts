import { NextRequest, NextResponse } from "next/server";
import {
  analyzeYouTubeForUltron,
  extractGeminiErrorDetails,
  narrateCalendarEvents,
  planUltronTurn,
} from "@/lib/gemini";
import {
  createCalendarEvent,
  getTodayCalendarEvents,
  getYouTubeOverview,
} from "@/lib/google-api";
import { selectRelevantMemories } from "@/lib/memory-relevance";
import {
  getFreshGoogleSession,
  hasScope,
  setGoogleSessionCookie,
} from "@/lib/session";
import type { ActionCard, MemoryItem } from "@/types/ultron";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      message?: string;
      history?: Array<{ role: "user" | "assistant"; text: string }>;
      memories?: MemoryItem[];
      timeZone?: string;
      localDate?: string;
      localDay?: string;
      localTime?: string;
      localDateTime?: string;
      nowIso?: string;
    };

    const message = body.message?.trim();
    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const timeZone = body.timeZone || "Asia/Kolkata";
    const nowDate = body.nowIso ? new Date(body.nowIso) : new Date();
    const safeNow = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;
    const nowIso = safeNow.toISOString();

    const localDate =
      body.localDate ||
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(safeNow);
    const localDay =
      body.localDay ||
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "long",
      }).format(safeNow);
    const localTime =
      body.localTime ||
      new Intl.DateTimeFormat("en-IN", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(safeNow);
    const localDateTime =
      body.localDateTime ||
      `${localDay}, ${new Intl.DateTimeFormat("en-IN", {
        timeZone,
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(safeNow)} at ${localTime}`;

    const memories = selectRelevantMemories(body.memories ?? [], message, 20);
    const history = Array.isArray(body.history) ? body.history : [];

    const plan = await planUltronTurn({
      message,
      history,
      memories,
      timeZone,
      localDate,
      localDay,
      localTime,
      localDateTime,
      nowIso,
    });

    const { session, refreshed } = await getFreshGoogleSession();

    let reply = plan.reply;
    let actionCard: ActionCard | undefined;

    if (plan.intent === "calendar_read") {
      if (!session || !hasScope(session, "calendar")) {
        reply =
          "Boss, link your Google account with Calendar access first so I can scan your schedule.";
      } else {
        const events = await getTodayCalendarEvents(session.accessToken, timeZone);
        reply = await narrateCalendarEvents({
          events,
          userMessage: message,
          timeZone,
        });
        actionCard = { type: "calendar_list", events };
      }
    } else if (plan.intent === "calendar_create" && plan.calendarDraft) {
      const draft = {
        ...plan.calendarDraft,
        timeZone,
      };
      if (session && hasScope(session, "calendar.events")) {
        const created = await createCalendarEvent(session.accessToken, draft);
        actionCard = { type: "calendar_event_created", event: created };
      } else {
        reply = session
          ? "Boss, I've staged that meeting draft. Authorize Calendar write access once and I'll lock it into your calendar."
          : "Boss, I've prepared your meeting draft. Connect Google Calendar with write permission to lock it in.";
        actionCard = {
          type: "calendar_event_draft",
          draft,
          needsWriteScope: true,
        };
      }
    } else if (plan.intent === "youtube_overview") {
      if (!session || !hasScope(session, "youtube")) {
        reply =
          "Boss, connect your Google account with YouTube read-only access first so I can pull your channel telemetry.";
      } else {
        const overview = await getYouTubeOverview(session.accessToken);
        if (!overview.channel) {
          reply =
            "I checked your Google account, Boss, but found no YouTube channel linked to it.";
        } else {
          const analysis = await analyzeYouTubeForUltron({
            channel: overview.channel,
            videos: overview.videos,
            comments: overview.comments,
            userMessage: message,
            memories,
          });
          reply = analysis.reply;
          actionCard = {
            type: "youtube_overview",
            channel: overview.channel,
            videos: overview.videos,
            comments: overview.comments,
            ideas: analysis.ideas,
            replyDrafts: analysis.replyDrafts,
          };
        }
      }
    }

    const res = NextResponse.json({
      reply,
      memoriesToSave: plan.memoriesToSave,
      actionCard,
    });

    if (session && refreshed) {
      setGoogleSessionCookie(res, session);
    }

    return res;
  } catch (err) {
    const info = extractGeminiErrorDetails(err);
    console.error("[/api/chat] Error:", info);
    return NextResponse.json(
      {
        error: info.message,
        details: info.details,
        status: info.status,
        hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
      { status: info.status }
    );
  }
}
