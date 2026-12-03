"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthFrame, StatusMessage } from "../../components/portal-ui";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";
import { readableError } from "../../lib/portal-data";

export default function ParentRequestAccessPage() {
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = await getSupabaseBrowserClient();
      const { error } = await supabase.from("guardian_registration_requests").insert({
        requested_email: form.email.trim().toLowerCase(),
        requester_name: form.name.trim() || null,
        requester_phone: form.phone.trim() || null,
      });
      if (error) throw error;
      setKind("success");
      setMessage("Permintaan sudah dikirim untuk ditinjau sekolah. Jika disetujui, admin akan mengirim undangan ke alamat email yang dicantumkan.");
      setForm({ name: "", email: "", phone: "" });
    } catch (error) {
      setKind("info");
      setMessage(readableError(error, "Permintaan sudah tercatat atau belum dapat dikirim. Admin sekolah akan meninjau alamat yang diberikan."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame role="wali">
      <section className="portal-auth-card" aria-labelledby="parent-request-title">
        <p className="portal-kicker">PERMINTAAN AKSES</p>
        <h2 id="parent-request-title">Minta link registrasi.</h2>
        <p className="portal-auth-intro">Admin sekolah meninjau alamat email sebelum mengirim undangan. Email pribadi diperbolehkan; domain saja tidak membuktikan status wali.</p>
        <StatusMessage kind={kind}>{message}</StatusMessage>
        <form className="portal-form" onSubmit={handleSubmit}>
          <label className="portal-field">
            <span>Nama wali <small>opsional</small></span>
            <input type="text" name="name" autoComplete="name" maxLength={160} value={form.name} onChange={(event) => update("name", event.target.value)} />
          </label>
          <label className="portal-field">
            <span>Email yang akan dipakai masuk</span>
            <input type="email" name="email" autoComplete="email" maxLength={320} required value={form.email} onChange={(event) => update("email", event.target.value)} />
          </label>
          <label className="portal-field">
            <span>Nomor telepon <small>opsional</small></span>
            <input type="tel" name="phone" autoComplete="tel" maxLength={40} value={form.phone} onChange={(event) => update("phone", event.target.value)} />
          </label>
          <button className="portal-primary-button" type="submit" disabled={busy}>{busy ? "Mengirim…" : "Kirim permintaan"}<span aria-hidden="true">→</span></button>
        </form>
        <div className="portal-callout"><strong>Belum meminta NIS di sini.</strong><span>Penautan siswa dilakukan setelah akun wali disetujui dan memerlukan pemeriksaan admin.</span></div>
        <p className="portal-auth-switchline">Sudah punya akun? <Link href="/wali/login">Masuk sebagai wali</Link></p>
      </section>
    </AuthFrame>
  );
}
