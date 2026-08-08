import Link from "next/link";
import { PackageRow } from "@/components/package-row";
import { packages } from "@/lib/data";

export default function Home() {
  return <main>
    <section className="container hero">
      <div>
        <div className="eyebrow">Unified AI Infrastructure</div>
        <h1>Satu gateway. Semua model.</h1>
      </div>
      <div className="hero-intro">
        <p>Akses model OpenAI dan Anthropic melalui satu API key, satu saldo, dan endpoint yang kompatibel dengan SDK pilihanmu.</p>
        <div className="hero-actions"><a href="#packages" className="button primary">Lihat paket</a><Link href="/docs" className="button ghost">Baca dokumentasi →</Link></div>
      </div>
    </section>
    <section className="container stats"><div className="stat"><strong>12.8M+</strong><span>Total request diproses</span></div><div className="stat"><strong>4.2B</strong><span>Token digunakan</span></div><div className="stat"><strong>99.97%</strong><span>Uptime 30 hari</span></div></section>
    <section className="container section" id="packages"><div className="section-head"><div><div className="eyebrow">Harga transparan</div><h2>Pilih kuotamu</h2></div><p className="section-note">Bayar sekali untuk masa aktif 24 jam. Top-up menambah token tanpa menggeser waktu kedaluwarsa.</p></div><div className="package-list">{packages.map((pkg, i) => <PackageRow key={pkg.slug} index={i} {...pkg}/>)}</div></section>
  </main>;
}
