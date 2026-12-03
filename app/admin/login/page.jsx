"use client";

import { useState } from "react";
import { AuthFrame, StatusMessage } from "../../components/portal-ui";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";
import { readableError } from "../../lib/portal-data";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    let supabase;
    try {
      supabase = await getSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error("Sesi admin belum tersedia.");
      const { data: admin, error: roleError } = await supabase
        .from("academy_admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (roleError) throw roleError;
      if (!admin) {
        await supabase.auth.signOut();
        throw new Error("Akun ini tidak terdaftar sebagai admin sekolah.");
      }
      window.location.assign("/admin/portal");
    } catch (error) {
      setKind("error");
      setMessage(readableError(error, "Tidak dapat masuk ke ruang admin."));
      setBusy(false);
    }
  }

  return (
    <AuthFrame role="admin">
      <section className="portal-auth-card" aria-labelledby="admin-login-title">
        <p className="portal-kicker">MASUK ADMIN</p>
        <h2 id="admin-login-title">Ruang kelola sekolah.</h2>
        <p className="portal-auth-intro">Gunakan akun Auth yang sudah ditetapkan secara tepercaya sebagai admin. Tidak ada pendaftaran admin publik.</p>
        <StatusMessage kind={kind}>{message}</StatusMessage>
        <form className="portal-form" onSubmit={handleSubmit}>
          <label className="portal-field"><span>Email admin</span><input type="email" name="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="portal-field"><span>Kata sandi</span><input type="password" name="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="portal-primary-button" type="submit" disabled={busy}>{busy ? "Memeriksa…" : "Masuk sebagai admin"}<span aria-hidden="true">→</span></button>
        </form>
        <div className="portal-callout"><strong>Peran diverifikasi di database.</strong><span>Form login yang khusus bukan satu-satunya pengaman. RLS dan fungsi admin memeriksa ulang ID akun pada setiap permintaan.</span></div>
      </section>
    </AuthFrame>
  );
}
