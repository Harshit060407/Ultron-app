import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl, getGoogleOAuthConfig } from "@/lib/env";
import {
  decryptJson,
  getGoogleSession,
  GOOGLE_STATE_COOKIE,
  setGoogleSessionCookie,
} from "@/lib/session";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const baseUrl = getAppBaseUrl(req);
  const code = req.nextUrl.searchParams.get("code");
  const stateParam = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");

  const stateCookie = req.cookies.get(GOOGLE_STATE_COOKIE)?.value;
  const parsedState = stateCookie
    ? decryptJson<{ nonce: string; returnTo: string }>(stateCookie)
    : null;
  const returnTo = parsedState?.returnTo?.startsWith("/")
    ? parsedState.returnTo
    : "/google";

  if (oauthError) {
    const errUrl = new URL(returnTo, baseUrl);
    errUrl.searchParams.set("google_error", oauthError);
    return NextResponse.redirect(errUrl);
  }

  if (!code || !stateParam || !parsedState || parsedState.nonce !== stateParam) {
    const errUrl = new URL(returnTo, baseUrl);
    errUrl.searchParams.set("google_error", "invalid_oauth_state");
    return NextResponse.redirect(errUrl);
  }

  const { clientId, clientSecret, configured } = getGoogleOAuthConfig();
  if (!configured) {
    const errUrl = new URL(returnTo, baseUrl);
    errUrl.searchParams.set("google_error", "missing_google_env");
    return NextResponse.redirect(errUrl);
  }

  const redirectUri = `${baseUrl}/api/google/callback`;

  const tokenParams = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenParams.toString(),
  });

  if (!tokenRes.ok) {
    const errUrl = new URL(returnTo, baseUrl);
    errUrl.searchParams.set("google_error", "token_exchange_failed");
    return NextResponse.redirect(errUrl);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  let email: string | undefined;
  let name: string | undefined;
  let picture: string | undefined;

  try {
    const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (userRes.ok) {
      const profile = (await userRes.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      email = profile.email;
      name = profile.name;
      picture = profile.picture;
    }
  } catch {
    // Non-fatal
  }

  const existing = await getGoogleSession();
  const mergedScopes = Array.from(
    new Set([
      ...(existing?.scopes ?? []),
      ...(tokenData.scope ? tokenData.scope.split(" ") : []),
    ])
  );

  const okUrl = new URL(returnTo, baseUrl);
  okUrl.searchParams.set("google_connected", "1");

  const res = NextResponse.redirect(okUrl);
  setGoogleSessionCookie(res, {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || existing?.refreshToken,
    expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
    scopes: mergedScopes,
    email: email || existing?.email,
    name: name || existing?.name,
    picture: picture || existing?.picture,
  });

  res.cookies.set(GOOGLE_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return res;
}
