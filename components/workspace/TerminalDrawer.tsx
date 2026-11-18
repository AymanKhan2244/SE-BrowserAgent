"use client";

import React from "react";

interface TerminalDrawerProps {
  logs: string[];
  terminalEndRef: React.RefObject<HTMLDivElement>;
}

export default function TerminalDrawer({ logs, terminalEndRef }: TerminalDrawerProps) {
  return (
    <div className="bg-void brutal-border p-3 min-h-[400px] max-h-[450px] overflow-y-auto font-mono text-[11px] text-chalk flex flex-col gap-1">
      {logs.map((log, idx) => (
        <div key={idx} className="flex items-start gap-2">
          <span className="text-cyan shrink-0">$</span>
          <span>{log}</span>
        </div>
      ))}
      <div ref={terminalEndRef} />
    </div>
  );
}
