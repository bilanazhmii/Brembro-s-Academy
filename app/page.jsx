import { readFileSync } from "node:fs";
import { join } from "node:path";
import Script from "next/script";

const sourcePath = join(process.cwd(), "content", "site.html");
const source = readFileSync(sourcePath, "utf8");
const bodyMatch = source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

if (!bodyMatch) {
  throw new Error(`Markup halaman tidak memiliki elemen body: ${sourcePath}`);
}

// Sumber HTML hanya markup statis proyek. Skrip dimuat terpisah melalui next/script.
const pageMarkup = bodyMatch[1]
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
  .trim();

export default function HomePage() {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: pageMarkup }} />
      <Script src="/script.js" strategy="afterInteractive" />
    </>
  );
}
