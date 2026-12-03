"use client";

import Link from "next/link";
import { getSupabaseBrowserClient } from "../lib/supabase-browser";

export function PortalFrame({ role = "wali", active, children }) {
  const isAdmin = role === "admin";
  const navItems = isAdmin
    ? [
        { href: "/admin/portal", label: "Antrean persetujuan", key: "portal" },
        { href: "/admin/login", label: "Masuk admin", key: "login" },
      ]
    : [
        { href: "/wali/portal", label: "Ringkasan wali", key: "portal" },
        { href: "/wali/daftar", label: "Minta akses", key: "request" },
        { href: "/wali/login", label: "Masuk wali", key: "login" },
      ];

  async function signOut() {
    try {
      const supabase = await getSupabaseBrowserClient();
      await supabase.auth.signOut();
    } finally {
      window.location.assign(isAdmin ? "/admin/login" : "/wali/login");
    }
  }

  return (
    <div className="portal-app">
      <aside className="portal-rail">
        <Link href="/" className="portal-brand" aria-label="Brembo Academy, beranda">
          <span className="portal-brand-name">Brembo</span>
          <span className="portal-brand-sub">ACADEMY · PORTAL {isAdmin ? "ADMIN" : "WALI"}</span>
        </Link>
        <span className="portal-rule" />
        <p className="portal-rail-label">NAVIGASI</p>
        <nav className="portal-nav" aria-label="Navigasi portal">
          {navItems.map((item) => (
            <Link
              className={`portal-nav-link${active === item.key ? " is-active" : ""}`}
              href={item.href}
              key={item.key}
              aria-current={active === item.key ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="portal-rail-bottom">
          <span className="portal-redline" />
          <p>{isAdmin ? "Persetujuan disimpan dan ditegakkan oleh database." : "Data siswa hanya terbuka setelah hubungan disetujui."}</p>
          <Link href="/" className="portal-home-link">Kembali ke beranda <span aria-hidden="true">↗</span></Link>
        </div>
      </aside>
      <div className="portal-workspace">
        <header className="portal-topbar">
          <div className="portal-crumb"><span>Brembo Academy</span><b aria-hidden="true">/</b><strong>{isAdmin ? "Portal admin" : "Portal orang tua"}</strong></div>
          <button className="portal-quiet-button" type="button" onClick={signOut}>Keluar</button>
        </header>
        <main className="portal-content">{children}</main>
        <footer className="portal-footer">
          <span>Brembo Academy · Simulasi portal sekolah</span>
          <span>Hak akses dibatasi oleh Supabase RLS</span>
        </footer>
      </div>
    </div>
  );
}

export function AuthFrame({ role = "wali", children }) {
  const isAdmin = role === "admin";
  return (
    <div className="portal-auth-page">
      <aside className="portal-auth-aside">
        <Link href="/" className="portal-brand portal-brand-light">
          <span className="portal-brand-name">Brembo</span>
          <span className="portal-brand-sub">ACADEMY · PORTAL {isAdmin ? "ADMIN" : "WALI"}</span>
        </Link>
        <div className="portal-auth-aside-copy">
          <p className="portal-kicker">{isAdmin ? "RUANG KELOLA" : "AKSES KELUARGA"}</p>
          <h1>{isAdmin ? "Keputusan yang tercatat. Akses yang terukur." : "Informasi siswa, hanya untuk wali yang terverifikasi."}</h1>
          <p>{isAdmin ? "Tinjau undangan, status akun, dan permintaan tautan siswa. Setiap tindakan admin diperiksa kembali oleh database." : "Email diverifikasi, akun disetujui sekolah, lalu NIS ditautkan setelah pemeriksaan admin."}</p>
        </div>
        <span className="portal-auth-aside-foot">BREMBO ACADEMY · PORTAL SIMULASI</span>
      </aside>
      <main className="portal-auth-main">
        <div className="portal-auth-top"><Link href="/" className="portal-back-link">← Beranda</Link><span>{isAdmin ? "ADMINISTRATOR" : "ORANG TUA / WALI"}</span></div>
        {children}
        <p className="portal-auth-foot">Akses akun dilindungi oleh autentikasi Supabase dan kebijakan RLS.</p>
      </main>
    </div>
  );
}

export function StatusMessage({ kind = "info", children }) {
  if (!children) return null;
  return <p className={`portal-message portal-message-${kind}`} role="status" aria-live="polite">{children}</p>;
}

export function StatusBadge({ status }) {
  const labels = {
    pending: "Menunggu",
    approved: "Disetujui",
    rejected: "Ditolak",
    claimed: "Akun ditautkan",
  };
  return <span className={`portal-status portal-status-${status || "unknown"}`}>{labels[status] || status || "Belum ada status"}</span>;
}

export function SectionHeading({ kicker, title, detail, aside }) {
  return (
    <div className="portal-section-heading">
      <div>
        {kicker ? <p className="portal-kicker">{kicker}</p> : null}
        <h1>{title}</h1>
        {detail ? <p className="portal-lead">{detail}</p> : null}
      </div>
      {aside ? <div className="portal-heading-aside">{aside}</div> : null}
    </div>
  );
}

export function LoadingState({ text = "Memuat portal…" }) {
  return <div className="portal-loading" role="status"><span className="portal-loading-mark" />{text}</div>;
}
