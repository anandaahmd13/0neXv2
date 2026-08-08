import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "0neX-API — Unified AI Gateway",
  description: "Akses model OpenAI dan Anthropic melalui satu gateway, satu saldo, dan satu API key.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>
    <header className="nav">
      <div className="nav-inner">
        <Link href="/" className="brand"><span className="brand-mark">0X</span> 0neX-API</Link>
        <nav className="nav-links" aria-label="Navigasi utama">
          <Link href="/#packages">Paket</Link><Link href="/docs">Dokumentasi</Link><Link href="/status">Status</Link>
          <Link href="/login" className="button ghost">Masuk</Link>
        </nav>
      </div>
    </header>
    {children}
  </body></html>;
}
