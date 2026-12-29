"use client";

import React, { useEffect, useRef } from "react";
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
  Clock,
  ChevronRight,
  Search,
  Bug,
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
  onTriggerDebugger?: (failedAgentId: AgentId) => void;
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
    runningBadge: string;
    progressBar: string;
    logBorder: string;
    selectedRing: string;
  }
> = {
  blue: {
    iconBox: "bg-blue-500/15 border-blue-400/30",
    iconText: "text-blue-400",
    hoverBorder: "hover:border-blue-400/45",
    activeDot: "bg-blue-400 shadow-[0_0_10px_#60a5fa]",
    activeText: "text-blue-200",
    runningBadge: "border-blue-400/45 bg-blue-500/15",
    progressBar: "bg-blue-400",
    logBorder: "border-blue-400/25",
    selectedRing: "ring-2 ring-blue-400/60 border-blue-400/60",
  },
  cyan: {
    iconBox: "bg-cyan-500/15 border-cyan-400/30",
    iconText: "text-cyan-400",
    hoverBorder: "hover:border-cyan-400/45",
    activeDot: "bg-cyan-400 shadow-[0_0_10px_#22d3ee]",
    activeText: "text-cyan-200",
    runningBadge: "border-cyan-400/45 bg-cyan-500/15",
    progressBar: "bg-cyan-400",
    logBorder: "border-cyan-400/25",
    selectedRing: "ring-2 ring-cyan-400/60 border-cyan-400/60",
  },
  emerald: {
    iconBox: "bg-emerald-500/15 border-emerald-400/30",
    iconText: "text-emerald-400",
    hoverBorder: "hover:border-emerald-400/45",
    activeDot: "bg-emerald-400 shadow-[0_0_10px_#34d399]",
    activeText: "text-emerald-200",
    runningBadge: "border-emerald-400/45 bg-emerald-500/15",
    progressBar: "bg-emerald-400",
    logBorder: "border-emerald-400/25",
    selectedRing: "ring-2 ring-emerald-400/60 border-emerald-400/60",
  },
  violet: {
    iconBox: "bg-violet-500/15 border-violet-400/30",
    iconText: "text-violet-400",
    hoverBorder: "hover:border-violet-400/45",
    activeDot: "bg-violet-400 shadow-[0_0_10px_#a78bfa]",
    activeText: "text-violet-200",
    runningBadge: "border-violet-400/45 bg-violet-500/15",
    progressBar: "bg-violet-400",
    logBorder: "border-violet-400/25",
    selectedRing: "ring-2 ring-violet-400/60 border-violet-400/60",
  },
  amber: {
    iconBox: "bg-amber-500/15 border-amber-400/30",
    iconText: "text-amber-400",
    hoverBorder: "hover:border-amber-400/45",
    activeDot: "bg-amber-400 shadow-[0_0_10px_#f59e0b]",
    activeText: "text-amber-200",
    runningBadge: "border-amber-400/45 bg-amber-500/15",
    progressBar: "bg-amber-400",
    logBorder: "border-amber-400/25",
    selectedRing: "ring-2 ring-amber-400/60 border-amber-400/60",
  },
  rose: {
    iconBox: "bg-rose-500/15 border-rose-400/30",
    iconText: "text-rose-400",
    hoverBorder: "hover:border-rose-400/45",
    activeDot: "bg-rose-400 shadow-[0_0_10px_#fb7185]",
    activeText: "text-rose-200",
    runningBadge: "border-rose-400/45 bg-rose-500/15",
    progressBar: "bg-rose-400",
    logBorder: "border-rose-400/25",
    selectedRing: "ring-2 ring-rose-400/60 border-rose-400/60",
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

function isRunningStatus(status: AgentStatus): boolean {
  return (
    status === "ACTIVE" ||
    status === "THINKING" ||
    status === "COMMUNICATING"
  );
}

function getStatusBadge(
  status: AgentStatus,
  accent: (typeof ACCENT_STYLES)[AgentMetadata["accent"]],
  durationMs?: number
) {
  if (isRunningStatus(status)) {
    return {
      label: "RUNNING",
      dot: `${accent.activeDot} animate-pulse`,
      ping: true,
      text: accent.activeText,
      chipBorder: accent.runningBadge,
      icon: null,
      durationLabel: null,
    };
  }

  switch (status) {
    case "COMPLETED":
      return {
        label: "SUCCESS",
        dot: "bg-emerald-400 shadow-[0_0_6px_#34d399]",
        ping: false,
        text: "text-emerald-300",
        chipBorder: "border-emerald-500/35 bg-emerald-500/15",
        icon: <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />,
        durationLabel:
          durationMs !== undefined ? formatDuration(durationMs) : null,
      };
    case "FAILED":
      return {
        label: "ERROR",
        dot: "bg-rose-400 shadow-[0_0_8px_#fb7185]",
        ping: false,
        text: "text-rose-300",
        chipBorder: "border-rose-500/40 bg-rose-500/15",
        icon: <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />,
        durationLabel: null,
      };
    case "PAUSED":
      return {
        label: "PAUSED",
        dot: "bg-amber-400 shadow-[0_0_6px_#f59e0b]",
        ping: false,
        text: "text-amber-300",
        chipBorder: "border-amber-500/35 bg-amber-500/12",
        icon: <PauseCircle className="w-3 h-3 text-amber-400 shrink-0" />,
        durationLabel: null,
      };
    case "QUEUED":
      return {
        label: "QUEUED",
        dot: "bg-slate-400",
        ping: false,
        text: "text-slate-300",
        chipBorder: "border-slate-400/25 bg-white/[0.04]",
        icon: <Clock className="w-3 h-3 text-slate-400 shrink-0" />,
        durationLabel: null,
      };
    case "IDLE":
    default:
      return {
        label: "IDLE",
        dot: "bg-slate-400",
        ping: false,
        text: "text-slate-400",
        chipBorder: "border-slate-400/20 bg-white/[0.03]",
        icon: null,
        durationLabel: null,
      };
  }
}

export default function AgentNodeCard({
  meta,
  state,
  isSelected,
  onSelect,
  onTriggerDebugger,
  filesCount,
  inline = false,
}: AgentNodeCardProps) {
  const accent = ACCENT_STYLES[meta.accent];
  const badge = getStatusBadge(state.status, accent, state.durationMs);
  const isExecuting = isRunningStatus(state.status);
  const logBoxRef = useRef<HTMLDivElement>(null);

  // Auto-scroll internal log viewport without scrolling the canvas/page
  useEffect(() => {
    if (isExecuting && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [isExecuting, state.logs.length, state.currentTask]);

  const cardSurface = isExecuting
    ? `agent-running-card agent-accent-${meta.accent}`
    : state.status === "FAILED"
    ? "agent-state-error"
    : state.status === "COMPLETED"
    ? "agent-state-success"
    : state.status === "PAUSED"
    ? "glass-secondary-card border-amber-500/40"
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
        isExecuting || state.status === "FAILED" || state.status === "COMPLETED"
          ? ""
          : accent.hoverBorder
      } ${isSelected ? accent.selectedRing : ""} ${
        state.status === "IDLE" ? "opacity-95 hover:opacity-100" : "opacity-100"
      }`}
    >
      {/* Top Row: Icon + Status Pill */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div
          className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${accent.iconBox}`}
        >
          <AgentIcon id={meta.id} className={`w-4 h-4 ${accent.iconText}`} />
        </div>

        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-mono font-semibold tracking-wider shrink-0 ${badge.chipBorder}`}
        >
          {badge.icon ? (
            badge.icon
          ) : (
            <span className="relative flex w-2 h-2 shrink-0">
              {badge.ping && (
                <span
                  className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${badge.dot}`}
                />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${badge.dot}`}
              />
            </span>
          )}
          <span className={badge.text}>{badge.label}</span>
          {badge.durationLabel && (
            <span className="text-emerald-200/90 font-medium pl-1 border-l border-emerald-400/30">
              {badge.durationLabel}
            </span>
          )}
        </div>
      </div>

      {/* Title & Subtitle */}
      <div className="mb-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[17px] font-semibold tracking-tight text-white leading-snug">
            {meta.name}
          </h3>
          <ChevronRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0" />
        </div>
        <p className="text-xs text-slate-300/90 mt-1 leading-relaxed font-normal">
          {meta.role}
        </p>
      </div>

      {/* State-specific Body Content */}
      {isExecuting ? (
        /* RUNNING: Fixed-height scrollable live log/status snippet to prevent canvas overlap */
        <div
          ref={logBoxRef}
          className={`h-[62px] overflow-y-auto mini-log-scroll rounded-xl bg-[#070B14]/80 border ${accent.logBorder} px-2.5 py-2 font-mono text-[10.5px] leading-[1.45] space-y-1`}
          onClick={(e) => e.stopPropagation()}
        >
          {state.logs.length > 0 ? (
            state.logs.slice(-20).map((line, idx) => (
              <div
                key={idx}
                className={`break-words ${
                  line.includes("⚠") || line.startsWith("[ERROR]")
                    ? "text-rose-300"
                    : idx === Math.min(state.logs.length, 20) - 1
                    ? "text-slate-100"
                    : "text-slate-400"
                }`}
              >
                {line}
              </div>
            ))
          ) : (
            <div className="flex items-center gap-1.5 text-slate-300">
              <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${accent.activeDot}`} />
              <span>{state.currentTask || state.thought}</span>
            </div>
          )}
        </div>
      ) : state.status === "FAILED" ? (
        /* ERROR: Highlighted error summary + quick-click Inspect / Debugger actions */
        <div className="space-y-2.5">
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11.5px] text-rose-200">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
            <span className="line-clamp-2 leading-snug">
              {state.error || state.currentTask || "Execution failed — inspect logs"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(meta.id);
              }}
              className="flex-1 h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Search className="w-3 h-3 text-slate-300" />
              <span>Inspect Error</span>
            </button>

            {meta.id !== "debugger" && onTriggerDebugger && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTriggerDebugger(meta.id);
                }}
                className="flex-1 h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 hover:text-rose-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                <Bug className="w-3 h-3 text-rose-300" />
                <span>Debugger</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* IDLE / QUEUED / PAUSED / SUCCESS: High-contrast status pill */
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs border ${
            state.status === "COMPLETED"
              ? "bg-emerald-500/[0.07] border-emerald-500/20 text-emerald-100"
              : "glass-chip border-white/10 text-slate-400"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              state.status === "COMPLETED"
                ? "bg-emerald-400"
                : state.status === "PAUSED"
                ? "bg-amber-400"
                : "bg-slate-400"
            }`}
          />
          <span className="truncate font-normal">
            {state.currentTask || state.thought}
          </span>
        </div>
      )}

      {/* Optional Progress Bar when progress is actually known */}
      {isExecuting && typeof state.progress === "number" && (
        <div className="mt-2.5">
          <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${accent.progressBar}`}
              style={{ width: `${Math.min(100, Math.max(5, state.progress))}%` }}
            />
          </div>
        </div>
      )}

      {/* Footer Telemetry when metric or duration is available */}
      {(metricLabel || (state.durationMs !== undefined && state.status !== "COMPLETED")) && (
        <div className="flex items-center justify-between pt-2.5 mt-3 border-t border-white/10 text-[11px]">
          {metricLabel ? (
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-mono uppercase tracking-wider text-[10px]">
                {metricLabel}
              </span>
              <span className="font-mono font-semibold text-white">
                {metricValue}
              </span>
            </div>
          ) : (
            <span className="text-slate-400 font-mono text-[10px]">DURATION</span>
          )}

          {state.durationMs !== undefined && (
            <span
              className={`font-mono text-[10.5px] ${
                state.status === "COMPLETED"
                  ? "text-emerald-300/90"
                  : "text-slate-300"
              }`}
            >
              {formatDuration(state.durationMs)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
