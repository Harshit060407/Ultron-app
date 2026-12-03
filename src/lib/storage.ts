import type { ChatMessage, MemoryCategory, MemoryItem } from "@/types/ultron";

const MEMORIES_KEY = "ultron_memories_v1";
const WATCHLIST_KEY = "ultron_watchlist_v1";
const CHAT_KEY = "ultron_chat_v1";

const DEFAULT_WATCHLIST = ["RELIANCE.NS", "TCS.NS", "NVDA", "AAPL"];

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function loadMemories(): MemoryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMemories(memories: MemoryItem[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(MEMORIES_KEY, JSON.stringify(memories));
}

export function upsertExtractedMemories(
  existing: MemoryItem[],
  incoming: Array<{ category: MemoryCategory; title: string; content: string }>
): { next: MemoryItem[]; added: MemoryItem[] } {
  if (!incoming.length) return { next: existing, added: [] };
  const now = new Date().toISOString();
  const next = [...existing];
  const added: MemoryItem[] = [];

  for (const item of incoming) {
    const normTitle = item.title.trim().toLowerCase();
    const normContent = item.content.trim();
    if (!normTitle || !normContent) continue;

    const matchIndex = next.findIndex(
      (m) =>
        m.category === item.category &&
        m.title.trim().toLowerCase() === normTitle
    );

    if (matchIndex >= 0) {
      const updated: MemoryItem = {
        ...next[matchIndex],
        content: normContent,
        updatedAt: now,
      };
      next[matchIndex] = updated;
      added.push(updated);
    } else {
      const created: MemoryItem = {
        id: uid(),
        category: item.category,
        title: item.title.trim(),
        content: normContent,
        createdAt: now,
        updatedAt: now,
      };
      next.unshift(created);
      added.push(created);
    }
  }

  saveMemories(next);
  return { next, added };
}

export function loadWatchlist(): string[] {
  if (typeof window === "undefined") return DEFAULT_WATCHLIST;
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return DEFAULT_WATCHLIST;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_WATCHLIST;
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

export function saveWatchlist(symbols: string[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(symbols));
}

export function loadChatHistory(): ChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHAT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveChatHistory(messages: ChatMessage[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-60)));
}
