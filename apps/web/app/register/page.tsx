"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

interface AuthResponse {
  user?: { role?: "member" | "admin" };
  error?: { message?: string };
}

export default function Register() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("username") && !url.searchParams.has("password")) return;

    url.searchParams.delete("username");
    url.searchParams.delete("password");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "");
    const password = String(form.get("password") ?? "");

    try {
      const response = await fetch(`${window.location.origin}/api/auth/register`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const result = await response.json().catch(() => ({})) as AuthResponse;

      if (!response.ok || !result.user) {
        setError(result.error?.message ?? "Pendaftaran gagal. Periksa kembali data akun.");
        return;
      }

      router.replace(result.user.role === "admin" ? "/admin" : "/dashboard");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server. Coba lagi beberapa saat.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return <main className="form-shell">
    <div className="eyebrow">Buat workspace</div>
    <h1>Mulai.</h1>
    <p className="subtle">Daftar dengan username. Pemulihan akun dilakukan melalui admin.</p>
    <form method="post" onSubmit={handleSubmit} aria-busy={isSubmitting}>
      <div className="field">
        <label htmlFor="username">Username</label>
        <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} minLength={3} required/>
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required/>
      </div>
      {error && <p className="form-error" role="alert" aria-live="polite">{error}</p>}
      <button className="button primary" type="submit" disabled={isSubmitting}>{isSubmitting ? "Memproses…" : "Buat akun"}</button>
    </form>
    <p className="subtle form-switch">Sudah punya akun? <Link href="/login">Masuk</Link></p>
  </main>;
}
