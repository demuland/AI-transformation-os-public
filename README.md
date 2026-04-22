# AI Transformation OS

> A full-stack operating system for running AI readiness engagements — built to audit any organization, derive capability signals, and generate a personalized AI adoption roadmap across 30, 90, and 365-day horizons.

Built as a multi-tenant SaaS. Used to run real consulting engagements.

---

## The Core Idea

Most AI consulting is unstructured — workshops, gut feel, and generic slide decks. This system makes it repeatable and defensible:

1. **Audit** the org across defined capability areas using a weighted question framework
2. **Derive signals** deterministically from their answers — scores, maturity bands, route signals, context signals
3. **Run the rule engine** — match their signal profile to a prioritized intervention library
4. **Enrich with AI** — layer GPT-4o summaries and tailored suggestions on top of the deterministic output
5. **Deliver** — export a polished PDF roadmap the client can act on immediately

The deterministic layer always runs first and is always available. AI enriches — it does not decide.

---

## Engagement Pipeline

```
Client Intake (EngagementContext)
  objectives · constraints · tooling · risk posture · known blockers
          |
          v
Audit Run
  weighted sections → weighted questions → scored answers
          |
          v
Scoring                                         src/lib/scoring.ts
  weighted average per section → CategoryScore records
          |
          v
Signal Derivation                               src/lib/signals.ts
  score.{section}.{subKey}         0..100
  maturity.{section}.{subKey}      0 | 1 | 2 | 3
  route.{section}.{subKey}.{key}   enum
  context.{section}.{subKey}.{key} enum
          |
          v
Rule Engine                                     src/lib/rule-engine.ts
  threshold gate (minScore / maxScore)
  contextThresholds (route-conditional overrides)
  route condition match
  priority sort: impact × (100 − score) × boost
  multi-pass dependency resolution
  suppression logic
  per-(subKey, horizon) caps
          |
          v
Roadmap — 30 / 90 / 365-day intervention plan   src/lib/roadmap.ts
          |
        split
         / \
        /   \
  sync       async (QStash job)
(done)      AI Enrichment                       src/lib/ai.ts
            OpenAI Responses API
            json_schema structured output
            aiSummary + aiSuggestionsJson
          |
          v
PDF Export                                      src/lib/pdf.ts
  full roadmap · horizon sections · AI summary
```

---

## Feature Map

### Multi-Tenant Org Management
- Session-based auth — bcrypt hashed token stored in DB, never the raw value
- One-org-per-user enforced at the DB constraint level, not just application code
- Invite codes with role assignment, expiry dates, max-use caps, and revocation
- Hard tenant isolation via `requireOrgContext()` on every sensitive route and query

### Engagement Context (Intake Model)
Structured intake across four domains captured before the audit begins:
- **Objectives** — primary goal, secondary goals, definition of success
- **Constraints** — change tolerance, budget sensitivity, risk posture, what's out of scope
- **Tools & Preferences** — current stack, tools to adopt/avoid, automation appetite
- **Human Context** — pain points, prior AI attempts, known organizational landmines

This context feeds AI enrichment so suggestions are tailored to the client's actual situation, not generic best practices.

### Audit Engine
- Template-driven: `AuditTemplate → AuditSection → AuditQuestion` with configurable weights per section and per question
- Answers scored 0–100 per question, aggregated into `CategoryScore` records per section
- Draft → Submitted lifecycle with timestamps preserved

### Signal Derivation — `src/lib/signals.ts`

Four signal families derived deterministically from audit answers via the taxonomy registry:

| Signal | Format | Meaning |
|---|---|---|
| `score.{section}.{subKey}` | 0–100 | Raw capability score |
| `maturity.{section}.{subKey}` | 0, 1, 2, 3 | 0=missing · 1=low (0–24) · 2=medium (25–59) · 3=high (60–100) |
| `route.{section}.{subKey}.{key}` | enum | Routing signal from specific audit questions |
| `context.{section}.{subKey}.{key}` | enum | Derived only from `deterministic: true` select prompts |

Freeform notes are stored but never used for deterministic signal derivation — they feed AI enrichment only. Invalid route values fall back to taxonomy-defined defaults.

### Rule Engine — `src/lib/rule-engine.ts`

A pure function: `(interventions[], context) → selected[]` — no DB calls, no side effects, deterministic given the same inputs.

- **Horizon gating** — interventions assigned to 30 / 90 / 365-day buckets
- **Score thresholds** — `minScore` / `maxScore` gates per intervention
- **contextThresholds** — route-conditional score window overrides stored as JSON on each intervention row. Example: apply this intervention if score < 40, *unless* the client chose aggressive risk posture, in which case apply if score < 65
- **Route conditions** — all-key match against route signals; JSON stored in DB so new conditions need no schema migrations
- **Multi-pass dependency resolution** — up to 12 passes so intervention B waits for A to be selected before unlocking
- **Suppression** — selected codes can block related interventions from being included
- **Priority sort** — `impact × (100 − categoryScore) × priorityBoost` ensures highest-need items surface first
- **Per-subkey caps** — configurable max per (subKey, horizon) pair prevents roadmap bloat

