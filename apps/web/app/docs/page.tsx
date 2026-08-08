export default function Docs() {
  return <main className="container section">
    <div className="eyebrow">Developer docs</div>
    <h1 style={{ fontSize: 64 }}>Integrasi dalam menit.</h1>
    <p className="section-note">Gunakan SDK OpenAI dengan base URL 0neX-API, atau panggil endpoint Messages API Anthropic secara native.</p>
    <section className="cards" style={{ gridTemplateColumns: "1fr 1fr" }}>
      <article className="terminal">
        <div className="terminal-head"><span className="dot"/><span className="dot"/><span className="dot"/></div>
        <pre><span className="code-accent">OpenAI-compatible</span>{`\n`}baseURL: https://domain.com/v1{`\n`}Authorization: Bearer sk-...</pre>
      </article>
      <article className="terminal">
        <div className="terminal-head"><span className="dot"/><span className="dot"/><span className="dot"/></div>
        <pre><span className="code-accent">Anthropic-native</span>{`\n`}endpoint: https://domain.com/anthropic/v1/messages{`\n`}x-api-key: sk-...</pre>
      </article>
    </section>
    <h2>Aturan kuota</h2>
    <p className="section-note">Setiap request memotong input + output token. Gateway mereservasi input estimate + max output sebelum menghubungi provider, lalu mengembalikan selisih yang tidak terpakai.</p>
  </main>;
}
