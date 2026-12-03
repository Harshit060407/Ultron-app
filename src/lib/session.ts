import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getGoogleOAuthConfig, getSessionSecret } from "@/lib/env";

export const GOOGLE_SESSION_COOKIE = "ultron_google_session";
export const GOOGLE_STATE_COOKIE = "ultron_google_oauth_state";

export interface GoogleSessionData {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scopes: string[];
  email?: string;
  name?: string;
  picture?: string;
}

function deriveKey(): Buffer {
  return crypto.createHash("sha256").update(getSessionSecret()).digest();
}

export function encryptJson(payload: unknown): string {
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptJson<T>(token: string): T | null {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const key = deriveKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export async function getGoogleSession(): Promise<GoogleSessionData | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(GOOGLE_SESSION_COOKIE)?.value;
  if (!raw) return null;
  return decryptJson<GoogleSessionData>(raw);
}

export function setGoogleSessionCookie(res: NextResponse, session: GoogleSessionData): void {
  const sealed = encryptJson(session);
  res.cookies.set(GOOGLE_SESSION_COOKIE, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
}

export function clearGoogleSessionCookie(res: NextResponse): void {
  res.cookies.set(GOOGLE_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Ensures we have a fresh access token, refreshing via Google's token endpoint if needed.
 * Returns updated session data if refreshed so callers can persist the refreshed cookie.
 */
export async function getFreshGoogleSession(): Promise<{
  session: GoogleSessionData | null;
  refreshed: boolean;
}> {
  const session = await getGoogleSession();
  if (!session) return { session: null, refreshed: false };

  // Still valid for at least 60 seconds
  if (session.expiresAt > Date.now() + 60_000) {
    return { session, refreshed: false };
  }

  if (!session.refreshToken) {
    return { session, refreshed: false };
  }

  const { clientId, clientSecret, configured } = getGoogleOAuthConfig();
  if (!configured) {
    return { session: null, refreshed: false };
  }

  try {
    const params = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: "refresh_token",
    });

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });

    if (!tokenRes.ok) {
      return { session: null, refreshed: false };
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token: string;
      expires_in?: number;
      scope?: string;
    };

    const updated: GoogleSessionData = {
      ...session,
      accessToken: tokenJson.access_token,
      expiresAt: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
      scopes: tokenJson.scope ? tokenJson.scope.split(" ") : session.scopes,
    };

    return { session: updated, refreshed: true };
  } catch {
    return { session: null, refreshed: false };
  }
}

export function hasScope(session: GoogleSessionData | null, scopeSuffix: string): boolean {
  if (!session) return false;
  return session.scopes.some(
    (s) => s === scopeSuffix || s.endsWith(`/${scopeSuffix}`) || s.includes(scopeSuffix)
  );
}
