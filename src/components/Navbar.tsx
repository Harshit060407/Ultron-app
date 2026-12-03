"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Brain, Cpu, Download, Globe, ShieldCheck } from "lucide-react";
import type { GoogleConnectionStatus } from "@/types/ultron";

export function Navbar() {
  const pathname = usePathname();
  const [googleStatus, setGoogleStatus] = useState<GoogleConnectionStatus | null>(
    null
  );
  const [canInstall, setCanInstall] = useState(false);

  useEffect(() => {
    fetch("/api/google/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setGoogleStatus(d);
      })
      .catch(() => undefined);

    const checkPrompt = () => {
      setCanInstall(Boolean(window.__ultronInstallPrompt));
    };
    checkPrompt();
    window.addEventListener("ultron-install-ready", checkPrompt);
    return () => window.removeEventListener("ultron-install-ready", checkPrompt);
  }, [pathname]);

  async function handleInstall() {
    const promptEvent = window.__ultronInstallPrompt;
    if (!promptEvent) return;
    await promptEvent.prompt();
    await promptEvent.userChoice;
    window.__ultronInstallPrompt = null;
    setCanInstall(false);
  }

  const navItems = [
    { href: "/", label: "Core", icon: Cpu },
    { href: "/memory", label: "Memory", icon: Brain },
    { href: "/google", label: "Google", icon: Globe },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#030407]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[#ff3046]/60 bg-[#ff3046]/15 shadow-[0_0_18px_rgba(255,48,70,0.45)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff3046] shadow-[0_0_10px_#ff3046]" />
          </span>
          <div>
            <span className="block text-sm font-bold tracking-[0.28em] text-white">
              ULTRON
            </span>
            <span className="block text-[10px] tracking-[0.18em] text-cyan-400/80">
              NEURAL CORE v2.5
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "border border-[#ff3046]/60 bg-[#ff3046]/15 text-white shadow-[0_0_16px_rgba(255,48,70,0.28)]"
                    : "border border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.href === "/google" && (
                  <span
                    className={`ml-0.5 h-2 w-2 rounded-full ${
                      googleStatus?.connected
                        ? "bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
                        : "bg-[#ff3046]/70"
                    }`}
                    title={
                      googleStatus?.connected
                        ? `Connected: ${googleStatus.email || "Google"}`
                        : "Google not connected"
                    }
                  />
                )}
              </Link>
            );
          })}

          {canInstall && (
            <button
              type="button"
              onClick={handleInstall}
              className="hidden sm:flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-400/20 transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          )}

          <span
            className="hidden md:flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.02] px-2.5 py-1 text-[10px] tracking-wider text-slate-400"
            title="All API keys stay server-side"
          >
            <ShieldCheck className="h-3 w-3 text-cyan-400" />
            SERVER KEY GUARD
          </span>
        </nav>
      </div>
    </header>
  );
}
