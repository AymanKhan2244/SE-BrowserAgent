"use client";

import React from "react";

interface GeneratedFile {
  path: string;
  content: string;
}

interface CodeInspectorProps {
  files: GeneratedFile[];
  selectedFileIndex: number;
  onSelectFile: (i: number) => void;
  sessionId: string | null;
}

export default function CodeInspector({
  files,
  selectedFileIndex,
  onSelectFile,
  sessionId,
}: CodeInspectorProps) {
  const handleCopy = () => {
    const file = files[selectedFileIndex];
    if (file) {
      navigator.clipboard.writeText(file.content);
    }
  };

  const handleDownload = () => {
    if (!sessionId) return;
    window.location.href = `http://localhost:8000/api/forge/${sessionId}/download`;
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 min-h-[400px]">
      {/* File Tree List */}
      <div className="md:col-span-4 bg-void brutal-border p-2 max-h-[450px] overflow-y-auto">
        <div className="text-[10px] text-steel font-bold uppercase mb-2 px-2">
          PROJECT TREE
        </div>
        <div className="flex flex-col gap-0.5">
          {files.map((file, idx) => (
            <button
              key={idx}
              onClick={() => onSelectFile(idx)}
              className={`w-full text-left px-2.5 py-1.5 text-[11px] font-mono truncate transition-all flex items-center gap-2 ${
                selectedFileIndex === idx
                  ? "bg-surface-container-high text-primary-container brutal-border-cyan font-bold"
                  : "text-steel hover:text-chalk hover:bg-raised"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">description</span>
              {file.path}
            </button>
          ))}
        </div>
      </div>

      {/* File Content Viewer */}
      <div className="md:col-span-8 bg-void brutal-border p-3 flex flex-col justify-between max-h-[450px]">
        <div className="flex items-center justify-between border-b border-divider pb-2 mb-2">
          <span className="text-[11px] font-mono font-bold text-cyan">
            {files[selectedFileIndex]?.path}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="px-2 py-0.5 text-[10px] text-steel hover:text-chalk font-mono border border-divider hover:border-steel transition-colors"
              title="Copy to clipboard"
            >
              COPY
            </button>
            <button
              onClick={handleDownload}
              className="px-2 py-0.5 text-[10px] text-steel hover:text-chalk font-mono border border-divider hover:border-steel transition-colors"
              title="Download ZIP"
            >
              ZIP
            </button>
            <span className="text-[10px] text-steel">
              {files[selectedFileIndex]?.content.length || 0} BYTES
            </span>
          </div>
        </div>
        <pre className="font-mono text-[11px] text-chalk leading-relaxed overflow-auto flex-1 p-2 bg-carbon">
          <code>{files[selectedFileIndex]?.content}</code>
        </pre>
      </div>
    </div>
  );
}
