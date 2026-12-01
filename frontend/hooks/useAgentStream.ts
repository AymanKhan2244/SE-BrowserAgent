"use client";

import { useState, useRef, useEffect, useCallback } from "react";

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface AgentState {
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
  thought: string;
  data: any;
  logs: string[];
}

const DEFAULT_AGENTS: Record<string, AgentState> = {
  planner: { status: "QUEUED", thought: "", data: null, logs: [] },
  architect: { status: "QUEUED", thought: "", data: null, logs: [] },
  coder: { status: "QUEUED", thought: "", data: null, logs: [] },
  debugger: { status: "QUEUED", thought: "", data: null, logs: [] },
  terminal: { status: "QUEUED", thought: "", data: null, logs: [] },
  browser: { status: "QUEUED", thought: "", data: null, logs: [] },
};

const INITIAL_THOUGHTS: Record<string, string> = {
  planner: "Analyzing project requirements...",
  architect: "Designing component manifest...",
  coder: "Generating React & TypeScript code...",
  debugger: "Reviewing code syntax and AST...",
  terminal: "Resolving dependencies and build...",
  browser: "Executing Playwright E2E smoke tests...",
};

export interface StreamParams {
  mode?: string;
  techStack?: string;
  browserTests?: string;
  autoFix?: string;
}

export function useAgentStream(apiBase: string) {
  const [isRunning, setIsRunning] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [pipelineComplete, setPipelineComplete] = useState(false);
  const [agents, setAgents] = useState<Record<string, AgentState>>({ ...DEFAULT_AGENTS });
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [files, setFiles] = useState<GeneratedFile[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tokenCount, setTokenCount] = useState(0);

  const timerRef = useRef<any>(null);
  const startTimeRef = useRef<number>(0);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, []);

  const fetchFiles = useCallback(
    async (sid: string) => {
      try {
        const res = await fetch(`${apiBase}/api/forge/${sid}/files`);
        if (res.ok) {
          const data = await res.json();
          setFiles(data.files || []);
          setSessionId(sid);
          setPipelineComplete(true);
          setAgents((prev) => {
            const next = { ...prev };
            Object.keys(next).forEach((k) => {
              next[k] = { ...next[k], status: "DONE" };
            });
            return next;
          });
        }
      } catch (e) {
        console.error("Failed to load session files", e);
      }
    },
    [apiBase]
  );

  const startStream = useCallback(
    (queryText: string, params?: StreamParams) => {
      if (!queryText.trim() || isRunning) return;

      setIsRunning(true);
      setPipelineComplete(false);
      setFiles([]);
      setTerminalLogs([]);
      setTokenCount(0);
      setElapsedMs(0);

      // Reset agents with initial thoughts
      const resetAgents: Record<string, AgentState> = {};
      for (const key of Object.keys(DEFAULT_AGENTS)) {
        resetAgents[key] = {
          status: "QUEUED",
          thought: INITIAL_THOUGHTS[key] || "",
          data: null,
          logs: [],
        };
      }
      setAgents(resetAgents);

      startTimeRef.current = Date.now();
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, 200);

      // Build SSE URL with all params
      const urlParams = new URLSearchParams({ query: queryText });
      if (params?.mode) urlParams.set("mode", params.mode);
      if (params?.techStack) urlParams.set("tech_stack", params.techStack);
      if (params?.browserTests) urlParams.set("browser_tests", params.browserTests);
      if (params?.autoFix) urlParams.set("auto_fix", params.autoFix);

      const sseUrl = `${apiBase}/api/forge/stream?${urlParams.toString()}`;
      const eventSource = new EventSource(sseUrl);
      eventSourceRef.current = eventSource;

      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === "session") {
            setSessionId(payload.session_id);
          } else if (payload.type === "agent_start") {
            const agentKey = payload.agent;
            setAgents((prev) => ({
              ...prev,
              [agentKey]: { ...prev[agentKey], status: "RUNNING" },
            }));
          } else if (payload.type === "agent_log") {
            setTerminalLogs((prev) => [...prev, payload.text]);
            setTokenCount((prev) => prev + Math.floor(payload.text.length / 4) + 12);
          } else if (payload.type === "agent_complete") {
            const agentKey = payload.agent;
            setAgents((prev) => ({
              ...prev,
              [agentKey]: {
                ...prev[agentKey],
                status: "DONE",
                data: payload.data,
              },
            }));
          } else if (payload.type === "pipeline_complete") {
            setPipelineComplete(true);
            setIsRunning(false);
            if (timerRef.current) clearInterval(timerRef.current);

            const sid = payload.session_id;
            if (sid) {
              setSessionId(sid);
              fetchFiles(sid);
            }
            eventSource.close();
          } else if (payload.type === "error") {
            setTerminalLogs((prev) => [...prev, `[ERROR] ${payload.message}`]);
            setIsRunning(false);
            if (timerRef.current) clearInterval(timerRef.current);
            eventSource.close();
          } else if (payload.type === "done") {
            setIsRunning(false);
            if (timerRef.current) clearInterval(timerRef.current);
            eventSource.close();
          }
        } catch (err) {
          console.error("SSE parse error", err);
        }
      };

      eventSource.onerror = (err) => {
        console.error("SSE Connection error", err);
        setIsRunning(false);
        if (timerRef.current) clearInterval(timerRef.current);
        eventSource.close();
      };
    },
    [apiBase, isRunning, fetchFiles]
  );

  const stopStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setIsRunning(false);
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  return {
    startStream,
    stopStream,
    isRunning,
    sessionId,
    setSessionId,
    agents,
    terminalLogs,
    files,
    setFiles,
    pipelineComplete,
    previewUrl,
    setPreviewUrl,
    elapsedMs,
    tokenCount,
    fetchFiles,
  };
}
