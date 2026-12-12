# Jira Ticket Standards & Templates — Amcoeur (`AMC`)

Référence complète de standardisation des tickets Jira pour le projet **`AMC`**.
Consulter ce fichier avant toute création ou refonte de ticket (`jira_create_issue` / `jira_update_issue`).

---

## 1. Guide de découpage (Quel type choisir ?)

| Type Jira (`issue_type`) | Quand l'utiliser | Granularité | Parent attendu |
| :--- | :--- | :--- | :--- |
| **`Epic`** | Chantier fonctionnel ou technique regroupant plusieurs livrables (ex. *OAuth BFF*, *Email Composer*, *S3 Storage*). | Plusieurs jours / semaines | Aucun |
| **`Story`** | Valeur livrée à un utilisateur final (membre, admin, visiteur) avec critères d'acceptation vérifiables. | 1 PR (ou quelques subtasks) | `Epic` *(recommandé)* |
| **`Tâche`** | Travail technique sans valeur utilisateur directe (refactor, infra Fly.io/Tigris/Redis, upgrade Node, CI, doc). | 1 PR | `Epic` *(optionnel)* |
| **`Bug`** | Comportement cassé ou régression par rapport au comportement attendu (`id: 10010`). | 1 PR | `Epic` *(optionnel)* |
| **`Subtask`** | Découpage technique d'une `Story` ou `Tâche` trop grosse (ex. backend vs frontend vs tests). | Quelques heures | `Story` ou `Tâche` *(obligatoire via `additional_fields: '{"parent": "AMC-XX"}'`)* |

---

## 2. Convention de titres (anglais obligatoire)

**Format** : `[<Scope>] <Action verb> <concise description>`

- **Scopes autorisés** :
  - `[Client]` — site vitrine React (`apps/client`)
  - `[Backoffice]` — interface d'administration (`apps/backoffice`)
  - `[Server]` — backend Express (`apps/server`)
  - `[Fullstack]` — changement coordonné front + back + `@amcoeur/types`
  - `[Types]` — package partagé `@amcoeur/types` (`libs/types`)
  - `[Email]` — librairie emailing (`libs/email-builder`)
  - `[Infra]` — Fly.io, Docker, Tigris S3, Upstash Redis, CI/CD
  - `[Docs]` — documentation dans `docs/` ou `GEMINI.md`
  - `[Chore]` — outillage Nx, lint, dépendances, configs dev
- **Verbes recommandés** : `Add`, `Implement`, `Fix`, `Update`, `Refactor`, `Remove`, `Migrate`, `Configure`, `Document`.
- **Exemples** :
  - `[Server] Add OAuth BFF callback endpoint`
  - `[Backoffice] Implement email composer toolbar`
  - `[Fullstack] Support image uploads via Tigris S3`
  - `[Server] Fix Zod CSP header validation`
  - `[Infra] Upgrade runtime to Node 26`
  - *(Pour un `Epic`, le préfixe `[Scope]` est optionnel : ex. `Email Composer & Campaigns`.)*

---

## 3. Taxonomie de labels standardisés

Passer les labels via `additional_fields: '{"labels": ["server", "security"]}'`.
Règles : **1 à 3 labels max**, toujours en `kebab-case` minuscule, issus de cette liste :

- **Couche / périmètre** : `client`, `backoffice`, `server`, `types`, `email-builder`, `infra`, `docs`
- **Nature / transverse** : `bug`, `tech-debt`, `security`, `perf`, `i18n`, `dx`

---

## 4. Estimation en Story Points (Fibonacci)

Estimer toute **`Story`**, **`Tâche`** et **`Bug`** à la création (ou lors du raffinement). Ne pas estimer les **`Epic`** ni les **`Subtask`** (évite le double comptage).

| Points | Complexité / Effort relatif | Exemples Amcoeur |
| :---: | :--- | :--- |
| **`1`** | Trivial, périmètre évident, risque nul | Fix typo / i18n, ajout d'un champ simple dans `@amcoeur/types`, mise à jour de doc mineure |
| **`2`** | Simple, bien compris, 1 seule couche | Endpoint Express CRUD basique, petit composant React, fix bug localisé avec test |
| **`3`** | Modéré, 2 couches ou logique métier dédiée | Feature backoffice + API, migration de config Nx/lint, refacto d'un service |
| **`5`** | Complexe, multi-couches ou intégration externe | Intégration Tigris S3, flux OVH/Unsubscribes complet, nouveau module backoffice |
| **`8`** | Gros chantier à fort risque / incertitude | Refonte auth/sessions Redis, éditeur de blocs complet — **envisager de découper** |
| **`13+`** | Trop gros pour 1 ticket | **Obligatoire : découper** en plusieurs Stories / Tâches (ou convertir en `Epic`) |

