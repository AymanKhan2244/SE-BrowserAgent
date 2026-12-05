"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Lock,
  Mail,
  User as UserIcon,
  ArrowRight,
  ShieldCheck,
  Loader2,
  AlertCircle,
  KeyRound,
} from "lucide-react";

const API_BASE =
  typeof window !== "undefined" && window.location.port === "3000"
    ? "http://localhost:8000"
    : "";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oidcConfigured, setOidcConfigured] = useState(false);
  const [showOidcHint, setShowOidcHint] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE}/api/auth/me`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setOidcConfigured(Boolean(data.oidc_configured));
          if (data.authenticated) {
            window.location.href = "/";
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/token";
      const payload =
        mode === "register" ? { email, password, name } : { email, password };

      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail || "Authentication failed. Please check your credentials.");
        setLoading(false);
        return;
      }

      if (data.token && typeof window !== "undefined") {
        localStorage.setItem("forgeai_token", data.token);
      }
      window.location.href = "/";
    } catch {
      setError("Could not reach authentication server.");
      setLoading(false);
    }
  };

  const handleOidcLogin = () => {
    if (oidcConfigured) {
      window.location.href = `${API_BASE}/api/auth/login`;
    } else {
      setShowOidcHint((prev) => !prev);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 pt-20 pb-24 md:pb-8">
      <div className="w-full max-w-md rounded-[28px] glass-command-panel p-6 sm:p-8 text-white space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            {mode === "login" ? "Sign in to ForgeAI" : "Create your ForgeAI account"}
          </h1>
          <p className="text-xs text-zinc-400">
            Access persistent projects, workspace runs, and OAuth 2.0 / OIDC SSO
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#080B12] border border-white/[0.08] text-xs">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`py-2 rounded-xl font-medium transition-all ${
              mode === "login"
                ? "bg-blue-600/30 text-blue-300 border border-blue-500/40"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`py-2 rounded-xl font-medium transition-all ${
              mode === "register"
                ? "bg-blue-600/30 text-blue-300 border border-blue-500/40"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Email / Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ayman Khan"
                  className="w-full bg-[#080B12] border border-white/[0.1] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/50"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full bg-[#080B12] border border-white/[0.1] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full bg-[#080B12] border border-white/[0.1] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/50"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-white/95 hover:bg-white text-[#090C12] font-semibold text-xs flex items-center justify-center gap-2 shadow-[0_4px_25px_rgba(255,255,255,0.25)] transition-all active:scale-95 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <span>{mode === "login" ? "Sign In" : "Create Account"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </form>

        {/* Divider */}
        <div className="flex items-center gap-3 text-[11px] text-zinc-500">
          <div className="flex-1 h-px bg-white/[0.08]" />
          <span>OR</span>
          <div className="flex-1 h-px bg-white/[0.08]" />
        </div>

        {/* OAuth 2.0 / OpenID Connect SSO */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleOidcLogin}
            className="w-full py-2.5 rounded-xl glass-pill text-xs font-medium text-zinc-200 hover:text-white flex items-center justify-center gap-2 transition-all active:scale-95"
          >
            <KeyRound className="w-3.5 h-3.5 text-blue-400" />
            <span>Continue with OAuth 2.0 / OIDC</span>
          </button>

          {showOidcHint && !oidcConfigured && (
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] text-blue-200 leading-relaxed">
              To enable external OIDC SSO (Google, Auth0, Keycloak, Okta), set{" "}
              <code className="text-cyan-300">OIDC_ISSUER</code>,{" "}
              <code className="text-cyan-300">OIDC_CLIENT_ID</code>, and{" "}
              <code className="text-cyan-300">OIDC_CLIENT_SECRET</code> in{" "}
              <code className="text-cyan-300">.env</code>.
            </div>
          )}
        </div>

        <div className="text-center pt-1">
          <Link
            href="/"
            className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            ← Back to Workspace Canvas
          </Link>
        </div>
      </div>
    </div>
  );
}
