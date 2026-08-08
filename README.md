# 0neX-API

Storefront dan unified API gateway untuk menjual paket kuota token OpenAI/Anthropic melalui domain sendiri.

## Status implementasi

Fondasi MVP mencakup:

- storefront paket 10M–100M token;
- akun username/password dan session server-side;
- multi API key per member dengan secret sekali tampil;
- lifecycle aktif 24 jam, top-up, expiry, dan reaktivasi admin;
- ledger kuota dengan reservation atomik;
- OpenAI-compatible `/v1/chat/completions`;
- Anthropic-native `/anthropic/v1/messages` dan token counting;
- model discovery, statistik, leaderboard, dan panel admin;
- Docker Compose untuk VPS.

Checkout/payment belum diaktifkan sampai payment gateway dipilih.

## Menjalankan lokal

Prasyarat: Node.js 22, pnpm 10, Docker.

```bash
cp .env.example .env
pnpm install
docker compose up -d postgres redis
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:4000
- Health: http://localhost:4000/health/ready

## Security notes

- Jangan commit `.env`.
- Gunakan secret acak minimal 32 byte untuk session, HMAC API key, dan enkripsi provider.
- Plaintext gateway key hanya ditampilkan satu kali.
- Prompt dan completion tidak dicatat secara default.
- Sebelum produksi, ganti password admin seed, aktifkan HTTPS, backup PostgreSQL, dan batasi akses VPS.
