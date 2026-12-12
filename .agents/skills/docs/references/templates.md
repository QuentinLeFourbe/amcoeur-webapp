# Documentation Templates — Amcoeur (`docs/`)

Standardized English templates for every document type under `docs/`.
Copy the matching template and replace all `<placeholders>`.

---

## 1. Feature / Domain Spec (`docs/specs/<slug>.md`)

Use for product features, user flows, API contracts, and domain rules.

```markdown
---
title: <Feature / Domain Name>
type: spec
status: draft
scope: [client, backoffice, server, types]
jira: []
updated: YYYY-MM-DD
---

# <Feature / Domain Name>

## 1. Overview & Goals
Concise summary of the problem solved, target users (e.g. elderly visitors, association volunteers), and intended outcome.

## 2. Scope & Non-Goals
- **In scope**: ...
- **Out of scope**: ...

## 3. Functional Requirements
- Requirement 1
- Requirement 2

## 4. Data Model & Shared Types
- MongoDB collections / Mongoose models (`apps/server/src/models/...`)
- Shared TypeScript interfaces (`libs/types/src/...` — `@amcoeur/types`)
- Privacy / domain invariants (e.g. `Unsubscribes` filtering, unique email key)

## 5. API & Flows
| Method | Endpoint | Auth | Request / Response (`@amcoeur/types`) |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/...` | Public / Session | `...` |

```mermaid
sequenceDiagram
  participant UI as Client / Backoffice
  participant API as Express Server
  participant DB as MongoDB / Redis
  UI->>API: Request
  API->>DB: Query
  DB-->>API: Result
  API-->>UI: Response
```

## 6. UI / UX & Accessibility Notes *(optional)*
- Target app (`apps/client` vs `apps/backoffice`)
- Accessibility constraints (elderly audience: legibility, contrast, simple flows)
- `i18next` namespaces / keys

## 7. Open Questions *(remove once `status: active`)*
- [ ] Question 1
```

---

## 2. Architecture Document (`docs/architecture/<slug>.md`)

Use for cross-cutting technical architecture (monorepo layout, auth/sessions, storage, caching, MVC conventions).

```markdown
---
title: <Architecture Topic>
type: architecture
status: active
scope: [server, infra]
jira: []
updated: YYYY-MM-DD
---

# <Architecture Topic>

## 1. Purpose
What subsystem or cross-cutting concern this document describes.

## 2. System Overview
```mermaid
flowchart LR
  A["Component A"] --> B["Component B"]
```

## 3. Components & Responsibilities
| Component / Path | Responsibility | Key Dependencies |
| :--- | :--- | :--- |
| `apps/server/src/...` | ... | Express, Mongoose, Redis |

## 4. Constraints & Invariants
- Architectural rules (e.g. MVC pattern, strict TypeScript / no `any`)
- Operational limits (Fly.io port `3000`, Tigris S3 / volume persistence, Upstash Redis)

## 5. Related Documents
- ADRs: `docs/adr/...`
- Runbooks: `docs/runbooks/...`
```

---

## 3. Architecture Decision Record (`docs/adr/NNNN-<slug>.md`)

Use for significant, hard-to-reverse technical decisions. Number sequentially with 4 digits (`0001`, `0002`, ...). Once `accepted`, treat as immutable — supersede with a new ADR instead of rewriting.

```markdown
---
title: "ADR-NNNN: <Short Decision Title>"
type: adr
status: proposed
scope: [server, infra]
jira: []
updated: YYYY-MM-DD
---

# ADR-NNNN: <Short Decision Title>

## Context
Technical or business situation forcing a decision, including constraints.

## Decision
The chosen approach, stated clearly and directly.

## Options Considered
| Option | Pros | Cons |
| :--- | :--- | :--- |
| **Option A (Chosen)** | ... | ... |
| Option B | ... | ... |

## Consequences
- **Positive**: ...
- **Negative / Trade-offs**: ...
- **Follow-up actions**: ...
```

---

## 4. Operational Runbook (`docs/runbooks/<slug>.md`)

Use for repeatable operational procedures (deployment, secrets/env setup, migrations, troubleshooting).

```markdown
---
title: <Runbook Title>
type: runbook
status: active
scope: [infra, server]
jira: []
updated: YYYY-MM-DD
---

# <Runbook Title>

## 1. When to Use
Trigger conditions or operational scenario.

## 2. Prerequisites
- Required CLI tools / permissions (e.g. `flyctl`, `pnpm`, Docker)
- Required environment variables (names only, never secret values)

## 3. Procedure
1. Step 1:
   ```bash
   <command>
   ```
2. Step 2:
   ...

## 4. Verification
How to confirm the operation succeeded (health check, logs, expected output).

## 5. Rollback / Troubleshooting
Steps to revert or diagnose common failure modes.
```
