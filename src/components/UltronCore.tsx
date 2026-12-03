"use client";

export type CoreStatus =
  | "idle"
  | "wake_armed"
  | "listening"
  | "thinking"
  | "speaking"
  | "meeting";

interface UltronCoreProps {
  status: CoreStatus;
  audioLevel?: number; // 0..1 when speaking
  onClick?: () => void;
}

const STATUS_META: Record<
  CoreStatus,
  { label: string; sublabel: string; accent: string }
> = {
  idle: {
    label: "CORE STANDBY",
    sublabel: "Tap mic or enable Hey Ultron",
    accent: "text-slate-300",
  },
  wake_armed: {
    label: 'WAKE ARMED · "HEY ULTRON"',
    sublabel: "Listening silently for wake phrase",
    accent: "text-cyan-300",
  },
  listening: {
    label: "RECEIVING VOICE",
    sublabel: "Speak naturally — English or Hinglish",
    accent: "text-[#ff6b7b]",
  },
  thinking: {
    label: "PROCESSING NEURAL LINK",
    sublabel: "Consulting Gemini Neural Core...",
    accent: "text-cyan-300",
  },
  speaking: {
    label: "ULTRON TRANSMITTING",
    sublabel: "ElevenLabs voice stream active",
    accent: "text-[#ff6b7b]",
  },
  meeting: {
    label: "MEETING MODE ACTIVE",
    sublabel: "Capturing speaker audio continuously",
    accent: "text-amber-300",
  },
};

export function UltronCore({
  status,
  audioLevel = 0,
  onClick,
}: UltronCoreProps) {
  const meta = STATUS_META[status];
  const isListening = status === "listening" || status === "meeting";
  const isSpeaking = status === "speaking";
  const isThinking = status === "thinking";

  const dynamicScale = isSpeaking
    ? 1 + Math.min(0.24, audioLevel * 0.28)
    : isListening
    ? 1.07
    : 1;

  const glowSpread = isSpeaking
    ? Math.round(45 + audioLevel * 65)
    : isListening
    ? 60
    : 34;

  return (
    <div className="flex flex-col items-center select-none">
      <button
        type="button"
        onClick={onClick}
        aria-label={`ULTRON Core (${meta.label})`}
        className="group relative flex h-56 w-56 sm:h-64 sm:w-64 items-center justify-center rounded-full focus:outline-none"
      >
        {/* Outer ambient red + cyan nebula */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full transition-all duration-150"
          style={{
            background:
              "radial-gradient(circle, rgba(255,48,70,0.28) 0%, rgba(34,211,238,0.10) 48%, transparent 72%)",
            transform: `scale(${isSpeaking ? 1.05 + audioLevel * 0.25 : 1})`,
          }}
        />

        {/* Listening ripples */}
        {isListening && (
          <>
            <span className="pointer-events-none absolute inset-3 rounded-full border border-[#ff3046]/65 animate-listening-ripple" />
            <span
              className="pointer-events-none absolute inset-3 rounded-full border border-cyan-400/50 animate-listening-ripple"
              style={{ animationDelay: "0.75s" }}
            />
          </>
        )}

        {/* Outer rotating cyan HUD ring */}
        <svg
          viewBox="0 0 240 240"
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            isThinking ? "animate-spin" : "animate-spin-slow"
          }`}
        >
          <circle
            cx="120"
            cy="120"
            r="112"
            fill="none"
            stroke="rgba(34, 211, 238, 0.35)"
            strokeWidth="1.5"
            strokeDasharray="18 10 4 10"
          />
          <circle
            cx="120"
            cy="120"
            r="102"
            fill="none"
            stroke="rgba(255, 48, 70, 0.45)"
            strokeWidth="1"
            strokeDasharray="6 14"
          />
        </svg>

        {/* Inner counter-rotating red segmented ring */}
        <svg
          viewBox="0 0 240 240"
          className="pointer-events-none absolute inset-0 h-full w-full animate-spin-reverse"
        >
          <circle
            cx="120"
            cy="120"
            r="84"
            fill="none"
            stroke="rgba(255, 48, 70, 0.72)"
            strokeWidth="2.5"
            strokeDasharray="42 22 14 22"
          />
          <circle
            cx="120"
            cy="120"
            r="72"
            fill="none"
            stroke="rgba(34, 211, 238, 0.45)"
            strokeWidth="1.5"
            strokeDasharray="24 30"
          />
        </svg>

        {/* Central glowing red Ultron core */}
        <div
          className={`relative flex h-32 w-32 sm:h-36 sm:w-36 items-center justify-center rounded-full border border-[#ff3046]/80 transition-transform duration-75 ${
            !isSpeaking && !isListening ? "animate-core-breathe" : ""
          }`}
          style={{
            transform: `scale(${dynamicScale})`,
            background:
              "radial-gradient(circle at 42% 38%, #ff9aa5 0%, #ff3046 38%, #8f0d1f 74%, #180409 100%)",
            boxShadow: `0 0 ${glowSpread}px rgba(255, 48, 70, 0.78), 0 0 ${
              glowSpread + 26
            }px rgba(34, 211, 238, ${isSpeaking || isListening ? 0.35 : 0.16}), inset 0 0 24px rgba(255, 255, 255, 0.3)`,
          }}
        >
          {/* Neural geometric iris */}
          <svg viewBox="0 0 100 100" className="h-20 w-20 opacity-90">
            <polygon
              points="50,12 83,31 83,69 50,88 17,69 17,31"
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="1.4"
            />
            <polygon
              points="50,24 72,37 72,63 50,76 28,63 28,37"
              fill="none"
              stroke="rgba(34,211,238,0.75)"
              strokeWidth="1.4"
            />
            <circle
              cx="50"
              cy="50"
              r={isSpeaking ? 9 + audioLevel * 8 : isListening ? 12 : 8}
              fill="#ffffff"
              opacity="0.92"
            />
          </svg>
        </div>
      </button>

      {/* Core Telemetry Status Readout */}
      <div className="mt-2 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3.5 py-1 backdrop-blur-md">
          <span
            className={`h-2 w-2 rounded-full ${
              status === "listening" || status === "speaking"
                ? "bg-[#ff3046] animate-ping"
                : status === "wake_armed" || status === "thinking"
                ? "bg-cyan-400 animate-pulse"
                : status === "meeting"
                ? "bg-amber-400 animate-pulse"
                : "bg-[#ff3046]/70"
            }`}
          />
          <span
            className={`font-mono text-[11px] font-semibold tracking-[0.2em] ${meta.accent}`}
          >
            {meta.label}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">{meta.sublabel}</p>
      </div>
    </div>
  );
}
