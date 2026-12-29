"use client";

import React, { useState, useEffect, useRef, Suspense, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Play,
  Square,
  Plus,
  Minus,
  Eye,
  Trash2,
  Cloud,
  HelpCircle,
  Zap,
  ChevronDown,
  Terminal,
  FileCode,
  Globe,
  Download,
  ExternalLink,
  ChevronRight,
  Copy,
  Check,
  Activity,
  Paperclip,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import {
  AGENT_METADATA,
  AGENT_ORDER,
  ActiveTransfer,
  AgentId,
  AgentState,
  ExecutionEvent,
  GeneratedFile,
  createInitialAgents,
} from "../../components/workspace/types";
import AgentNodeCard from "../../components/workspace/AgentNodeCard";
import CanvasConnections from "../../components/workspace/CanvasConnections";
import AgentInspectorPanel from "../../components/workspace/AgentInspectorPanel";
import ExecutionMonitor from "../../components/workspace/ExecutionMonitor";

// Resolve API base: empty string = same origin (works when FastAPI serves the static export).
// In Next.js dev mode, next.config.js rewrites /api/* → FastAPI, so this still works.
const API_BASE =
  typeof window !== "undefined" && window.location.port === "3000"
    ? "http://localhost:8000"
    : "";

const TRANSFER_LABELS: Record<string, string> = {
  "planner->architect": "PRD & Tech Spec",
  "architect->coder": "File Manifest",
  "coder->terminal": "Source Files",
  "terminal->debugger": "Compile Errors",
  "debugger->terminal": "Patched Files",
  "terminal->browser": "Build Ready",
};

function detectAgentFromLog(text: string): AgentId | null {
  const upper = text.toUpperCase();
  if (upper.startsWith("[PLANNER]")) return "planner";
  if (upper.startsWith("[ARCHITECT]")) return "architect";
  if (upper.startsWith("[CODER]")) return "coder";
  if (upper.startsWith("[DEBUGGER]")) return "debugger";
  if (upper.startsWith("[TERMINAL]") || upper.startsWith("[SAVER]")) return "terminal";
  if (upper.startsWith("[BROWSER]")) return "browser";
  return null;
}

function WorkspaceCanvas() {
  const searchParams = useSearchParams();

  const queryParam = searchParams.get("query") || "";
  const sessionIdParam = searchParams.get("session_id") || "";

  // Prompt & Execution State
  const [prompt, setPrompt] = useState(queryParam || "");
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [attachedFileContent, setAttachedFileContent] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(sessionIdParam || null);
  const [projectName, setProjectName] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [pipelineComplete, setPipelineComplete] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState("GPT-OSS 120B");
  const [showModelMenu, setShowModelMenu] = useState(false);

  // Inspector & Secondary View Modes
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId | null>(null);
  const [activeOverlay, setActiveOverlay] = useState<"none" | "steps" | "code" | "preview">("none");
  const [selectedFileIndex, setSelectedFileIndex] = useState<number>(0);
  const [files, setFiles] = useState<GeneratedFile[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Telemetry & Logs
  const [elapsedMs, setElapsedMs] = useState(0);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    "[SYSTEM] Multi-agent orchestration engine initialized.",
    "[SYSTEM] Ready to dispatch task directives to LangGraph pipeline.",
  ]);
  const [events, setEvents] = useState<ExecutionEvent[]>([]);
  const [activeTransfer, setActiveTransfer] = useState<ActiveTransfer | null>(null);
  const [currentStepText, setCurrentStepText] = useState(
    "Ready • Describe what you want to build"
  );

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastCompletedAgentRef = useRef<AgentId | null>(null);
  const activeAgentRef = useRef<AgentId | null>(null);
  const transferTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasAutoStartedRef = useRef<boolean>(false);
  const loadedSessionRef = useRef<string | null>(null);

  // Canvas Viewport State (Zoom & Pan)
  const [zoom, setZoom] = useState(70);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [startPan, setStartPan] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);

  // Help Modal State
  const [showHelpModal, setShowHelpModal] = useState(false);

  // 6 Agents State
  const [agents, setAgents] = useState<Record<AgentId, AgentState>>(() =>
    createInitialAgents("IDLE")
  );

  const pushEvent = useCallback(
    (type: ExecutionEvent["type"], message: string, agent?: AgentId) => {
      setEvents((prev) => [
        ...prev.slice(-49),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: Date.now(),
          agent,
          type,
          message,
        },
      ]);
    },
    []
  );

  // Auto-scroll terminal log
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [terminalLogs]);

  // Escape key closes inspector or overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showHelpModal) setShowHelpModal(false);
        else if (activeOverlay !== "none") setActiveOverlay("none");
        else if (selectedAgentId) setSelectedAgentId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showHelpModal, activeOverlay, selectedAgentId]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  // Cleanup EventSource and timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (transferTimeoutRef.current) clearTimeout(transferTimeoutRef.current);
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, []);

  const fetchExistingSession = useCallback(async (sid: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/forge/${sid}/files`);
      if (res.ok) {
        const data = await res.json();
        const loadedFiles: GeneratedFile[] = data.files || [];
        setFiles(loadedFiles);
        setSessionId(sid);
        setProjectName(sid);
        setPipelineComplete(true);
        setCurrentStepText(
          `Project ${sid} loaded (${loadedFiles.length} files synthesized)`
        );
        setTerminalLogs([
          `[SYSTEM] Session loaded: "${sid}"`,
          `[SYSTEM] Found ${loadedFiles.length} synthesized project files.`,
          `[SYSTEM] Ready for code inspection or sandbox preview.`,
        ]);
        setAgents((prev) => {
          const next = { ...prev };
          (["planner", "architect", "coder", "terminal", "browser"] as AgentId[]).forEach(
            (k) => {
              next[k] = {
                ...next[k],
                status: "COMPLETED",
                currentTask:
                  k === "coder"
                    ? `${loadedFiles.length} files synthesized`
                    : "Completed in session",
              };
            }
          );
          next.debugger = {
            ...next.debugger,
            status: "IDLE",
            currentTask: "No compile errors detected",
          };
          return next;
        });
      }
    } catch (e) {
      console.error("Failed to load session files", e);
    }
  }, []);

  // Load existing session once if session_id is provided in URL
  useEffect(() => {
    if (sessionIdParam && !isRunning && loadedSessionRef.current !== sessionIdParam) {
      loadedSessionRef.current = sessionIdParam;
      if (typeof window !== "undefined") {
        localStorage.setItem("forgeai_session_id", sessionIdParam);
      }
      fetchExistingSession(sessionIdParam);
    }
  }, [sessionIdParam, isRunning, fetchExistingSession]);

  const startPipeline = useCallback(
    (rawQuery: string) => {
      const effectiveQuery = attachedFileContent
        ? `${rawQuery.trim()}\n\nAttached Context (${attachedFileName}):\n${attachedFileContent.slice(0, 4000)}`
        : rawQuery.trim();

      if (!effectiveQuery || isRunning) return;

      setIsRunning(true);
      setIsPaused(false);
      setHasError(false);
      setPipelineComplete(false);
      setFiles([]);
      setPreviewUrl(null);
      setProjectName(null);
      setEvents([]);
      setActiveTransfer(null);
      lastCompletedAgentRef.current = null;
      activeAgentRef.current = "planner";
      setTerminalLogs([`[USER] Task initiated: "${rawQuery.trim()}"`]);
      setElapsedMs(0);
      setSelectedFileIndex(0);
      setCurrentStepText("Planner Agent analyzing requirements...");

      const now = Date.now();
      const initial = createInitialAgents("QUEUED");
      initial.planner = {
        ...initial.planner,
        status: "ACTIVE",
        currentTask: "Analyzing project requirements & stack...",
        inputReceived: effectiveQuery,
        startedAt: now,
        logs: ["[PLANNER] Analyzing prompt..."],
      };
      setAgents(initial);
      pushEvent("start", "Planner Agent started analyzing requirements", "planner");

      startTimeRef.current = now;
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, 200);

      const params = new URLSearchParams({ query: effectiveQuery });
      const mode = searchParams.get("mode");
      const techStack =
        searchParams.get("techStack") || searchParams.get("tech_stack");
      const browserTests =
        searchParams.get("browserTests") || searchParams.get("browser_tests");
      const autoFix =
        searchParams.get("autoFix") || searchParams.get("auto_fix");
      if (mode) params.set("mode", mode);
      if (techStack) params.set("tech_stack", techStack);
      if (browserTests) params.set("browser_tests", browserTests);
      if (autoFix) params.set("auto_fix", autoFix);

      const sseUrl = `${API_BASE}/api/forge/stream?${params.toString()}`;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
      const eventSource = new EventSource(sseUrl, { withCredentials: true });
      eventSourceRef.current = eventSource;

      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === "session") {
            setSessionId(payload.session_id);
            loadedSessionRef.current = payload.session_id;
            if (typeof window !== "undefined") {
              localStorage.setItem("forgeai_session_id", payload.session_id);
            }
            pushEvent("system", `Session ${payload.session_id} initialized`);
          } else if (payload.type === "agent_start") {
            const agentKey = payload.agent as AgentId;
            if (!AGENT_METADATA[agentKey]) return;

            const prevAgent = lastCompletedAgentRef.current;
            const transferKey = prevAgent ? `${prevAgent}->${agentKey}` : "";
            const transferLabel = TRANSFER_LABELS[transferKey];

            if (prevAgent && transferLabel) {
              setActiveTransfer({
                from: prevAgent,
                to: agentKey,
                label: transferLabel,
                startedAt: Date.now(),
              });
              pushEvent(
                "transfer",
                `${AGENT_METADATA[prevAgent].shortName} → ${AGENT_METADATA[agentKey].shortName}: ${transferLabel}`,
                agentKey
              );
              if (transferTimeoutRef.current) clearTimeout(transferTimeoutRef.current);
              transferTimeoutRef.current = setTimeout(() => {
                setActiveTransfer((curr) =>
                  curr?.to === agentKey ? null : curr
                );
              }, 2200);
            }

            activeAgentRef.current = agentKey;
            setCurrentStepText(`${AGENT_METADATA[agentKey].name} executing...`);
            pushEvent("start", `${AGENT_METADATA[agentKey].name} started`, agentKey);

            setAgents((prev) => {
              const upstreamOutput = prevAgent
                ? prev[prevAgent]?.outputGenerated ?? prev[prevAgent]?.data
                : null;
              return {
                ...prev,
                [agentKey]: {
                  ...prev[agentKey],
                  status: agentKey === "planner" || agentKey === "architect" ? "THINKING" : "ACTIVE",
                  startedAt: Date.now(),
                  currentTask: `Running ${AGENT_METADATA[agentKey].role.toLowerCase()}...`,
                  inputReceived: upstreamOutput ?? prev[agentKey].inputReceived,
                  error: undefined,
                },
              };
            });
          } else if (payload.type === "agent_log") {
            const text: string = payload.text || "";
            setTerminalLogs((prev) => [...prev, text]);
            const cleanText = text.replace(/\[.*?\]\s*/, "").trim();
            if (cleanText) {
              setCurrentStepText(cleanText);
            }

            const targetAgent =
              detectAgentFromLog(text) || activeAgentRef.current;
            if (targetAgent && AGENT_METADATA[targetAgent]) {
              const estTokens = Math.max(4, Math.floor(text.length / 4));
              setAgents((prev) => {
                const curr = prev[targetAgent];
                const nextLogs = [...curr.logs, text];

                // Real progress for Coding Agent based on planned files count
                let nextProgress = curr.progress;
                if (targetAgent === "coder" && text.trim().startsWith("✓")) {
                  const plannedCount = prev.architect.data?.files_count;
                  const synthesizedSoFar = nextLogs.filter((l) =>
                    l.trim().startsWith("✓")
                  ).length;
                  if (plannedCount && plannedCount > 0) {
                    nextProgress = Math.min(
                      99,
                      Math.round((synthesizedSoFar / plannedCount) * 100)
                    );
                  }
                }

                return {
                  ...prev,
                  [targetAgent]: {
                    ...curr,
                    logs: nextLogs,
                    currentTask: cleanText || curr.currentTask,
                    tokenUsage: (curr.tokenUsage || 0) + estTokens,
                    progress: nextProgress,
                  },
                };
              });
            }
          } else if (payload.type === "agent_complete") {
            const agentKey = payload.agent as AgentId;
            if (!AGENT_METADATA[agentKey]) return;

            const isSuccess = payload.data?.success !== false;
            const nowDone = Date.now();
            lastCompletedAgentRef.current = agentKey;

            if (agentKey === "planner" && payload.data?.project_name) {
              setProjectName(payload.data.project_name);
            }

            pushEvent(
              isSuccess ? "complete" : "error",
              `${AGENT_METADATA[agentKey].name} ${isSuccess ? "completed" : "failed"}`,
              agentKey
            );

            setAgents((prev) => {
              const curr = prev[agentKey];
              const durationMs = curr.startedAt
                ? nowDone - curr.startedAt
                : undefined;
              return {
                ...prev,
                [agentKey]: {
                  ...curr,
                  status: isSuccess ? "COMPLETED" : "FAILED",
                  completedAt: nowDone,
                  durationMs,
                  data: payload.data,
                  outputGenerated: payload.data,
                  progress: isSuccess ? 100 : curr.progress,
                  currentTask: isSuccess
                    ? "Completed successfully"
                    : "Execution check failed",
                  error: !isSuccess
                    ? curr.logs.find((l) => l.includes("⚠")) ||
                      "Verification failed — check logs"
                    : undefined,
                },
              };
            });
          } else if (payload.type === "pipeline_complete") {
            setPipelineComplete(true);
            setIsRunning(false);
            setActiveTransfer(null);
            activeAgentRef.current = null;
            setCurrentStepText("Pipeline complete! All active stages finished.");
            pushEvent("complete", "Pipeline complete");
            if (timerRef.current) clearInterval(timerRef.current);

            if (payload.data?.project_name) {
              setProjectName(payload.data.project_name);
            }

            const sid = payload.session_id;
            if (sid) {
              setSessionId(sid);
              fetch(`${API_BASE}/api/forge/${sid}/files`)
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                  if (d?.files) setFiles(d.files);
                })
                .catch(() => {});
            }
            eventSource.close();
          } else if (payload.type === "error") {
            const errMsg = payload.message || "Unknown pipeline error";
            setTerminalLogs((prev) => [...prev, `[ERROR] ${errMsg}`]);
            setCurrentStepText(`Error: ${errMsg}`);
            setIsRunning(false);
            setHasError(true);
            setActiveTransfer(null);
            pushEvent("error", errMsg, activeAgentRef.current || undefined);
            if (activeAgentRef.current) {
              const failedKey = activeAgentRef.current;
              setAgents((prev) => ({
                ...prev,
                [failedKey]: {
                  ...prev[failedKey],
                  status: "FAILED",
                  error: errMsg,
                  currentTask: "Execution failed",
                },
              }));
            }
            if (timerRef.current) clearInterval(timerRef.current);
            eventSource.close();
          } else if (payload.type === "done") {
            setIsRunning(false);
            setActiveTransfer(null);
            if (timerRef.current) clearInterval(timerRef.current);
            eventSource.close();
          }
        } catch (err) {
          console.error("SSE parse error", err);
        }
      };

      eventSource.onerror = () => {
        setIsRunning(false);
        setHasError(true);
        setActiveTransfer(null);
        setCurrentStepText("Connection interrupted — retry manually to reconnect");
        if (timerRef.current) clearInterval(timerRef.current);
        eventSource.close();
      };
    },
    [
      attachedFileContent,
      attachedFileName,
      isRunning,
      pushEvent,
      searchParams,
    ]
  );

  // Auto-start once if query is present and session not started (avoids infinite retry loops)
  useEffect(() => {
    if (
      queryParam &&
      !hasAutoStartedRef.current &&
      !isRunning &&
      !sessionId &&
      files.length === 0
    ) {
      hasAutoStartedRef.current = true;
      startPipeline(queryParam);
    }
  }, [queryParam, isRunning, sessionId, files.length, startPipeline]);

  const handleStopPipeline = () => {
    setIsRunning(false);
    setIsPaused(true);
    setActiveTransfer(null);
    if (timerRef.current) clearInterval(timerRef.current);
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setAgents((prev) => {
      const next = { ...prev };
      AGENT_ORDER.forEach((id) => {
        const s = next[id].status;
        if (s === "ACTIVE" || s === "THINKING" || s === "COMMUNICATING") {
          next[id] = {
            ...next[id],
            status: "PAUSED",
            currentTask: "Execution paused by operator",
          };
        }
      });
      return next;
    });
    setCurrentStepText("Execution paused by operator.");
    setTerminalLogs((prev) => [...prev, "[SYSTEM] Task paused/stopped by user."]);
    pushEvent("paused", "Execution paused by operator");
  };

  const handleLaunchPreview = async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`${API_BASE}/api/forge/${sessionId}/preview`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        setPreviewUrl(`${API_BASE}${data.preview_url}`);
        setActiveOverlay("preview");
      }
    } catch (e) {
      console.error("Failed to launch preview", e);
    }
  };

  const handleDownloadZip = () => {
    if (!sessionId) return;
    window.location.href = `${API_BASE}/api/forge/${sessionId}/download`;
  };

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setAttachedFileName(file.name);
      setAttachedFileContent(String(reader.result || ""));
    };
    reader.readAsText(file);
  };

  // Zoom and Pan Handlers
  const handleZoomIn = () => setZoom((z) => Math.min(z + 10, 150));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 10, 40));
  const handleResetZoom = () => {
    setZoom(70);
    setPan({ x: 0, y: 0 });
  };
  const handleClearPrompt = () => {
    if (isRunning) return;
    setPrompt("");
    setAttachedFileName(null);
    setAttachedFileContent(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 5 : -5;
      setZoom((z) => Math.min(150, Math.max(40, z + delta)));
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest(".interactive-card")) return;
    setIsPanning(true);
    setStartPan({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    setPan({ x: e.clientX - startPan.x, y: e.clientY - startPan.y });
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  const handleTriggerDebugger = useCallback(
    (failedAgentId: AgentId) => {
      const failedAgent = agents[failedAgentId];
      const failedMeta = AGENT_METADATA[failedAgentId];
      const errMsg =
        failedAgent?.error ||
        failedAgent?.currentTask ||
        "Execution error detected";

      const transferLabel =
        failedAgentId === "terminal"
          ? "Compile Errors"
          : `${failedMeta.shortName} Error`;

      setActiveTransfer({
        from: failedAgentId,
        to: "debugger",
        label: transferLabel,
        startedAt: Date.now(),
      });
      if (transferTimeoutRef.current) clearTimeout(transferTimeoutRef.current);
      transferTimeoutRef.current = setTimeout(() => {
        setActiveTransfer((curr) => (curr?.to === "debugger" ? null : curr));
      }, 3200);

      setAgents((prev) => {
        const dbg = prev.debugger;
        const nextLogs = [
          ...dbg.logs,
          `[DEBUGGER] Invoked for ${failedMeta.name} failure`,
          `[DEBUGGER] Context: ${errMsg}`,
        ];
        return {
          ...prev,
          debugger: {
            ...dbg,
            status: "ACTIVE",
            startedAt: Date.now(),
            currentTask: `Analyzing error from ${failedMeta.shortName}...`,
            inputReceived: {
              source_agent: failedAgentId,
              error: errMsg,
              recent_logs: failedAgent?.logs.slice(-15) || [],
            },
            logs: nextLogs,
            error: undefined,
          },
        };
      });

      setTerminalLogs((prev) => [
        ...prev,
        `[DEBUGGER] Triggered from ${failedMeta.name} error: ${errMsg}`,
      ]);
      pushEvent(
        "transfer",
        `${failedMeta.shortName} → Debugger: ${errMsg}`,
        "debugger"
      );
      setCurrentStepText(
        `Debugger Agent analyzing error from ${failedMeta.name}...`
      );
      setSelectedAgentId("debugger");

      if (!isRunning) {
        setPrompt(
          `Debug and fix the ${failedMeta.name} error: ${errMsg}`.slice(0, 500)
        );
      }
    },
    [agents, isRunning, pushEvent]
  );

  const completedAgentsCount = AGENT_ORDER.filter(
    (id) => agents[id].status === "COMPLETED"
  ).length;
  const activeAgentCount = AGENT_ORDER.filter((id) => {
    const s = agents[id].status;
    return s === "ACTIVE" || s === "THINKING" || s === "COMMUNICATING";
  }).length;
  const failedAgentsCount = AGENT_ORDER.filter(
    (id) => agents[id].status === "FAILED"
  ).length;

  const commandPanel = (
    <>
      {/* Top Status Pill */}
      <div className="flex justify-center mb-[-12px] relative z-30">
        <div
          className={`px-3.5 py-0.5 rounded-full glass-pill text-[11px] font-medium shadow-md flex items-center gap-2 ${
            activeAgentCount > 0 || isRunning
              ? "text-blue-200 border-blue-400/40"
              : failedAgentsCount > 0
              ? "text-rose-200 border-rose-400/35"
              : "text-slate-300"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              activeAgentCount > 0 || isRunning
                ? "bg-blue-400 animate-pulse shadow-[0_0_8px_#60a5fa]"
                : failedAgentsCount > 0
                ? "bg-rose-400 shadow-[0_0_8px_#fb7185]"
                : pipelineComplete
                ? "bg-emerald-400"
                : "bg-slate-400"
            }`}
          />
          <span>
            {activeAgentCount > 0 || isRunning
              ? `${completedAgentsCount}/6 done · ${activeAgentCount} running${
                  failedAgentsCount > 0 ? ` · ${failedAgentsCount} error` : ""
                }`
              : failedAgentsCount > 0
              ? `${completedAgentsCount}/6 done · ${failedAgentsCount} error`
              : pipelineComplete
              ? `${completedAgentsCount}/6 done · ready`
              : "6 agents standby"}
          </span>
        </div>
      </div>

      {/* Main Command Panel */}
      <div
        className={`rounded-[24px] md:rounded-[28px] glass-command-panel p-4 md:p-5 text-white relative transition-all duration-300 ${
          isRunning
            ? "ring-1 ring-blue-400/45 shadow-[0_0_50px_-10px_rgba(77,142,255,0.35)]"
            : "hover:border-white/20"
        }`}
      >
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              startPipeline(prompt);
            }
          }}
          disabled={isRunning}
          rows={3}
          placeholder="Describe the application or system to engineer... (Enter to dispatch)"
          className={`w-full bg-transparent border-0 text-[14px] md:text-[14.5px] leading-relaxed text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-0 resize-none font-normal ${
            isRunning ? "opacity-75 cursor-not-allowed" : ""
          }`}
        />

        {attachedFileName && (
          <div className="mt-1 mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-400/30 text-[11px] text-blue-200 font-mono">
            <Paperclip className="w-3 h-3" />
            <span className="truncate max-w-[200px]">{attachedFileName}</span>
            {!isRunning && (
              <button
                type="button"
                onClick={() => {
                  setAttachedFileName(null);
                  setAttachedFileContent(null);
                }}
                className="hover:text-white ml-1"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        <div className="mt-2 mb-3 md:mb-4 px-3 md:px-3.5 py-2 rounded-2xl glass-ribbon flex items-center justify-between gap-2 text-xs">
          {isRunning ? (
            <span className="text-blue-200 font-normal truncate min-w-0 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin shrink-0" />
              <span className="truncate">{currentStepText}</span>
            </span>
          ) : pipelineComplete ? (
            <span className="text-emerald-300 font-normal truncate min-w-0 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">Complete — {files.length} files</span>
            </span>
          ) : (
            <span className="text-slate-300 font-normal truncate min-w-0">
              {currentStepText}
            </span>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveOverlay("steps")}
              className="text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium transition-colors"
            >
              <span>Steps</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            {pipelineComplete && (
              <>
                <span className="text-white/20">•</span>
                <button
                  type="button"
                  onClick={() => setActiveOverlay("code")}
                  className="text-emerald-400 hover:text-emerald-300 font-medium transition-colors"
                >
                  Code
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 md:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.json,.py,.ts,.tsx,.js,.yaml,.yml"
              onChange={handleAttachFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={isRunning}
              onClick={() => fileInputRef.current?.click()}
              className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-zinc-300 hover:text-white transition-all active:scale-95 disabled:opacity-50"
              title="Attach specification or context file"
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={isRunning}
              onClick={() =>
                setPrompt(
                  "Build a full-stack FastAPI and HTML/JS task manager with REST endpoints, search filtering, and Playwright smoke tests."
                )
              }
              className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-zinc-300 hover:text-white transition-all active:scale-95 disabled:opacity-50"
              title="Load recommended template"
            >
              <Zap className="w-3.5 h-3.5" />
            </button>

            <div className="relative">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setShowModelMenu(!showModelMenu)}
                className="h-8 px-2.5 md:px-3 rounded-full glass-pill flex items-center gap-1.5 text-xs text-zinc-200 hover:text-white transition-all disabled:opacity-60"
              >
                <span className="font-mono text-[10.5px] md:text-[11px] truncate max-w-[95px] sm:max-w-none">
                  {selectedModel}
                </span>
                <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
              </button>

              {showModelMenu && (
                <div className="absolute left-0 bottom-10 w-48 rounded-2xl glass-panel shadow-2xl py-1.5 z-40 text-xs">
                  {[
                    "GPT-OSS 120B",
                    "Llama 3.3 70B",
                    "GPT-4o Mini",
                    "Claude 3.5 Haiku",
                  ].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setSelectedModel(m);
                        setShowModelMenu(false);
                      }}
                      className={`w-full text-left px-3.5 py-1.5 hover:bg-white/10 flex items-center justify-between ${
                        selectedModel === m
                          ? "text-blue-400 font-semibold"
                          : "text-zinc-300"
                      }`}
                    >
                      <span>{m}</span>
                      {selectedModel === m && <Check className="w-3 h-3" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveOverlay("steps")}
              className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-zinc-300 hover:text-white transition-all active:scale-95"
              title="Open Logs, Code & Preview Drawer"
            >
              <Activity className="w-4 h-4" />
            </button>

            {isRunning ? (
              <button
                type="button"
                onClick={handleStopPipeline}
                className="h-9 px-3.5 rounded-2xl bg-red-500/90 hover:bg-red-500 text-white flex items-center gap-1.5 text-xs font-semibold shadow-[0_0_20px_rgba(239,68,68,0.4)] transition-all active:scale-95"
                title="Stop Execution"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startPipeline(prompt)}
                disabled={!prompt.trim()}
                className="h-9 px-3.5 md:px-4 rounded-2xl bg-white/95 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed text-[#090C12] flex items-center gap-1.5 text-xs font-semibold shadow-[0_0_25px_rgba(255,255,255,0.3)] transition-all active:scale-95"
                title="Run Agent Pipeline"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div
      ref={canvasRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      className={`relative w-full min-h-screen md:h-screen overflow-y-auto md:overflow-hidden select-none canvas-grid ${
        isPanning ? "md:cursor-grabbing" : "md:cursor-grab"
      }`}
    >
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MOBILE RESPONSIVE ORCHESTRATION STACK (< md)                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div className="md:hidden pt-24 pb-20 px-3.5 space-y-4">
        <ExecutionMonitor
          inline
          projectName={projectName}
          sessionId={sessionId}
          isRunning={isRunning}
          isPaused={isPaused}
          pipelineComplete={pipelineComplete}
          hasError={hasError}
          agents={agents}
          events={events}
          elapsedMs={elapsedMs}
          onSelectAgent={(id) => setSelectedAgentId(id)}
          onOpenLogs={() => setActiveOverlay("steps")}
        />

        <div className="w-full interactive-card">{commandPanel}</div>

        <div className="pt-1">
          <div className="flex items-center justify-between px-1 mb-2.5 text-[11px] font-mono uppercase tracking-wider text-slate-300">
            <span>Agent Pipeline ({completedAgentsCount}/6)</span>
            <span className="text-slate-400">Tap card to inspect</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {AGENT_ORDER.map((id) => (
              <AgentNodeCard
                key={`mobile-${id}`}
                inline
                meta={AGENT_METADATA[id]}
                state={agents[id]}
                isSelected={selectedAgentId === id}
                onSelect={(agentId) =>
                  setSelectedAgentId((curr) => (curr === agentId ? null : agentId))
                }
                onTriggerDebugger={handleTriggerDebugger}
                filesCount={files.length}
              />
            ))}
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* DESKTOP ZOOMABLE & PANNABLE CANVAS CONTAINER (md+)                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div
        className="hidden md:block w-full h-full relative transition-transform duration-75 ease-out"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`,
          transformOrigin: "center center",
        }}
      >
        {/* INTELLIGENT SVG CONNECTIONS */}
        <CanvasConnections
          agents={agents}
          selectedAgentId={selectedAgentId}
          activeTransfer={activeTransfer}
          isRunning={isRunning}
        />

        {/* 6 AGENT NODE CARDS */}
        {AGENT_ORDER.map((id) => (
          <AgentNodeCard
            key={id}
            meta={AGENT_METADATA[id]}
            state={agents[id]}
            isSelected={selectedAgentId === id}
            onSelect={(agentId) =>
              setSelectedAgentId((curr) => (curr === agentId ? null : agentId))
            }
            onTriggerDebugger={handleTriggerDebugger}
            filesCount={files.length}
          />
        ))}

        {/* CENTRAL COMMAND INTERFACE */}
        <div className="absolute left-[760px] top-[320px] w-[530px] z-20 interactive-card">
          {commandPanel}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* COMPACT REAL-TIME EXECUTION MONITOR (Desktop Bottom-Left)           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <ExecutionMonitor
        projectName={projectName}
        sessionId={sessionId}
        isRunning={isRunning}
        isPaused={isPaused}
        pipelineComplete={pipelineComplete}
        hasError={hasError}
        agents={agents}
        events={events}
        elapsedMs={elapsedMs}
        onSelectAgent={(id) => setSelectedAgentId(id)}
        onOpenLogs={() => setActiveOverlay("steps")}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* BOTTOM CANVAS FLOATING CONTROLS (Desktop Only)                      */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div className="hidden md:flex fixed bottom-7 left-1/2 -translate-x-1/2 z-30 items-center gap-1.5 px-3 py-1.5 pill-toolbar text-zinc-300 shadow-2xl interactive-card">
        <button
          onClick={handleZoomIn}
          className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors"
          title="Zoom In (+)"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleZoomOut}
          className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors"
          title="Zoom Out (-)"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleResetZoom}
          className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors"
          title="Reset Canvas View"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleClearPrompt}
          disabled={isRunning}
          className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors text-zinc-400 hover:text-red-400 disabled:opacity-40"
          title="Clear directive"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="hidden md:flex fixed bottom-7 right-8 z-30 items-center gap-2.5 px-4 py-1.5 pill-toolbar text-zinc-300 text-xs shadow-2xl interactive-card">
        <span
          className="text-zinc-400 flex items-center gap-1.5"
          title="FastAPI Backend"
        >
          <Cloud className="w-3.5 h-3.5 text-blue-400" />
        </span>

        <span className="text-white/15">|</span>

        <div className="flex items-center gap-1 font-mono text-[11px]">
          <button
            onClick={handleZoomOut}
            className="hover:text-white px-0.5"
            title="Decrease zoom"
          >
            -
          </button>
          <span className="w-9 text-center text-zinc-200">{zoom}%</span>
          <button
            onClick={handleZoomIn}
            className="hover:text-white px-0.5"
            title="Increase zoom"
          >
            +
          </button>
        </div>

        <span className="text-white/15">|</span>

        <button
          onClick={() => setShowHelpModal(true)}
          className="text-zinc-400 hover:text-white transition-colors"
          title="Canvas & Agent Shortcuts"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* SLIDE-OVER AGENT INSPECTOR PANEL                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {selectedAgentId && activeOverlay === "none" && (
        <AgentInspectorPanel
          agentId={selectedAgentId}
          state={agents[selectedAgentId]}
          allAgents={agents}
          onSelectAgent={(id) => setSelectedAgentId(id)}
          onClose={() => setSelectedAgentId(null)}
        />
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* SLIDE-UP OVERLAYS: TERMINAL LOGS, GENERATED CODE & LIVE PREVIEW   */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeOverlay !== "none" && (
        <div className="fixed inset-x-2 md:inset-x-20 bottom-16 md:bottom-20 top-14 md:top-20 z-50 md:z-40 glass-command-panel rounded-[22px] md:rounded-[28px] flex flex-col overflow-hidden animate-fadeSlideIn interactive-card">
          <div className="px-3.5 md:px-6 py-3 md:py-4 border-b border-white/[0.08] flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveOverlay("steps")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                  activeOverlay === "steps"
                    ? "bg-blue-600/30 text-blue-400 border border-blue-500/30"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>Execution Logs</span>
              </button>

              <button
                onClick={() => setActiveOverlay("code")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                  activeOverlay === "code"
                    ? "bg-blue-600/30 text-blue-400 border border-blue-500/30"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <FileCode className="w-3.5 h-3.5" />
                <span>Generated Code ({files.length} files)</span>
              </button>

              <button
                onClick={() => {
                  setActiveOverlay("preview");
                  if (!previewUrl && sessionId) {
                    handleLaunchPreview();
                  }
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                  activeOverlay === "preview"
                    ? "bg-blue-600/30 text-blue-400 border border-blue-500/30"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Sandbox Preview</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {sessionId && (
                <button
                  onClick={handleDownloadZip}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 border border-white/10 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Project</span>
                </button>
              )}

              <button
                onClick={() => setActiveOverlay("none")}
                className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-hidden p-6">
            {activeOverlay === "steps" && (
              <div className="h-full bg-[#080B12] rounded-2xl border border-white/[0.08] p-4 font-mono text-xs overflow-y-auto space-y-1.5 text-zinc-300">
                <div className="text-zinc-500 pb-2 border-b border-white/[0.05] flex justify-between">
                  <span>STREAM: /api/forge/stream</span>
                  <span>{isRunning ? "STATUS: STREAMING" : "STATUS: IDLE"}</span>
                </div>
                {terminalLogs.map((log, idx) => (
                  <div
                    key={idx}
                    className={`leading-relaxed ${
                      log.startsWith("[ERROR]") || log.includes("⚠")
                        ? "text-red-400"
                        : log.startsWith("[PLANNER]")
                        ? "text-blue-400"
                        : log.startsWith("[ARCHITECT]")
                        ? "text-cyan-400"
                        : log.startsWith("[CODER]")
                        ? "text-emerald-400"
                        : log.startsWith("[DEBUGGER]")
                        ? "text-violet-400"
                        : log.startsWith("[TERMINAL]")
                        ? "text-amber-400"
                        : log.startsWith("[BROWSER]")
                        ? "text-rose-400"
                        : "text-zinc-300"
                    }`}
                  >
                    {log}
                  </div>
                ))}
                <div ref={terminalEndRef} />
              </div>
            )}

            {activeOverlay === "code" && (
              <div className="h-full grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3 bg-[#080B12] rounded-2xl border border-white/[0.08] p-3 overflow-y-auto">
                  <div className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-2 px-2">
                    Files ({files.length})
                  </div>
                  {files.length === 0 ? (
                    <div className="text-xs text-zinc-500 p-2">
                      No files synthesized yet. Run agent pipeline first.
                    </div>
                  ) : (
                    files.map((f, i) => (
                      <button
                        key={i}
                        onClick={() => setSelectedFileIndex(i)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono truncate transition-colors flex items-center gap-2 ${
                          selectedFileIndex === i
                            ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                            : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                        }`}
                      >
                        <FileCode className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{f.path}</span>
                      </button>
                    ))
                  )}
                </div>

                <div className="md:col-span-9 bg-[#080B12] rounded-2xl border border-white/[0.08] flex flex-col overflow-hidden">
                  <div className="px-4 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs font-mono text-zinc-400">
                    <span>
                      {files[selectedFileIndex]?.path || "No file selected"}
                    </span>
                    {files[selectedFileIndex] && (
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(
                            files[selectedFileIndex].content
                          );
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300"
                      >
                        {copiedCode ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedCode ? "Copied" : "Copy"}</span>
                      </button>
                    )}
                  </div>
                  <pre className="flex-1 p-4 font-mono text-xs text-zinc-200 overflow-auto leading-relaxed">
                    {files[selectedFileIndex]?.content ||
                      "// Waiting for code synthesis..."}
                  </pre>
                </div>
              </div>
            )}

            {activeOverlay === "preview" && (
              <div className="h-full bg-[#080B12] rounded-2xl border border-white/[0.08] flex flex-col overflow-hidden">
                <div className="px-4 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs text-zinc-400">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Live App Sandbox</span>
                  </div>
                  {previewUrl && (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:text-blue-300 flex items-center gap-1"
                    >
                      <span>Open in new window</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                {previewUrl ? (
                  <iframe
                    src={previewUrl}
                    className="w-full flex-1 border-0 bg-white"
                    title="App Preview"
                  />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-zinc-500">
                    <Globe className="w-12 h-12 mb-3 text-zinc-600" />
                    <p className="text-sm font-medium text-zinc-300">
                      Preview Not Started
                    </p>
                    <p className="text-xs text-zinc-500 max-w-sm mt-1 mb-4">
                      Launch the preview server to inspect your newly synthesized
                      full-stack application.
                    </p>
                    <button
                      onClick={handleLaunchPreview}
                      disabled={!sessionId}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-50"
                    >
                      Start Preview Server
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Help Modal */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-md"
            onClick={() => setShowHelpModal(false)}
          />
          <div className="relative w-full max-w-md bg-[#121622] border border-white/10 rounded-3xl p-6 text-white shadow-2xl z-10 animate-fadeSlideIn">
            <h3 className="text-lg font-semibold mb-2">Agent Canvas Guide</h3>
            <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
              Navigate the autonomous SE Browser Agent orchestration graph:
            </p>
            <div className="space-y-2.5 text-xs text-zinc-300 mb-6">
              <div className="flex justify-between pb-1.5 border-b border-white/[0.05]">
                <span className="text-zinc-400">Inspect Agent Node</span>
                <span className="font-mono text-blue-400">Click any agent card</span>
              </div>
              <div className="flex justify-between pb-1.5 border-b border-white/[0.05]">
                <span className="text-zinc-400">Pan Canvas</span>
                <span className="font-mono text-blue-400">Click &amp; Drag background</span>
              </div>
              <div className="flex justify-between pb-1.5 border-b border-white/[0.05]">
                <span className="text-zinc-400">Zoom In / Out</span>
                <span className="font-mono text-blue-400">Ctrl+Scroll or +/- toolbar</span>
              </div>
              <div className="flex justify-between pb-1.5 border-b border-white/[0.05]">
                <span className="text-zinc-400">Close Inspector / Modal</span>
                <span className="font-mono text-blue-400">Esc</span>
              </div>
            </div>
            <button
              onClick={() => setShowHelpModal(false)}
              className="w-full py-2.5 rounded-xl bg-white text-[#07090D] font-semibold text-xs"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="w-full h-screen flex items-center justify-center text-zinc-400 text-sm">
          Loading Canvas...
        </div>
      }
    >
      <WorkspaceCanvas />
    </Suspense>
  );
}
