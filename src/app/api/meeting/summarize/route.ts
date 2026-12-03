import { NextRequest, NextResponse } from "next/server";
import { extractGeminiErrorDetails, summarizeMeetingWithUltron } from "@/lib/gemini";
import { selectRelevantMemories } from "@/lib/memory-relevance";
import type { MemoryItem } from "@/types/ultron";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      transcript?: string;
      memories?: MemoryItem[];
      durationSeconds?: number;
    };

    const transcript = body.transcript?.trim();
    if (!transcript || transcript.length < 10) {
      return NextResponse.json(
        { error: "Meeting transcript is too short to summarize." },
        { status: 400 }
      );
    }

    const memories = selectRelevantMemories(body.memories ?? [], transcript, 15);
    const result = await summarizeMeetingWithUltron({
      transcript,
      memories,
      durationSeconds: body.durationSeconds,
    });

    return NextResponse.json(result);
  } catch (err) {
    const info = extractGeminiErrorDetails(err);
    console.error("[/api/meeting/summarize] Error:", info);
    return NextResponse.json(
      { error: info.message, details: info.details, status: info.status },
      { status: info.status }
    );
  }
}
