import { NextResponse } from "next/server";
import { getGoogleOAuthConfig } from "@/lib/env";
import {
  getFreshGoogleSession,
  hasScope,
  setGoogleSessionCookie,
} from "@/lib/session";
import type { GoogleConnectionStatus } from "@/types/ultron";

export const runtime = "nodejs";

export async function GET() {
  const { configured } = getGoogleOAuthConfig();
  const { session, refreshed } = await getFreshGoogleSession();

  const status: GoogleConnectionStatus = {
    configured,
    connected: Boolean(session),
    email: session?.email,
    name: session?.name,
    picture: session?.picture,
    scopes: session?.scopes ?? [],
    hasCalendarRead:
      hasScope(session, "calendar.readonly") || hasScope(session, "calendar.events"),
    hasCalendarWrite: hasScope(session, "calendar.events"),
    hasYoutubeRead:
      hasScope(session, "youtube.readonly") || hasScope(session, "youtube.force-ssl"),
    hasYoutubeWrite: hasScope(session, "youtube.force-ssl"),
  };

  const res = NextResponse.json(status);
  if (session && refreshed) {
    setGoogleSessionCookie(res, session);
  }
  return res;
}
