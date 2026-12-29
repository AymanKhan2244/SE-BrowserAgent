"use client";

import React from "react";
import { ActiveTransfer, AgentId, AgentState, AgentStatus } from "./types";

interface CanvasConnectionsProps {
  agents: Record<AgentId, AgentState>;
  selectedAgentId: AgentId | null;
  activeTransfer: ActiveTransfer | null;
  isRunning: boolean;
}

interface HubLineSpec {
  id: AgentId;
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  gradId: string;
  accentColor: string;
  markerId: string;
}

interface PipelineEdgeSpec {
  id: string;
  from: AgentId;
  to: AgentId;
  d: string;
  labelPos: { x: number; y: number };
  label: string;
  color: string;
  markerId: string;
}

const HUB_LINES: HubLineSpec[] = [
  {
    id: "planner",
    // Hub -> Planner
    d: "M 760 360 C 680 360, 670 230, 580 230",
    start: { x: 760, y: 360 },
    end: { x: 580, y: 230 },
    gradId: "blueGlowGrad",
    accentColor: "#4D8EFF",
    markerId: "arrow-blue",
  },
  {
    id: "architect",
    // Hub -> Architect
    d: "M 1290 360 C 1370 360, 1440 230, 1520 230",
    start: { x: 1290, y: 360 },
    end: { x: 1520, y: 230 },
    gradId: "cyanGlowGrad",
    accentColor: "#22d3ee",
    markerId: "arrow-cyan",
  },
  {
    id: "coder",
    // Hub -> Coder
    d: "M 1290 440 C 1390 440, 1460 515, 1580 515",
    start: { x: 1290, y: 440 },
    end: { x: 1580, y: 515 },
    gradId: "emeraldGlowGrad",
    accentColor: "#34d399",
    markerId: "arrow-emerald",
  },
  {
    id: "debugger",
    // Hub -> Debugger
    d: "M 1290 520 C 1330 570, 1340 700, 1380 780",
    start: { x: 1290, y: 520 },
    end: { x: 1380, y: 780 },
    gradId: "violetGlowGrad",
    accentColor: "#a78bfa",
    markerId: "arrow-violet",
  },
  {
    id: "terminal",
    // Hub -> Terminal
    d: "M 760 520 C 720 570, 730 700, 690 780",
    start: { x: 760, y: 520 },
    end: { x: 690, y: 780 },
    gradId: "amberGlowGrad",
    accentColor: "#f59e0b",
    markerId: "arrow-amber",
  },
  {
    id: "browser",
    // Browser -> Hub (returns E2E verification results)
    d: "M 525 515 C 620 515, 680 440, 760 440",
    start: { x: 525, y: 515 },
    end: { x: 760, y: 440 },
    gradId: "roseGlowGrad",
    accentColor: "#fb7185",
    markerId: "arrow-rose",
  },
];

const PIPELINE_EDGES: PipelineEdgeSpec[] = [
  {
    id: "edge-planner-architect",
    from: "planner",
    to: "architect",
    d: "M 580 185 C 860 90, 1240 90, 1520 185",
    labelPos: { x: 1050, y: 102 },
    label: "PRD & Tech Spec",
    color: "#22d3ee",
    markerId: "arrow-cyan",
  },
  {
    id: "edge-architect-coder",
    from: "architect",
    to: "coder",
    d: "M 1715 305 C 1755 350, 1755 385, 1745 425",
    labelPos: { x: 1795, y: 365 },
    label: "File Manifest",
    color: "#34d399",
    markerId: "arrow-emerald",
  },
  {
    id: "edge-coder-terminal",
    from: "coder",
    to: "terminal",
    d: "M 1580 565 C 1340 695, 970 745, 690 805",
    labelPos: { x: 1125, y: 702 },
    label: "Source Files",
    color: "#f59e0b",
    markerId: "arrow-amber",
  },
  {
    id: "edge-terminal-debugger",
    from: "terminal",
    to: "debugger",
    d: "M 690 845 C 920 900, 1150 900, 1380 845",
    labelPos: { x: 1035, y: 904 },
    label: "Compile Errors",
    color: "#a78bfa",
    markerId: "arrow-violet",
  },
  {
    id: "edge-debugger-terminal",
    from: "debugger",
    to: "terminal",
    d: "M 1380 810 C 1150 765, 920 765, 690 810",
    labelPos: { x: 1035, y: 760 },
    label: "Patched Files",
    color: "#f59e0b",
    markerId: "arrow-amber",
  },
  {
    id: "edge-terminal-browser",
    from: "terminal",
    to: "browser",
    d: "M 455 730 C 385 675, 360 645, 360 595",
    labelPos: { x: 345, y: 665 },
    label: "Build Ready",
    color: "#fb7185",
    markerId: "arrow-rose",
  },
];

function isActiveStatus(status: AgentStatus): boolean {
  return status === "ACTIVE" || status === "THINKING" || status === "COMMUNICATING";
}

