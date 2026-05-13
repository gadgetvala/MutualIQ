<div align="center">

# 📊 MutualIQ

### Your Mutual Funds. Decoded.

**A privacy-first, browser-only intelligence layer for your mutual fund portfolio.**
Track live NAV, detect overlap across funds, surface concentration risk, visualize sector allocation, and chat with your portfolio — all without ever creating an account.

[![Made with TanStack Start](https://img.shields.io/badge/TanStack-Start_v1-FF4154?style=flat-square&logo=react)](https://tanstack.com/start)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind v4](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite)](https://vitejs.dev/)
[![Privacy First](https://img.shields.io/badge/Privacy-100%25_Local-22c55e?style=flat-square&logo=shieldsdotio)](#-privacy--data)

[Features](#-features) · [Tech Stack](#-tech-stack) · [Getting Started](#-getting-started)

<br />

<img src="static/Dashboard-%C2%B7-MutualIQ.png" alt="MutualIQ Dashboard" width="100%" style="border-radius: 12px;" />

</div>

---

## ✨ Why MutualIQ?

Most portfolio trackers want your PAN, your phone number, and the keys to your KYC. **MutualIQ wants none of that.**

Everything — your holdings, buy prices, sectors, NAV history, even your AI chat conversations — lives **inside your browser** in IndexedDB. No signup. No backend. No cloud sync. Close the tab and your data stays exactly where it was: on your device.

But "local-only" doesn't mean "feature-poor". MutualIQ ships with a fintech-grade analytics engine that rivals paid platforms.

---

## 🚀 Features

### 📈 Portfolio Tracking

- **Search 5,000+ Indian mutual funds** via the [mfapi.in](https://mfapi.in) public NAV feed
- Add holdings with **invested units + buy price** — track unrealized P/L per fund
- **Live NAV-based valuation** refreshed on every visit
- Beautiful **growth charts** with Recharts area + pie visualizations
- Per-fund returns: absolute, %, and CAGR

### 🔬 Deep Analytics

- **Overlap Engine** — Pairwise duplication detection across funds (e.g. _"HDFC Top 100 and ICICI Bluechip share 47% of holdings"_)
- **Concentration Risk** — Flags single-stock and sector over-exposure
- **Diversification Score** — A single 0–100 metric summarizing portfolio health
- **Sector Allocation** — Auto-mapped sector weights with visual breakdown
- **Holdings Analysis** — Drill into individual stock weights across the entire portfolio

### 🤖 AI Chat

- ChatGPT-style **multi-conversation** interface with searchable rail
- Bring-your-own-key for **OpenAI** & **Anthropic** with multi-model selection
- Per-provider default model picker
- Conversations persist locally — pin, rename, delete

### 📥 CAS Import

- Parse CAMS Consolidated Account Statement PDFs into local holdings

### 🎨 Premium UX

- **Navy Trust** dark fintech palette with `oklch` semantic tokens
- **Sora** display + **Manrope** body typography
- Framer Motion micro-interactions on every card, chart, and route transition
- Fully **responsive** — sidebar on desktop, bottom nav on mobile
- **Light / Dark / System** theme switcher

### 🔐 Privacy & Data

| What                 | Where it lives                                     |
| -------------------- | -------------------------------------------------- |
| Portfolio holdings   | IndexedDB (`portfolio` table)                      |
| Cached fund metadata | IndexedDB (`cachedFunds` table, 24h TTL)           |
| Chat conversations   | IndexedDB (in-memory + persisted)                  |
| LLM API keys         | IndexedDB only — **never transmitted** to MutualIQ |
| NAV requests         | Public `api.mfapi.in` (no auth, no cookies)        |

**Export** your entire portfolio to JSON anytime from Settings → "Export JSON".
**Reset** everything with one click. No "are you sure we can't keep just a little?" dark patterns.

---

## 📸 Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <strong>Portfolio</strong><br />
      <img src="static/Portfolio-%C2%B7-MutualIQ.png" alt="Portfolio — holdings table with live P/L" width="100%" />
    </td>
    <td align="center" width="50%">
      <strong>Analytics</strong><br />
      <img src="static/Analytics-%C2%B7-MutualIQ.png" alt="Analytics — sector breakdown, overlap matrix, diversification score" width="100%" />
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <strong>Compare Funds</strong><br />
      <img src="static/Compare-Funds-%C2%B7-MutualIQ.png" alt="Compare Funds — sector exposure radar chart" width="100%" />
    </td>
    <td align="center" width="50%">
      <strong>AI Chat</strong><br />
      <img src="static/MutualIQ-%E2%80%94-Mutual-fund-portfolio-intelligence.png" alt="AI Chat — portfolio-aware multi-conversation interface" width="100%" />
    </td>
  </tr>
</table>

---

## 🧩 Tech Stack

| Layer           | Choice                                                                         |
| --------------- | ------------------------------------------------------------------------------ |
| **Framework**   | TanStack Start v1 (SSR + file-based routing)                                   |
| **Build**       | Vite 8                                                                         |
| **UI**          | React 19 + TypeScript (strict)                                                 |
| **Styling**     | Tailwind CSS v4 (native `@import` + theme tokens in `oklch`)                   |
| **Components**  | shadcn/ui (Radix primitives)                                                   |
| **State**       | Zustand (UI) + TanStack Query (data)                                           |
| **Storage**     | Dexie (IndexedDB wrapper)                                                      |
| **Charts**      | Recharts                                                                       |
| **Animation**   | Framer Motion                                                                  |
| **Icons**       | Lucide React                                                                   |
| **Data Source** | [mfapi.in](https://mfapi.in) (NAV) · [mfdata.in](https://mfdata.in) (metadata) |
| **Runtime**     | Cloudflare Workers (edge)                                                      |

---

## 📁 Project Structure

```
src/
├── routes/                  # TanStack Start file-based routes
│   ├── __root.tsx           # Root shell + providers
│   ├── index.tsx            # Dashboard
│   ├── portfolio.tsx        # Holdings table + P/L
│   ├── analytics.tsx        # Overlap, risk, sector charts
│   ├── compare.tsx          # Side-by-side fund comparison
│   ├── discover.tsx         # Fund search & exploration
│   ├── chat.tsx             # AI chat (multi-conversation)
│   └── settings.tsx         # Privacy, theme, LLM providers
│
├── components/
│   ├── layout/              # AppShell, PageHeader, sidebar
│   ├── funds/               # AddFundModal, ImportCasModal, HoldingsAnalysis
│   ├── cards/               # StatCard
│   ├── settings/            # LLMProviders
│   └── ui/                  # shadcn primitives
│
├── services/
│   ├── api/mfApi.ts         # mfapi.in client (search + NAV history)
│   ├── analytics/           # Overlap, risk, sector, portfolio engines
│   ├── storage/db.ts        # Dexie schema (portfolio, cachedFunds)
│   └── casParser.ts         # CAS PDF parsing
│
├── hooks/usePortfolio.ts    # Portfolio queries + mutations
├── store/ui.ts              # Theme, modals, global UI
├── types/                   # Shared TS types
└── styles.css               # Tailwind v4 tokens (oklch)
```

---

## 🛠 Getting Started

### Prerequisites

- **Bun** ≥ 1.1 _(or Node 20 + npm/pnpm)_

### Install

```bash
bun install
```

### Develop

```bash
bun run dev
```

Open [http://localhost:8080](http://localhost:8080) — that's it. No `.env`, no Supabase, no API keys needed to use the core app.

### Build

```bash
bun run build
```

Outputs an edge-compatible Worker bundle ready to deploy on Cloudflare.

---

## 🧠 Analytics, Briefly

### Overlap Engine

For each pair of funds _A_ and _B_, computes the weighted intersection of their holdings:

```
overlap(A,B) = Σ min(weight_A(stock), weight_B(stock))   for stock ∈ A ∩ B
```

A score above **40%** typically means you're holding two funds that behave like one.

### Diversification Score (0–100)

A blend of:

- Number of unique underlying stocks
- Top-10 concentration (lower = better)
- Sector entropy (higher = better)
- Pairwise overlap penalty

### Concentration Risk

Flags raised when:

- Any single stock > **8%** of portfolio
- Any single sector > **35%** of portfolio
- Any single AMC > **40%** of portfolio

---

## 🤝 Contributing

PRs welcome. Keep it:

- TypeScript strict ✅
- Semantic tokens only (no raw hex in components) ✅
- Framer Motion for any motion ✅
- Local-first — no new network dependencies without discussion ✅

---

## 📜 License

MIT — do whatever, just don't pretend you wrote it.

---

<div align="center">

**Built for investors who think their data belongs to them.**

Made with 💙 by gadgetvala

</div>
