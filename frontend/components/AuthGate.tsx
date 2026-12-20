"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import Sidebar from "./Sidebar";
import Header from "./Header";

const API_BASE =
  typeof window !== "undefined" && window.location.port === "3000"
    ? "http://localhost:8000"
    : "";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/login" || pathname === "/login/";

  const [status, setStatus] = useState<"checking" | "authenticated" | "unauthenticated">(
    isLoginRoute ? "authenticated" : "checking"
  );

  useEffect(() => {
    if (isLoginRoute) {
      setStatus("authenticated");
      return;
    }

    let cancelled = false;
    setStatus((prev) => (prev === "authenticated" ? prev : "checking"));

    const token =
      typeof window !== "undefined" ? localStorage.getItem("forgeai_token") : null;

    fetch(`${API_BASE}/api/auth/me`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated) {
          setStatus("authenticated");
        } else {
          if (typeof window !== "undefined") {
            localStorage.removeItem("forgeai_token");
          }
          setStatus("unauthenticated");
          router.replace("/login");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatus("unauthenticated");
        router.replace("/login");
      });

    return () => {
      cancelled = true;
    };
  }, [isLoginRoute, pathname, router]);

  if (isLoginRoute) {
    return (
      <main className="min-h-screen bg-[#07090D] canvas-grid relative">
        {children}
      </main>
    );
  }

  if (status !== "authenticated") {
    return (
      <div className="min-h-screen bg-[#07090D] canvas-grid flex flex-col items-center justify-center gap-3 text-zinc-400">
        <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center">
          <ShieldCheck className="w-5 h-5 text-blue-400" />
        </div>
        <div className="flex items-center gap-2 text-xs font-mono">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
          <span>
            {status === "checking"
              ? "Verifying session..."
              : "Redirecting to sign in..."}
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      <Sidebar />
      <Header />
      <main className="md:ml-16 pb-16 md:pb-0 min-h-screen bg-[#07090D] canvas-grid relative">
        {children}
      </main>
    </>
  );
}
