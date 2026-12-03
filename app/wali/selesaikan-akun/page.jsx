"use client";

import { useEffect, useState } from "react";
import { AuthFrame, LoadingState, StatusMessage } from "../../components/portal-ui";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";
import { readableError } from "../../lib/portal-data";

export default function CompleteParentAccountPage() {
  const [ready, setReady] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");

  useEffect(() => {
    let alive = true;
    let subscription;
    setIsRecovery(new URLSearchParams(window.location.search).get("mode") === "recovery");
    async function prepare() {
      try {
        const supabase = await getSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        if (!alive) return;
        if (data.session?.user) {
          setUserEmail(data.session.user.email || "");
          setReady(true);
        } else {
          setMessage("Tautan belum aktif atau sudah kedaluwarsa. Buka kembali tautan dari email atau minta tautan baru kepada admin.");
          setKind("error");
          setReady(true);
        }
        const result = supabase.auth.onAuthStateChange((_event, session) => {
          if (session?.user && alive) {
            setUserEmail(session.user.email || "");
            setReady(true);
            setMessage("");
          }
        });
        subscription = result.data.subscription;
      } catch (error) {
        if (!alive) return;
        setMessage(readableError(error, "Konfigurasi Supabase belum siap."));
        setKind("error");
        setReady(true);
      }
    }
    void prepare();
    return () => {
      alive = false;
      subscription?.unsubscribe();
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (password.length < 8) {
      setKind("error");
      setMessage("Gunakan kata sandi minimal 8 karakter.");
      return;
    }
    if (password !== confirm) {
      setKind("error");
      setMessage("Konfirmasi kata sandi belum sama.");
      return;
    }
    setBusy(true);
    try {
      const supabase = await getSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      window.location.assign("/wali/portal");
    } catch (error) {
      setKind("error");
      setMessage(readableError(error, "Kata sandi belum berhasil disimpan."));
      setBusy(false);
    }
  }

  return (
    <AuthFrame role="wali">
      <section className="portal-auth-card" aria-labelledby="complete-account-title">
        <p className="portal-kicker">{isRecovery ? "PEMULIHAN AKUN" : "UNDANGAN SEKOLAH"}</p>
        <h2 id="complete-account-title">Buat kata sandi.</h2>
        <p className="portal-auth-intro">{userEmail ? `Tautan aktif untuk ${userEmail}.` : "Gunakan tautan dari email Supabase untuk menyelesaikan akun."}</p>
        {!ready ? <LoadingState text="Memeriksa tautan…" /> : null}
        <StatusMessage kind={kind}>{message}</StatusMessage>
        {ready && userEmail ? (
          <form className="portal-form" onSubmit={handleSubmit}>
            <label className="portal-field"><span>Kata sandi baru</span><input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <label className="portal-field"><span>Ulangi kata sandi</span><input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
            <button className="portal-primary-button" type="submit" disabled={busy}>{busy ? "Menyimpan…" : "Simpan dan lanjutkan"}<span aria-hidden="true">→</span></button>
          </form>
        ) : null}
        <p className="portal-small-note">Konfirmasi email dan persetujuan akun sekolah adalah pemeriksaan terpisah. Setelah selesai, status wali mungkin tetap menunggu admin.</p>
      </section>
    </AuthFrame>
  );
}
