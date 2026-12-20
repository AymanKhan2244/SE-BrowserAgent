export type AgentStatus =
  | "IDLE"
  | "QUEUED"
  | "ACTIVE"
  | "THINKING"
  | "COMMUNICATING"
  | "COMPLETED"
  | "FAILED"
  | "PAUSED";

export type AgentId =
  | "planner"
  | "architect"
  | "coder"
  | "debugger"
  | "terminal"
  | "browser";

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface AgentState {
  status: AgentStatus;
  thought: string;
  currentTask: string;
  data: any;
  logs: string[];
  inputReceived: any;
  outputGenerated: any;
  startedAt?: number;
  completedAt?: number;
  durationMs?: number;
  tokenUsage?: number;
  progress?: number;
  error?: string;
}

export interface ExecutionEvent {
  id: string;
  timestamp: number;
  agent?: AgentId;
  type: "system" | "start" | "log" | "transfer" | "complete" | "error" | "paused";
  message: string;
}

export interface ActiveTransfer {
  from: AgentId | "command";
  to: AgentId | "command";
  label: string;
  startedAt: number;
}

export interface AgentMetadata {
  id: AgentId;
  name: string;
  shortName: string;
  role: string;
  description: string;
  accent: "blue" | "cyan" | "emerald" | "violet" | "amber" | "rose";
  position: {
    left: number;
    top: number;
    width: number;
  };
  connectedFrom: (AgentId | "command")[];
  connectedTo: (AgentId | "command")[];
}

export const AGENT_ORDER: AgentId[] = [
  "planner",
  "architect",
  "coder",
  "terminal",
  "debugger",
  "browser",
];

export const AGENT_METADATA: Record<AgentId, AgentMetadata> = {
  planner: {
    id: "planner",
    name: "Planner Agent",
    shortName: "Planner",
    role: "Requirements & Stack",
    description: "Parses user directives into a structured technical specification and feature list.",
    accent: "blue",
    position: { left: 260, top: 130, width: 320 },
    connectedFrom: ["command"],
    connectedTo: ["architect"],
  },
  architect: {
    id: "architect",
    name: "Architect Agent",
    shortName: "Architect",
    role: "Manifest & DAG Design",
    description: "Designs the file manifest, dependency DAG, entrypoint, and execution commands.",
    accent: "cyan",
    position: { left: 1520, top: 130, width: 320 },
    connectedFrom: ["planner"],
    connectedTo: ["coder"],
  },
  coder: {
    id: "coder",
    name: "Coding Agent",
    shortName: "Coder",
    role: "Full-Stack Synthesis",
    description: "Generates production-ready source files in topological dependency order.",
    accent: "emerald",
    position: { left: 1580, top: 425, width: 330 },
    connectedFrom: ["architect"],
    connectedTo: ["terminal"],
  },
  debugger: {
    id: "debugger",
    name: "Debugger Agent",
    shortName: "Debugger",
    role: "AST & Self-Healing",
    description: "Inspects compile errors and cross-file contracts to patch broken modules.",
    accent: "violet",
    position: { left: 1380, top: 730, width: 320 },
    connectedFrom: ["terminal"],
    connectedTo: ["terminal"],
  },
  terminal: {
    id: "terminal",
    name: "Terminal Agent",
    shortName: "Terminal",
    role: "Sandbox & Build Check",
    description: "Installs dependencies in an isolated sandbox and runs compilation checks.",
    accent: "amber",
    position: { left: 370, top: 730, width: 320 },
    connectedFrom: ["coder", "debugger"],
    connectedTo: ["debugger", "browser"],
  },
  browser: {
    id: "browser",
    name: "Browser Agent",
    shortName: "Browser",
    role: "Playwright E2E Verify",
    description: "Launches the generated app and executes headless Chromium smoke tests.",
    accent: "rose",
    position: { left: 205, top: 425, width: 320 },
    connectedFrom: ["terminal"],
    connectedTo: ["command"],
  },
};

export const createInitialAgents = (mode: "IDLE" | "QUEUED" = "IDLE"): Record<AgentId, AgentState> => ({
  planner: {
    status: mode,
    thought: "Ready to parse prompt and generate technical specification",
    currentTask: "Awaiting task directive",
    data: null,
    logs: [],
    inputReceived: null,
    outputGenerated: null,
  },
  architect: {
    status: mode,
    thought: "Ready to design system manifest and dependency graph",
    currentTask: "Awaiting planner specification",
    data: null,
    logs: [],
    inputReceived: null,
    outputGenerated: null,
  },
  coder: {
    status: mode,
    thought: "Ready to synthesize full-stack source files",
    currentTask: "Awaiting architect manifest",
    data: null,
    logs: [],
    inputReceived: null,
    outputGenerated: null,
  },
  debugger: {
    status: mode,
    thought: "Standby for AST static analysis and self-healing",
    currentTask: "Triggered if build checks fail",
    data: null,
    logs: [],
    inputReceived: null,
    outputGenerated: null,
  },
  terminal: {
    status: mode,
    thought: "Ready to install dependencies and compile-check",
    currentTask: "Awaiting generated source files",
    data: null,
    logs: [],
    inputReceived: null,
    outputGenerated: null,
  },
  browser: {
    status: mode,
    thought: "Ready for Playwright headless DOM verification",
    currentTask: "Awaiting build verification",
    data: null,
    logs: [],
    inputReceived: null,
    outputGenerated: null,
  },
});

export function formatDuration(ms?: number): string {
  if (!ms || ms < 0) return "—";
  if (ms < 1000) return `${ms}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.floor(secs % 60);
  return `${mins}m ${rem}s`;
}
