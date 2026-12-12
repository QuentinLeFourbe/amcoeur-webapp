---
name: jira-mcp
description: >-
  Manage Jira Cloud issues, epics, subtasks, transitions, comments, repo
  documentation links (`docs/`), and GitHub PR links for the Amcoeur project
  (AMC) via the configured `jira` MCP server (`mcp-atlassian`). Use when the
  user asks to search, read, create, refine, update, transition, comment on, or
  link Jira tickets with repo docs or PRs, or when starting work / opening a PR
  / merging a PR tied to an AMC ticket. Do NOT activate for purely local Git or
  code tasks with no Jira interaction.
---

# Jira MCP Workflow — Amcoeur (`AMC`)

Utilise ce runbook pour toute interaction avec Jira Cloud via le serveur MCP `jira` (`uvx mcp-atlassian`, configuré dans `~/.gemini/config/mcp_config.json`).
- Inventaire des outils et exemples JQL : [references/tools.md](./references/tools.md)
- Standards de titres, labels, templates par type et Definition of Done : [references/templates.md](./references/templates.md)

## 1. Contexte projet & découverte d'outils

- **Instance** : `https://junkan.atlassian.net`
- **Projet par défaut** : **`AMC`** (*Amcoeur*, Board ID `2`)
- **Compte authentifié** : `quentingarcia40@gmail.com` (`jira_get_user_profile(user_identifier="me")` si besoin de vérifier).
- **Types de tickets (`AMC`)** :
  - `Epic` (id `10006`)
  - `Story` (id `10009`)
  - `Tâche` (id `10008` — nom français sur l'instance)
  - `Bug` (id `10010`)
  - `Subtask` (id `10007` — toujours fournir `additional_fields: '{"parent": "AMC-XX"}'`)
- **Champ Story Points (`AMC`)** : `customfield_10016` (*Story point estimate*, type `number`, ex. `additional_fields: '{"customfield_10016": 3}'`).
- **Statuts & transitions (`AMC`)** :
  - `11` → `À faire`
  - `21` → `En cours`
  - `31` (`In Review`) → `Revue en cours`
  - `41` (`Terminé`) → `Terminé(e)`
  - Vérifier avec `jira_get_transitions(issue_key="AMC-XX")` si le workflow évolue.
- **Schémas lazy-loaded** : Tous les outils `jira` sont chargés à la demande. Lire `~/.gemini/antigravity-cli/mcp/jira/<tool>.json` avant d'appeler un outil non familier via `call_mcp_tool(ServerName="jira", ToolName=..., Arguments=...)`.

## 2. Hygiène de requêtes & économie de contexte

1. **Toujours scoper le projet** : inclure `project = AMC` dans les requêtes `jira_search` sauf demande explicite sur un autre projet.
2. **Limiter les payloads** :
   - Sur `jira_search`, garder `limit` entre `5` et `15` et restreindre `fields` (ex. `"summary,status,issuetype,assignee,priority"`).
   - Sur Jira Cloud, paginer avec `page_token` (pas `start_at`).
3. **Éviter les appels redondants** :
   - Sur `jira_get_issue`, utiliser `include` (`comments,transitions,remote_links,epic_summary`) pour récupérer les sections utiles en un seul appel.
   - Sur `jira_update_issue`, **toujours** passer `return_fields: "status"` (ou `"summary,status"`) au lieu du défaut `*all` pour éviter des réponses volumineuses. Combiner mise à jour de champs, transition et commentaire en un seul appel lorsque c'est pertinent.
4. **Pièges de sérialisation** :
   - `additional_fields` (`jira_create_issue` / `jira_update_issue`), `fields` (`jira_update_issue` / `jira_transition_issue`) et `issues` (`jira_batch_create_issues`) doivent être passés sous forme de **chaîne JSON** (ex. `'{"labels": ["frontend"], "parent": "AMC-10"}'`).
   - Les descriptions et commentaires sont rédigés en **Markdown** (convertis en ADF par `mcp-atlassian`).

## 3. Conventions Amcoeur

### Création & standardisation des tickets (anglais)
1. **Éviter les doublons** : lancer un `jira_search` rapide (`project = AMC AND text ~ "..."`) avant de créer un ticket.
2. **Langue & format de titre** :
   - Titres et descriptions en **anglais** *(même si les types/statuts Jira de l'instance restent en français : `Tâche`, `À faire`, etc.)*.
   - Titre standardisé : `[<Scope>] <Action verb> <concise description>` — scopes autorisés : `[Client]`, `[Backoffice]`, `[Server]`, `[Fullstack]`, `[Types]`, `[Email]`, `[Infra]`, `[Docs]`, `[Chore]` (ex. `[Server] Add OAuth BFF callback`).
3. **Templates, découpage, labels & Story Points** :
   - Consulter [references/templates.md](./references/templates.md) avant de créer/refondre un ticket pour appliquer le bon template (`Epic`, `Story`, `Tâche`, `Bug`, `Subtask`) et le guide de découpage.
   - Appliquer 1 à 3 labels standardisés (`client`, `backoffice`, `server`, `types`, `email-builder`, `infra`, `docs`, `bug`, `tech-debt`, `security`, `perf`, `i18n`, `dx`) via `additional_fields`.
   - **Story Points (Fibonacci `1, 2, 3, 5, 8`)** : estimer chaque `Story`, `Tâche` et `Bug` via `additional_fields: '{"customfield_10016": <points>}'` (si `>= 13`, découper ; ne pas estimer `Epic` ni `Subtask`).
4. **Hiérarchie** :
   - Rattacher une Story/Tâche/Bug à un Epic via `additional_fields: '{"parent": "AMC-XX"}'` à la création, ou `jira_link_to_epic` après coup.
   - Pour une `Subtask`, toujours renseigner `"parent": "AMC-XX"` dans `additional_fields`.

### Documentation du repo ↔ Tickets Jira (Docs-as-Code)
Toute la documentation vit dans le dépôt sous `docs/` (voir le skill `docs` et `docs/README.md`), rédigée en **anglais** avec un lien bidirectionnel vers Jira :

1. **Doc → Jira (frontmatter YAML unifié)** : référencer les clés de tickets en tête du fichier Markdown :
   ```yaml
   ---
   title: <Document Title>
   type: spec # spec | architecture | adr | runbook
   status: draft # draft | active | deprecated (ADR: proposed | accepted | superseded)
   scope: [backoffice, server] # client | backoffice | server | types | email-builder | infra
   jira: [AMC-12, AMC-14]
   updated: YYYY-MM-DD
   ---
   ```
2. **Jira → Doc (double ancrage)** : lors de la création ou de l'enrichissement d'un ticket lié à une doc du repo :
   - Ajouter le chemin relatif dans la section `## Documentation` du ticket (pour lecture directe en local par l'IA).
   - Ajouter un lien externe via `jira_create_remote_issue_link` :
     - `url` : `https://github.com/QuentinLeFourbe/amcoeur-webapp/blob/main/<path>`
     - `title` : `"Doc — <titre> (<path>)"`
     - `relationship` : `"documentation"`
3. **Avant d'implémenter un ticket `AMC-XX`** :
   - Lire le ticket avec `jira_get_issue(issue_key="AMC-XX", include="remote_links,comments")`.
   - Ouvrir les fichiers `docs/` mentionnés (et vérifier via `grep "AMC-XX" docs/` si besoin) avant d'écrire du code.
   - Mettre à jour la doc concernée dans la **même branche / PR** que le code si le comportement évolue.

### Convention Git, Worktrees & Commits
- **Branche Git** : `<type>/AMC-<id>-<slug-kebab>`
  - Exemples : `feat/AMC-12-oauth-bff`, `fix/AMC-15-zod-csp`, `chore/AMC-18-node-26`
- **Worktree** *(dépôt bare `amcoeur-webapp`)* : `<type>-AMC-<id>-<slug>` (ex. `feat-AMC-12-oauth-bff`)
- **Commits** *(Conventional Commits)* : `<type>(AMC-<id>): <description>`
  - Exemple : `feat(AMC-12): add OAuth BFF callback`

### Cycle de vie & lien PR GitHub ↔ Jira

| Étape dev | Action Jira | Action GitHub (via `github-mcp` si pertinent) |
| :--- | :--- | :--- |
| **1. Démarrage** | Passer le ticket en **`En cours`** (`transition_id: "21"`) et assigner si non assigné (`quentingarcia40@gmail.com`). | Créer branche / worktree `<type>/AMC-<id>-<slug>`. |
| **2. Ouverture PR** | 1. Ajouter un lien externe via `jira_create_remote_issue_link` (`url`: URL de la PR, `title`: `"PR #<num> — <titre>"`, `relationship`: `"implemented by"`).<br>2. Passer le ticket en **`Revue en cours`** (`transition_id: "31"`).<br>3. Optionnel : ajouter un court commentaire récapitulatif (`jira_add_comment`). | Inclure `AMC-<id>` dans le titre de la PR (`feat(AMC-12): ...`) et `https://junkan.atlassian.net/browse/AMC-<id>` dans la description. |
| **3. Merge sur `main`** | Vérifier la **Definition of Done** ([templates.md](./references/templates.md#6-definition-of-done-dod)) puis passer en **`Terminé(e)`** (`transition_id: "41"`). | Vérifier le merge / CI avant de clôturer le ticket. |

## 4. Garde-fous & confirmations

- **Lectures** (`jira_search`, `jira_get_*`, `jira_search_*`) : exécuter directement sans demander.
- **Demander confirmation explicite avant** :
  - `jira_delete_issue` (faire confirmer la clé exacte `AMC-XX` et son résumé).
  - `jira_batch_create_issues` ou toute opération en masse (> 3 tickets).
  - `jira_move_issue` vers un autre projet.

## 5. Vérification

Après chaque opération d'écriture (`jira_create_issue`, `jira_update_issue`, `jira_transition_issue`, `jira_create_remote_issue_link`, `jira_add_comment`), toujours rapporter à l'utilisateur :
- la clé du ticket (`AMC-XX`),
- le statut résultant (en cas de transition),
- le lien direct cliquable : `https://junkan.atlassian.net/browse/AMC-XX`.
