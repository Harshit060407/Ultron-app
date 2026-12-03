import { NextRequest, NextResponse } from "next/server";
import { createCalendarEvent, getTodayCalendarEvents } from "@/lib/google-api";
import {
  getFreshGoogleSession,
  hasScope,
  setGoogleSessionCookie,
} from "@/lib/session";
import type { CalendarEventDraft } from "@/types/ultron";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const timeZone = req.nextUrl.searchParams.get("timeZone") || "Asia/Kolkata";
    const { session, refreshed } = await getFreshGoogleSession();

    if (!session || !hasScope(session, "calendar")) {
      return NextResponse.json(
        { error: "Google Calendar read access is not connected." },
        { status: 401 }
      );
    }

    const events = await getTodayCalendarEvents(session.accessToken, timeZone);
    const res = NextResponse.json({ events });
    if (refreshed) setGoogleSessionCookie(res, session);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch calendar";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const draft = (await req.json()) as CalendarEventDraft;
    if (!draft.summary || !draft.startIso || !draft.endIso) {
      return NextResponse.json(
        { error: "summary, startIso, and endIso are required." },
        { status: 400 }
      );
    }

    const { session, refreshed } = await getFreshGoogleSession();
    if (!session || !hasScope(session, "calendar.events")) {
      return NextResponse.json(
        {
          error: "Calendar write scope (calendar.events) is required to create events.",
          needsWriteScope: true,
        },
        { status: 403 }
      );
    }

    const event = await createCalendarEvent(session.accessToken, {
      ...draft,
      timeZone: draft.timeZone || "Asia/Kolkata",
    });

    const res = NextResponse.json({ event });
    if (refreshed) setGoogleSessionCookie(res, session);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create event";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
