"use client";

import React from "react";
import {
  Sparkles,
  Layers,
  FileCode,
  ShieldCheck,
  Terminal,
  Globe,
  CheckCircle2,
  AlertCircle,
  PauseCircle,
  Loader2,
  ArrowRightLeft,
  Clock,
  ChevronRight,
} from "lucide-react";
import {
  AgentId,
  AgentMetadata,
  AgentState,
  AgentStatus,
  formatDuration,
} from "./types";

interface AgentNodeCardProps {
  meta: AgentMetadata;
  state: AgentState;
  isSelected: boolean;
  onSelect: (id: AgentId) => void;
  filesCount?: number;
  inline?: boolean;
}

const ACCENT_STYLES: Record<
  AgentMetadata["accent"],
  {
    iconBox: string;
    iconText: string;
    hoverBorder: string;
    activeDot: string;
    activeText: string;
    selectedRing: string;
  }
> = {
  blue: {
    iconBox: "bg-blue-500/15 border-blue-400/25",
    iconText: "text-blue-400",
    hoverBorder: "hover:border-blue-400/40",
    activeDot: "bg-blue-400 shadow-[0_0_8px_#60a5fa]",
    activeText: "text-blue-300",
    selectedRing: "ring-2 ring-blue-400/60 border-blue-400/50",
  },
  cyan: {
    iconBox: "bg-cyan-500/15 border-cyan-400/25",
    iconText: "text-cyan-400",
    hoverBorder: "hover:border-cyan-400/40",
    activeDot: "bg-cyan-400 shadow-[0_0_8px_#22d3ee]",
    activeText: "text-cyan-300",
    selectedRing: "ring-2 ring-cyan-400/60 border-cyan-400/50",
  },
  emerald: {
    iconBox: "bg-emerald-500/15 border-emerald-400/25",
    iconText: "text-emerald-400",
    hoverBorder: "hover:border-emerald-400/40",
    activeDot: "bg-emerald-400 shadow-[0_0_8px_#34d399]",
    activeText: "text-emerald-300",
    selectedRing: "ring-2 ring-emerald-400/60 border-emerald-400/50",
  },
  violet: {
    iconBox: "bg-violet-500/15 border-violet-400/25",
    iconText: "text-violet-400",
    hoverBorder: "hover:border-violet-400/40",
    activeDot: "bg-violet-400 shadow-[0_0_8px_#8b5cf6]",
    activeText: "text-violet-300",
    selectedRing: "ring-2 ring-violet-400/60 border-violet-400/50",
  },
  amber: {
    iconBox: "bg-amber-500/15 border-amber-400/25",
    iconText: "text-amber-400",
    hoverBorder: "hover:border-amber-400/40",
    activeDot: "bg-amber-400 shadow-[0_0_8px_#f59e0b]",
    activeText: "text-amber-300",
    selectedRing: "ring-2 ring-amber-400/60 border-amber-400/50",
  },
  rose: {
    iconBox: "bg-rose-500/15 border-rose-400/25",
    iconText: "text-rose-400",
    hoverBorder: "hover:border-rose-400/40",
    activeDot: "bg-rose-400 shadow-[0_0_8px_#f43f5e]",
    activeText: "text-rose-300",
    selectedRing: "ring-2 ring-rose-400/60 border-rose-400/50",
  },
};

function AgentIcon({ id, className }: { id: AgentId; className?: string }) {
  switch (id) {
    case "planner":
      return <Sparkles className={className} />;
    case "architect":
      return <Layers className={className} />;
    case "coder":
      return <FileCode className={className} />;
    case "debugger":
      return <ShieldCheck className={className} />;
    case "terminal":
      return <Terminal className={className} />;
    case "browser":
      return <Globe className={className} />;
  }
}

function getStatusBadge(
  status: AgentStatus,
  accent: (typeof ACCENT_STYLES)[AgentMetadata["accent"]]
) {
  switch (status) {
    case "ACTIVE":
      return {
        label: "ACTIVE",
        dot: `${accent.activeDot} animate-pulse`,
        text: accent.activeText,
        chipBorder: "border-blue-400/35 bg-blue-500/10",
        icon: <Loader2 className={`w-3 h-3 animate-spin ${accent.iconText}`} />,
      };
    case "THINKING":
      return {
        label: "THINKING",
        dot: `${accent.activeDot} animate-ping`,
        text: accent.activeText,
        chipBorder: "border-blue-400/35 bg-blue-500/10",
        icon: <Loader2 className={`w-3 h-3 animate-spin ${accent.iconText}`} />,
      };
    case "COMMUNICATING":
      return {
        label: "COMMUNICATING",
        dot: "bg-cyan-400 animate-pulse shadow-[0_0_8px_#22d3ee]",
        text: "text-cyan-300",
        chipBorder: "border-cyan-400/40 bg-cyan-500/15",
        icon: <ArrowRightLeft className="w-3 h-3 text-cyan-300 animate-pulse" />,
      };
    case "COMPLETED":
      return {
        label: "COMPLETED",
        dot: "bg-emerald-400 shadow-[0_0_6px_#34d399]",
        text: "text-emerald-300",
        chipBorder: "border-emerald-500/25 bg-emerald-500/10",
        icon: <CheckCircle2 className="w-3 h-3 text-emerald-400" />,
      };
    case "FAILED":
      return {
        label: "FAILED",
        dot: "bg-red-400 shadow-[0_0_8px_#ef4444]",
        text: "text-red-300",
        chipBorder: "border-red-500/35 bg-red-500/15",
        icon: <AlertCircle className="w-3 h-3 text-red-400" />,
      };
    case "PAUSED":
      return {
        label: "PAUSED",
        dot: "bg-amber-400 shadow-[0_0_6px_#f59e0b]",
        text: "text-amber-300",
        chipBorder: "border-amber-500/30 bg-amber-500/10",
        icon: <PauseCircle className="w-3 h-3 text-amber-400" />,
      };
    case "QUEUED":
      return {
        label: "QUEUED",
        dot: "bg-zinc-400",
        text: "text-zinc-300",
        chipBorder: "border-white/10",
        icon: <Clock className="w-3 h-3 text-zinc-400" />,
      };
    case "IDLE":
    default:
      return {
        label: "IDLE",
        dot: "bg-zinc-600",
        text: "text-zinc-400",
        chipBorder: "border-white/10",
        icon: null,
      };
  }
}

