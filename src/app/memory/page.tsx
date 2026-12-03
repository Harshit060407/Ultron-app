"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Brain,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  loadMemories,
  loadWatchlist,
  saveMemories,
  saveWatchlist,
} from "@/lib/storage";
import type { MemoryCategory, MemoryItem } from "@/types/ultron";

const CATEGORIES: Array<{ value: MemoryCategory; label: string }> = [
  { value: "identity", label: "Identity" },
  { value: "goals", label: "Goals" },
  { value: "preferences", label: "Preferences" },
  { value: "people", label: "People" },
  { value: "tasks", label: "Tasks" },
  { value: "meeting", label: "Meetings" },
  { value: "watchlist", label: "Watchlist Notes" },
  { value: "general", label: "General" },
];

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function MemoryPage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [newTicker, setNewTicker] = useState("");

  const [filterCategory, setFilterCategory] = useState<MemoryCategory | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // New memory form
  const [newCat, setNewCat] = useState<MemoryCategory>("identity");
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");

  // Edit memory state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editCat, setEditCat] = useState<MemoryCategory>("general");

  useEffect(() => {
    setMemories(loadMemories());
    setWatchlist(loadWatchlist());
  }, []);

  const filtered = useMemo(() => {
    return memories.filter((m) => {
      if (filterCategory !== "all" && m.category !== filterCategory) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [memories, filterCategory, searchQuery]);

  function handleAddMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    const now = new Date().toISOString();
    const item: MemoryItem = {
      id: uid(),
      category: newCat,
      title: newTitle.trim(),
      content: newContent.trim(),
      createdAt: now,
      updatedAt: now,
    };
    const next = [item, ...memories];
    setMemories(next);
    saveMemories(next);
    setNewTitle("");
    setNewContent("");
  }

  function startEdit(m: MemoryItem) {
    setEditingId(m.id);
    setEditTitle(m.title);
    setEditContent(m.content);
    setEditCat(m.category);
  }

  function saveEdit(id: string) {
    const next = memories.map((m) =>
      m.id === id
        ? {
            ...m,
            category: editCat,
            title: editTitle.trim() || m.title,
            content: editContent.trim() || m.content,
            updatedAt: new Date().toISOString(),
          }
        : m
    );
    setMemories(next);
    saveMemories(next);
    setEditingId(null);
  }

  function deleteMemory(id: string) {
    const next = memories.filter((m) => m.id !== id);
    setMemories(next);
    saveMemories(next);
  }

  function addTicker(e: React.FormEvent) {
    e.preventDefault();
    const symbol = newTicker.trim().toUpperCase();
    if (!symbol || watchlist.includes(symbol)) return;
    const next = [...watchlist, symbol];
    setWatchlist(next);
    saveWatchlist(next);
    setNewTicker("");
  }

  function removeTicker(symbol: string) {
    const next = watchlist.filter((s) => s !== symbol);
    setWatchlist(next);
    saveWatchlist(next);
  }

  function exportMemories() {
    const blob = new Blob([JSON.stringify({ memories, watchlist }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ultron-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-wide text-white">
            <Brain className="h-5 w-5 text-[#ff3046]" />
            ULTRON Neural Memory
          </h1>
          <p className="text-xs text-slate-400">
            Facts automatically extracted from chats and meetings. Relevant memories are
            dispatched with every request.
          </p>
        </div>

        <button
          type="button"
          onClick={exportMemories}
          className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-400/20"
        >
          <Download className="h-3.5 w-3.5" /> Export Backup
        </button>
      </div>

      {/* Watchlist Manager for Morning Brief */}
      <section className="rounded-2xl border border-cyan-400/25 bg-[#070b12]/90 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
            <TrendingUp className="h-4 w-4" />
            Morning Brief Stock Watchlist
          </h2>
          <span className="text-[11px] text-slate-400">
            Used with Gemini Google Search grounding
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {watchlist.map((sym) => (
            <span
              key={sym}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-950/30 px-3 py-1 font-mono text-xs text-cyan-100"
            >
              {sym}
              <button
                type="button"
                onClick={() => removeTicker(sym)}
                className="text-slate-400 hover:text-[#ff6b7b]"
                aria-label={`Remove ${sym}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <form onSubmit={addTicker} className="flex gap-2">
          <input
            type="text"
            value={newTicker}
            onChange={(e) => setNewTicker(e.target.value)}
            placeholder="Add ticker (e.g. TATAMOTORS.NS, NVDA, BTC)"
            className="flex-1 rounded-full border border-white/15 bg-black/60 px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-full border border-cyan-400/50 bg-cyan-400/15 px-4 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-400/25"
          >
            <Plus className="h-3.5 w-3.5" /> Add Ticker
          </button>
        </form>
      </section>

      {/* Add New Memory */}
      <form
        onSubmit={handleAddMemory}
        className="rounded-2xl border border-[#ff3046]/30 bg-[#0d060a]/85 p-4 space-y-3"
      >
        <h2 className="text-xs font-semibold tracking-wider text-[#ff6b7b] uppercase">
          Add Memory Manually
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={newCat}
            onChange={(e) => setNewCat(e.target.value as MemoryCategory)}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white focus:border-[#ff3046]/60 focus:outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Short title (e.g. Name, Morning routine)"
            className="sm:col-span-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#ff3046]/60 focus:outline-none"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Memory detail..."
            className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#ff3046]/60 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#ff3046]/70 bg-[#ff3046]/20 px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3046]/35"
          >
            <Plus className="h-3.5 w-3.5" /> Save Memory
          </button>
        </div>
      </form>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilterCategory("all")}
            className={`rounded-full px-3 py-1 text-xs transition ${
              filterCategory === "all"
                ? "border border-[#ff3046]/60 bg-[#ff3046]/20 text-white"
                : "border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
            }`}
          >
            All ({memories.length})
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setFilterCategory(c.value)}
              className={`rounded-full px-3 py-1 text-xs transition ${
                filterCategory === c.value
                  ? "border border-cyan-400/60 bg-cyan-400/15 text-cyan-100"
                  : "border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search memory..."
            className="w-full sm:w-56 rounded-full border border-white/15 bg-black/60 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
          />
        </div>
      </div>

      {/* Memory Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-400">
          No memories match yet. Talk to Ultron or run Meeting Mode to build your neural
          memory.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-white/10 bg-[#080b12]/85 p-4 flex flex-col justify-between gap-3"
            >
              {editingId === m.id ? (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <select
                      value={editCat}
                      onChange={(e) => setEditCat(e.target.value as MemoryCategory)}
                      className="rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-xs text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 text-xs text-white"
                    />
                  </div>
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    rows={3}
                    className="w-full rounded-lg border border-white/15 bg-black/70 p-2 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => saveEdit(m.id)}
                      className="rounded-full bg-cyan-500/20 border border-cyan-400/50 px-3 py-1 text-xs text-cyan-100"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[#ff3046]/40 bg-[#ff3046]/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#ff8593]">
                        {m.category}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(m.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-white">{m.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                      {m.content}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
                    >
                      <Edit3 className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMemory(m.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-slate-400 hover:border-[#ff3046]/60 hover:text-[#ff6b7b]"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
