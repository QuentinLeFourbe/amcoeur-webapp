# Amcoeur Documentation Index

Single source of truth for technical and functional documentation of the `amcoeur-webapp` monorepo (`apps/client`, `apps/backoffice`, `apps/server`, `libs/types`, `libs/email-builder`).

> Conventions, frontmatter schema, and templates are maintained in `.agents/skills/docs/SKILL.md`.

## Architecture (`docs/architecture/`)

| Document | Status | Scope | Jira | Summary |
| :--- | :--- | :--- | :--- | :--- |
| *(none yet)* | — | — | — | System-wide architecture, auth/sessions, storage & Fly.io infra |

## Feature & Domain Specs (`docs/specs/`)

| Document | Status | Scope | Jira | Summary |
| :--- | :--- | :--- | :--- | :--- |
| *(none yet)* | — | — | — | Functional and technical specs per feature/domain |

> **Legacy root specs pending migration**: `specs-email-composer.md` and `specs-email-interface.md` at the repository root (French) will be migrated and translated into `docs/specs/`.

## Architecture Decision Records (`docs/adr/`)

| ADR | Status | Scope | Jira | Summary |
| :--- | :--- | :--- | :--- | :--- |
| *(none yet)* | — | — | — | Numbered decisions (`0001-<slug>.md`) |

## Runbooks (`docs/runbooks/`)

| Document | Status | Scope | Jira | Summary |
| :--- | :--- | :--- | :--- | :--- |
| [Tigris S3 Image Storage Migration](./runbooks/tigris-s3-migration.md) | `active` | `infra`, `server` | [AMC-23](https://junkan.atlassian.net/browse/AMC-23) | Zero-downtime Fly.io Tigris S3 bucket provisioning, upload migration, CDN URLs & mount detachment |
