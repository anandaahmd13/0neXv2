import Link from "next/link";

type Props = { slug: string; name: string; tokens: string; price: string; featured?: boolean };
export function PackageCard({ slug, name, tokens, price, featured }: Props) {
  return <article className={`package ${featured ? "featured" : ""}`}>{featured && <span className="package-badge">Terpopuler</span>}<small>{name}</small><h3>{tokens}</h3><div className="price">{price}</div><ul><li>✓ Masa aktif 24 jam</li><li>✓ Semua model text</li><li>✓ Streaming & tool calls</li><li>✓ Tanpa biaya bulanan</li></ul><Link className={`button ${featured ? "primary" : ""}`} href={`/buy/${slug}`}>Pilih paket</Link></article>;
}
