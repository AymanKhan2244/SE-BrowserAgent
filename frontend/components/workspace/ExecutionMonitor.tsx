"use client";

import React, { useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  PauseCircle,
  Terminal,
} from "lucide-react";
import {
  AGENT_METADATA,
  AGENT_ORDER,
  AgentId,
  AgentState,
  ExecutionEvent,
  formatDuration,
} from "./types";

interface ExecutionMonitorProps {
  projectName: string | null;
  sessionId: string | null;
  isRunning: boolean;
  isPaused: boolean;
  pipelineComplete: boolean;
  hasError: boolean;
  agents: Record<AgentId, AgentState>;
  events: ExecutionEvent[];
  elapsedMs: number;
  onSelectAgent: (id: AgentId) => void;
  onOpenLogs: () => void;
  inline?: boolean;
}

export default function ExecutionMonitor({
  projectName,
  sessionId,
  isRunning,
  isPaused,
  pipelineComplete,
  hasError,
  agents,
  events,
  elapsedMs,
  onSelectAgent,
  onOpenLogs,
  inline = false,
}: ExecutionMonitorProps) {
  const [expanded, setExpanded] = useState(false);

  const activeAgent = AGENT_ORDER.find((id) => {
    const s = agents[id].status;
    return s === "ACTIVE" || s === "THINKING" || s === "COMMUNICATING";
  });

  const completedCount = AGENT_ORDER.filter(
    (id) => agents[id].status === "COMPLETED"
  ).length;
  const failedCount = AGENT_ORDER.filter(
    (id) => agents[id].status === "FAILED"
  ).length;
  const pendingCount = AGENT_ORDER.filter((id) => {
    const s = agents[id].status;
    return s === "QUEUED" || s === "IDLE";
  }).length;

  // Actual progress computed strictly from real completed stages
  const totalAgents = AGENT_ORDER.length;
  const progressRatio = Math.round((completedCount / totalAgents) * 100);

  const overallStatus = isRunning
    ? "EXECUTING"
    : isPaused
    ? "PAUSED"
    : hasError || failedCount > 0
    ? "FAILED"
    : pipelineComplete
    ? "COMPLETED"
    : "IDLE";

  const statusBadgeClass =
    overallStatus === "EXECUTING"
      ? "bg-blue-500/15 text-blue-300 border-blue-400/35"
      : overallStatus === "COMPLETED"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
      : overallStatus === "FAILED"
      ? "bg-red-500/15 text-red-300 border-red-400/35"
      : overallStatus === "PAUSED"
      ? "bg-amber-500/15 text-amber-300 border-amber-400/35"
      : "bg-white/5 text-zinc-400 border-white/10";

  return (
    <div
      className={
        inline
          ? "w-full interactive-card"
          : "hidden md:block fixed bottom-7 left-20 z-30 w-[340px] max-w-[calc(100vw-110px)] interactive-card"
      }
    >
      <div className="rounded-2xl glass-command-panel text-white overflow-hidden">
        {/* Compact Header Bar */}
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] transition-colors text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin shrink-0" />
            ) : overallStatus === "COMPLETED" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : overallStatus === "FAILED" ? (
              <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            ) : overallStatus === "PAUSED" ? (
              <PauseCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Activity className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-white truncate">
                  {projectName || (sessionId ? `Session ${sessionId}` : "Execution Monitor")}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-full border text-[9px] font-mono font-semibold ${statusBadgeClass}`}
                >
                  {overallStatus}
                </span>
              </div>
              <div className="text-[10px] text-zinc-400 font-mono truncate mt-0.5">
                {activeAgent
                  ? `Active: ${AGENT_METADATA[activeAgent].shortName}`
                  : `${completedCount}/${totalAgents} done • ${pendingCount} pending`}
                {elapsedMs > 0 ? ` • ${formatDuration(elapsedMs)}` : ""}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-mono text-zinc-300">
              {completedCount}/{totalAgents}
            </span>
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
            )}
          </div>
        </button>

        {/* Real Progress Strip */}
        <div className="w-full h-[2px] bg-white/[0.06]">
          <div
            className={`h-full transition-all duration-300 ${
              overallStatus === "FAILED"
                ? "bg-red-400"
                : overallStatus === "COMPLETED"
                ? "bg-emerald-400"
                : "bg-blue-400"
            }`}
            style={{ width: `${progressRatio}%` }}
          />
        </div>

        {/* Expanded Timeline & Latest Events */}
        {expanded && (
          <div className="p-3.5 border-t border-white/[0.08] space-y-3.5 max-h-[360px] overflow-y-auto animate-fadeSlideIn">
            {/* Summary Counters */}
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.06]">
                <div className="text-zinc-500">ACTIVE</div>
                <div className="text-blue-300 font-semibold mt-0.5 truncate">
                  {activeAgent ? AGENT_METADATA[activeAgent].shortName : "None"}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.06]">
                <div className="text-zinc-500">COMPLETED</div>
                <div className="text-emerald-300 font-semibold mt-0.5">
                  {completedCount}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.06]">
                <div className="text-zinc-500">PENDING</div>
                <div className="text-zinc-300 font-semibold mt-0.5">
                  {pendingCount}
                </div>
              </div>
            </div>

            {/* Execution Timeline */}
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5">
                Execution Timeline
              </div>
              <div className="space-y-1">
                {AGENT_ORDER.map((id) => {
                  const st = agents[id];
                  const meta = AGENT_METADATA[id];
                  const isAct =
                    st.status === "ACTIVE" ||
                    st.status === "THINKING" ||
                    st.status === "COMMUNICATING";
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectAgent(id)}
                      className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.05] flex items-center justify-between text-[11px] transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {isAct ? (
                          <Loader2 className="w-3 h-3 text-blue-400 animate-spin shrink-0" />
                        ) : st.status === "COMPLETED" ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : st.status === "FAILED" ? (
                          <AlertCircle className="w-3 h-3 text-red-400 shrink-0" />
                        ) : (
                          <Clock className="w-3 h-3 text-zinc-500 shrink-0" />
                        )}
                        <span className="text-zinc-200 truncate">{meta.name}</span>
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                        {st.durationMs !== undefined
                          ? formatDuration(st.durationMs)
                          : st.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Latest Agent Events */}
            <div>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5">
                <span>Latest Events</span>
                <button
                  type="button"
                  onClick={onOpenLogs}
                  className="text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  <Terminal className="w-3 h-3" />
                  <span>Full Logs</span>
                </button>
              </div>
              <div className="bg-[#080B12] border border-white/[0.06] rounded-xl p-2 max-h-28 overflow-y-auto space-y-1 font-mono text-[10px]">
                {events.length === 0 ? (
                  <div className="text-zinc-500">No execution events yet.</div>
                ) : (
                  events.slice(-6).map((ev) => (
                    <div
                      key={ev.id}
                      className={`truncate ${
                        ev.type === "error"
                          ? "text-red-400"
                          : ev.type === "transfer"
                          ? "text-cyan-300"
                          : ev.type === "complete"
                          ? "text-emerald-300"
                          : "text-zinc-300"
                      }`}
                      title={ev.message}
                    >
                      {ev.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
