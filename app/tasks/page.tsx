"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface BackendProject {
  id: string;
  name: string;
  path: string;
  file_count: number;
  has_zip: boolean;
  updated_at: number;
}

interface TaskItem {
  id: string;
  title: string;
  meta: string;
  project: string;
  step: string;
  stepBadge: string;
  duration: string;
  tokens: string;
  changed: string;
  changedDiff: string;
  tests: string;
  status: string;
  statusBadge: string;
  actionText: string;
  actionStyle: string;
  link: string;
}

export default function TasksPage() {
  const router = useRouter();
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState("All Projects");
  const [liveProjects, setLiveProjects] = useState<BackendProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetch("/api/forge/projects")
      .then((res) => (res.ok ? res.json() : { projects: [] }))
      .then((data) => {
        if (data.projects) setLiveProjects(data.projects);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const tasksData: TaskItem[] = liveProjects.map((p, index) => {
    const dateStr = new Date(p.updated_at * 1000).toLocaleDateString();
    return {
      id: p.id,
      title: p.name,
      meta: `${p.path} • ${dateStr}`,
      project: "Autonomous SWE",
      step: "✓ SYNTHESIZED",
      stepBadge: "bg-surface-container-high border-outline text-primary",
      duration: "02:15",
      tokens: `${(p.file_count * 1.8).toFixed(1)}K`,
      changed: `${p.file_count} files`,
      changedDiff: p.has_zip ? "(zip ready)" : "",
      tests: "PASSED",
      status: "COMPLETED",
      statusBadge: "bg-surface-container-highest border-outline text-primary font-bold",
      actionText: "[OPEN WORKSPACE >]",
      actionStyle: "bg-primary-fixed text-on-primary-fixed border-surface-container-lowest",
      link: `/workspace?session_id=${p.id}`,
    };
  });

  const filteredTasks = tasksData.filter((t) => {
    const matchesFilter =
      activeFilter === "ALL" ||
      (activeFilter === "COMPLETED" && t.status === "COMPLETED") ||
      (activeFilter === "RUNNING" && t.status === "RUNNING");

    const matchesProject = selectedProject === "All Projects" || t.project === selectedProject;

    const matchesQuery =
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.id.includes(searchQuery) ||
      t.meta.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesFilter && matchesProject && matchesQuery;
  });

  return (
    <div className="p-6 max-w-[1600px] mx-auto flex flex-col gap-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-2 border-outline-variant bg-surface-container-low p-5 shadow-[4px_4px_0px_#000000]">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 bg-primary-fixed text-on-primary-fixed text-[10px] font-label-sm font-bold">
              DISPATCHER v2.5
            </span>
            <span className="text-on-surface-variant font-code-stream text-xs">
              / ROOT / SWE_TASKS_MATRIX
            </span>
          </div>
          <h1 className="font-headline-xl text-headline-xl font-bold tracking-tight text-on-surface uppercase">
            TASK ORCHESTRATION & RUNS
          </h1>
          <p className="font-code-stream text-code-stream text-on-surface-variant text-sm mt-1">
            Audit, manage, and inspect autonomous SWE agent task executions and pipelines across projects.
          </p>
        </div>
        <button
          onClick={() => router.push("/new-task")}
          className="px-5 py-2.5 bg-primary-fixed text-on-primary-fixed font-headline-md font-bold text-sm uppercase flex items-center gap-2 border-2 border-surface-container-lowest shadow-[3px_3px_0px_#000000] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
        >
          <span>[+ START NEW TASK]</span>
        </button>
      </div>

      {/* FILTER CONTROLS & BARS */}
      <div className="flex flex-col gap-3">
        {/* Filter Pills Bar */}
        <div className="flex flex-wrap items-center gap-2 p-2 bg-surface-container border-2 border-outline-variant shadow-[3px_3px_0px_#000000]">
          {[
            { label: "ALL", count: tasksData.length.toString(), countColor: "bg-surface-container-lowest text-primary-fixed" },
            { label: "COMPLETED", count: tasksData.filter((t) => t.status === "COMPLETED").length.toString(), countColor: "bg-surface-container-high text-on-surface-variant border border-outline-variant" },
            { label: "RUNNING", count: "0", countColor: "bg-surface-container-high text-secondary-container border border-outline-variant" },
          ].map((pill) => {
            const isActive = activeFilter === pill.label;
            return (
              <button
                key={pill.label}
                onClick={() => setActiveFilter(pill.label)}
                className={`px-3 py-1.5 font-label-md text-label-md flex items-center gap-2 transition-all cursor-pointer ${
                  isActive
                    ? "bg-primary-fixed text-on-primary-fixed border border-surface-container-lowest shadow-[2px_2px_0px_#000000] font-bold"
                    : "bg-surface-container-low text-on-surface hover:text-primary-fixed border border-outline-variant"
                }`}
              >
                <span>{pill.label}</span>
                <span className={`px-1.5 py-0.2 text-[10px] ${pill.countColor}`}>{pill.count}</span>
              </button>
            );
          })}
        </div>

        {/* Search Bar */}
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary-container font-code-stream text-sm">
              &gt;
            </span>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-surface-container-lowest border-2 border-outline-variant pl-8 pr-4 py-2 font-code-stream text-code-stream text-on-surface focus:border-primary-fixed focus:shadow-[2px_2px_0px_#fde400] outline-none"
              placeholder="Filter tasks by name or directory..."
              type="text"
            />
          </div>
        </div>
      </div>

      {/* TASKS DATA MATRIX / TABLE */}
      <div className="border-2 border-outline-variant bg-surface-container-low shadow-[4px_4px_0px_#000000] overflow-x-auto">
        {filteredTasks.length === 0 ? (
          <div className="text-center py-16 px-4">
            <p className="text-lg font-bold text-on-surface mb-2 font-code-stream">NO ACTIVE OR SAVED TASKS FOUND</p>
            <p className="text-sm text-on-surface-variant font-code-stream mb-6">
              Launch a new directive to synthesize full-stack projects using the LangGraph engine.
            </p>
            <button
              onClick={() => router.push("/new-task")}
              className="px-4 py-2 bg-primary-fixed text-on-primary-fixed font-bold text-xs uppercase border border-surface-container-lowest"
            >
              [Create First Task]
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container border-b-2 border-outline-variant text-[11px] font-label-md text-on-surface-variant tracking-wider uppercase">
                <th className="p-3 border-r border-outline-variant">TASK / IDENTIFIER</th>
                <th className="p-3 border-r border-outline-variant">PROJECT</th>
                <th className="p-3 border-r border-outline-variant">CURRENT STEP</th>
                <th className="p-3 border-r border-outline-variant">CHANGED</th>
                <th className="p-3 border-r border-outline-variant">STATUS</th>
                <th className="p-3 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="font-code-stream text-xs divide-y divide-outline-variant">
              {filteredTasks.map((t) => (
                <tr key={t.id} className="bg-surface hover:bg-surface-container-high transition-colors">
                  <td className="p-3 border-r border-outline-variant">
                    <div className="font-bold text-primary flex items-center gap-1.5">
                      <span className="text-primary-fixed">#{t.id}:</span>
                      <span>{t.title}</span>
                    </div>
                    <div className="text-[10px] text-on-surface-variant mt-0.5 font-code-stream">{t.meta}</div>
                  </td>
                  <td className="p-3 border-r border-outline-variant text-on-surface">{t.project}</td>
                  <td className="p-3 border-r border-outline-variant">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 font-label-sm text-[10px] border ${t.stepBadge}`}>
                      {t.step}
                    </span>
                  </td>
                  <td className="p-3 border-r border-outline-variant">
                    <span className="text-primary-fixed">{t.changed}</span>
                    {t.changedDiff && <span className="text-[10px] text-on-surface-variant block">{t.changedDiff}</span>}
                  </td>
                  <td className="p-3 border-r border-outline-variant">
                    <span className={`px-2 py-0.5 text-[10px] ${t.statusBadge}`}>{t.status}</span>
                  </td>
                  <td className="p-3 text-right">
                    <Link
                      href={t.link}
                      className={`inline-block px-3 py-1.5 font-headline-md font-bold text-xs uppercase border shadow-[2px_2px_0px_#000000] active:translate-x-0.5 active:translate-y-0.5 transition-all ${t.actionStyle}`}
                    >
                      {t.actionText}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* BOTTOM CLUSTER SUMMARY */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3 bg-surface-container border-2 border-outline-variant text-xs font-code-stream shadow-[3px_3px_0px_#000000]">
        <div className="flex items-center gap-2 text-on-surface-variant">
          <span className="text-on-surface font-bold">Showing {filteredTasks.length} projects</span>
          <span>|</span>
          <span>Engine: <span className="text-secondary-container">LangGraph DAG v2.5</span></span>
          <span>|</span>
          <span>Security Sandbox: <span className="text-primary-fixed font-bold">Active</span></span>
        </div>
      </div>
    </div>
  );
}
