"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PortalFrame, SectionHeading, StatusBadge, StatusMessage, LoadingState } from "../../components/portal-ui";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";
import { formatStudentValue, getStudentFields, readableError, studentDisplayName, studentFieldLabel } from "../../lib/portal-data";

export default function ParentPortalPage() {
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState(null);
  const [links, setLinks] = useState([]);
  const [requests, setRequests] = useState([]);
  const [students, setStudents] = useState([]);
  const [nis, setNis] = useState("");
  const [relationship, setRelationship] = useState("wali");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");

  const loadPortal = useCallback(async () => {
    const supabase = await getSupabaseBrowserClient();
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData.session?.user;
    if (!user) {
      window.location.assign("/wali/login");
      return;
    }

    const { data: accountData, error: accountError } = await supabase
      .from("guardian_accounts")
      .select("user_id, status, created_at, reviewed_at, review_note")
      .eq("user_id", user.id)
      .maybeSingle();
    if (accountError) throw accountError;
    setAccount(accountData);
    if (!accountData || accountData.status !== "approved") {
      setLinks([]);
      setRequests([]);
      setStudents([]);
      return;
    }

    const [linkResult, requestResult] = await Promise.all([
      supabase.from("guardian_students").select("student_nis, relationship, linked_at").eq("guardian_user_id", user.id).order("linked_at", { ascending: false }),
      supabase.from("guardian_student_requests").select("id, student_nis, relationship, status, requested_at, reviewed_at, review_note").eq("guardian_user_id", user.id).order("requested_at", { ascending: false }),
    ]);
    if (linkResult.error) throw linkResult.error;
    if (requestResult.error) throw requestResult.error;
    const nextLinks = linkResult.data || [];
    setLinks(nextLinks);
    setRequests(requestResult.data || []);

    const nises = [...new Set(nextLinks.map((link) => link.student_nis).filter((value) => value !== null && value !== undefined))];
    if (!nises.length) {
      setStudents([]);
      return;
    }
    const { data: studentRows, error: studentError } = await supabase
      .from("student_credential")
      .select("*")
      .in("nis", nises);
    if (studentError) throw studentError;
    setStudents(studentRows || []);
  }, []);

  useEffect(() => {
    let alive = true;
    void loadPortal()
      .catch((error) => {
        if (alive) {
          setKind("error");
          setMessage(readableError(error, "Portal belum siap. Pastikan migration simulasi sudah diterapkan dan sesi Supabase aktif."));
        }
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [loadPortal]);

  async function submitLinkRequest(event) {
    event.preventDefault();
    const normalizedNis = nis.trim();
    if (!/^\d+$/.test(normalizedNis)) {
      setKind("error");
      setMessage("Masukkan NIS dalam bentuk angka saja.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const supabase = await getSupabaseBrowserClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) throw new Error("Sesi berakhir. Masuk kembali sebagai wali.");
      const { error } = await supabase.from("guardian_student_requests").insert({
        guardian_user_id: user.id,
        student_nis: normalizedNis,
        relationship: relationship.trim() || "wali",
      });
      if (error) throw error;
      setNis("");
      setKind("success");
      setMessage("Permintaan tautan dikirim. Data siswa baru akan muncul setelah admin memeriksa dan menyetujuinya.");
      await loadPortal();
    } catch (error) {
      setKind("error");
      setMessage(readableError(error, "Permintaan belum dapat dikirim. Jika sudah ada permintaan yang menunggu, admin akan meninjaunya."));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <PortalFrame role="wali" active="portal"><LoadingState /></PortalFrame>;

  const status = account?.status;
  return (
    <PortalFrame role="wali" active="portal">
      <SectionHeading
        kicker="RINGKASAN WALI"
        title="Data keluarga yang tertaut."
        detail="Informasi di bawah hanya dimuat dari relasi yang telah disetujui admin."
        aside={<span className="portal-account-chip">{account ? <StatusBadge status={status} /> : "Akun belum terdaftar"}</span>}
      />
      <StatusMessage kind={kind}>{message}</StatusMessage>

      {!account ? (
        <section className="portal-panel portal-panel-narrow">
          <p className="portal-kicker">BELUM ADA STATUS WALI</p>
          <h2>Akun ini belum terhubung ke portal wali.</h2>
          <p>Minta undangan sekolah terlebih dahulu. Jika kamu adalah admin, gunakan halaman admin terpisah.</p>
          <Link className="portal-secondary-button" href="/wali/daftar">Minta link registrasi <span aria-hidden="true">→</span></Link>
        </section>
      ) : status === "pending" ? (
        <section className="portal-panel portal-panel-narrow">
          <p className="portal-kicker">PEMERIKSAAN SEKOLAH</p>
          <h2>Akun menunggu persetujuan.</h2>
          <p>Email kamu berhasil masuk ke sistem. Admin perlu menyetujui akun portal sebelum permintaan tautan siswa dapat dibuat.</p>
        </section>
      ) : status === "rejected" ? (
        <section className="portal-panel portal-panel-narrow">
          <p className="portal-kicker">STATUS AKUN</p>
          <h2>Akses belum disetujui.</h2>
          <p>{account.review_note || "Hubungi admin sekolah jika kamu merasa keputusan ini keliru."}</p>
        </section>
      ) : (
        <>
          <section className="portal-panel portal-link-request" aria-labelledby="request-student-title">
            <div className="portal-panel-heading">
              <div><p className="portal-kicker">PENAMBAHAN RELASI</p><h2 id="request-student-title">Ajukan tautan siswa.</h2></div>
              <span className="portal-number">01</span>
            </div>
            <p className="portal-panel-copy">Masukkan NIS yang diberikan sekolah. Permintaan belum membuka data dan belum menyatakan siswa tersebut ada.</p>
            <form className="portal-link-form" onSubmit={submitLinkRequest}>
              <label className="portal-field"><span>NIS siswa</span><input inputMode="numeric" pattern="[0-9]*" autoComplete="off" required value={nis} onChange={(event) => setNis(event.target.value)} placeholder="Contoh: 250104" /></label>
              <label className="portal-field"><span>Hubungan</span><select value={relationship} onChange={(event) => setRelationship(event.target.value)}><option value="wali">Wali</option><option value="ayah">Ayah</option><option value="ibu">Ibu</option><option value="lainnya">Lainnya</option></select></label>
              <button className="portal-primary-button" type="submit" disabled={busy}>{busy ? "Mengirim…" : "Kirim untuk ditinjau"}<span aria-hidden="true">→</span></button>
            </form>
          </section>

          <section className="portal-panel" aria-labelledby="linked-students-title">
            <div className="portal-panel-heading"><div><p className="portal-kicker">DATA TERTAUT</p><h2 id="linked-students-title">Siswa yang dapat dilihat.</h2></div><span className="portal-count">{students.length.toString().padStart(2, "0")}</span></div>
            {students.length ? (
              <div className="portal-student-list">
                {students.map((student, index) => {
                  const fields = getStudentFields(student);
                  const name = studentDisplayName(student);
                  const linked = links.find((item) => String(item.student_nis) === String(student.nis));
                  return (
                    <article className="portal-student-card" key={`${student.nis ?? "student"}-${index}`}>
                      <div className="portal-student-heading"><div><p className="portal-kicker">SISWA {String(index + 1).padStart(2, "0")}</p><h3>{name}</h3></div><span className="portal-student-nis">NIS {student.nis ?? "—"}</span></div>
                      <dl className="portal-data-grid">
                        {fields.map(([key, value]) => <div className="portal-data-field" key={key}><dt>{studentFieldLabel(key)}</dt><dd>{formatStudentValue(key, value)}</dd></div>)}
                      </dl>
                      {linked ? <p className="portal-record-note">Hubungan: {linked.relationship || "wali"} · ditautkan {linked.linked_at ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(linked.linked_at)) : "—"}</p> : null}
                    </article>
                  );
                })}
              </div>
            ) : <div className="portal-empty-state"><span className="portal-empty-number">—</span><div><h3>Belum ada siswa tertaut.</h3><p>Ajukan NIS di atas. Setelah admin memeriksa, siswa yang disetujui akan tampil di sini.</p></div></div>}
          </section>

          <section className="portal-panel" aria-labelledby="request-history-title">
            <div className="portal-panel-heading"><div><p className="portal-kicker">RIWAYAT PENGAJUAN</p><h2 id="request-history-title">Status permintaan NIS.</h2></div></div>
            {requests.length ? (
              <div className="portal-request-list">
                {requests.map((request) => (
                  <article className="portal-request-row" key={request.id}>
                    <div><strong>NIS {request.student_nis}</strong><span>{request.relationship || "wali"} · {request.requested_at ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(request.requested_at)) : "Tanggal tidak tersedia"}</span>{request.review_note ? <small>{request.review_note}</small> : null}</div>
                    <StatusBadge status={request.status} />
                  </article>
                ))}
              </div>
            ) : <p className="portal-muted-copy">Belum ada permintaan yang dikirim.</p>}
          </section>
          <p className="portal-privacy-note">Data siswa merupakan data pribadi. Jangan membagikan tangkapan layar portal ini ke ruang publik.</p>
        </>
      )}
    </PortalFrame>
  );
}
