import type { MemoryCategory, MemoryItem } from "@/types/ultron";

const CORE_CATEGORIES = new Set<MemoryCategory>(["identity", "goals", "preferences"]);

/**
 * Selects the most relevant memories for a given query while always preserving
 * core profile facts (identity, goals, preferences) and watchlist items.
 */
export function selectRelevantMemories(
  memories: MemoryItem[],
  query: string,
  limit = 20
): MemoryItem[] {
  if (memories.length <= limit) return memories;

  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const scored = memories.map((m) => {
    let score = 0;
    if (CORE_CATEGORIES.has(m.category)) score += 6;
    if (m.category === "tasks") score += 3;
    if (m.category === "watchlist") score += 2;

    const haystack = `${m.title} ${m.content} ${m.category}`.toLowerCase();
    for (const token of tokens) {
      if (haystack.includes(token)) score += 4;
    }

    // Slight recency boost
    const ageHours = Math.max(
      0,
      (Date.now() - new Date(m.updatedAt || m.createdAt).getTime()) / 3_600_000
    );
    score += Math.max(0, 3 - ageHours / 48);

    return { item: m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}
