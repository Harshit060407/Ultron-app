import { NextRequest, NextResponse } from "next/server";
import { getElevenLabsConfig } from "@/lib/env";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { text?: string };
    const text = body.text?.trim();
    if (!text) {
      return NextResponse.json({ error: "Text is required." }, { status: 400 });
    }

    const { apiKey, voiceId } = getElevenLabsConfig();

    const elevenRes = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?optimize_streaming_latency=3`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: text.slice(0, 2500),
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.78,
            style: 0.25,
            use_speaker_boost: true,
          },
        }),
      }
    );

    if (!elevenRes.ok || !elevenRes.body) {
      const errDetail = await elevenRes.text().catch(() => "ElevenLabs error");
      return NextResponse.json(
        { error: `ElevenLabs TTS failed (${elevenRes.status}): ${errDetail}` },
        { status: elevenRes.status || 502 }
      );
    }

    return new Response(elevenRes.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store, no-transform",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "TTS route failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
