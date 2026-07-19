# 3Doctor Dashboard — Frontend

React 19 + Vite + TypeScript + Tailwind v4 + shadcn/ui + TanStack Query

## Setup

```bash
npm install
cp .env.example .env.local
# แก้ VITE_API_URL และ VITE_OAUTH_CLIENT_ID ถ้าจำเป็น
npm run dev
```

เปิด http://localhost:5173

## Stack

| Library | ใช้ทำอะไร |
|---|---|
| React 19 + TypeScript | UI + type safety |
| Vite 8 | Build tool + dev server |
| React Router 7 | Routing |
| TanStack Query | Server state (cache, retry, refetch) |
| Tailwind CSS v4 | Utility-first styling |
| shadcn/ui | Component library (Radix-based) |
| Recharts | Charts (TODO) |
| lucide-react | Icons |
| date-fns | Date formatting |
| sonner | Toast notifications |

## โครงสร้าง

```
src/
├── components/
│   ├── ui/           # shadcn primitives (button, card, table, ...)
│   ├── layout/       # Header, Footer, Navigation
│   ├── dashboard/    # dashboard-specific components (TODO)
│   └── sync/         # sync console components (TODO)
├── pages/
│   ├── login-page.tsx
│   ├── dashboard-page.tsx
│   ├── sync-console-page.tsx
│   └── not-found-page.tsx
├── features/         # feature modules
│   ├── ncds/         # NCDs dashboard
│   ├── carb/         # CARB dashboard
│   ├── elderly/      # Elderly dashboard
│   └── auth/         # Auth feature
├── lib/
│   ├── api.ts        # Apps Script API client
│   ├── auth.ts       # GIS (Google Identity Services)
│   └── utils.ts      # cn() helper
├── hooks/
│   └── use-auth.ts   # useAuth hook
└── types/
    └── api.ts        # API response types
```

## Architecture

```
┌────────────────────────────────────────────┐
│ Frontend (this app)                        │
│  - Hosted on Cloudflare Pages              │
│  - GIS handles Google login                │
│  - Calls Apps Script as JSON API           │
└────────────────────────────────────────────┘
                  ↓ fetch() with token
┌────────────────────────────────────────────┐
│ Apps Script /exec (backend)                │
│  - doGet handles ?action=getNcdsJson etc.  │
│  - Returns JSON via ContentService         │
│  - Validates token + role + scope          │
└────────────────────────────────────────────┘
```

## Deploy (Cloudflare Pages)

1. Push to GitHub
2. Cloudflare Pages → Create project → Connect GitHub repo
3. Settings:
   - Framework preset: Vite
   - Build command: `npm run build`
   - Build output: `dist`
   - Root directory: `frontend`
   - Environment variables: `VITE_API_URL`, `VITE_OAUTH_CLIENT_ID`
4. Deploy

## Development notes

- ใช้ `@/` path alias สำหรับ imports (configured ใน tsconfig + vite.config.ts)
- TanStack Query ใช้สำหรับทุก API calls — cache + retry + refetch on focus
- shadcn/ui components อยู่ใน `src/components/ui/` — เพิ่ม component ใหม่ด้วย `npx shadcn@latest add <name>`

## TODO

- [ ] Implement NcdsDashboard (KPI cards + charts + table)
- [ ] Implement CarbDashboard
- [ ] Implement ElderlyDashboard (with pagination)
- [ ] Add role-based route protection (sync console SUPER_ADMIN only)
- [ ] Tests (Vitest + React Testing Library)
