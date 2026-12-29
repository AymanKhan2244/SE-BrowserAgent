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

  const runningAgents = AGENT_ORDER.filter((id) => {
    const s = agents[id].status;
    return s === "ACTIVE" || s === "THINKING" || s === "COMMUNICATING";
  });
  const runningCount = runningAgents.length;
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

  const overallStatus =
    runningCount > 0 || isRunning
      ? "RUNNING"
      : isPaused
      ? "PAUSED"
      : hasError || failedCount > 0
      ? "ERROR"
      : pipelineComplete
      ? "SUCCESS"
      : "IDLE";

  const statusBadgeClass =
    overallStatus === "RUNNING"
      ? "bg-blue-500/15 text-blue-200 border-blue-400/40"
      : overallStatus === "SUCCESS"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
      : overallStatus === "ERROR"
      ? "bg-rose-500/15 text-rose-300 border-rose-400/40"
      : overallStatus === "PAUSED"
      ? "bg-amber-500/15 text-amber-300 border-amber-400/35"
      : "bg-white/[0.05] text-slate-300 border-slate-400/20";

  const summaryLine =
    runningCount > 0
      ? `${completedCount}/${totalAgents} done · ${runningCount} running${
          failedCount > 0 ? ` · ${failedCount} error` : ""
        }`
      : failedCount > 0
      ? `${completedCount}/${totalAgents} done · ${failedCount} error`
      : `${completedCount}/${totalAgents} done · ${pendingCount} pending`;

  const formatNodeStatusLabel = (status: AgentState["status"]) => {
    if (
      status === "ACTIVE" ||
      status === "THINKING" ||
      status === "COMMUNICATING"
    ) {
      return "RUNNING";
    }
    if (status === "COMPLETED") return "SUCCESS";
    if (status === "FAILED") return "ERROR";
    return status;
  };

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
            {overallStatus === "RUNNING" ? (
              <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin shrink-0" />
            ) : overallStatus === "SUCCESS" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : overallStatus === "ERROR" ? (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            ) : overallStatus === "PAUSED" ? (
              <PauseCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Activity className="w-3.5 h-3.5 text-slate-300 shrink-0" />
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
              <div className="text-[10.5px] text-slate-300 font-mono truncate mt-0.5">
                {summaryLine}
                {elapsedMs > 0 ? ` · ${formatDuration(elapsedMs)}` : ""}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10.5px] font-mono text-slate-200">
              {completedCount}/{totalAgents}
            </span>
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-300" />
            )}
          </div>
        </button>

        {/* Real Progress Strip */}
        <div className="w-full h-[2px] bg-white/[0.08]">
          <div
            className={`h-full transition-all duration-300 ${
              overallStatus === "ERROR"
                ? "bg-rose-400"
                : overallStatus === "SUCCESS"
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
            <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.08]">
                <div className="text-slate-400">RUN</div>
                <div className="text-blue-300 font-semibold mt-0.5">
                  {runningCount}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.08]">
                <div className="text-slate-400">DONE</div>
                <div className="text-emerald-300 font-semibold mt-0.5">
                  {completedCount}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.08]">
                <div className="text-slate-400">ERR</div>
                <div
                  className={`font-semibold mt-0.5 ${
                    failedCount > 0 ? "text-rose-300" : "text-slate-400"
                  }`}
                >
                  {failedCount}
                </div>
              </div>
              <div className="p-1.5 rounded-lg bg-[#080B12] border border-white/[0.08]">
                <div className="text-slate-400">WAIT</div>
                <div className="text-slate-200 font-semibold mt-0.5">
                  {pendingCount}
                </div>
              </div>
            </div>

            {/* Execution Timeline */}
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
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
                          <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                        ) : (
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        <span className="text-slate-200 truncate">{meta.name}</span>
                      </span>
                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          isAct
                            ? "text-blue-300"
                            : st.status === "COMPLETED"
                            ? "text-emerald-300"
                            : st.status === "FAILED"
                            ? "text-rose-300"
                            : "text-slate-400"
                        }`}
                      >
                        {st.durationMs !== undefined
                          ? formatDuration(st.durationMs)
                          : formatNodeStatusLabel(st.status)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Latest Agent Events */}
            <div>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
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
              <div className="bg-[#080B12] border border-white/[0.08] rounded-xl p-2 max-h-28 overflow-y-auto space-y-1 font-mono text-[10px]">
                {events.length === 0 ? (
                  <div className="text-slate-400">No execution events yet.</div>
                ) : (
                  events.slice(-6).map((ev) => (
                    <div
                      key={ev.id}
                      className={`truncate ${
                        ev.type === "error"
                          ? "text-rose-300"
                          : ev.type === "transfer"
                          ? "text-cyan-300"
                          : ev.type === "complete"
                          ? "text-emerald-300"
                          : "text-slate-200"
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
