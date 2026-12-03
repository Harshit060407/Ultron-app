export function playHudChime(type: "wake" | "send" | "ready"): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (type === "wake") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (type === "send") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.1);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 300);
  } catch {
    // Ignore audio context errors before user interaction
  }
}

export class UltronVoicePlayer {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private rafId: number | null = null;
  private objectUrl: string | null = null;
  private abortController: AbortController | null = null;

  stop(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = "";
      this.audioEl = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
  }

  async speak(
    text: string,
    callbacks: {
      onStart?: () => void;
      onLevel?: (level: number) => void;
      onEnd?: () => void;
      onError?: (err: string) => void;
    }
  ): Promise<void> {
    this.stop();
    const controller = new AbortController();
    this.abortController = controller;

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Voice error (${res.status})`);
      }

      const canStreamMpeg =
        typeof MediaSource !== "undefined" &&
        MediaSource.isTypeSupported("audio/mpeg") &&
        Boolean(res.body);

      if (canStreamMpeg && res.body) {
        await this.playViaMediaSource(res.body, callbacks, controller.signal);
      } else {
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        this.objectUrl = url;
        await this.playAudioUrl(url, callbacks);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : "Voice playback failed";
      callbacks.onError?.(message);
      callbacks.onEnd?.();
    }
  }

  private async playViaMediaSource(
    body: ReadableStream<Uint8Array>,
    callbacks: {
      onStart?: () => void;
      onLevel?: (level: number) => void;
      onEnd?: () => void;
    },
    signal: AbortSignal
  ): Promise<void> {
    const mediaSource = new MediaSource();
    const url = URL.createObjectURL(mediaSource);
    this.objectUrl = url;

    const audio = new Audio();
    audio.src = url;
    this.audioEl = audio;

    this.attachAnalyser(audio, callbacks.onLevel);

    await new Promise<void>((resolve, reject) => {
      let started = false;
      audio.onended = () => {
        this.stop();
        callbacks.onEnd?.();
        resolve();
      };
      audio.onerror = () => {
        this.stop();
        reject(new Error("Audio stream playback error"));
      };

      mediaSource.addEventListener(
        "sourceopen",
        async () => {
          try {
            const sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
            const reader = body.getReader();
            const queue: Uint8Array[] = [];
            let streamDone = false;

            const appendNext = () => {
              if (signal.aborted) return;
              if (sourceBuffer.updating) return;
              if (queue.length > 0) {
                const chunk = queue.shift()!;
                const copy = new Uint8Array(chunk.byteLength);
                copy.set(chunk);
                sourceBuffer.appendBuffer(copy.buffer);
              } else if (streamDone && mediaSource.readyState === "open") {
                try {
                  mediaSource.endOfStream();
                } catch {
                  // Ignore if already ended
                }
              }
            };

            sourceBuffer.addEventListener("updateend", appendNext);

            while (true) {
              const { done, value } = await reader.read();
              if (signal.aborted) {
                reader.cancel().catch(() => undefined);
                break;
              }
              if (done) {
                streamDone = true;
                appendNext();
                break;
              }
              if (value && value.byteLength > 0) {
                queue.push(value);
                appendNext();
                if (!started) {
                  started = true;
                  callbacks.onStart?.();
                  audio.play().catch(() => undefined);
                }
              }
            }
          } catch (err) {
            reject(err);
          }
        },
        { once: true }
      );
    });
  }

  private async playAudioUrl(
    url: string,
    callbacks: {
      onStart?: () => void;
      onLevel?: (level: number) => void;
      onEnd?: () => void;
    }
  ): Promise<void> {
    const audio = new Audio(url);
    this.audioEl = audio;
    this.attachAnalyser(audio, callbacks.onLevel);

    await new Promise<void>((resolve, reject) => {
      audio.onplay = () => callbacks.onStart?.();
      audio.onended = () => {
        this.stop();
        callbacks.onEnd?.();
        resolve();
      };
      audio.onerror = () => {
        this.stop();
        reject(new Error("Audio playback failed"));
      };
      audio.play().catch(reject);
    });
  }

  private attachAnalyser(
    audio: HTMLAudioElement,
    onLevel?: (level: number) => void
  ): void {
    if (!onLevel || typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      analyser.connect(ctx.destination);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!this.audioEl) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / (data.length * 255);
        onLevel(Math.min(1, avg * 2.2));
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch {
      // Fallback: pulse level gently if WebAudio blocked
    }
  }
}
