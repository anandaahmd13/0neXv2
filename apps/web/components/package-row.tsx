import Link from "next/link";

type Props = { slug: string; name: string; tokens: string; price: string; featured?: boolean; index?: number };
export function PackageRow({ slug, name, tokens, price, featured, index = 0 }: Props) {
  return (
    <article className={`package-row ${featured ? "featured" : ""}`} style={{ "--i": index } as React.CSSProperties}>
      <div className="package-row-info">
        <div className="package-row-name">
          <strong>{name}</strong>
          {featured && <span className="package-badge-inline">Terpopuler</span>}
        </div>
        <span className="package-row-tokens mono">{tokens} token</span>
      </div>
      <ul className="package-row-features">
        <li>✓ Masa aktif 24 jam</li>
        <li>✓ Semua model text</li>
        <li>✓ Streaming & tool calls</li>
      </ul>
      <div className="package-row-side">
        <div className="package-row-price">{price}</div>
        <Link className={`button ${featured ? "primary" : ""}`} href={`/buy/${slug}`}>Pilih paket</Link>
      </div>
    </article>
  );
}
