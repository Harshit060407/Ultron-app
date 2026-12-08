"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Brain,
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Sunrise,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ActionCardView } from "@/components/ActionCards";
import { CoreStatus, UltronCore } from "@/components/UltronCore";
import { playHudChime, UltronVoicePlayer } from "@/lib/audio";
import { selectRelevantMemories } from "@/lib/memory-relevance";
import {
  loadChatHistory,
  loadMemories,
  loadWatchlist,
  saveChatHistory,
  upsertExtractedMemories,
} from "@/lib/storage";
import type {
  ActionCard,
  CalendarEventDraft,
  ChatMessage,
  MemoryItem,
} from "@/types/ultron";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function extractAfterWakePhrase(text: string): { matched: boolean; command: string } {
  const lower = text.toLowerCase();
  const patterns = [
    /\bhey\s+ultron\b[,.:\s]*/i,
    /\bok\s+ultron\b[,.:\s]*/i,
    /\bhey\s+electron\b[,.:\s]*/i,
    /\ba\s+ultron\b[,.:\s]*/i,
    /\bultron\b[,.:\s]*/i,
  ];
  for (const pat of patterns) {
    const m = lower.match(pat);
    if (m && m.index !== undefined) {
      const remainder = text.slice(m.index + m[0].length).trim();
      return { matched: true, command: remainder };
    }
  }
  return { matched: false, command: "" };
}

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function UltronHomePage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [inputText, setInputText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [status, setStatus] = useState<CoreStatus>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [speechLang, setSpeechLang] = useState<"en-IN" | "en-US" | "hi-IN">("en-IN");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Meeting Mode state
  const [meetingActive, setMeetingActive] = useState(false);
  const [meetingTranscript, setMeetingTranscript] = useState("");
  const [meetingSeconds, setMeetingSeconds] = useState(0);
  const [summarizingMeeting, setSummarizingMeeting] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);

  const playerRef = useRef<UltronVoicePlayer | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const statusRef = useRef<CoreStatus>("idle");
  const wakeArmedRef = useRef(false);
  const wakeTriggeredAwaitingCmdRef = useRef(false);
  const meetingActiveRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    wakeArmedRef.current = wakeWordEnabled;
  }, [wakeWordEnabled]);

  useEffect(() => {
    meetingActiveRef.current = meetingActive;
  }, [meetingActive]);

  useEffect(() => {
    setMemories(loadMemories());
    setWatchlist(loadWatchlist());
    setMessages(loadChatHistory());
    setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
    playerRef.current = new UltronVoicePlayer();

    return () => {
      playerRef.current?.stop();
      recognitionRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    saveChatHistory(messages);
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!meetingActive) return;
    const timer = setInterval(() => {
      setMeetingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [meetingActive]);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const speakText = useCallback(
    async (text: string, resumeWakeAfter?: () => void) => {
      if (!voiceEnabled || !text.trim()) {
        resumeWakeAfter?.();
        return;
      }

      stopRecognition();
      setStatus("speaking");
      await playerRef.current?.speak(text, {
        onStart: () => setStatus("speaking"),
        onLevel: (lvl) => setAudioLevel(lvl),
        onEnd: () => {
          setAudioLevel(0);
          setStatus(wakeArmedRef.current ? "wake_armed" : "idle");
          resumeWakeAfter?.();
        },
        onError: (errMsg) => {
          setAudioLevel(0);
          setErrorBanner(errMsg);
          setStatus(wakeArmedRef.current ? "wake_armed" : "idle");
          resumeWakeAfter?.();
        },
      });
    },
    [voiceEnabled, stopRecognition]
  );

  const startWakeWordLoopRef = useRef<() => void>(() => undefined);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      setErrorBanner(null);
      setInterimText("");
      playerRef.current?.stop();
      stopRecognition();
      playHudChime("send");

      const userMsg: ChatMessage = {
        id: uid(),
        role: "user",
        text,
        createdAt: new Date().toISOString(),
      };

      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      setStatus("thinking");

      try {
        const relevant = selectRelevantMemories(memories, text, 20);
        const now = new Date();
        const timeZone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const localDate = new Intl.DateTimeFormat("en-CA", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(now);
        const localDay = new Intl.DateTimeFormat("en-US", {
          timeZone,
          weekday: "long",
        }).format(now);
        const localTime = new Intl.DateTimeFormat("en-IN", {
          timeZone,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        }).format(now);
        const localDateTime = `${localDay}, ${new Intl.DateTimeFormat("en-IN", {
          timeZone,
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(now)} at ${localTime}`;

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: nextMessages.slice(-10).map((m) => ({
              role: m.role,
              text: m.text,
            })),
            memories: relevant,
            timeZone,
            localDate,
            localDay,
            localTime,
            localDateTime,
            nowIso: now.toISOString(),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          memoriesToSave?: Array<{
            category: MemoryItem["category"];
            title: string;
            content: string;
          }>;
          actionCard?: ActionCard;
          error?: string;
          details?: string;
        };

        if (!res.ok) {
          throw new Error(
            data.details && data.details !== data.error
              ? `${data.error} (${data.details})`
              : data.error || "ULTRON neural link failed."
          );
        }

        const saved = upsertExtractedMemories(
          loadMemories(),
          data.memoriesToSave ?? []
        );
        setMemories(saved.next);

        const replyText = data.reply || "Ready, Boss.";
        const assistantMsg: ChatMessage = {
          id: uid(),
          role: "assistant",
          text: replyText,
          createdAt: new Date().toISOString(),
          memoriesAdded: data.memoriesToSave?.length
            ? data.memoriesToSave
            : undefined,
          actionCard: data.actionCard,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        await speakText(replyText, () => {
          if (wakeArmedRef.current && !meetingActiveRef.current) {
            startWakeWordLoopRef.current();
          }
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Request failed";
        setErrorBanner(msg);
        setStatus(wakeArmedRef.current ? "wake_armed" : "idle");
        if (wakeArmedRef.current && !meetingActiveRef.current) {
          startWakeWordLoopRef.current();
        }
      }
    },
    [messages, memories, speakText, stopRecognition]
  );

  const startWakeWordLoop = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !wakeArmedRef.current || meetingActiveRef.current) return;

    stopRecognition();
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang;
    wakeTriggeredAwaitingCmdRef.current = false;

    rec.onresult = (event) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalChunk += transcript + " ";
        } else {
          interim += transcript + " ";
        }
      }

      const combined = (finalChunk || interim).trim();
      if (!combined) return;

      if (!wakeTriggeredAwaitingCmdRef.current) {
        const wake = extractAfterWakePhrase(combined);
        if (wake.matched) {
          if (finalChunk && wake.command.length >= 2) {
            wakeTriggeredAwaitingCmdRef.current = false;
            sendMessage(wake.command);
            return;
          }
          if (finalChunk && wake.command.length < 2) {
            wakeTriggeredAwaitingCmdRef.current = true;
            playHudChime("wake");
            setStatus("listening");
            setInterimText("Listening for your command, Boss...");
            return;
          }
          setInterimText(combined);
          setStatus("listening");
        }
      } else {
        setInterimText(combined);
        if (finalChunk.trim()) {
          wakeTriggeredAwaitingCmdRef.current = false;
          sendMessage(finalChunk.trim());
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setWakeWordEnabled(false);
        setStatus("idle");
        setErrorBanner("Microphone permission denied. Allow mic access to use voice.");
      }
    };

    rec.onend = () => {
      if (
        wakeArmedRef.current &&
        !meetingActiveRef.current &&
        statusRef.current !== "speaking" &&
        statusRef.current !== "thinking"
      ) {
        setTimeout(() => {
          if (wakeArmedRef.current && !meetingActiveRef.current) {
            startWakeWordLoopRef.current();
          }
        }, 250);
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      setStatus("wake_armed");
    } catch {
      // Ignore start race
    }
  }, [speechLang, sendMessage, stopRecognition]);

  useEffect(() => {
    startWakeWordLoopRef.current = startWakeWordLoop;
  }, [startWakeWordLoop]);

  const startSingleUtteranceMic = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorBanner(
        "Web Speech API is not supported in this browser. Try Chrome or Edge, or type below."
      );
      return;
    }

    if (status === "speaking") {
      playerRef.current?.stop();
      setAudioLevel(0);
    }

    if (status === "listening") {
      stopRecognition();
      setInterimText("");
      setStatus(wakeWordEnabled ? "wake_armed" : "idle");
      if (wakeWordEnabled) startWakeWordLoop();
      return;
    }

    stopRecognition();
    playHudChime("wake");
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = speechLang;

    let capturedFinal = "";

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          capturedFinal += text + " ";
        } else {
          interim += text + " ";
        }
      }
      setInterimText((capturedFinal + interim).trim());
    };

    rec.onerror = (ev) => {
      setInterimText("");
      setStatus(wakeWordEnabled ? "wake_armed" : "idle");
      if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setErrorBanner(`Voice recognition error: ${ev.error || "unknown"}`);
      }
    };

    rec.onend = () => {
      const finalText = capturedFinal.trim();
      setInterimText("");
      if (finalText) {
        sendMessage(finalText);
      } else {
        setStatus(wakeWordEnabled ? "wake_armed" : "idle");
        if (wakeWordEnabled) startWakeWordLoop();
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      setStatus("listening");
      setErrorBanner(null);
    } catch {
      setErrorBanner("Could not activate microphone.");
    }
  }, [
    status,
    speechLang,
    wakeWordEnabled,
    stopRecognition,
    sendMessage,
    startWakeWordLoop,
  ]);

  function toggleWakeWord() {
    if (!speechSupported) {
      setErrorBanner("Wake word requires Web Speech API (Chrome / Edge / Android).");
      return;
    }
    if (wakeWordEnabled) {
      setWakeWordEnabled(false);
      wakeArmedRef.current = false;
      stopRecognition();
      setInterimText("");
      setStatus("idle");
    } else {
      setWakeWordEnabled(true);
      wakeArmedRef.current = true;
      playHudChime("ready");
      startWakeWordLoop();
    }
  }

  function startMeetingMode() {
    const Ctor = getSpeechRecognitionCtor();
    playerRef.current?.stop();
    stopRecognition();
    setWakeWordEnabled(false);
    wakeArmedRef.current = false;
    setMeetingTranscript("");
    setMeetingSeconds(0);
    setMeetingActive(true);
    meetingActiveRef.current = true;
    setStatus("meeting");
    playHudChime("ready");

    if (!Ctor) {
      setErrorBanner(
        "Live speech capture unavailable in this browser — paste or type meeting notes below to summarize."
      );
      return;
    }

    const startMeetingRec = () => {
      if (!meetingActiveRef.current) return;
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = speechLang;

      rec.onresult = (event) => {
        let interim = "";
        let finalized = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalized += text.trim() + " ";
          } else {
            interim += text;
          }
        }
        if (finalized) {
          setMeetingTranscript((prev) => `${prev}${prev ? " " : ""}${finalized.trim()}`);
        }
        setInterimText(interim.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed") {
          setErrorBanner("Microphone permission required for Meeting Mode.");
        }
      };

      rec.onend = () => {
        if (meetingActiveRef.current) {
          setTimeout(startMeetingRec, 250);
        }
      };

      try {
        rec.start();
        recognitionRef.current = rec;
      } catch {
        // Ignore
      }
    };

    startMeetingRec();
  }

  async function stopAndSummarizeMeeting() {
    meetingActiveRef.current = false;
    setMeetingActive(false);
    stopRecognition();
    setInterimText("");

    const transcript = meetingTranscript.trim();
    if (transcript.length < 10) {
      setStatus("idle");
      setErrorBanner("Meeting ended — not enough transcript captured to summarize.");
      return;
    }

    setSummarizingMeeting(true);
    setStatus("thinking");

    try {
      const res = await fetch("/api/meeting/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript,
          memories,
          durationSeconds: meetingSeconds,
        }),
      });

      const data = (await res.json()) as {
        title: string;
        summary: string;
        takeaways: string[];
        actionItems: string[];
        spokenConfirmation: string;
        memoriesToSave: Array<{
          category: MemoryItem["category"];
          title: string;
          content: string;
        }>;
        error?: string;
      };

      if (!res.ok) throw new Error(data.error || "Meeting summary failed");

      const saved = upsertExtractedMemories(loadMemories(), data.memoriesToSave ?? []);
      setMemories(saved.next);

      const msg: ChatMessage = {
        id: uid(),
        role: "assistant",
        text: data.spokenConfirmation,
        createdAt: new Date().toISOString(),
        memoriesAdded: data.memoriesToSave,
        actionCard: {
          type: "meeting_summary",
          title: data.title,
          summary: data.summary,
          takeaways: data.takeaways,
          actionItems: data.actionItems,
          durationSeconds: meetingSeconds,
        },
      };

      setMessages((prev) => [...prev, msg]);
      await speakText(data.spokenConfirmation);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Meeting summary error");
      setStatus("idle");
    } finally {
      setSummarizingMeeting(false);
    }
  }

  async function triggerMorningBrief() {
    if (briefLoading) return;
    setBriefLoading(true);
    setErrorBanner(null);
    playerRef.current?.stop();
    stopRecognition();
    setStatus("thinking");

    try {
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/morning-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchlist,
          memories,
          timeZone,
        }),
      });

      const data = (await res.json()) as {
        generatedAt: string;
        disclaimer: "General info, not investment advice";
        spokenBrief: string;
        marketBrief: string;
        watchlist: string[];
        calendarEvents: Extract<ActionCard, { type: "morning_brief" }>["calendarEvents"];
        youtubeChannel: Extract<ActionCard, { type: "morning_brief" }>["youtubeChannel"];
        sources: Extract<ActionCard, { type: "morning_brief" }>["sources"];
        error?: string;
      };

      if (!res.ok) throw new Error(data.error || "Morning brief failed");

      const msg: ChatMessage = {
        id: uid(),
        role: "assistant",
        text: data.spokenBrief,
        createdAt: new Date().toISOString(),
        actionCard: {
          type: "morning_brief",
          generatedAt: data.generatedAt,
          disclaimer: data.disclaimer,
          spokenBrief: data.spokenBrief,
          marketBrief: data.marketBrief,
          watchlist: data.watchlist,
          calendarEvents: data.calendarEvents,
          youtubeChannel: data.youtubeChannel,
          sources: data.sources,
        },
      };

      setMessages((prev) => [...prev, msg]);
      await speakText(data.spokenBrief);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Morning Brief error");
      setStatus("idle");
    } finally {
      setBriefLoading(false);
    }
  }

  async function handleCreateCalendarDraft(draft: CalendarEventDraft) {
    const res = await fetch("/api/google/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    const data = (await res.json()) as { event?: unknown; error?: string };
    if (!res.ok) {
      setErrorBanner(data.error || "Please authorize Calendar Write access first.");
      throw new Error(data.error);
    }
  }

  async function handlePostYouTubeReply(
    commentId: string,
    replyText: string
  ): Promise<boolean> {
    const res = await fetch("/api/google/youtube", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post_reply",
        commentId,
        replyText,
      }),
    });
    if (res.status === 403 || res.status === 401) {
      return false;
    }
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorBanner(data.error || "Could not post YouTube reply.");
      return false;
    }
    return true;
  }

  const mm = String(Math.floor(meetingSeconds / 60)).padStart(2, "0");
  const ss = String(meetingSeconds % 60).padStart(2, "0");

  return (
    <div className="flex flex-col gap-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#080b12]/80 px-3.5 py-2.5 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={briefLoading}
            onClick={triggerMorningBrief}
            className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/45 bg-cyan-400/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.18)] hover:bg-cyan-400/20 transition disabled:opacity-50"
          >
            <Sunrise className="h-3.5 w-3.5" />
            {briefLoading ? "Compiling Brief..." : "Morning Brief"}
          </button>

          {!meetingActive ? (
            <button
              type="button"
              onClick={startMeetingMode}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-400/10 px-3.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 transition"
            >
              <Users className="h-3.5 w-3.5" />
              Meeting Mode
            </button>
          ) : (
            <button
              type="button"
              disabled={summarizingMeeting}
              onClick={stopAndSummarizeMeeting}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046] bg-[#ff3046]/25 px-3.5 py-1.5 text-xs font-semibold text-white animate-pulse"
            >
              <Square className="h-3 w-3 fill-current" />
              {summarizingMeeting ? "Summarizing..." : `End & Summarize (${mm}:${ss})`}
            </button>
          )}

          <button
            type="button"
            onClick={toggleWakeWord}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              wakeWordEnabled
                ? "border-[#ff3046]/70 bg-[#ff3046]/20 text-white shadow-[0_0_15px_rgba(255,48,70,0.3)]"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            Hey Ultron: {wakeWordEnabled ? "ON" : "OFF"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Speech language"
            value={speechLang}
            onChange={(e) =>
              setSpeechLang(e.target.value as "en-IN" | "en-US" | "hi-IN")
            }
            className="rounded-full border border-white/10 bg-black/60 px-2.5 py-1 text-xs text-slate-300 focus:border-cyan-400/50 focus:outline-none"
          >
            <option value="en-IN">English + Hinglish</option>
            <option value="en-US">English (US)</option>
            <option value="hi-IN">Hindi / Hinglish</option>
          </select>

          <button
            type="button"
            onClick={() => {
              if (voiceEnabled) playerRef.current?.stop();
              setVoiceEnabled((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-slate-300 hover:text-white"
            title={voiceEnabled ? "Mute Ultron voice" : "Unmute Ultron voice"}
          >
            {voiceEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-slate-500" />
            )}
          </button>

          <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-slate-400">
            <Brain className="h-3 w-3 text-[#ff3046]" />
            {memories.length} memories
          </span>
        </div>
      </div>

      {errorBanner && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/15 px-4 py-2.5 text-xs text-red-100">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-red-200 hover:text-white font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Centrepiece ULTRON Core + Big Mic Button */}
      <section className="flex flex-col items-center justify-center py-2">
        <UltronCore
          status={status}
          audioLevel={audioLevel}
          onClick={startSingleUtteranceMic}
        />

        {interimText && (
          <div className="mt-3 max-w-lg rounded-full border border-cyan-400/30 bg-cyan-950/25 px-4 py-1.5 text-center text-xs text-cyan-100">
            &ldquo;{interimText}&rdquo;
          </div>
        )}

        {/* Big Mic Button */}
        <div className="mt-5 flex items-center gap-4">
          <button
            type="button"
            onClick={startSingleUtteranceMic}
            aria-label={status === "listening" ? "Stop listening" : "Talk to Ultron"}
            className={`group relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-all active:scale-95 ${
              status === "listening"
                ? "border-[#ff3046] bg-[#ff3046] text-white shadow-[0_0_40px_rgba(255,48,70,0.85)]"
                : status === "speaking"
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-[0_0_28px_rgba(34,211,238,0.45)]"
                : "border-[#ff3046]/80 bg-[#ff3046]/15 text-white shadow-[0_0_30px_rgba(255,48,70,0.4)] hover:bg-[#ff3046]/30 hover:shadow-[0_0_42px_rgba(255,48,70,0.65)]"
            }`}
          >
            {status === "listening" ? (
              <MicOff className="h-8 w-8" />
            ) : (
              <Mic className="h-8 w-8 transition-transform group-hover:scale-110" />
            )}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {status === "listening"
            ? "Listening... tap to stop"
            : status === "speaking"
            ? "Tap mic to interrupt & speak"
            : "Tap to speak with Ultron"}
        </p>
      </section>

      {/* Live Meeting Mode Capture Panel */}
      {meetingActive && (
        <section className="rounded-2xl border border-amber-400/40 bg-[#0d0a04]/90 p-4 space-y-3 shadow-[0_0_30px_rgba(251,191,36,0.12)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
              <span className="font-mono text-xs font-semibold tracking-wider text-amber-300 uppercase">
                Meeting Mode · Speaker Listener ({mm}:{ss})
              </span>
            </div>
            <button
              type="button"
              disabled={summarizingMeeting}
              onClick={stopAndSummarizeMeeting}
              className="rounded-full border border-[#ff3046] bg-[#ff3046]/25 px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#ff3046]/45"
            >
              {summarizingMeeting ? "Summarizing..." : "Stop & Summarize"}
            </button>
          </div>
          <textarea
            value={meetingTranscript}
            onChange={(e) => setMeetingTranscript(e.target.value)}
            rows={4}
            placeholder="Listening to speaker audio... (you can also paste or edit meeting notes here)"
            className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-slate-200 focus:border-amber-400/60 focus:outline-none"
          />
        </section>
      )}

      {/* Chat History Below */}
      <section className="rounded-2xl border border-white/10 bg-[#070a11]/85 p-4 backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
            Transmission Log
          </h2>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-[#ff6b7b] transition"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear Log
            </button>
          )}
        </div>

        {/* Quick prompts */}
        {messages.length === 0 && (
          <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-center space-y-3">
            <p className="text-sm text-slate-300">
              &ldquo;All systems online, Boss. Speak, tap Morning Brief, or say{" "}
              <span className="text-cyan-300 font-medium">Hey Ultron</span>.&rdquo;
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {[
                "Aaj meri kaunsi meetings hain?",
                "Meeting kal 4 baje set karo with Design Team",
                "Show my YouTube stats and suggest video ideas",
                "Remember my goal is to hit 100k YouTube subscribers",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 hover:border-[#ff3046]/50 hover:text-white transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm ${
                  msg.role === "user"
                    ? "border border-cyan-400/35 bg-cyan-950/25 text-cyan-50"
                    : "border border-[#ff3046]/35 bg-[#12060b]/80 text-slate-100"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-4">
                  <span
                    className={`font-mono text-[10px] font-bold tracking-widest uppercase ${
                      msg.role === "user" ? "text-cyan-300" : "text-[#ff6b7b]"
                    }`}
                  >
                    {msg.role === "user" ? "BOSS" : "ULTRON"}
                  </span>
                  {msg.role === "assistant" && (
                    <button
                      type="button"
                      onClick={() => speakText(msg.text)}
                      className="text-slate-400 hover:text-cyan-300 transition"
                      title="Replay voice"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>

                {msg.memoriesAdded && msg.memoriesAdded.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.memoriesAdded.map((m, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] text-cyan-200"
                      >
                        <Brain className="h-2.5 w-2.5" />
                        Saved: {m.title}
                      </span>
                    ))}
                  </div>
                )}

                {msg.actionCard && (
                  <ActionCardView
                    card={msg.actionCard}
                    onSpeak={(t) => speakText(t)}
                    onCreateCalendarDraft={handleCreateCalendarDraft}
                    onPostYouTubeReply={handlePostYouTubeReply}
                  />
                )}
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {/* Text Input Fallback */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!inputText.trim()) return;
            const t = inputText;
            setInputText("");
            sendMessage(t);
          }}
          className="mt-4 flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Command Ultron (English or Hinglish)..."
            className="flex-1 rounded-full border border-white/15 bg-black/60 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#ff3046]/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || status === "thinking"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#ff3046]/70 bg-[#ff3046]/20 text-white hover:bg-[#ff3046]/40 transition disabled:opacity-40"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
