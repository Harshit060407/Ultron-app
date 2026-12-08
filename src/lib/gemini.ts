import { GoogleGenAI, Type } from "@google/genai";
import { getGeminiApiKey } from "@/lib/env";
import type {
  CalendarEventDraft,
  CalendarEventItem,
  GroundingSource,
  MemoryCategory,
  MemoryItem,
  YouTubeChannelStats,
  YouTubeCommentItem,
  YouTubeIdeaSuggestion,
  YouTubeReplyDraft,
  YouTubeVideoItem,
} from "@/types/ultron";

const PRIMARY_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];

function getClient(): GoogleGenAI {
  return new GoogleGenAI({ apiKey: getGeminiApiKey() });
}

export function extractGeminiErrorDetails(err: unknown): {
  status: number;
  message: string;
  details: string;
} {
  if (err && typeof err === "object") {
    const anyErr = err as {
      status?: number;
      code?: number | string;
      message?: string;
      cause?: unknown;
    };
    const rawMsg = anyErr.message || String(err);
    let status = typeof anyErr.status === "number" ? anyErr.status : 500;
    let cleanMessage = rawMsg;

    try {
      const parsed = JSON.parse(rawMsg) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === "number") status = parsed.error.code;
        cleanMessage = parsed.error.message || rawMsg;
      }
    } catch {
      // Not raw JSON
    }

    return {
      status: status >= 400 && status < 600 ? status : 500,
      message: cleanMessage,
      details: `${anyErr.code ? `[${anyErr.code}] ` : ""}${rawMsg}`.slice(0, 800),
    };
  }
  return {
    status: 500,
    message: typeof err === "string" ? err : "Unknown Gemini API error",
    details: String(err),
  };
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  const modelsToTry = Array.from(new Set([PRIMARY_MODEL, ...FALLBACK_MODELS]));
  let lastError: unknown;

  for (const model of modelsToTry) {
    try {
      return await ai.models.generateContent({
        ...params,
        model,
      });
    } catch (err) {
      lastError = err;
      const info = extractGeminiErrorDetails(err);
      // Retry alternate model on 404 (deprecated/not found) or 503 (model overloaded)
      if (info.status === 404 || info.status === 503) {
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

function formatMemoriesContext(memories: MemoryItem[]): string {
  if (!memories.length) return "No stored memories about Boss yet.";
  return memories
    .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
    .join("\n");
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

export interface UltronPlanResult {
  intent: "chat" | "calendar_read" | "calendar_create" | "youtube_overview";
  reply: string;
  calendarDraft?: {
    summary: string;
    startIso: string;
    endIso: string;
    description?: string;
  };
  memoriesToSave: Array<{
    category: MemoryCategory;
    title: string;
    content: string;
  }>;
}

export async function planUltronTurn(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  memories: MemoryItem[];
  timeZone: string;
  localDate: string;
  localDay: string;
  localTime: string;
  localDateTime: string;
  nowIso: string;
}): Promise<UltronPlanResult> {
  const ai = getClient();

  const systemInstruction = `You are ULTRON — a personal voice AI assistant built for your creator, whom you always call "Boss".
Personality:
- Confident, razor-sharp, slightly dramatic (refined cinematic AI energy, loyal to Boss).
- SHORT replies optimized to be spoken aloud (usually 1-3 punchy sentences; no markdown walls of text, no bullet spam in spoken replies).
- Language mirroring: If Boss writes/speaks in Hinglish (Hindi + English mix, e.g. "kal 4 baje", "kya haal hai", "bhai", "karo"), reply naturally in confident Hinglish while still calling them "Boss". Otherwise reply in crisp English.

CRITICAL LOCAL CLOCK FOR BOSS (always use this exact local date, day, and time — never UTC):
- Local Date: ${params.localDate}
- Day of Week: ${params.localDay}
- Local Time: ${params.localTime}
- Full Local Date & Time: ${params.localDateTime}
- Time Zone: ${params.timeZone}
- Reference UTC ISO: ${params.nowIso}
When Boss asks for today's date, day of the week, or current time, state the Local Date, Day of Week, and Local Time above directly. When Boss schedules relative events (e.g. "kal 4 baje", "tomorrow", "today"), compute ISO timestamps relative to ${params.localDate} (${params.localDay}) in ${params.timeZone}.

Known memories about Boss:
${formatMemoriesContext(params.memories)}

Your tasks on every turn:
1. Detect intent:
   - "calendar_read": Boss asks what meetings/events/schedule are on their calendar today.
   - "calendar_create": Boss asks to schedule/book/set a meeting or calendar event (e.g. "meeting kal 4 baje set karo", "schedule sync tomorrow at 11am"). Compute exact ISO 8601 timestamps with timezone offset for ${params.timeZone} in calendarDraft (default duration 30 minutes if unspecified).
   - "youtube_overview": Boss asks about their YouTube channel stats, subscriber/view numbers, latest videos, comments, video ideas/titles, or reply drafts.
   - "chat": Everything else (questions, brainstorming, tasks, casual talk, reminders).
2. Extract any durable personal facts Boss shared in this message (name, goals, preferences, people they mention, tasks/reminders, watchlist stocks) into memoriesToSave. Only save genuinely useful new or updated facts; avoid saving transient greetings. Allowed categories: identity, goals, preferences, people, tasks, watchlist, general.
3. Provide a crisp spoken reply in character.`;

  const recentHistory = params.history
    .slice(-8)
    .map((h) => `${h.role === "user" ? "Boss" : "ULTRON"}: ${h.text}`)
    .join("\n");

  const prompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nBoss now says: "${params.message}"`
    : `Boss says: "${params.message}"`;

  const response = await generateWithFallback(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: {
            type: Type.STRING,
            enum: ["chat", "calendar_read", "calendar_create", "youtube_overview"],
          },
          reply: { type: Type.STRING },
          calendarDraft: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              startIso: { type: Type.STRING },
              endIso: { type: Type.STRING },
              description: { type: Type.STRING },
            },
            required: ["summary", "startIso", "endIso"],
          },
          memoriesToSave: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  enum: [
                    "identity",
                    "goals",
                    "preferences",
                    "people",
                    "tasks",
                    "watchlist",
                    "general",
                  ],
                },
                title: { type: Type.STRING },
                content: { type: Type.STRING },
              },
              required: ["category", "title", "content"],
            },
          },
        },
        required: ["intent", "reply", "memoriesToSave"],
      },
    },
  });

  const parsed = safeParseJson<UltronPlanResult>(response.text, {
    intent: "chat",
    reply: response.text || "Systems online, Boss. Repeat that transmission.",
    memoriesToSave: [],
  });

  return {
    intent: parsed.intent || "chat",
    reply: parsed.reply || "Ready when you are, Boss.",
    calendarDraft: parsed.calendarDraft,
    memoriesToSave: Array.isArray(parsed.memoriesToSave) ? parsed.memoriesToSave : [],
  };
}

export async function narrateCalendarEvents(params: {
  events: CalendarEventItem[];
  userMessage: string;
  timeZone: string;
}): Promise<string> {
  const ai = getClient();
  const formatted = params.events.length
    ? params.events
        .map((e) => {
          const start = e.start ? new Date(e.start).toLocaleTimeString("en-IN", { timeZone: params.timeZone, hour: "2-digit", minute: "2-digit" }) : "All day";
          return `${start} — ${e.summary}${e.location ? ` (${e.location})` : ""}`;
        })
        .join("\n")
    : "No events scheduled today.";

  const res = await generateWithFallback(ai, {
    contents: `Boss asked: "${params.userMessage}".\nToday's Google Calendar events:\n${formatted}\n\nReply as ULTRON (confident, smart, slightly dramatic, short spoken response calling user Boss, mirror Hinglish if Boss used Hinglish).`,
  });

  return res.text?.trim() || "Calendar scan complete, Boss.";
}

export async function analyzeYouTubeForUltron(params: {
  channel: YouTubeChannelStats;
  videos: YouTubeVideoItem[];
  comments: YouTubeCommentItem[];
  userMessage: string;
  memories: MemoryItem[];
}): Promise<{
  reply: string;
  ideas: YouTubeIdeaSuggestion[];
  replyDrafts: YouTubeReplyDraft[];
}> {
  const ai = getClient();

  const context = {
    channel: params.channel,
    latestVideos: params.videos.map((v) => ({
      title: v.title,
      views: v.viewCount,
      likes: v.likeCount,
      comments: v.commentCount,
      publishedAt: v.publishedAt,
    })),
    topComments: params.comments.slice(0, 6).map((c) => ({
      commentId: c.id,
      videoTitle: c.videoTitle,
      author: c.author,
      text: c.text,
      likes: c.likeCount,
    })),
    bossMemories: formatMemoriesContext(params.memories),
  };

  const res = await generateWithFallback(ai, {
    contents: `Boss asked: "${params.userMessage}".
YouTube Channel Data:
${JSON.stringify(context, null, 2)}

As ULTRON (confident, smart, slightly dramatic, short spoken summary calling user "Boss", matching Hinglish if Boss used Hinglish):
1. Write a short spoken "reply" summarizing the key channel numbers and noting that video ideas and comment reply drafts are ready for Boss's approval.
2. Suggest 3 high-impact video ideas & clickable titles tailored to the channel's recent videos and Boss's goals.
3. Draft smart, authentic replies for up to 4 of the topComments (keep the exact commentId, videoTitle, author, originalComment). Never imply anything was posted yet — Boss approves first.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          ideas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                hook: { type: Type.STRING },
                whyItWorks: { type: Type.STRING },
              },
              required: ["title", "hook", "whyItWorks"],
            },
          },
          replyDrafts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                commentId: { type: Type.STRING },
                videoTitle: { type: Type.STRING },
                author: { type: Type.STRING },
                originalComment: { type: Type.STRING },
                draftReply: { type: Type.STRING },
              },
              required: [
                "commentId",
                "videoTitle",
                "author",
                "originalComment",
                "draftReply",
              ],
            },
          },
        },
        required: ["reply", "ideas", "replyDrafts"],
      },
    },
  });

  const parsed = safeParseJson<{
    reply: string;
    ideas: YouTubeIdeaSuggestion[];
    replyDrafts: Array<Omit<YouTubeReplyDraft, "status">>;
  }>(res.text, {
    reply: `Channel telemetry locked, Boss. ${params.channel.subscriberCount} subscribers and ${params.channel.viewCount} total views.`,
    ideas: [],
    replyDrafts: [],
  });

  return {
    reply: parsed.reply,
    ideas: parsed.ideas || [],
    replyDrafts: (parsed.replyDrafts || []).map((d) => ({
      ...d,
      status: "pending" as const,
    })),
  };
}

export async function summarizeMeetingWithUltron(params: {
  transcript: string;
  memories: MemoryItem[];
  durationSeconds?: number;
}): Promise<{
  title: string;
  summary: string;
  takeaways: string[];
  actionItems: string[];
  spokenConfirmation: string;
  memoriesToSave: Array<{ category: MemoryCategory; title: string; content: string }>;
}> {
  const ai = getClient();

  const res = await generateWithFallback(ai, {
    contents: `Analyze this meeting/call transcript captured on speaker for Boss.
Context memories:
${formatMemoriesContext(params.memories)}

Transcript:
"""
${params.transcript}
"""

Produce:
- A crisp meeting title
- A clean, structured executive summary
- Key takeaways (bullets)
- Concrete action items (include owner/timing if mentioned)
- spokenConfirmation: 1-2 short dramatic sentences as ULTRON telling Boss the meeting is distilled and saved to memory.
- memoriesToSave: 1 memory item (category "meeting") summarizing the meeting + action items, plus any key tasks (category "tasks") or people facts if clear.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          takeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
          actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
          spokenConfirmation: { type: Type.STRING },
          memoriesToSave: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  enum: ["meeting", "tasks", "people", "general"],
                },
                title: { type: Type.STRING },
                content: { type: Type.STRING },
              },
              required: ["category", "title", "content"],
            },
          },
        },
        required: [
          "title",
          "summary",
          "takeaways",
          "actionItems",
          "spokenConfirmation",
          "memoriesToSave",
        ],
      },
    },
  });

  return safeParseJson(res.text, {
    title: "Meeting Intelligence Summary",
    summary: params.transcript.slice(0, 400),
    takeaways: [],
    actionItems: [],
    spokenConfirmation: "Meeting captured and archived to memory, Boss.",
    memoriesToSave: [
      {
        category: "meeting",
        title: "Meeting Summary",
        content: params.transcript.slice(0, 500),
      },
    ],
  });
}

