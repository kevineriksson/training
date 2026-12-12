"use client";

import { useState } from "react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Could not sign in.");
      // Full reload so the proxy re-evaluates with the new cookie.
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.href = next && next.startsWith("/") ? next : "/";
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex min-h-[70vh] flex-col justify-center gap-4 p-6">
      <div>
        <h1 className="text-xl font-semibold">Min-Max Tracker</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter the password to continue.</p>
      </div>
      <input
        type="password"
        autoFocus
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
        className="min-h-12 rounded-md border border-input bg-transparent px-3 text-base"
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <button
        type="submit"
        disabled={busy || !password}
        className="min-h-12 rounded-md bg-primary text-base font-medium text-primary-foreground disabled:opacity-50"
        style={{ touchAction: "manipulation" }}
      >
        {busy ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
