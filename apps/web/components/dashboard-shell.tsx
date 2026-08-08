import Link from "next/link";

export function DashboardShell({ children, active = "Ringkasan" }: { children: React.ReactNode; active?: string }) {
  const links: ReadonlyArray<readonly [string, string]> = [["Ringkasan", "/dashboard"], ["API Keys", "/keys"], ["Penggunaan", "/usage"], ["Leaderboard", "/leaderboard"], ["Pengaturan", "/settings"]];
  return <div className="grid"><aside className="sidebar"><div className="eyebrow" style={{ padding: "0 12px 14px" }}>Workspace</div>{links.map(([label, href]) => <Link key={href} href={href} className={active === label ? "active" : ""}>{label}</Link>)}</aside><main className="main">{children}</main></div>;
}