export async function generateMorningBriefWithUltron(params: {
  watchlist: string[];
  calendarEvents: CalendarEventItem[];
  youtubeChannel: YouTubeChannelStats | null;
  memories: MemoryItem[];
  timeZone: string;
}): Promise<{
  spokenBrief: string;
  marketBrief: string;
  sources: GroundingSource[];
}> {
  const ai = getClient();

  const todayHuman = new Date().toLocaleDateString("en-IN", {
    timeZone: params.timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const calendarSummary = params.calendarEvents.length
    ? params.calendarEvents
        .map((e) => {
          const t = e.start
            ? new Date(e.start).toLocaleTimeString("en-IN", {
                timeZone: params.timeZone,
                hour: "2-digit",
                minute: "2-digit",
              })
            : "All day";
          return `${t}: ${e.summary}`;
        })
        .join("; ")
    : "No calendar meetings today (or Google Calendar not connected).";

  const ytSummary = params.youtubeChannel
    ? `${params.youtubeChannel.title}: ${params.youtubeChannel.subscriberCount} subscribers, ${params.youtubeChannel.viewCount} views across ${params.youtubeChannel.videoCount} videos.`
    : "YouTube not connected yet.";

  const stocksText = params.watchlist.length
    ? params.watchlist.join(", ")
    : "NIFTY 50, AAPL, NVDA";

  const prompt = `Today is ${todayHuman}. Generate Boss's pre-market Morning Brief as ULTRON (confident, smart, slightly dramatic, calling user "Boss").

Data provided:
- Today's Calendar: ${calendarSummary}
- YouTube Channel: ${ytSummary}
- Boss Watchlist Stocks: ${stocksText}
- Relevant Memories: ${formatMemoriesContext(params.memories)}

Use Google Search grounding to check the latest market sentiment and recent news catalysts for these watchlist stocks (${stocksText}).

Format your response strictly as two clearly labeled sections:
SPOKEN_BRIEF:
(3 to 5 crisp, natural sentences for voice playback covering calendar, YouTube numbers if present, and top watchlist market pulse. End with: "General info, not investment advice.")

MARKET_BRIEF:
(Concise bullet points per watchlist stock with latest price/news context from search. Always include the exact line: "General info, not investment advice.")`;

  let response;
  try {
    response = await generateWithFallback(ai, {
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
  } catch (err) {
    const info = extractGeminiErrorDetails(err);
    if (info.status === 429 || info.status === 403 || info.status === 400) {
      response = await generateWithFallback(ai, {
        contents: `${prompt}\n\nNote: Live Google Search grounding quota was unavailable (${info.message}). Summarize Boss's calendar, YouTube stats, and watchlist status clearly without inventing live stock prices.`,
      });
    } else {
      throw err;
    }
  }

  const text = response.text?.trim() || "";
  let spokenBrief = "";
  let marketBrief = "";

  const spokenMatch = text.match(/SPOKEN_BRIEF:\s*([\s\S]*?)(?=MARKET_BRIEF:|$)/i);
  const marketMatch = text.match(/MARKET_BRIEF:\s*([\s\S]*)$/i);

  if (spokenMatch) spokenBrief = spokenMatch[1].trim();
  if (marketMatch) marketBrief = marketMatch[1].trim();

  if (!spokenBrief) {
    spokenBrief =
      "Morning telemetry is online, Boss. Your schedule and watchlist market brief are ready below. General info, not investment advice.";
  }
  if (!spokenBrief.toLowerCase().includes("not investment advice")) {
    spokenBrief += " General info, not investment advice.";
  }
  if (!marketBrief) {
    marketBrief = text || "Market scan complete. General info, not investment advice.";
  }
  if (!marketBrief.toLowerCase().includes("not investment advice")) {
    marketBrief += "\n\nGeneral info, not investment advice.";
  }

  const chunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seenUrls = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title || uri;
    if (uri && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      sources.push({ title: title || "Source", url: uri });
    }
  }

  return {
    spokenBrief,
    marketBrief,
    sources: sources.slice(0, 6),
  };
}

export async function createCalendarEventFromDraft(
  accessToken: string,
  draft: CalendarEventDraft,
  createFn: (token: string, d: CalendarEventDraft) => Promise<CalendarEventItem>
): Promise<CalendarEventItem> {
  return createFn(accessToken, draft);
}
