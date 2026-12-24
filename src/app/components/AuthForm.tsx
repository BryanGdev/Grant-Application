"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? "Something went wrong. Please try again."); setBusy(false); return; }
      window.location.assign("/");
    } catch {
      setError("Could not reach the server. Please try again.");
      setBusy(false);
    }
  }

  const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <form onSubmit={submit} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div>
          <Link href="/" className="text-sm font-semibold text-emerald-700">KonnectGrant</Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{signup ? "Create your account" : "Sign in to your dashboard"}</h1>
          {signup && <p className="mt-1 text-sm text-slate-500">You will be the administrator of your organization and can invite teammates later.</p>}
          {signup && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Free and Pro plans and the 14-day Pro trial are not available yet. Creating an account does not start a trial or subscribe you to a paid plan. <Link href="/#plans" className="font-semibold underline">See planned packages</Link>.</p>}
        </div>
        {signup && (
          <>
            <label className="block text-sm font-medium text-slate-700">Your name<input name="name" required minLength={2} autoComplete="name" className={input} /></label>
            <label className="block text-sm font-medium text-slate-700">Organization name<input name="organizationName" required minLength={2} className={input} /></label>
          </>
        )}
        <label className="block text-sm font-medium text-slate-700">Email<input name="email" type="email" required autoComplete="email" className={input} /></label>
        <label className="block text-sm font-medium text-slate-700">Password
          <input name="password" type="password" required minLength={signup ? 10 : 1} autoComplete={signup ? "new-password" : "current-password"} className={input} />
          {signup && <span className="text-xs font-normal text-slate-500">At least 10 characters, with letters and numbers.</span>}
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
          {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
        </button>
        <p className="text-center text-sm text-slate-500">
          {signup ? <>Already have an account? <Link href="/login" className="font-semibold text-emerald-700">Sign in</Link></> : <>New here? <Link href="/signup" className="font-semibold text-emerald-700">Create an account</Link></>}
        </p>
      </form>
    </main>
  );
}
