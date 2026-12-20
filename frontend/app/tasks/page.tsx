"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Grid,
  Search,
  CheckCircle2,
  Clock,
  FileCode,
  ArrowRight,
  Plus,
  Trash2,
  AlertCircle,
  Loader2,
  FolderOpen,
} from "lucide-react";

interface BackendProject {
  id: string;
  slug?: string;
  name: string;
  query?: string;
  description?: string;
  status?: string;
  path?: string;
  file_count: number;
  has_zip?: boolean;
  terminal_success?: boolean;
  browser_success?: boolean;
  updated_at: number;
}

export default function TasksPage() {
  const router = useRouter();
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [projects, setProjects] = useState<BackendProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadProjects = useCallback(() => {
    setIsLoading(true);
    fetch("/api/forge/projects")
      .then((res) => (res.ok ? res.json() : { projects: [] }))
      .then((data) => {
        setProjects(data.projects || []);
      })
      .catch(() => setProjects([]))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/forge/projects/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== id));
      }
    } catch (e) {
      console.error("Failed to delete project", e);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const tasksData = projects.map((p) => {
    const status = (p.status || "COMPLETED").toUpperCase();
    const statusBadge =
      status === "FAILED"
        ? "bg-red-500/20 text-red-400 border-red-500/30"
        : status === "RUNNING"
        ? "bg-blue-500/20 text-blue-400 border-blue-500/30"
        : "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";

    const updatedDate = p.updated_at
      ? new Date(p.updated_at * 1000).toLocaleString()
      : "Recently";

    return {
      id: p.id,
      title: p.name || p.id,
      subtitle: p.query || p.description || p.path || `Project ${p.id}`,
      meta: `${updatedDate} • ${p.file_count} files`,
      fileCount: p.file_count,
      status,
      statusBadge,
      terminalOk: p.terminal_success,
      browserOk: p.browser_success,
      workspaceLink: `/workspace?session_id=${encodeURIComponent(p.id)}`,
      codeLink: `/code?project=${encodeURIComponent(p.id)}`,
    };
  });

  const filteredTasks = tasksData.filter((t) => {
    if (activeFilter !== "ALL" && t.status !== activeFilter) return false;
    if (
      searchQuery &&
      !t.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !t.subtitle.toLowerCase().includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-7xl mx-auto w-full pt-20 pb-20 md:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08] mb-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white mb-1 flex items-center gap-2.5">
            <Grid className="w-6 h-6 text-blue-400" />
            <span>Tasks &amp; Projects</span>
          </h1>
          <p className="text-xs text-zinc-400">
            Persistent projects stored in database &amp; workspace — inspect, open, or delete runs
          </p>
        </div>

        <button
          onClick={() => router.push("/new-task")}
          className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2 shadow-[0_0_20px_rgba(77,142,255,0.3)] transition-all self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Task</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-2 bg-[#10141F]/80 backdrop-blur-xl border border-white/[0.08] p-1 rounded-2xl w-full md:w-auto overflow-x-auto">
          {["ALL", "RUNNING", "COMPLETED", "FAILED"].map((f) => (
            <button
              key={f}
              onClick={() => setActiveFilter(f)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all ${
                activeFilter === f
                  ? "bg-blue-600/30 text-blue-400 border border-blue-500/40"
                  : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects or prompts..."
            className="w-full bg-[#10141F]/80 border border-white/[0.08] rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/40"
          />
        </div>
      </div>

      {/* Tasks List */}
      {isLoading ? (
        <div className="p-12 rounded-3xl bg-[#10141F]/60 border border-white/[0.08] flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
          <span>Loading projects from database...</span>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="p-12 rounded-3xl bg-[#10141F]/60 border border-white/[0.08] text-center space-y-3">
          <FolderOpen className="w-10 h-10 text-zinc-600 mx-auto" />
          <div className="text-sm font-medium text-zinc-200">No projects or tasks found</div>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            Launch a new task in the workspace to synthesize a project and store it in your database.
          </p>
          <button
            onClick={() => router.push("/workspace")}
            className="mt-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Open Workspace</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((t) => (
            <div
              key={t.id}
              className="p-4 sm:p-5 rounded-3xl bg-[#10141F]/80 backdrop-blur-xl border border-white/[0.08] hover:border-white/[0.15] transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 group"
            >
              {/* Left: Info */}
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-[11px] font-mono text-zinc-500">#{t.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono border font-medium ${t.statusBadge}`}
                  >
                    {t.status}
                  </span>
                  <span className="text-[11px] text-zinc-500 font-mono">{t.meta}</span>
                </div>

                <h3 className="text-sm font-semibold text-white group-hover:text-blue-400 transition-colors truncate">
                  {t.title}
                </h3>
                <p className="text-xs text-zinc-400 truncate">{t.subtitle}</p>
              </div>

              {/* Right: Actions & Delete */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href={t.codeLink}
                  className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition-all"
                >
                  <FileCode className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Code</span>
                </Link>

                <Link
                  href={t.workspaceLink}
                  className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 text-xs font-medium flex items-center gap-1.5 transition-all"
                >
                  <span>Open Canvas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>

                {confirmDeleteId === t.id ? (
                  <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/30 rounded-xl px-2 py-1">
                    <button
                      onClick={() => handleDelete(t.id)}
                      disabled={deletingId === t.id}
                      className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
                    >
                      {deletingId === t.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      <span>Confirm</span>
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 rounded-lg text-zinc-400 hover:text-white text-[11px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteId(t.id)}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 text-zinc-400 hover:text-red-400 transition-all"
                    title="Delete project/task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Summary Stats */}
      <div className="mt-8 p-4 rounded-2xl bg-[#0D111A]/60 border border-white/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono text-zinc-400 text-center">
        <div>
          <span className="text-white font-semibold block text-base">{tasksData.length}</span>
          <span>Total Projects</span>
        </div>
        <div>
          <span className="text-emerald-400 font-semibold block text-base">
            {tasksData.filter((t) => t.status === "COMPLETED").length}
          </span>
          <span>Completed</span>
        </div>
        <div>
          <span className="text-blue-400 font-semibold block text-base">
            {tasksData.reduce((acc, t) => acc + (t.fileCount || 0), 0)}
          </span>
          <span>Total Files</span>
        </div>
        <div>
          <span className="text-amber-400 font-semibold block text-base">
            {tasksData.filter((t) => t.status === "FAILED").length}
          </span>
          <span>Failed</span>
        </div>
      </div>
    </div>
  );
}
