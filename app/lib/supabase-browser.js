import { createClient } from "@supabase/supabase-js";

let clientPromise;

export function getSupabaseBrowserClient() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const response = await fetch("/api/supabase/config", { cache: "no-store" });
      if (!response.ok) throw new Error("Konfigurasi portal belum dapat dimuat.");
      const config = await response.json();
      if (!config.ready || !config.url || !config.publishableKey) {
        throw new Error("Portal belum terhubung ke Supabase. Tambahkan URL dan publishable key pada environment lokal/Vercel.");
      }
      return createClient(config.url, config.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    })().catch((error) => {
      clientPromise = undefined;
      throw error;
    });
  }
  return clientPromise;
}

export function publicPortalCallbackUrl() {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/wali/selesaikan-akun`;
}
