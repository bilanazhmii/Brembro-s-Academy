"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PortalFrame, SectionHeading, StatusBadge, StatusMessage, LoadingState } from "../../components/portal-ui";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";
import { readableError } from "../../lib/portal-data";

const TAB_ITEMS = [
  { key: "invites", label: "Undangan" },
  { key: "accounts", label: "Akun wali" },
  { key: "links", label: "Tautan NIS" },
];

export default function AdminPortalPage() {
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [activeTab, setActiveTab] = useState("invites");
  const [requests, setRequests] = useState([]);
  const [guardians, setGuardians] = useState([]);
  const [studentRequests, setStudentRequests] = useState([]);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");
  const [callbackUrl, setCallbackUrl] = useState("");

  const loadQueues = useCallback(async () => {
    const supabase = await getSupabaseBrowserClient();
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData.session?.user;
    if (!user) {
      window.location.assign("/admin/login");
      return;
    }

    const { data: adminRow, error: adminError } = await supabase
      .from("academy_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (adminError) throw adminError;
    if (!adminRow) {
      await supabase.auth.signOut();
      setAuthorized(false);
      setMessage("Akun aktif ini tidak tercatat sebagai admin sekolah.");
      setKind("error");
      return;
    }
    setAuthorized(true);

    const [requestResult, guardianResult, studentRequestResult] = await Promise.all([
      supabase.from("guardian_registration_requests").select("id, requested_email, requester_name, requester_phone, status, requested_at, reviewed_at, review_note").order("requested_at", { ascending: false }).limit(100),
      supabase.rpc("admin_list_guardians"),
      supabase.from("guardian_student_requests").select("id, guardian_user_id, student_nis, relationship, status, requested_at, reviewed_at, review_note").order("requested_at", { ascending: false }).limit(100),
    ]);
    if (requestResult.error) throw requestResult.error;
    if (guardianResult.error) throw guardianResult.error;
    if (studentRequestResult.error) throw studentRequestResult.error;
    setRequests(requestResult.data || []);
    setGuardians(guardianResult.data || []);
    setStudentRequests(studentRequestResult.data || []);
  }, []);

  useEffect(() => {
    let alive = true;
    setCallbackUrl(`${window.location.origin}/wali/selesaikan-akun`);
    void loadQueues()
      .catch((error) => {
        if (!alive) return;
        setKind("error");
        setMessage(readableError(error, "Data admin belum dapat dimuat. Pastikan migration portal wali sudah diterapkan dan akun ini tercatat di academy_admins."));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [loadQueues]);

  const guardianById = useMemo(() => new Map(guardians.map((guardian) => [guardian.user_id, guardian])), [guardians]);
  const counts = useMemo(() => ({
    invites: requests.filter((row) => row.status === "pending").length,
    accounts: guardians.filter((row) => row.status === "pending").length,
    links: studentRequests.filter((row) => row.status === "pending").length,
  }), [requests, guardians, studentRequests]);

  async function review(type, id, approved) {
    setBusyId(`${type}:${id}`);
    setMessage("");
    try {
      const supabase = await getSupabaseBrowserClient();
      const names = {
        invite: "admin_review_registration_request",
        account: "admin_review_guardian_account",
        link: "admin_review_guardian_student_request",
      };
      const args = type === "invite"
        ? { p_request_id: id, p_approved: approved, p_note: null }
        : type === "account"
          ? { p_guardian_user_id: id, p_approved: approved, p_note: null }
          : { p_request_id: id, p_approved: approved, p_note: null };
      const { data, error } = await supabase.rpc(names[type], args);
      if (error) throw error;
      setKind("success");
      setMessage(type === "invite" && approved && data === "claimed"
        ? "Email ini sudah memiliki akun Auth. Akun tersebut ditautkan sebagai wali; tidak perlu mengirim undangan baru."
        : approved ? "Persetujuan tersimpan." : "Permintaan ditolak dan keputusan tercatat.");
      await loadQueues();
    } catch (error) {
      setKind("error");
      setMessage(readableError(error, "Keputusan belum dapat disimpan."));
    } finally {
      setBusyId("");
    }
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setKind("success");
      setMessage(`${label} disalin.`);
    } catch {
      setKind("error");
      setMessage("Clipboard tidak tersedia. Salin teks yang tampil secara manual.");
    }
  }

  if (loading) return <PortalFrame role="admin" active="portal"><LoadingState text="Memeriksa peran admin dan memuat antrean…" /></PortalFrame>;
  if (!authorized) return <PortalFrame role="admin" active="portal"><StatusMessage kind={kind}>{message || "Akses admin tidak tersedia."}</StatusMessage><section className="portal-panel portal-panel-narrow"><p className="portal-kicker">AKSES DITOLAK</p><h2>Admin harus ditetapkan secara tepercaya.</h2><p>Tambahkan UUID Auth yang berwenang ke <code>academy_admins</code> dari SQL Editor. Tidak ada formulir pendaftaran admin publik.</p><a className="portal-secondary-button" href="/admin/login">Kembali ke login admin <span aria-hidden="true">→</span></a></section></PortalFrame>;

  return (
    <PortalFrame role="admin" active="portal">
      <SectionHeading
        kicker="RUANG KELOLA · ADMIN"
        title="Persetujuan akses."
        detail="Periksa identitas dan alasan permintaan sebelum membuka akses ke data siswa."
        aside={<button className="portal-quiet-button" type="button" onClick={() => { setLoading(true); void loadQueues().finally(() => setLoading(false)); }}>Muat ulang ↻</button>}
      />
      <StatusMessage kind={kind}>{message}</StatusMessage>

      <div className="portal-metric-row">
        {TAB_ITEMS.map((item) => <button className={`portal-metric${activeTab === item.key ? " is-selected" : ""}`} key={item.key} type="button" onClick={() => setActiveTab(item.key)}><span>{String(counts[item.key]).padStart(2, "0")}</span><small>{item.label} menunggu</small></button>)}
      </div>

        <section className="portal-panel portal-invite-instructions" aria-labelledby="invite-setup-title">
        <div className="portal-panel-heading"><div><p className="portal-kicker">SETELAH PERMINTAAN DISETUJUI</p><h2 id="invite-setup-title">Selesaikan akses lewat Supabase Auth.</h2></div><span className="portal-number">01</span></div>
        <div className="portal-invite-grid">
          <p>Untuk email yang belum punya akun, buka Supabase Dashboard → Authentication → Users → Invite user dan kirim ke alamat yang disetujui. Jika akun Auth sudah ada, sistem menautkannya sebagai wali; tidak perlu undangan baru. Pastikan emailnya terverifikasi sebelum menyetujui akun wali.</p>
          <div className="portal-copy-control"><span>Redirect URL untuk tautan undangan</span><code>{callbackUrl || "/wali/selesaikan-akun"}</code><button className="portal-small-button" type="button" onClick={() => void copyText(callbackUrl, "Callback URL")}>Salin callback</button></div>
        </div>
        <p className="portal-small-note">Pastikan callback URL di atas diizinkan di Supabase Auth → URL Configuration. Tautan undangan membawa wali baru ke layar untuk menetapkan kata sandi. Browser tidak memegang service-role key.</p>
      </section>

      <div className="portal-tabs" role="tablist" aria-label="Antrean admin">
        {TAB_ITEMS.map((item) => <button key={item.key} className={`portal-tab${activeTab === item.key ? " is-active" : ""}`} type="button" role="tab" aria-selected={activeTab === item.key} onClick={() => setActiveTab(item.key)}>{item.label}<span>{counts[item.key]}</span></button>)}
      </div>

      {activeTab === "invites" ? (
        <section className="portal-panel" aria-labelledby="invite-queue-title">
          <div className="portal-panel-heading"><div><p className="portal-kicker">SEBELUM ADA AKUN AUTH</p><h2 id="invite-queue-title">Permintaan link registrasi.</h2></div><span className="portal-count">{requests.length.toString().padStart(2, "0")}</span></div>
          {requests.length ? <div className="portal-admin-list">{requests.map((item) => <article className="portal-admin-row" key={item.id}>
            <div className="portal-admin-row-main"><div className="portal-admin-person"><strong>{item.requester_name || "Nama belum diisi"}</strong><span>{item.requested_email}</span></div><div className="portal-admin-meta"><span>{item.requester_phone || "Telepon tidak dicantumkan"}</span><span>{item.requested_at ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.requested_at)) : "—"}</span></div></div>
            <div className="portal-admin-row-actions"><StatusBadge status={item.status} />{item.status === "pending" ? <><button className="portal-small-button" type="button" disabled={Boolean(busyId)} onClick={() => void review("invite", item.id, true)}>Setujui</button><button className="portal-danger-button" type="button" disabled={Boolean(busyId)} onClick={() => void review("invite", item.id, false)}>Tolak</button></> : null}</div>
          </article>)}</div> : <div className="portal-empty-state"><span className="portal-empty-number">—</span><div><h3>Antrean kosong.</h3><p>Permintaan baru dari halaman wali akan muncul di sini.</p></div></div>}
        </section>
      ) : null}

      {activeTab === "accounts" ? (
        <section className="portal-panel" aria-labelledby="accounts-queue-title">
          <div className="portal-panel-heading"><div><p className="portal-kicker">SETELAH KONFIRMASI EMAIL</p><h2 id="accounts-queue-title">Akun wali.</h2></div><span className="portal-count">{guardians.length.toString().padStart(2, "0")}</span></div>
          {guardians.length ? <div className="portal-admin-list">{guardians.map((guardian) => <article className="portal-admin-row" key={guardian.user_id}>
            <div className="portal-admin-row-main"><div className="portal-admin-person"><strong>{guardian.email || "Email tidak tersedia"}</strong><span className="portal-mono">{guardian.user_id}</span></div><div className="portal-admin-meta"><span>{guardian.email_confirmed ? "Email terverifikasi" : "Email belum dikonfirmasi"}</span><span>{guardian.created_at ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(guardian.created_at)) : "—"}</span></div></div>
            <div className="portal-admin-row-actions"><StatusBadge status={guardian.status} />{guardian.status === "pending" ? <><button className="portal-small-button" type="button" disabled={Boolean(busyId) || !guardian.email_confirmed} title={!guardian.email_confirmed ? "Email harus dikonfirmasi terlebih dahulu" : undefined} onClick={() => void review("account", guardian.user_id, true)}>Setujui</button><button className="portal-danger-button" type="button" disabled={Boolean(busyId)} onClick={() => void review("account", guardian.user_id, false)}>Tolak</button></> : null}</div>
          </article>)}</div> : <p className="portal-muted-copy">Belum ada akun wali untuk ditinjau.</p>}
        </section>
      ) : null}

      {activeTab === "links" ? (
        <section className="portal-panel" aria-labelledby="links-queue-title">
          <div className="portal-panel-heading"><div><p className="portal-kicker">PENGECEKAN IDENTITAS</p><h2 id="links-queue-title">Permintaan tautan NIS.</h2></div><span className="portal-count">{studentRequests.length.toString().padStart(2, "0")}</span></div>
          {studentRequests.length ? <div className="portal-admin-list">{studentRequests.map((item) => {
            const guardian = guardianById.get(item.guardian_user_id);
            return <article className="portal-admin-row" key={item.id}>
              <div className="portal-admin-row-main"><div className="portal-admin-person"><strong>NIS {item.student_nis}</strong><span>{guardian?.email || "Akun wali tidak ditemukan"}</span></div><div className="portal-admin-meta"><span>Hubungan: {item.relationship || "wali"}</span><span>{item.requested_at ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.requested_at)) : "—"}</span></div></div>
              <div className="portal-admin-row-actions"><StatusBadge status={item.status} />{item.status === "pending" ? <><button className="portal-small-button" type="button" disabled={Boolean(busyId) || guardian?.status !== "approved"} title={guardian?.status !== "approved" ? "Akun wali harus disetujui dahulu" : undefined} onClick={() => void review("link", item.id, true)}>Setujui</button><button className="portal-danger-button" type="button" disabled={Boolean(busyId)} onClick={() => void review("link", item.id, false)}>Tolak</button></> : null}</div>
            </article>;
          })}</div> : <p className="portal-muted-copy">Belum ada permintaan NIS.</p>}
        </section>
      ) : null}
      <p className="portal-privacy-note">Tindakan di halaman ini memanggil RPC admin. Database memeriksa peran dan menolak permintaan langsung yang bukan dari admin terdaftar.</p>
    </PortalFrame>
  );
}