export default function CanvasConnections({
  agents,
  selectedAgentId,
  activeTransfer,
  isRunning,
}: CanvasConnectionsProps) {
  return (
    <svg
      className="absolute inset-0 w-[2400px] h-[1600px] pointer-events-none z-0"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="blueGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4D8EFF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#6AD9FF" stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id="emeraldGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="cyanGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="amberGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="violetGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="roseGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fb7185" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#fda4af" stopOpacity="0.6" />
        </linearGradient>
        <filter id="glowFilter" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>

        {/* Idle / state directional arrowheads */}
        <marker
          id="arrow-muted"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(148, 163, 184, 0.62)" />
        </marker>
        <marker
          id="arrow-selected"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="5.8"
          markerHeight="5.8"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(148, 197, 255, 0.85)" />
        </marker>
        <marker
          id="arrow-completed"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="5.8"
          markerHeight="5.8"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(52, 211, 153, 0.72)" />
        </marker>
        <marker
          id="arrow-error"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#fb7185" />
        </marker>

        {/* Per-agent accent arrowheads for active transfers */}
        <marker id="arrow-blue" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#4D8EFF" />
        </marker>
        <marker id="arrow-cyan" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#22d3ee" />
        </marker>
        <marker id="arrow-emerald" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#34d399" />
        </marker>
        <marker id="arrow-violet" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#a78bfa" />
        </marker>
        <marker id="arrow-amber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#f59e0b" />
        </marker>
        <marker id="arrow-rose" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#fb7185" />
        </marker>
      </defs>

      {/* 1. Directional Pipeline Handoff Edges (Agent-to-Agent) */}
      {PIPELINE_EDGES.map((edge) => {
        const fromStatus = agents[edge.from].status;
        const toStatus = agents[edge.to].status;
        const isTransferring =
          activeTransfer?.from === edge.from && activeTransfer?.to === edge.to;
        const isCompletedPath =
          fromStatus === "COMPLETED" &&
          (toStatus === "COMPLETED" || isActiveStatus(toStatus));
        const isErrorPath = fromStatus === "FAILED" && edge.to === "debugger";
        const isSelectedPath =
          selectedAgentId === edge.from || selectedAgentId === edge.to;

        const stroke = isTransferring
          ? edge.color
          : isErrorPath
          ? "rgba(251, 113, 133, 0.58)"
          : isCompletedPath
          ? "rgba(52, 211, 153, 0.5)"
          : isSelectedPath
          ? "rgba(147, 197, 253, 0.58)"
          : "rgba(148, 163, 184, 0.35)";

        const markerEnd = isTransferring
          ? `url(#${edge.markerId})`
          : isErrorPath
          ? "url(#arrow-error)"
          : isCompletedPath
          ? "url(#arrow-completed)"
          : isSelectedPath
          ? "url(#arrow-selected)"
          : "url(#arrow-muted)";

        return (
          <g key={edge.id}>
            <path
              id={edge.id}
              d={edge.d}
              fill="none"
              stroke={stroke}
              strokeWidth={isTransferring ? 2.6 : isSelectedPath ? 2 : 1.5}
              strokeDasharray={isTransferring ? undefined : "6 5"}
              className={isTransferring ? "connector-transfer" : ""}
              markerEnd={markerEnd}
              filter={isTransferring ? "url(#glowFilter)" : undefined}
            />

            {/* Real-time transfer particle & label during an active handoff */}
            {isTransferring && (
              <>
                <circle r="4.5" fill={edge.color} filter="url(#glowFilter)">
                  <animateMotion dur="1.05s" repeatCount="indefinite">
                    <mpath href={`#${edge.id}`} />
                  </animateMotion>
                </circle>
                <g transform={`translate(${edge.labelPos.x}, ${edge.labelPos.y})`}>
                  <rect
                    x="-58"
                    y="-12"
                    width="116"
                    height="24"
                    rx="12"
                    fill="#0D111A"
                    stroke={edge.color}
                    strokeOpacity="0.78"
                    strokeWidth="1"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#F3F5F9"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {edge.label}
                  </text>
                </g>
              </>
            )}
          </g>
        );
      })}

      {/* 2. Hub-and-Spoke Command Connections (Central Hub <-> Agents) */}
      {HUB_LINES.map((line) => {
        const status = agents[line.id].status;
        const active =
          isActiveStatus(status) ||
          activeTransfer?.from === line.id ||
          activeTransfer?.to === line.id;
        const completed = status === "COMPLETED";
        const failed = status === "FAILED";
        const selected = selectedAgentId === line.id;

        const stroke = active
          ? line.accentColor
          : failed
          ? "rgba(251, 113, 133, 0.68)"
          : completed
          ? "rgba(52, 211, 153, 0.52)"
          : selected
          ? "rgba(147, 197, 253, 0.62)"
          : "rgba(148, 163, 184, 0.35)";

        const markerEnd = active
          ? `url(#${line.markerId})`
          : failed
          ? "url(#arrow-error)"
          : completed
          ? "url(#arrow-completed)"
          : selected
          ? "url(#arrow-selected)"
          : "url(#arrow-muted)";

        return (
          <g key={line.id}>
            {/* Subtle base rail underneath active animated dash for depth */}
            {active && (
              <path
                d={line.d}
                fill="none"
                stroke={line.accentColor}
                strokeOpacity="0.22"
                strokeWidth="4.5"
              />
            )}

            <path
              id={`hub-${line.id}`}
              d={line.d}
              fill="none"
              className={active ? "connector-transfer" : ""}
              stroke={stroke}
              strokeWidth={active ? 2.6 : selected ? 2.1 : 1.65}
              markerEnd={markerEnd}
              filter={active ? "url(#glowFilter)" : undefined}
            />

            {active && (
              <circle r="3.8" fill={line.accentColor} filter="url(#glowFilter)">
                <animateMotion dur="1.3s" repeatCount="indefinite">
                  <mpath href={`#hub-${line.id}`} />
                </animateMotion>
              </circle>
            )}

            {/* Origin anchor dot */}
            <circle
              cx={line.start.x}
              cy={line.start.y}
              r={selected || active ? 4.2 : 3.2}
              fill={
                failed
                  ? "#fb7185"
                  : active
                  ? line.accentColor
                  : completed
                  ? "#34d399"
                  : "rgba(148, 163, 184, 0.68)"
              }
            />
          </g>
        );
      })}
    </svg>
  );
}
