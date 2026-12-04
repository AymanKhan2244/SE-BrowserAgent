"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Download, ExternalLink, Bell, Sparkles } from "lucide-react";

interface HeaderProps {
  status?: string;
  tokenCount?: string | number;
  onSave?: () => void;
  onNewProject?: () => void;
}

export default function Header({
  status = "ONLINE",
  tokenCount = "12.4K",
  onSave,
  onNewProject,
}: HeaderProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  const handleSaveClick = () => {
    if (onSave) {
      onSave();
      return;
    }
    const sid = typeof window !== "undefined" ? localStorage.getItem("forgeai_session_id") : null;
    if (sid) {
      window.location.href = `/api/forge/${sid}/download`;
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleNewProjectClick = () => {
    if (onNewProject) {
      onNewProject();
    } else {
      router.push("/new-task");
    }
  };

  return (
    <header className="fixed top-3 md:top-5 left-3 md:left-20 right-3 md:right-8 z-30 pointer-events-none flex items-center justify-between gap-2">
      {/* Left: Minimal subtle status dot */}
      <div className="pointer-events-auto flex items-center gap-2 px-3 md:px-3.5 py-1.5 rounded-full glass-pill text-[11px] text-zinc-300 shrink-0">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
        <span className="font-medium text-zinc-200 truncate max-w-[120px] sm:max-w-none">SE Browser Agent</span>
        <span className="hidden sm:inline text-zinc-500 font-mono text-[10px]">v3.0</span>
      </div>

      {/* Center/Right: Target Reference Top Actions (+ New Project, Save, Expand) */}
      <div className="pointer-events-auto flex items-center gap-2 md:gap-3 shrink-0">
        {/* + New Project Pill Button */}
        <button
          onClick={handleNewProjectClick}
          className="h-8 md:h-9 px-3 md:px-4 rounded-full glass-pill text-zinc-200 hover:text-white hover:border-white/30 transition-all text-xs font-normal flex items-center gap-1.5 active:scale-95"
        >
          <span className="text-zinc-400 text-sm font-light">+</span>
          <span className="hidden sm:inline">New Project</span>
          <span className="sm:hidden">New</span>
        </button>

        {/* Save White Pill Button with Download Icon */}
        <button
          onClick={handleSaveClick}
          className="h-8 md:h-9 px-3.5 md:px-5 rounded-full bg-white/95 hover:bg-white text-[#090C12] font-semibold text-xs flex items-center gap-1.5 shadow-[0_4px_25px_rgba(255,255,255,0.35),inset_0_1px_1px_rgba(255,255,255,0.8)] transition-all active:scale-95"
          title="Save Project Snapshot"
        >
          <Download className="w-3.5 h-3.5 text-[#090C12] stroke-[2.5]" />
          <span>{copied ? "Saved!" : "Save"}</span>
        </button>

        {/* Expand / Fullscreen Button (desktop/tablet) */}
        <button
          onClick={() => {
            if (document.fullscreenElement) {
              document.exitFullscreen?.();
            } else {
              document.documentElement.requestFullscreen?.();
            }
          }}
          className="hidden sm:flex w-9 h-9 rounded-2xl glass-pill text-zinc-400 hover:text-white items-center justify-center transition-all active:scale-95"
          title="Toggle Fullscreen"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
