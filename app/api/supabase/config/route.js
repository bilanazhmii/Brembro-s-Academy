import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    "";

  const ready = Boolean(url && publishableKey);
  return NextResponse.json(
    {
      ready,
      url: ready ? url : "",
      publishableKey: ready ? publishableKey : "",
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