**Champ Jira MCP (`AMC`)** :
- ID vérifié : **`customfield_10016`** (*Story point estimate*, type `number`, JQL `"Story point estimate"` / `cf[10016]`).
- Passer la valeur numérique dans `additional_fields` (ex. `'{"customfield_10016": 3}'`).

---

## 5. Templates Markdown par type

Tous les contenus de tickets sont rédigés en **anglais**.

### Epic (`issue_type: "Epic"`)
```markdown
## Vision
High-level problem statement and target outcome.

## Scope
- Deliverable / Story 1
- Deliverable / Story 2

## Out of Scope
- Explicitly excluded items to avoid scope creep

## Target Documentation
- `docs/specs/<epic-slug>.md` ([GitHub](https://github.com/QuentinLeFourbe/amcoeur-webapp/blob/main/docs/specs/<epic-slug>.md))
```

### Story (`issue_type: "Story"`)
```markdown
## User Story
As a <user role>, I want <capability> so that <benefit>.

## Context
Background information and constraints.

## Acceptance Criteria
- [ ] Criterion 1 (observable and testable)
- [ ] Criterion 2
- [ ] UI strings localized via `i18next` *(if applicable)*

## Technical Notes *(optional)*
- Shared types: `@amcoeur/types`
- Architecture: MVC (`Routes -> Controllers -> Models/Services`)
- Infra / privacy constraints: Fly.io, Tigris S3, Redis, `Unsubscribes` filter

## Documentation *(optional)*
- `docs/specs/<feature>.md` ([GitHub](https://github.com/QuentinLeFourbe/amcoeur-webapp/blob/main/docs/specs/<feature>.md))
```

### Task / Tâche (`issue_type: "Tâche"`)
```markdown
## Context
Why this technical task is needed.

## Goal
Concrete technical outcome expected.

## Checklist
- [ ] Step / deliverable 1
- [ ] Step / deliverable 2

## Technical Notes *(optional)*
Affected apps/libs, Nx targets, dependencies, or migration impacts.

## Documentation *(optional)*
- `docs/architecture/<topic>.md` ([GitHub](https://github.com/QuentinLeFourbe/amcoeur-webapp/blob/main/docs/architecture/<topic>.md))
```

### Bug (`issue_type: "Bug"`)
```markdown
## Summary & Impact
What is broken and who/what is affected.

## Steps to Reproduce
1. Step 1
2. Step 2
3. Observe error

## Expected vs Actual Behavior
- **Expected**: ...
- **Actual**: ...

## Environment *(optional)*
Local / Fly.io, branch/commit, browser or API endpoint.

## Fix Criteria
- [ ] Root cause identified and fixed
- [ ] Regression test added (Jest / Vitest)
- [ ] Verified locally

## Documentation *(optional)*
- `docs/...`
```

### Subtask (`issue_type: "Subtask"`)
*(Toujours fournir `additional_fields: '{"parent": "AMC-XX"}'`.)*
```markdown
## Scope
Focused piece of work contributing to the parent ticket.

## Checklist
- [ ] Deliverable 1
- [ ] Deliverable 2
```

---

## 6. Definition of Done (DoD)

Avant de passer un ticket `AMC-XX` en **`Terminé(e)`** (`transition_id: "41"`), vérifier :

- [ ] **Typage strict** : zéro `any` TypeScript ; types partagés ajoutés/étendus dans `@amcoeur/types` si front + back.
- [ ] **Architecture & conventions (`GEMINI.md`)** : pattern MVC respecté, code en anglais, commentaires techniques en français, UI traduite via `i18next` si applicable, respect du filtrage `Unsubscribes` pour toute opération Contacts.
- [ ] **Qualité Nx** : lint, tests et build passent via `pnpm nx` (`affected` ou ciblés).
- [ ] **Documentation synchronisée** : fichiers `docs/` concernés créés/mis à jour dans la même PR avec `jira: [AMC-XX]` dans le frontmatter YAML, et lien web ajouté sur Jira si pertinent.
- [ ] **PR GitHub** : liée au ticket (`jira_create_remote_issue_link`), revue validée et mergée sur `main`.
