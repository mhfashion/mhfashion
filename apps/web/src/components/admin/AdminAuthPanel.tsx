"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole,
  Mail, ShieldAlert, Sparkles, UserRound,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  createDemoAdminAccount, getDemoAdminSession, hasDemoAdminAccount, signInDemoAdmin,
} from "@/lib/admin-demo-auth";

type AuthMode = "login" | "register";

/**
 * The URL to return to after sign-in, limited to the admin area: `?next=` comes from the query
 * string, so it must not be able to send an admin anywhere else.
 */
function safeAdminNext(): string {
  if (typeof window === "undefined") return "/admin";
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next || !next.startsWith("/admin") || next.startsWith("//") || next.startsWith("/admin/login")) return "/admin";
  return next;
}

/**
 * Two ways in, one screen. The **preview** account is browser-local and needs no backend, so a fresh
 * browser can always reach the dashboard; the **Supabase** form stays behind a toggle, because a project
 * with no confirmed user (or no keys at all) would otherwise lock the owner out.
 */
export default function AdminAuthPanel({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [view, setView] = useState<"preview" | "supabase">("preview");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  // True until a preview account exists in this browser: the first visit creates it.
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session || getDemoAdminSession()) {
        router.replace(safeAdminNext());
        return;
      }
      setNeedsSetup(!hasDemoAdminAccount());
      setReady(true);
    });
    return () => { active = false; };
  }, [router]);

  async function handlePreviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (needsSetup && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setPending(true);
    try {
      if (needsSetup) {
        await createDemoAdminAccount(name, email, password);
      } else {
        const session = await signInDemoAdmin(email, password);
        if (!session) {
          setError("That email and password do not match the admin account saved in this browser.");
          setPending(false);
          return;
        }
      }
      router.replace(safeAdminNext());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to open the preview dashboard.");
      setPending(false);
    }
  }

  async function handleSupabaseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (isRegister && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setPending(true);
    try {
      const result = isRegister
        ? await supabase.auth.signUp({ email, password, options: { data: { name } } })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (!result.data.session) {
        setError("Account created. Check your email to confirm it, then sign in.");
        setPending(false);
        return;
      }
      router.replace(safeAdminNext());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to complete the Supabase Auth action.");
      setPending(false);
    }
  }

  const preview = view === "preview";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f1f4f7] px-3 py-5 text-[#17202b] sm:px-6 sm:py-8">
      <div className="grid w-full max-w-[970px] overflow-hidden rounded-[24px] border border-[#e4e8ed] bg-white shadow-[0_24px_80px_rgba(20,30,45,0.12)] md:min-h-[620px] md:grid-cols-[0.92fr_1.08fr]">
        <section className="relative isolate flex min-h-[190px] flex-col overflow-hidden bg-[#11171b] px-6 py-6 text-white sm:min-h-[230px] sm:px-9 sm:py-8 md:min-h-full md:px-10 md:py-10">
          <div className="absolute -right-20 -top-24 -z-10 h-72 w-72 rounded-full bg-[#77bd37]/15 blur-2xl" />
          <div className="absolute -bottom-20 -left-16 -z-10 h-64 w-64 rounded-full bg-[#77bd37]/10 blur-2xl" />
          <Link href="/" className="inline-flex w-fit flex-col leading-none" aria-label="MH Fashion home">
            <span className="text-[20px] font-black tracking-tight"><span className="text-[#8bd340]">MH</span> FASHION<span className="text-[#8bd340]">.</span></span>
            <span className="mt-1.5 text-[9px] font-medium tracking-[0.2em] text-[#a3adb3]">ADMIN PORTAL</span>
          </Link>

          <div className="mt-7 max-w-[390px] sm:mt-10 md:mt-auto md:mb-auto md:pt-16">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#8bd340]/25 bg-[#8bd340]/10 px-3 py-1.5 text-[9px] font-semibold tracking-wide text-[#b6e989]"><Sparkles size={12} /> ADMIN WORKSPACE</div>
            <h1 className="text-[25px] font-extrabold leading-tight tracking-tight sm:text-[31px]">
              {preview ? (needsSetup ? "Set up your admin" : "Welcome back, Admin") : isRegister ? "Create your admin account" : "Welcome back, Admin"}
            </h1>
            <p className="mt-2 max-w-[340px] text-[11px] leading-5 text-[#b2bbc0] sm:text-[12px]">
              {preview
                ? "Sign in to the dashboard with the admin account kept in this browser. No server and no email confirmation, so you can start working right away."
                : isRegister
                  ? "Create a Supabase Auth account, then have an administrator assign its role."
                  : "Sign in with your Supabase Auth admin account."}
            </p>

            <div className="mt-5 hidden space-y-3 md:block">
              {["Store overview and sample analytics", "Order and product preview tables", "Mobile-friendly admin layout"].map((item) => <p key={item} className="flex items-center gap-2 text-[10px] text-[#d2d9dc]"><CheckCircle2 size={14} className="text-[#8bd340]" />{item}</p>)}
            </div>
          </div>

          <div className="mt-4 hidden items-center gap-2 border-t border-white/10 pt-4 text-[9px] text-[#8e989e] md:flex"><ShieldAlert size={13} className="text-[#8bd340]" /> {preview ? "Preview workspace · account kept in this browser" : "Supabase Auth · server-side role checks"}</div>
        </section>

        <section className="flex items-center justify-center px-5 py-6 sm:px-9 sm:py-9 md:px-12 md:py-12">
          <div className="w-full max-w-[390px]">
            <Link href="/" className="mb-5 inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#778290] hover:text-[#397d27]"><ArrowLeft size={13} /> Back to store</Link>
            <h2 className="text-[22px] font-extrabold tracking-tight text-[#18212c]">
              {preview ? (needsSetup ? "Create the admin account" : "Admin sign in") : isRegister ? "Create account" : "Supabase sign in"}
            </h2>
            <p className="mt-1 text-[11px] text-[#7d8794]">
              {preview
                ? needsSetup
                  ? "This account lives in this browser only; the dashboard opens as soon as you create it."
                  : "Enter the email and password you saved in this browser."
                : isRegister
                  ? "Your account is stored in Supabase Auth; dashboard access requires a user_roles row."
                  : "Enter your Supabase Auth email and password."}
            </p>

            <div className="mt-4 rounded-xl border border-[#d9e9c8] bg-[#f7fbf3] p-3 text-[9px] leading-4 text-[#4a6b33]">
              <p className="flex items-center gap-1.5 font-bold"><ShieldAlert size={13} /> {preview ? "Preview dashboard" : "Supabase Auth protected"}</p>
              <p className="mt-1">
                {preview
                  ? "Orders, products and settings you change here are the browser preview store. Supabase sign-in is one click away below."
                  : "Only a Supabase user with an assigned server-side admin role can use admin API actions."}
              </p>
            </div>

            {!ready ? <div className="mt-6 h-48 animate-pulse rounded-xl bg-[#f4f6f8]" /> : (
              <form
                onSubmit={preview ? handlePreviewSubmit : handleSupabaseSubmit}
                data-admin-auth-form={preview ? "preview" : "supabase"}
                className="mt-5 space-y-3.5"
              >
                {(preview ? needsSetup : isRegister) && (
                  <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-[#4c5663]">Full name</span><span className="flex h-11 items-center gap-2.5 rounded-xl border border-[#e1e5e9] bg-white px-3 text-[#929ba6] focus-within:border-[#8bcf4c]"><UserRound size={15} /><input required autoComplete="name" minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" className="w-full bg-transparent text-[11px] text-[#1f2935] outline-none placeholder:text-[#a2aab3]" /></span></label>
                )}

                <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-[#4c5663]">Email address</span><span className="flex h-11 items-center gap-2.5 rounded-xl border border-[#e1e5e9] bg-white px-3 text-[#929ba6] focus-within:border-[#8bcf4c]"><Mail size={15} /><input required type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@example.com" className="w-full bg-transparent text-[11px] text-[#1f2935] outline-none placeholder:text-[#a2aab3]" /></span></label>

                <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-[#4c5663]">Password</span><span className="flex h-11 items-center gap-2.5 rounded-xl border border-[#e1e5e9] bg-white px-3 text-[#929ba6] focus-within:border-[#8bcf4c]"><LockKeyhole size={15} /><input required type={showPassword ? "text" : "password"} autoComplete={preview ? (needsSetup ? "new-password" : "current-password") : isRegister ? "new-password" : "current-password"} minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={preview ? (needsSetup ? "At least 8 characters" : "Enter your password") : isRegister ? "At least 8 characters" : "Enter your password"} className="w-full bg-transparent text-[11px] text-[#1f2935] outline-none placeholder:text-[#a2aab3]" /><button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Hide password" : "Show password"} className="rounded-md p-1 text-[#7e8895] hover:bg-[#f1f3f5]">{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button></span></label>

                {(preview ? needsSetup : isRegister) && (
                  <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-[#4c5663]">Confirm password</span><span className="flex h-11 items-center gap-2.5 rounded-xl border border-[#e1e5e9] bg-white px-3 text-[#929ba6] focus-within:border-[#8bcf4c]"><LockKeyhole size={15} /><input required type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Re-enter password" className="w-full bg-transparent text-[11px] text-[#1f2935] outline-none placeholder:text-[#a2aab3]" /></span></label>
                )}

                {error && <p role="alert" className="rounded-lg border border-[#f2c9c9] bg-[#fff1f1] px-3 py-2 text-[10px] leading-4 text-[#b23a3a]">{error}</p>}

                <button disabled={pending} type="submit" data-admin-auth-submit className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#67ae2e] px-4 text-[11px] font-bold text-white shadow-[0_6px_14px_rgba(87,160,37,0.18)] transition hover:bg-[#579d25] disabled:cursor-wait disabled:opacity-60">
                  {pending
                    ? "Please wait…"
                    : preview
                      ? needsSetup ? "Create account and open dashboard" : "Sign in to dashboard"
                      : isRegister ? "Create Supabase account" : "Sign in to dashboard"}
                  <ArrowRight size={14} />
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => { setError(""); setView(preview ? "supabase" : "preview"); }}
              data-admin-auth-switch
              className="mt-4 w-full rounded-xl border border-[#e1e5e9] px-3 py-2.5 text-[10px] font-semibold text-[#4c5663] transition hover:border-[#8bcf4c] hover:text-[#397d27]"
            >
              {preview ? "Use Supabase Auth instead" : "Use the preview account instead"}
            </button>

            <p className="mt-5 text-center text-[10px] text-[#7e8894]">
              {preview ? "This account is kept in this browser; clearing site data removes it." : "Only an authorized admin account can access this workspace."}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
