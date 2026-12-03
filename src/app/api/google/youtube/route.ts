import { NextRequest, NextResponse } from "next/server";
import { analyzeYouTubeForUltron } from "@/lib/gemini";
import { getYouTubeOverview, postYouTubeCommentReply } from "@/lib/google-api";
import {
  getFreshGoogleSession,
  hasScope,
  setGoogleSessionCookie,
} from "@/lib/session";
import type { MemoryItem } from "@/types/ultron";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "overview" | "post_reply";
      memories?: MemoryItem[];
      commentId?: string;
      replyText?: string;
    };

    const { session, refreshed } = await getFreshGoogleSession();
    if (!session) {
      return NextResponse.json(
        { error: "Google account is not connected." },
        { status: 401 }
      );
    }

    if (body.action === "post_reply") {
      if (!hasScope(session, "youtube.force-ssl")) {
        return NextResponse.json(
          {
            error: "YouTube reply permission (youtube.force-ssl) is required before posting.",
            needsWriteScope: true,
          },
          { status: 403 }
        );
      }

      if (!body.commentId || !body.replyText?.trim()) {
        return NextResponse.json(
          { error: "commentId and replyText are required." },
          { status: 400 }
        );
      }

      const posted = await postYouTubeCommentReply(
        session.accessToken,
        body.commentId,
        body.replyText.trim()
      );
      const res = NextResponse.json({ posted });
      if (refreshed) setGoogleSessionCookie(res, session);
      return res;
    }

    if (!hasScope(session, "youtube")) {
      return NextResponse.json(
        { error: "YouTube read access is not connected." },
        { status: 401 }
      );
    }

    const overview = await getYouTubeOverview(session.accessToken);
    if (!overview.channel) {
      return NextResponse.json(
        { error: "No YouTube channel found on this Google account." },
        { status: 404 }
      );
    }

    const analysis = await analyzeYouTubeForUltron({
      channel: overview.channel,
      videos: overview.videos,
      comments: overview.comments,
      userMessage: "Give me my YouTube channel stats, video ideas, and comment reply drafts.",
      memories: body.memories ?? [],
    });

    const res = NextResponse.json({
      channel: overview.channel,
      videos: overview.videos,
      comments: overview.comments,
      ideas: analysis.ideas,
      replyDrafts: analysis.replyDrafts,
      summary: analysis.reply,
    });
    if (refreshed) setGoogleSessionCookie(res, session);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "YouTube API failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
