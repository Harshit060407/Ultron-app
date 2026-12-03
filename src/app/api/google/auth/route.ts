import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl, getGoogleOAuthConfig } from "@/lib/env";
import {
  encryptJson,
  getGoogleSession,
  GOOGLE_STATE_COOKIE,
} from "@/lib/session";

export const runtime = "nodejs";

const READONLY_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export async function GET(req: NextRequest) {
  const { clientId, configured } = getGoogleOAuthConfig();
  if (!configured) {
    return NextResponse.json(
      { error: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured." },
      { status: 500 }
    );
  }

  const mode = req.nextUrl.searchParams.get("mode") || "readonly";
  const rawReturnTo = req.nextUrl.searchParams.get("returnTo") || "/google";
  const returnTo = rawReturnTo.startsWith("/") ? rawReturnTo : "/google";

  let scopes = [...READONLY_SCOPES];
  if (mode === "calendar_write") {
    scopes = [...READONLY_SCOPES, "https://www.googleapis.com/auth/calendar.events"];
  } else if (mode === "youtube_write") {
    scopes = [...READONLY_SCOPES, "https://www.googleapis.com/auth/youtube.force-ssl"];
  }

  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/api/google/callback`;
  const nonce = crypto.randomBytes(16).toString("hex");
  const existingSession = await getGoogleSession();

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", scopes.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("include_granted_scopes", "true");
  authUrl.searchParams.set("state", nonce);
  if (!existingSession?.refreshToken) {
    authUrl.searchParams.set("prompt", "consent");
  }
  if (existingSession?.email) {
    authUrl.searchParams.set("login_hint", existingSession.email);
  }

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(
    GOOGLE_STATE_COOKIE,
    encryptJson({ nonce, returnTo }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    }
  );
  return res;
}
