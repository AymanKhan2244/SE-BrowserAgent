"use client";

import React from "react";
import {
  X,
  Clock,
  Cpu,
  ArrowRight,
  AlertTriangle,
  Terminal,
  FileText,
  Sparkles,
  Layers,
  FileCode,
  ShieldCheck,
  Globe,
  CheckCircle2,
  Loader2,
  PauseCircle,
  ArrowRightLeft,
} from "lucide-react";
import {
  AGENT_METADATA,
  AgentId,
  AgentState,
  AgentStatus,
  formatDuration,
} from "./types";

interface AgentInspectorPanelProps {
  agentId: AgentId;
  state: AgentState;
  allAgents: Record<AgentId, AgentState>;
  onSelectAgent: (id: AgentId) => void;
  onClose: () => void;
}

function AgentHeaderIcon({ id }: { id: AgentId }) {
  switch (id) {
    case "planner":
      return <Sparkles className="w-4 h-4 text-blue-400" />;
    case "architect":
      return <Layers className="w-4 h-4 text-cyan-400" />;
    case "coder":
      return <FileCode className="w-4 h-4 text-emerald-400" />;
    case "debugger":
      return <ShieldCheck className="w-4 h-4 text-violet-400" />;
    case "terminal":
      return <Terminal className="w-4 h-4 text-amber-400" />;
    case "browser":
      return <Globe className="w-4 h-4 text-rose-400" />;
  }
}

function getStatusPillStyle(status: AgentStatus): string {
  switch (status) {
    case "ACTIVE":
    case "THINKING":
    case "COMMUNICATING":
      return "bg-blue-500/15 text-blue-200 border-blue-400/40";
    case "COMPLETED":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-400/35";
    case "FAILED":
      return "bg-rose-500/15 text-rose-300 border-rose-400/40";
    case "PAUSED":
      return "bg-amber-500/15 text-amber-300 border-amber-400/35";
    case "QUEUED":
      return "bg-white/5 text-slate-300 border-white/15";
    default:
      return "bg-white/5 text-slate-400 border-slate-400/20";
  }
}

function getStatusDisplayLabel(status: AgentStatus): string {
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
}

function formatPayload(val: any): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

