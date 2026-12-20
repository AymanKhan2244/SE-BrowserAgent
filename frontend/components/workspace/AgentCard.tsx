"use client";

import React from "react";

interface AgentState {
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
  thought: string;
  data: any;
  logs: string[];
}

interface AgentCardProps {
  id: string;
  state: AgentState;
  agentMeta: {
    icon: string;
    label: string;
    description: string;
  };
}

export default function AgentCard({ id, state, agentMeta }: AgentCardProps) {
  return (
    <div
      className={`bg-carbon brutal-shadow transition-all ${
        state.status === "RUNNING"
          ? "brutal-border-active"
          : state.status === "DONE"
          ? "brutal-border"
          : "border border-divider opacity-70"
      }`}
    >
      <div className="panel-header">
        <div className="flex items-center gap-2">
          {state.status === "RUNNING" && (
            <span className="w-2 h-2 rounded-full bg-canary animate-ping"></span>
          )}
          {state.status === "DONE" && (
            <span className="material-symbols-outlined text-[14px] text-mint">
              check_circle
            </span>
          )}
          {state.status === "QUEUED" && (
            <span className="w-2 h-2 rounded-full bg-steel"></span>
          )}
          <span className="text-chalk font-semibold">{agentMeta.label}</span>
        </div>
        <div>
          {state.status === "RUNNING" && <span className="badge-running">RUNNING</span>}
          {state.status === "DONE" && <span className="badge-success">DONE</span>}
          {state.status === "QUEUED" && <span className="badge-queued">QUEUED</span>}
        </div>
      </div>
      {(state.status === "RUNNING" || state.status === "DONE") && (
        <div className="p-3 text-[12px] font-mono text-steel">
          <p className="text-on-surface-variant mb-2">{state.thought}</p>
          {state.data && (
            <pre className="bg-void p-2 brutal-border text-[11px] text-cyan overflow-x-auto max-h-32">
              {JSON.stringify(state.data, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
