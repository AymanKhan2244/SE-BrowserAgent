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
}

interface PipelineEdgeSpec {
  id: string;
  from: AgentId;
  to: AgentId;
  d: string;
  labelPos: { x: number; y: number };
  label: string;
  color: string;
}

const HUB_LINES: HubLineSpec[] = [
  {
    id: "planner",
    d: "M 580 230 C 670 230, 680 360, 760 360",
    start: { x: 580, y: 230 },
    end: { x: 760, y: 360 },
    gradId: "blueGlowGrad",
    accentColor: "#4D8EFF",
  },
  {
    id: "architect",
    d: "M 1520 230 C 1440 230, 1370 360, 1290 360",
    start: { x: 1520, y: 230 },
    end: { x: 1290, y: 360 },
    gradId: "cyanGlowGrad",
    accentColor: "#22d3ee",
  },
  {
    id: "coder",
    d: "M 1580 515 C 1460 515, 1390 440, 1290 440",
    start: { x: 1580, y: 515 },
    end: { x: 1290, y: 440 },
    gradId: "emeraldGlowGrad",
    accentColor: "#34d399",
  },
  {
    id: "debugger",
    d: "M 1380 780 C 1340 700, 1330 570, 1290 520",
    start: { x: 1380, y: 780 },
    end: { x: 1290, y: 520 },
    gradId: "violetGlowGrad",
    accentColor: "#8b5cf6",
  },
  {
    id: "terminal",
    d: "M 690 780 C 730 700, 720 570, 760 520",
    start: { x: 690, y: 780 },
    end: { x: 760, y: 520 },
    gradId: "amberGlowGrad",
    accentColor: "#f59e0b",
  },
  {
    id: "browser",
    d: "M 525 515 C 620 515, 680 440, 760 440",
    start: { x: 525, y: 515 },
    end: { x: 760, y: 440 },
    gradId: "roseGlowGrad",
    accentColor: "#f43f5e",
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
    color: "#6AD9FF",
  },
  {
    id: "edge-architect-coder",
    from: "architect",
    to: "coder",
    d: "M 1715 305 C 1755 350, 1755 385, 1745 425",
    labelPos: { x: 1795, y: 365 },
    label: "File Manifest",
    color: "#34d399",
  },
  {
    id: "edge-coder-terminal",
    from: "coder",
    to: "terminal",
    d: "M 1580 565 C 1340 695, 970 745, 690 805",
    labelPos: { x: 1125, y: 702 },
    label: "Source Files",
    color: "#f59e0b",
  },
  {
    id: "edge-terminal-debugger",
    from: "terminal",
    to: "debugger",
    d: "M 690 845 C 920 900, 1150 900, 1380 845",
    labelPos: { x: 1035, y: 904 },
    label: "Compile Errors",
    color: "#a78bfa",
  },
  {
    id: "edge-debugger-terminal",
    from: "debugger",
    to: "terminal",
    d: "M 1380 810 C 1150 765, 920 765, 690 810",
    labelPos: { x: 1035, y: 760 },
    label: "Patched Files",
    color: "#f59e0b",
  },
  {
    id: "edge-terminal-browser",
    from: "terminal",
    to: "browser",
    d: "M 455 730 C 385 675, 360 645, 360 595",
    labelPos: { x: 345, y: 665 },
    label: "Build Ready",
    color: "#fb7185",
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
          <stop offset="0%" stopColor="#4D8EFF" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#6AD9FF" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id="emeraldGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="cyanGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="amberGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="violetGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="roseGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#fb7185" stopOpacity="0.4" />
        </linearGradient>
        <filter id="glowFilter" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
        <marker
          id="arrow-muted"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="rgba(255,255,255,0.22)" />
        </marker>
        <marker
          id="arrow-active"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#6AD9FF" />
        </marker>
        <marker
          id="arrow-completed"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="rgba(52, 211, 153, 0.55)" />
        </marker>
      </defs>

      {/* 1. Directional Pipeline Handoff Edges (Agent-to-Agent) */}
      {PIPELINE_EDGES.map((edge) => {
        const fromStatus = agents[edge.from].status;
        const toStatus = agents[edge.to].status;
        const isTransferring =
          isRunning &&
          activeTransfer?.from === edge.from &&
          activeTransfer?.to === edge.to;
        const isCompletedPath =
          fromStatus === "COMPLETED" &&
          (toStatus === "COMPLETED" || isActiveStatus(toStatus));
        const isSelectedPath =
          selectedAgentId === edge.from || selectedAgentId === edge.to;

        const stroke = isTransferring
          ? edge.color
          : isCompletedPath
          ? "rgba(52, 211, 153, 0.35)"
          : isSelectedPath
          ? "rgba(106, 217, 255, 0.32)"
          : "rgba(255, 255, 255, 0.08)";

        const markerEnd = isTransferring
          ? "url(#arrow-active)"
          : isCompletedPath
          ? "url(#arrow-completed)"
          : "url(#arrow-muted)";

        return (
          <g key={edge.id}>
            <path
              id={edge.id}
              d={edge.d}
              fill="none"
              stroke={stroke}
              strokeWidth={isTransferring ? 2.5 : isSelectedPath ? 1.8 : 1.2}
              strokeDasharray={isTransferring ? undefined : "4 5"}
              className={isTransferring ? "connector-transfer" : ""}
              markerEnd={markerEnd}
              filter={isTransferring ? "url(#glowFilter)" : undefined}
            />

            {/* Real-time transfer particle ONLY when an actual handoff is happening */}
            {isTransferring && (
              <>
                <circle r="4.5" fill={edge.color} filter="url(#glowFilter)">
                  <animateMotion dur="1.1s" repeatCount="indefinite">
                    <mpath href={`#${edge.id}`} />
                  </animateMotion>
                </circle>
                <g transform={`translate(${edge.labelPos.x}, ${edge.labelPos.y})`}>
                  <rect
                    x="-56"
                    y="-12"
                    width="112"
                    height="24"
                    rx="12"
                    fill="#0D111A"
                    stroke={edge.color}
                    strokeOpacity="0.65"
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

      {/* 2. Hub-and-Spoke Command Connections (Central Panel <-> Agents) */}
      {HUB_LINES.map((line) => {
        const status = agents[line.id].status;
        const active = isRunning && isActiveStatus(status);
        const completed = status === "COMPLETED";
        const failed = status === "FAILED";
        const selected = selectedAgentId === line.id;

        const stroke = active
          ? `url(#${line.gradId})`
          : failed
          ? "rgba(239, 68, 68, 0.65)"
          : completed
          ? line.accentColor
          : selected
          ? "rgba(255, 255, 255, 0.35)"
          : "rgba(255, 255, 255, 0.12)";

        const strokeOpacity = completed && !selected ? 0.55 : 1;

        return (
          <g key={line.id}>
            <path
              id={`hub-${line.id}`}
              d={line.d}
              fill="none"
              className={active ? "connector-pulse" : ""}
              stroke={stroke}
              strokeOpacity={strokeOpacity}
              strokeWidth={active ? 3 : selected ? 2.4 : 1.6}
              filter={active ? "url(#glowFilter)" : undefined}
            />
            {active && (
              <circle r="3.5" fill={line.accentColor} filter="url(#glowFilter)">
                <animateMotion dur="1.4s" repeatCount="indefinite">
                  <mpath href={`#hub-${line.id}`} />
                </animateMotion>
              </circle>
            )}
            <circle
              cx={line.start.x}
              cy={line.start.y}
              r={selected || active ? 4.5 : 3.5}
              fill={failed ? "#ef4444" : line.accentColor}
              fillOpacity={status === "IDLE" && !selected ? 0.5 : 1}
            />
            <circle
              cx={line.end.x}
              cy={line.end.y}
              r="4"
              fill={
                active
                  ? "#6AD9FF"
                  : failed
                  ? "#ef4444"
                  : completed
                  ? line.accentColor
                  : "rgba(255,255,255,0.35)"
              }
            />
          </g>
        );
      })}
    </svg>
  );
}