### AI Enrichment — `src/lib/ai.ts`
- OpenAI Responses API with `json_schema` structured output — no prompt engineering for JSON, guaranteed structure
- Dispatched async via Upstash QStash so the deterministic roadmap is available to the consultant immediately
- Writes `aiSummary` and `aiSuggestionsJson` back to the `Roadmap` record when complete
- Error state tracked in `aiStatus` / `aiError` — UI handles partial enrichment gracefully

### PDF Export — `src/lib/pdf.ts`
- Full roadmap rendered to PDF using `pdf-lib` (no headless browser dependency)
- Includes horizon sections, intervention detail, category scores, and AI summary

### Blueprints
- Library of reusable implementation playbooks consultants attach to client workspaces
- `BlueprintUse` unique constraint prevents duplicate attachment per workspace

### Billing
- Per-workspace Stripe subscription model
- `Client.status`: `pending → active → expired`
- Stripe webhook handler is the **only** code path that transitions workspace status — no client-side manipulation possible

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript |
| Database | PostgreSQL + Prisma ORM |
| Auth | Custom session auth (bcrypt + hashed token in DB) |
| AI | OpenAI Responses API — `gpt-4o-mini`, structured JSON schema output |
| Async Jobs | Upstash QStash |
| Billing | Stripe Subscriptions + Webhooks |
| PDF | pdf-lib |
| Validation | Zod |

---

## Key Files

| File | What it does |
|---|---|
| [`src/lib/signals.ts`](src/lib/signals.ts) | Derives 4 signal families from audit answers against the taxonomy registry |
| [`src/lib/rule-engine.ts`](src/lib/rule-engine.ts) | Deterministic intervention selection — pure function, fully testable |
| [`src/lib/roadmap.ts`](src/lib/roadmap.ts) | Orchestrates the full audit → signals → engine → DB pipeline |
| [`src/lib/scoring.ts`](src/lib/scoring.ts) | Weighted score aggregation per audit section |
| [`src/lib/horizons.ts`](src/lib/horizons.ts) | 30 / 90 / 365-day planning framework |
| [`src/lib/ai.ts`](src/lib/ai.ts) | OpenAI Responses API wrapper with structured JSON schema output |
| [`src/lib/pdf.ts`](src/lib/pdf.ts) | PDF deliverable generation |
| [`src/lib/qstash.ts`](src/lib/qstash.ts) | Async job dispatch for AI enrichment |
| [`src/content/`](src/content/) | Taxonomy registry — the audit question schema and signal space definitions |
| [`prisma/schema.prisma`](prisma/schema.prisma) | Full data model |
| [`scripts/seed.ts`](scripts/seed.ts) | Intervention library seed data |

---

## Data Model

```
User ── Membership ── Org
                       |
           ┌───────────┼────────────┬─────────────┐
         Client    AuditRun     Roadmap       InviteCode
           |           |            |
   EngagementContext  AuditAnswer  RoadmapItem
                       |
                   CategoryScore
```

Key invariants enforced at the DB constraint level — not just application code:

- `Membership @@unique([userId])` — one org per user
- `AuditAnswer @@unique([auditId, questionId])` — one answer per question per run
- `CategoryScore @@unique([auditId, sectionId])` — one score per section per run
- `BlueprintUse @@unique([clientId, blueprintId])` — no duplicate blueprint attachments per workspace
- `OrgInviteCode.codeHash @unique` — invite code collision prevention

Application bugs cannot silently corrupt these invariants.

---

## API Surface

| Route | Description |
|---|---|
| `POST /api/audits` | Create audit run |
| `POST /api/audit/submit` | Score answers → derive signals → generate roadmap |
| `GET /api/roadmaps/[id]` | Fetch roadmap with AI enrichment status |
| `POST /api/ai/roadmap` | QStash worker — runs AI enrichment and writes back |
| `GET /api/exports/roadmap` | Generate and stream PDF |
| `GET/POST /api/clients` | Workspace management |
| `POST /api/billing/checkout` | Stripe checkout session |
| `POST /api/billing/webhook` | Stripe lifecycle events → workspace status |

---

## Running Locally

```bash
cp .env.example .env        # DATABASE_URL, OPENAI_API_KEY, STRIPE_*, QSTASH_*
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

---

*Built to turn AI readiness consulting into a repeatable, defensible, system-driven process — from intake through deliverable.*
