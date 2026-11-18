"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAgentStream, type GeneratedFile } from "../../hooks/useAgentStream";
import AgentCard from "../../components/workspace/AgentCard";
import CodeInspector from "../../components/workspace/CodeInspector";
import TerminalDrawer from "../../components/workspace/TerminalDrawer";

const AGENT_ORDER = ["planner", "architect", "coder", "debugger", "terminal", "browser"];

const AGENT_META: Record<string, { icon: string; label: string; description: string }> = {
  planner: { icon: "assignment", label: "01 Planner Agent — Requirements & Stack", description: "Requirements analysis" },
  architect: { icon: "architecture", label: "02 Architect Agent — File Manifest Design", description: "Architecture design" },
  coder: { icon: "code", label: "03 Coding Agent — Code Synthesis", description: "Code generation" },
  debugger: { icon: "bug_report", label: "04 Debugger Agent — AST Self-Healing", description: "Debug & fix" },
  terminal: { icon: "terminal", label: "05 Terminal Agent — Build Check", description: "Build verification" },
  browser: { icon: "open_in_browser", label: "06 Browser Agent — Playwright E2E", description: "E2E testing" },
};

const API_BASE = "http://localhost:8000";

function WorkspaceContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const queryParam = searchParams.get("query") || "";
  const sessionIdParam = searchParams.get("session_id") || "";
  const modeParam = searchParams.get("mode") || "";
  const techStackParam = searchParams.get("techStack") || "";
  const browserTestsParam = searchParams.get("browserTests") || "";
  const autoFixParam = searchParams.get("autoFix") || "";

  const [prompt, setPrompt] = useState(queryParam);
  const [activeViewTab, setActiveViewTab] = useState<"code" | "preview" | "terminal">("code");
  const [selectedFileIndex, setSelectedFileIndex] = useState<number>(0);
  const [isPreviewRunning, setIsPreviewRunning] = useState(false);

  const terminalEndRef = useRef<HTMLDivElement>(null!);

  const {
    startStream,
    stopStream,
    isRunning,
    sessionId,
    setSessionId,
    agents,
    terminalLogs,
    files,
    pipelineComplete,
    previewUrl,
    setPreviewUrl,
    elapsedMs,
    tokenCount,
    fetchFiles,
  } = useAgentStream(API_BASE);

  // Auto-scroll terminal log
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [terminalLogs]);

  // Load existing session if session_id is provided in URL
  useEffect(() => {
    if (sessionIdParam && !isRunning) {
      fetchFiles(sessionIdParam);
    }
  }, [sessionIdParam]);

  // Auto-start if query is present and session not started
  useEffect(() => {
    if (queryParam && !isRunning && !sessionId && files.length === 0) {
      startStream(queryParam, {
        mode: modeParam,
        techStack: techStackParam,
        browserTests: browserTestsParam,
        autoFix: autoFixParam,
      });
    }
  }, [queryParam]);

  const handleLaunchPreview = async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`${API_BASE}/api/forge/${sessionId}/preview`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        setPreviewUrl(`${API_BASE}${data.preview_url}`);
        setIsPreviewRunning(true);
        setActiveViewTab("preview");
      }
    } catch (e) {
      console.error("Failed to launch preview", e);
    }
  };

  const handleStopPreview = async () => {
    if (!sessionId) return;
    try {
      await fetch(`${API_BASE}/api/forge/${sessionId}/preview/stop`, {
        method: "POST",
      });
      setIsPreviewRunning(false);
      setPreviewUrl(null);
    } catch (e) {
      console.error("Failed to stop preview", e);
    }
  };

  const handleDownloadZip = () => {
    if (!sessionId) return;
    window.location.href = `${API_BASE}/api/forge/${sessionId}/download`;
  };

  const completedCount = Object.values(agents).filter((a) => a.status === "DONE").length;
  const progressPct = Math.round((completedCount / 6) * 100);

  return (
    <div className="flex flex-col gap-4">
      {/* Directives Header & Launcher Input */}
      <div className="bg-carbon brutal-border brutal-shadow">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <span className="text-primary-container">▶</span>
            <span>AUTONOMOUS AGENT DIRECTIVE</span>
          </div>
          <span className="text-steel">STRICT SWE PIPELINE // FASTAPI SSE</span>
        </div>
        <div className="p-4 flex flex-col gap-3">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={isRunning}
            placeholder="Describe what your autonomous SWE engine should build... e.g. Build a SaaS dashboard with Next.js 14, Supabase auth, and Playwright tests."
            rows={2}
            className="w-full bg-void brutal-border text-chalk font-body-lg text-[13px] placeholder:text-steel/50 focus:outline-none focus:border-canary p-3 resize-none transition-all disabled:opacity-60"
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-steel text-[10px] font-mono">
              <span>MODEL: GEMINI 3.6 FLASH</span>
              <span>|</span>
              <span>DAG NODES: 6</span>
            </div>
            <button
              onClick={() => startStream(prompt)}
              disabled={isRunning || !prompt.trim()}
              className="px-5 py-2.5 bg-primary-container text-black font-bold text-[13px] uppercase tracking-wider brutal-border-heavy brutal-shadow brutal-btn-press hover:bg-canary transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
            >
              <span>{isRunning ? "BUILDING..." : "EXECUTE DIRECTIVE"}</span>
              <span className="material-symbols-outlined text-[18px]">
                {isRunning ? "sync" : "bolt"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Live Agent Execution & Files (8 Cols) */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Active Agents Blocks */}
          <div className="flex flex-col gap-3">
            {AGENT_ORDER.map((key) => (
              <AgentCard
                key={key}
                id={key}
                state={agents[key]}
                agentMeta={AGENT_META[key]}
              />
            ))}
          </div>

          {/* Generated Code & App Workspace Section */}
          {files.length > 0 && (
            <div className="bg-carbon brutal-border brutal-shadow">
              {/* Workspace Navigation Header Tabs */}
              <div className="panel-header bg-surface flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setActiveViewTab("code")}
                    className={`px-3 py-1 text-[10px] font-bold uppercase transition-colors flex items-center gap-1.5 ${
                      activeViewTab === "code"
                        ? "bg-surface-container-low text-primary-container brutal-border"
                        : "text-steel hover:text-chalk"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">code</span>
                    CODE EXPLORER ({files.length} FILES)
                  </button>
                  <button
                    onClick={() => setActiveViewTab("preview")}
                    className={`px-3 py-1 text-[10px] font-bold uppercase transition-colors flex items-center gap-1.5 ${
                      activeViewTab === "preview"
                        ? "bg-surface-container-low text-cyan brutal-border"
                        : "text-steel hover:text-chalk"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">open_in_browser</span>
                    LIVE PREVIEW
                  </button>
                  <button
                    onClick={() => setActiveViewTab("terminal")}
                    className={`px-3 py-1 text-[10px] font-bold uppercase transition-colors flex items-center gap-1.5 ${
                      activeViewTab === "terminal"
                        ? "bg-surface-container-low text-mint brutal-border"
                        : "text-steel hover:text-chalk"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">terminal</span>
                    TERMINAL LOGS
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleDownloadZip}
                    className="px-3 py-1 bg-mint text-black font-bold text-[10px] uppercase brutal-border-heavy brutal-btn-press hover:bg-primary-container transition-colors flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[12px]">download</span>
                    DOWNLOAD ZIP
                  </button>
                </div>
              </div>

              {/* View Tab Body */}
              <div className="p-3">
                {activeViewTab === "code" && (
                  <CodeInspector
                    files={files}
                    selectedFileIndex={selectedFileIndex}
                    onSelectFile={setSelectedFileIndex}
                    sessionId={sessionId}
                  />
                )}

                {activeViewTab === "preview" && (
                  <div className="flex flex-col gap-3 min-h-[400px]">
                    <div className="flex items-center justify-between bg-void brutal-border p-2">
                      <div className="flex items-center gap-2 text-[11px] font-mono text-steel">
                        <span className="w-2 h-2 rounded-full bg-mint"></span>
                        <span>PREVIEW TARGET: {previewUrl || "NOT RUNNING"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {!isPreviewRunning ? (
                          <button
                            onClick={handleLaunchPreview}
                            className="px-3 py-1 bg-cyan text-black font-bold text-[10px] uppercase brutal-border-heavy hover:bg-canary transition-colors"
                          >
                            START APP PREVIEW
                          </button>
                        ) : (
                          <button
                            onClick={handleStopPreview}
                            className="px-3 py-1 bg-coral text-white font-bold text-[10px] uppercase brutal-border-heavy hover:bg-red-600 transition-colors"
                          >
                            STOP PREVIEW
                          </button>
                        )}
                      </div>
                    </div>

                    {previewUrl ? (
                      <iframe
                        src={previewUrl}
                        title="App Live Preview"
                        className="w-full h-[450px] bg-white brutal-border"
                      />
                    ) : (
                      <div className="h-[400px] bg-void brutal-border flex flex-col items-center justify-center gap-3 text-steel">
                        <span className="material-symbols-outlined text-[48px]">desktop_windows</span>
                        <p className="text-[12px]">Click &quot;START APP PREVIEW&quot; to run the generated web app in sandbox.</p>
                      </div>
                    )}
                  </div>
                )}

                {activeViewTab === "terminal" && (
                  <TerminalDrawer logs={terminalLogs} terminalEndRef={terminalEndRef} />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Workflow Progress & Telemetry (4 Cols) */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* Stepper Card */}
          <div className="bg-carbon brutal-border brutal-shadow">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <span className="text-primary-container">⚡</span>
                <span>PIPELINE PROGRESS</span>
              </div>
              <span className="badge-running">{progressPct}%</span>
            </div>
            <div className="p-3 flex flex-col gap-2">
              <div className="w-full h-2 bg-raised brutal-border overflow-hidden">
                <div
                  className="h-full bg-primary-container transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex flex-col gap-1 mt-2">
                {AGENT_ORDER.map((key, idx) => {
                  const st = agents[key].status;
                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between p-2 text-[11px] font-mono ${
                        st === "RUNNING"
                          ? "bg-surface-container-low text-primary-container font-bold"
                          : st === "DONE"
                          ? "text-mint"
                          : "text-steel"
                      }`}
                    >
                      <span>
                        0{idx + 1} {key.toUpperCase()}
                      </span>
                      <span>{st}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Telemetry Stats */}
          <div className="bg-carbon brutal-border brutal-shadow">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <span className="text-cyan">◈</span>
                <span>TELEMETRY & RUNTIME</span>
              </div>
            </div>
            <div className="p-3 flex flex-col gap-2 text-[11px] font-mono">
              <div className="flex justify-between py-1 border-b border-divider">
                <span className="text-steel">ELAPSED TIME</span>
                <span className="text-chalk">{(elapsedMs / 1000).toFixed(1)}s</span>
              </div>
              <div className="flex justify-between py-1 border-b border-divider">
                <span className="text-steel">COMPLETED AGENTS</span>
                <span className="text-chalk">{completedCount} / 6</span>
              </div>
              <div className="flex justify-between py-1 border-b border-divider">
                <span className="text-steel">TOKENS CONSUMED</span>
                <span className="text-primary-container font-bold">{tokenCount}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-steel">FILES GENERATED</span>
                <span className="text-cyan font-bold">{files.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense fallback={<div className="p-4 text-steel">Loading Workspace...</div>}>
      <WorkspaceContent />
    </Suspense>
  );
}
