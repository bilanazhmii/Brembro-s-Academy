"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthFrame, StatusMessage } from "../../components/portal-ui";
import { getSupabaseBrowserClient, publicPortalCallbackUrl } from "../../lib/supabase-browser";
import { readableError } from "../../lib/portal-data";

export default function ParentLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = await getSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      window.location.assign("/wali/portal");
    } catch (error) {
      setKind("error");
      setMessage(readableError(error, "Tidak dapat masuk. Coba lagi atau minta bantuan admin sekolah."));
      setBusy(false);
    }
  }

  async function sendPasswordReset() {
    if (!email.trim()) {
      setKind("error");
      setMessage("Masukkan email terlebih dahulu, lalu pilih lupa kata sandi.");
      return;
    }
    setBusy(true);
    try {
      const supabase = await getSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${publicPortalCallbackUrl()}?mode=recovery`,
      });
      if (error) throw error;
      setKind("success");
      setMessage("Jika alamat dapat dipulihkan, Supabase akan mengirim tautan untuk membuat kata sandi baru.");
    } catch (error) {
      setKind("error");
      setMessage(readableError(error, "Tautan pemulihan belum dapat dikirim."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame role="wali">
      <section className="portal-auth-card" aria-labelledby="parent-login-title">
        <p className="portal-kicker">MASUK ORANG TUA / WALI</p>
        <h2 id="parent-login-title">Selamat datang kembali.</h2>
        <p className="portal-auth-intro">Gunakan email yang telah diverifikasi dan disetujui oleh sekolah.</p>
        <StatusMessage kind={kind}>{message}</StatusMessage>
        <form className="portal-form" onSubmit={handleSubmit}>
          <label className="portal-field">
            <span>Email</span>
            <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="portal-field">
            <span>Kata sandi</span>
            <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button className="portal-primary-button" type="submit" disabled={busy}>{busy ? "Memeriksa…" : "Masuk ke portal"}<span aria-hidden="true">→</span></button>
        </form>
        <button className="portal-text-button" type="button" onClick={sendPasswordReset} disabled={busy}>Lupa kata sandi?</button>
        <div className="portal-auth-divider"><span>Belum punya akses?</span></div>
        <Link className="portal-secondary-button" href="/wali/daftar">Minta link registrasi kepada admin <span aria-hidden="true">↗</span></Link>
        <p className="portal-small-note">Pendaftaran baru memerlukan persetujuan undangan dan verifikasi email. Membuat akun saja belum membuka data siswa.</p>
      </section>
    </AuthFrame>
  );
}
