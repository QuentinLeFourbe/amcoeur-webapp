---
name: docs
description: >-
  Write, organize, update, and link repository documentation under `docs/` for
  the Amcoeur monorepo (`client`, `backoffice`, `server`, `types`,
  `email-builder`). Use when creating or updating specs, architecture docs,
  ADRs, or runbooks, auditing documentation freshness, or linking docs with
  Jira `AMC` tickets. Do NOT activate for inline code comments or pure code
  changes unrelated to repository documentation.
---

# Documentation Workflow — Amcoeur (`docs/`)

All project documentation lives inside the repository under `docs/` as the **single source of truth** for both humans and AI agents.
For full Markdown templates (`spec`, `architecture`, `adr`, `runbook`), read [references/templates.md](./references/templates.md).

## 1. Directory Structure & Placement

```text
docs/
├── README.md           # Master index — update whenever adding, renaming, or archiving a doc
├── architecture/       # Cross-cutting system design (monorepo/MVC, auth/Redis, DB, Fly.io/Tigris)
├── specs/              # Feature & domain specs (functional behavior, API/type contracts, UI flows)
├── adr/                # Architecture Decision Records (0001-<slug>.md — immutable once accepted)
└── runbooks/           # Operational procedures (deployment, env vars, backups, incident debug)
```

- **File naming**: lowercase `kebab-case.md` (e.g. `docs/specs/email-composer.md`, `docs/adr/0001-tigris-s3-storage.md`).
- **One concern per file**: keep documents focused and scannable so agents can read only the relevant file without loading unrelated context.

## 2. Language & Style Rules

- **Language**: **English mandatory** for all files under `docs/` (titles, prose, tables, diagrams, frontmatter).
- **Precision over prose**: prefer concise sections, tables, bullet lists, and concrete file/symbol references over long narratives.
- **Code references**: reference real workspace paths (e.g. `apps/server/src/controllers/...`, `libs/types/src/...`) — never invent paths or APIs.
- **Diagrams**: use fenced `mermaid` blocks (`flowchart`, `sequenceDiagram`, `erDiagram`, `stateDiagram-v2`) when illustrating data flows, auth handshakes, or entity relationships. Quote labels containing parentheses or brackets.
- **No secrets**: never write real tokens, passwords, or production connection strings — use `<ENV_VAR>` placeholders only.

## 3. Unified YAML Frontmatter

Every file under `docs/` (except `docs/README.md`) **must** start with this YAML frontmatter:

```yaml
---
title: <Human-Readable Document Title>
type: spec # spec | architecture | adr | runbook
status: active # spec/architecture/runbook: draft | active | deprecated
               # adr: proposed | accepted | deprecated | superseded
scope: [backoffice, server] # client | backoffice | server | types | email-builder | infra
jira: [AMC-12] # Linked Jira AMC-* keys ([] if none)
updated: YYYY-MM-DD # Date of last meaningful content update
---
```

- **Allowed `scope` values** (aligned with Nx packages and `jira-mcp` labels): `client`, `backoffice`, `server`, `types`, `email-builder`, `infra`.
- **Status discipline**:
  - Never treat a `draft`, `deprecated`, or `superseded` doc as live production truth.
  - When replacing an ADR, mark the old ADR `status: superseded` with a link to the new ADR rather than rewriting history.

## 4. Core Workflows

### Reading Documentation (Before Implementing)
1. Start with `docs/README.md` to locate relevant specs, architecture docs, or ADRs in one read.
2. When working on a Jira ticket `AMC-XX`, also grep `jira:` frontmatters (`grep -rn "AMC-XX" docs/`) and check the ticket's `remote_links` / `## Documentation` section.
3. Verify `status` and `updated` before relying on older design details.

### Creating or Updating a Document
1. Check `docs/README.md` first to avoid creating a duplicate doc.
2. Pick the right folder (`architecture/`, `specs/`, `adr/`, `runbooks/`) and load the matching template from [references/templates.md](./references/templates.md).
3. Fill the YAML frontmatter accurately (`title`, `type`, `status`, `scope`, `jira`, `updated`).
4. Update **`docs/README.md`** so the index stays in sync (title, path, status, scope, Jira keys).
5. **Same-PR rule**: whenever a feature or architecture change alters documented behavior, update the affected `docs/` file in the **same branch / PR** as the code.

### Bidirectional Linking with Jira (`jira-mcp`)
Whenever a doc is tied to one or more `AMC-XX` tickets:
1. **Doc → Jira**: list the ticket key(s) in the doc's frontmatter `jira: [AMC-XX]`.
2. **Jira → Doc**: via the `jira-mcp` skill, add:
   - the relative path in the ticket's `## Documentation` section (`- \`docs/...\` ([GitHub](https://github.com/QuentinLeFourbe/amcoeur-webapp/blob/main/docs/...))`),
   - a Jira web link via `jira_create_remote_issue_link` (`url`: GitHub `blob/main` URL, `title`: `"Doc — <title> (<path>)"`, `relationship`: `"documentation"`).

## 5. Verification

Before finishing any documentation change, verify:
- [ ] Written in English with valid YAML frontmatter (`title`, `type`, `status`, `scope`, `jira`, `updated`).
- [ ] `docs/README.md` index updated if a file was added, moved, renamed, or changed status.
- [ ] Referenced code paths and `@amcoeur/types` symbols exist in the workspace.
- [ ] Linked Jira tickets (`AMC-XX`) reflect the doc link if applicable.
