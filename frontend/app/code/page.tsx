"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  FileCode,
  FolderGit2,
  Copy,
  Check,
  Download,
  ExternalLink,
  Search,
  Loader2,
  FolderOpen,
  Plus,
} from "lucide-react";

interface ProjectSummary {
  id: string;
  name: string;
  file_count: number;
  status?: string;
  updated_at?: number;
}

interface ProjectFile {
  path: string;
  content: string;
}

function CodeExplorerContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialProject = searchParams.get("project") || "";

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProject);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [selectedFileIndex, setSelectedFileIndex] = useState<number>(0);
  const [loadingProjects, setLoadingProjects] = useState<boolean>(true);
  const [loadingFiles, setLoadingFiles] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);

  // 1. Load all projects with names
  useEffect(() => {
    setLoadingProjects(true);
    fetch("/api/forge/projects")
      .then((res) => (res.ok ? res.json() : { projects: [] }))
      .then((data) => {
        const list: ProjectSummary[] = data.projects || [];
        setProjects(list);
        if (!selectedProjectId && list.length > 0) {
          setSelectedProjectId(list[0].id);
        } else if (initialProject) {
          setSelectedProjectId(initialProject);
        }
      })
      .catch(() => setProjects([]))
      .finally(() => setLoadingProjects(false));
  }, [initialProject]);

  // 2. Load files for the selected project
  useEffect(() => {
    if (!selectedProjectId) {
      setFiles([]);
      return;
    }
    setLoadingFiles(true);
    setSelectedFileIndex(0);
    fetch(`/api/forge/${encodeURIComponent(selectedProjectId)}/files`)
      .then((res) => (res.ok ? res.json() : { files: [] }))
      .then((data) => {
        setFiles(data.files || []);
      })
      .catch(() => setFiles([]))
      .finally(() => setLoadingFiles(false));
  }, [selectedProjectId]);

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const activeFile = files[selectedFileIndex];

  const handleCopy = () => {
    if (!activeFile) return;
    navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-7xl mx-auto w-full pt-20 pb-20 md:pb-8 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white mb-1 flex items-center gap-2.5">
            <FileCode className="w-6 h-6 text-blue-400" />
            <span>Project Code Explorer</span>
          </h1>
          <p className="text-xs text-zinc-400">
            Browse generated source code across all synthesized projects
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedProjectId && (
            <>
              <button
                onClick={() => router.push(`/workspace?session_id=${encodeURIComponent(selectedProjectId)}`)}
                className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-zinc-200 flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Canvas</span>
              </button>
              <a
                href={`/api/forge/${encodeURIComponent(selectedProjectId)}/download`}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs text-white font-medium flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download ZIP</span>
              </a>
            </>
          )}
        </div>
      </div>

      {loadingProjects ? (
        <div className="p-12 rounded-3xl bg-[#10141F]/60 border border-white/[0.08] flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
          <span>Loading projects...</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="p-12 rounded-3xl bg-[#10141F]/60 border border-white/[0.08] text-center space-y-3">
          <FolderOpen className="w-10 h-10 text-zinc-600 mx-auto" />
          <div className="text-sm font-medium text-zinc-200">No projects generated yet</div>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            Create a project in the Workspace Canvas and all of its files will appear here.
          </p>
          <button
            onClick={() => router.push("/workspace")}
            className="mt-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Project</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[540px]">
          {/* Column 1: All Projects List (with names) */}
          <div className="lg:col-span-3 bg-[#0D111A]/90 rounded-2xl border border-white/[0.08] p-3 flex flex-col gap-3 max-h-[300px] lg:max-h-[680px]">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <FolderGit2 className="w-3.5 h-3.5 text-blue-400" />
                <span>Projects ({projects.length})</span>
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter projects..."
                className="w-full bg-[#080B12] border border-white/[0.08] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/40"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {filteredProjects.map((proj) => (
                <button
                  key={proj.id}
                  onClick={() => setSelectedProjectId(proj.id)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    selectedProjectId === proj.id
                      ? "bg-blue-600/20 border-blue-500/40 text-white"
                      : "bg-white/[0.02] border-transparent hover:bg-white/[0.06] text-zinc-300"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{proj.name}</div>
                    <div className="text-[10px] font-mono text-zinc-500 truncate">
                      {proj.id}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-400 shrink-0">
                    {proj.file_count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Column 2: Selected Project File Tree */}
          <div className="lg:col-span-3 bg-[#0D111A]/90 rounded-2xl border border-white/[0.08] p-3 flex flex-col gap-2 max-h-[260px] lg:max-h-[680px]">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 px-1 flex items-center justify-between">
              <span className="truncate">{selectedProject?.name || "Files"}</span>
              <span className="text-zinc-500">{files.length}</span>
            </div>

            {loadingFiles ? (
              <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 gap-2 py-8">
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                <span>Loading files...</span>
              </div>
            ) : files.length === 0 ? (
              <div className="text-xs text-zinc-500 p-3">No files found for this project.</div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-1">
                {files.map((f, idx) => (
                  <button
                    key={f.path}
                    onClick={() => setSelectedFileIndex(idx)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono truncate transition-colors flex items-center gap-2 ${
                      selectedFileIndex === idx
                        ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                        : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                    }`}
                  >
                    <FileCode className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{f.path}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Column 3: Code Content Viewer */}
          <div className="lg:col-span-6 bg-[#080B12] rounded-2xl border border-white/[0.08] flex flex-col overflow-hidden min-h-[380px] lg:max-h-[680px]">
            <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 text-xs font-mono text-zinc-400">
              <span className="truncate">
                {selectedProject?.name ? `${selectedProject.name} / ` : ""}
                <span className="text-cyan-300">{activeFile?.path || "No file selected"}</span>
              </span>
              {activeFile && (
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 shrink-0"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              )}
            </div>
            <pre className="flex-1 p-4 font-mono text-xs text-zinc-200 overflow-auto leading-relaxed">
              {activeFile?.content || "// Select a project and file to inspect its source code."}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CodePage() {
  return (
    <Suspense
      fallback={
        <div className="w-full h-screen flex items-center justify-center text-zinc-400 text-sm">
          Loading Code Explorer...
        </div>
      }
    >
      <CodeExplorerContent />
    </Suspense>
  );
}
