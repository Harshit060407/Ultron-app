import { NextResponse } from "next/server";
import { clearGoogleSessionCookie, getGoogleSession } from "@/lib/session";

export const runtime = "nodejs";

export async function POST() {
  const session = await getGoogleSession();
  if (session?.accessToken) {
    // Best-effort token revocation
    fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(session.accessToken)}`,
      { method: "POST" }
    ).catch(() => undefined);
  }

  const res = NextResponse.json({ disconnected: true });
  clearGoogleSessionCookie(res);
  return res;
}