export default function AgentNodeCard({
  meta,
  state,
  isSelected,
  onSelect,
  filesCount,
  inline = false,
}: AgentNodeCardProps) {
  const accent = ACCENT_STYLES[meta.accent];
  const badge = getStatusBadge(state.status, accent);
  const isExecuting =
    state.status === "ACTIVE" ||
    state.status === "THINKING" ||
    state.status === "COMMUNICATING";

  const cardSurface = isExecuting
    ? "glass-active-card agent-node-active"
    : state.status === "FAILED"
    ? "glass-secondary-card border-red-500/40 shadow-[0_0_30px_rgba(239,68,68,0.18)]"
    : state.status === "PAUSED"
    ? "glass-secondary-card border-amber-500/35"
    : state.status === "COMPLETED"
    ? "glass-secondary-card border-emerald-500/25"
    : "glass-secondary-card";

  // Derive primary metric if data is available
  let metricLabel: string | null = null;
  let metricValue: string | number | null = null;
  if (meta.id === "planner" && state.data?.features) {
    metricLabel = "Features";
    metricValue = state.data.features.length;
  } else if (meta.id === "architect" && state.data?.files_count) {
    metricLabel = "Files Planned";
    metricValue = state.data.files_count;
  } else if (meta.id === "coder" && (state.data?.files_generated || filesCount)) {
    metricLabel = "Files Synthesized";
    metricValue = state.data?.files_generated || filesCount || 0;
  } else if (meta.id === "debugger" && state.data?.files_reviewed) {
    metricLabel = "Files Patched";
    metricValue = state.data.files_reviewed;
  } else if (meta.id === "terminal" && state.data) {
    metricLabel = "Checks";
    metricValue = state.data.success ? "PASS" : "FAIL";
  } else if (meta.id === "browser" && state.data) {
    metricLabel = "E2E Smoke";
    metricValue = state.data.success ? "PASS" : "FAIL";
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(meta.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(meta.id);
        }
      }}
      style={
        inline
          ? undefined
          : {
              left: `${meta.position.left}px`,
              top: `${meta.position.top}px`,
              width: `${meta.position.width}px`,
            }
      }
      className={`group ${inline ? "relative w-full" : "absolute"} rounded-[24px] ${cardSurface} p-4 sm:p-5 text-white z-10 interactive-card cursor-pointer transition-all duration-200 hover:-translate-y-0.5 ${
        accent.hoverBorder
      } ${isSelected ? accent.selectedRing : ""} ${
        state.status === "IDLE" ? "opacity-85 hover:opacity-100" : "opacity-100"
      }`}
    >
      {/* Top Row: Icon + Status Pill */}
      <div className="flex items-center justify-between mb-3.5">
        <div
          className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${accent.iconBox}`}
        >
          <AgentIcon id={meta.id} className={`w-4 h-4 ${accent.iconText}`} />
        </div>

        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-mono font-semibold tracking-wider ${badge.chipBorder}`}
        >
          {badge.icon ? (
            badge.icon
          ) : (
            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
          )}
          <span className={badge.text}>{badge.label}</span>
        </div>
      </div>

      {/* Title & Description */}
      <div className="mb-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[17px] font-semibold tracking-tight text-white leading-snug">
            {meta.name}
          </h3>
          <ChevronRight className="w-4 h-4 text-zinc-500 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0" />
        </div>
        <p className="text-xs text-zinc-300/80 mt-1 leading-relaxed">
          {meta.role}
        </p>
      </div>

      {/* Current Activity / Thought Pill */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl glass-chip text-xs text-zinc-200">
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isExecuting
              ? accent.activeDot
              : state.status === "COMPLETED"
              ? "bg-emerald-400"
              : state.status === "FAILED"
              ? "bg-red-400"
              : "bg-zinc-500"
          }`}
        />
        <span className="truncate font-normal">
          {state.error
            ? state.error
            : state.currentTask || state.thought}
        </span>
      </div>

      {/* Optional Progress Bar when progress is actually known */}
      {isExecuting && typeof state.progress === "number" && (
        <div className="mt-3">
          <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-blue-400 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(5, state.progress))}%` }}
            />
          </div>
        </div>
      )}

      {/* Footer Telemetry when completed, failed, or has duration */}
      {(metricLabel || state.durationMs) && (
        <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/10 text-[11px]">
          {metricLabel ? (
            <div className="flex items-center gap-2">
              <span className="text-zinc-400 font-mono uppercase tracking-wider text-[10px]">
                {metricLabel}
              </span>
              <span className="font-mono font-semibold text-white">
                {metricValue}
              </span>
            </div>
          ) : (
            <span className="text-zinc-500 font-mono text-[10px]">DURATION</span>
          )}

          {state.durationMs !== undefined && (
            <span className="text-zinc-400 font-mono text-[10.5px]">
              {formatDuration(state.durationMs)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