export default function AgentInspectorPanel({
  agentId,
  state,
  allAgents,
  onSelectAgent,
  onClose,
}: AgentInspectorPanelProps) {
  const meta = AGENT_METADATA[agentId];
  const isExecuting =
    state.status === "ACTIVE" ||
    state.status === "THINKING" ||
    state.status === "COMMUNICATING";

  const inputText = formatPayload(state.inputReceived);
  const outputText = formatPayload(state.outputGenerated ?? state.data);

  return (
    <aside
      aria-label={`${meta.name} Inspector`}
      className="fixed inset-x-2 top-14 bottom-16 md:inset-x-auto md:top-20 md:right-6 md:bottom-20 md:w-[440px] z-50 glass-command-panel rounded-[24px] flex flex-col overflow-hidden animate-slideInRight interactive-card"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
            <AgentHeaderIcon id={agentId} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[15px] font-semibold text-white tracking-tight">
                {meta.name}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold ${getStatusPillStyle(
                  state.status
                )}`}
              >
                {isExecuting && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                {state.status === "COMPLETED" && (
                  <CheckCircle2 className="w-2.5 h-2.5" />
                )}
                {state.status === "PAUSED" && (
                  <PauseCircle className="w-2.5 h-2.5" />
                )}
                {state.status === "COMMUNICATING" && (
                  <ArrowRightLeft className="w-2.5 h-2.5" />
                )}
                <span>{getStatusDisplayLabel(state.status)}</span>
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {meta.description}
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center transition-colors shrink-0"
          title="Close Inspector (Esc)"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
        {/* Telemetry Row: Duration, Token Usage, Progress */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-[#080B12]/80 border border-white/[0.07]">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              <Clock className="w-3 h-3" />
              <span>Duration</span>
            </div>
            <div className="text-sm font-mono font-semibold text-white mt-1">
              {state.durationMs !== undefined
                ? formatDuration(state.durationMs)
                : isExecuting && state.startedAt
                ? "Running..."
                : "—"}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#080B12]/80 border border-white/[0.07]">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              <Cpu className="w-3 h-3" />
              <span>Token Usage</span>
            </div>
            <div className="text-sm font-mono font-semibold text-white mt-1">
              {typeof state.tokenUsage === "number" && state.tokenUsage > 0
                ? `${state.tokenUsage.toLocaleString()} tok`
                : "—"}
            </div>
          </div>
        </div>

        {/* Current Task & Progress */}
        <div className="p-3.5 rounded-xl bg-[#080B12]/80 border border-white/[0.07] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              Current Task
            </span>
            {typeof state.progress === "number" && (
              <span className="text-[11px] font-mono text-blue-400">
                {state.progress}%
              </span>
            )}
          </div>
          <p className="text-zinc-200 leading-relaxed">
            {state.currentTask || state.thought}
          </p>
          {typeof state.progress === "number" && (
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mt-1.5">
              <div
                className="h-full bg-blue-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, state.progress))}%` }}
              />
            </div>
          )}
        </div>

        {/* Error Details (if applicable) */}
        {state.error && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-red-300 uppercase tracking-wider">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Error Details</span>
            </div>
            <pre className="text-[11px] font-mono text-red-200 whitespace-pre-wrap break-words leading-relaxed">
              {state.error}
            </pre>
          </div>
        )}

        {/* Connected Agents */}
        <div className="space-y-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            Connected Agents
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {meta.connectedFrom.map((src) =>
              src === "command" ? (
                <span
                  key={`from-${src}`}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] text-zinc-400 font-mono"
                >
                  Command Input
                </span>
              ) : (
                <button
                  key={`from-${src}`}
                  onClick={() => onSelectAgent(src)}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] text-zinc-300 font-mono flex items-center gap-1.5 transition-colors"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      allAgents[src]?.status === "COMPLETED"
                        ? "bg-emerald-400"
                        : "bg-zinc-500"
                    }`}
                  />
                  <span>{AGENT_METADATA[src].shortName}</span>
                </button>
              )
            )}

            <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
            <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-400/30 text-[11px] text-blue-300 font-mono font-semibold">
              {meta.shortName}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />

            {meta.connectedTo.map((dst) =>
              dst === "command" ? (
                <span
                  key={`to-${dst}`}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] text-zinc-400 font-mono"
                >
                  Final Output
                </span>
              ) : (
                <button
                  key={`to-${dst}`}
                  onClick={() => onSelectAgent(dst)}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] text-zinc-300 font-mono flex items-center gap-1.5 transition-colors"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      allAgents[dst]?.status === "COMPLETED"
                        ? "bg-emerald-400"
                        : "bg-zinc-500"
                    }`}
                  />
                  <span>{AGENT_METADATA[dst].shortName}</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Input Received */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            <FileText className="w-3 h-3" />
            <span>Input Received</span>
          </div>
          <pre className="p-3 rounded-xl bg-[#080B12] border border-white/[0.07] font-mono text-[11px] text-zinc-300 overflow-x-auto max-h-36 whitespace-pre-wrap break-words leading-relaxed">
            {inputText || "No input received yet."}
          </pre>
        </div>

        {/* Output Generated */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            <FileText className="w-3 h-3" />
            <span>Output Generated</span>
          </div>
          <pre className="p-3 rounded-xl bg-[#080B12] border border-white/[0.07] font-mono text-[11px] text-cyan-200/90 overflow-x-auto max-h-44 whitespace-pre-wrap break-words leading-relaxed">
            {outputText || "No output generated yet."}
          </pre>
        </div>

        {/* Execution Logs */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            <span className="flex items-center gap-1.5">
              <Terminal className="w-3 h-3" />
              <span>Execution Logs</span>
            </span>
            <span>{state.logs.length} lines</span>
          </div>
          <div className="p-3 rounded-xl bg-[#080B12] border border-white/[0.07] font-mono text-[11px] text-zinc-300 max-h-48 overflow-y-auto space-y-1">
            {state.logs.length === 0 ? (
              <div className="text-zinc-500">No logs recorded for this agent yet.</div>
            ) : (
              state.logs.map((line, i) => (
                <div
                  key={i}
                  className={`leading-relaxed break-words ${
                    line.includes("⚠") || line.startsWith("[ERROR]")
                      ? "text-red-400"
                      : "text-zinc-300"
                  }`}
                >
                  {line}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
