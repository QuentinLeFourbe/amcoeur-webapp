# Jira MCP Tool Reference (`mcp-atlassian`)

Inventaire des outils Jira exposés par le serveur MCP `jira` (`uvx mcp-atlassian`).
Les schémas JSON complets sont mis en cache localement dans `~/.gemini/antigravity-cli/mcp/jira/<tool>.json`.

*(Note : Confluence n'est pas activé sur `junkan.atlassian.net` — les outils `confluence_*` ne sont pas utilisés sur ce projet.)*

## Identité & Utilisateurs

| Tool | Purpose | Key Notes |
| :--- | :--- | :--- |
| `jira_get_user_profile` | Profil utilisateur Jira | Passer `user_identifier: "me"` pour le compte authentifié (`/myself`) |
| `jira_search_assignable_users` | Utilisateurs assignables sur un projet/ticket | Utile avant d'assigner à quelqu'un d'autre |
| `jira_get_issue_watchers` | Liste des watchers d'un ticket | — |
| `jira_add_watcher` / `jira_remove_watcher` | Ajouter ou retirer un watcher | — |

## Projets, Boards & Sprints

| Tool | Purpose | Key Notes |
| :--- | :--- | :--- |
| `jira_get_all_projects` | Lister tous les projets accessibles | `include_archived` (défaut `false`) |
| `jira_search_projects` | Rechercher un projet par nom/préfixe | Léger (picker endpoint) |
| `jira_get_project_issues` | Tickets d'un projet | `project_key: "AMC"`, `limit` (1–50) |
| `jira_get_project_issue_types` | Types de tickets disponibles sur un projet | Pour `AMC` : `Epic`, `Story`, `Tâche`, `Bug`, `Subtask` |
| `jira_get_create_fields` | Champs requis/disponibles à la création | Nécessite `project_key` + `issue_type` |
| `jira_get_project_fields` / `jira_search_fields` | Découvrir les champs standards et custom fields | Utile pour trouver un `customfield_*` |
| `jira_get_field_options` | Valeurs autorisées d'un champ select/custom | — |
| `jira_get_project_components` | Composants du projet | — |
| `jira_get_project_versions` | Versions / releases du projet | — |
| `jira_create_version` / `jira_batch_create_versions` / `jira_update_version` | Gérer les fixVersions | — |
| `jira_get_agile_boards` | Lister les boards Agile | Pour `AMC` : Board ID `2` |
| `jira_get_board_issues` | Tickets d'un board | — |
| `jira_get_sprints_from_board` / `jira_get_sprint_issues` | Consulter les sprints (si board Scrum) | `AMC` est actuellement en board simple/Kanban |
| `jira_create_sprint` / `jira_update_sprint` / `jira_add_issues_to_sprint` / `jira_move_issues_to_backlog` | Gestion des sprints Scrum | — |

## Recherche & Lecture de tickets

| Tool | Purpose | Key Notes |
| :--- | :--- | :--- |
| `jira_search` | Recherche JQL | Toujours inclure `project = AMC`; restreindre `fields` et `limit`; paginer avec `page_token` sur Cloud |
| `jira_get_issue` | Détails d'un ticket | Utiliser `include` (`comments,transitions,remote_links,watchers,changelog,worklogs,epic_summary`) et `fields` |
| `jira_get_transitions` | Transitions de statut disponibles | `expand_fields: true` pour voir les champs requis par une transition |
| `jira_get_worklog` | Temps saisi sur un ticket | — |
| `jira_get_issue_dates` / `jira_get_issue_sla` | Dates clés & SLA | — |
| `jira_get_issue_development_info` / `jira_get_issues_development_info` | Branches / commits / PRs liés côté Jira Dev Panel | — |
| `jira_get_project_epic_hierarchy` | Arborescence Epics → enfants d'un projet | Pratique pour une vue d'ensemble du backlog |
| `jira_get_cross_project_dependencies` | Dépendances inter-projets | — |
| `jira_batch_get_changelogs` | Historiques de changements en lot | — |
| `jira_download_attachments` / `jira_get_issue_images` | Télécharger pièces jointes ou images d'un ticket | — |

## Création, Modification & Workflow

| Tool | Purpose | Key Notes |
| :--- | :--- | :--- |
| `jira_create_issue` | Créer un ticket | `project_key: "AMC"`, `summary`, `issue_type` (`Tâche`\|`Story`\|`Bug`\|`Epic`\|`Subtask`), `description` (Markdown), `additional_fields` (JSON string, ex. `customfield_10016` pour Story Points) |
| `jira_batch_create_issues` | Créer plusieurs tickets en lot | `issues` en JSON string; supporte `validate_only: true`; **confirmer avant** |
| `jira_update_issue` | Modifier champs + transition + commentaire + worklog | **Toujours passer `return_fields: "status"`** (évite `*all`); `fields` et `additional_fields` en JSON string |
| `jira_transition_issue` | Changer le statut d'un ticket | `transition_id` : `11` (`À faire`), `21` (`En cours`), `31` (`In Review` / `Revue en cours`), `41` (`Terminé` / `Terminé(e)`) |
| `jira_assign_issue` | Assigner un ticket | Email, nom affiché ou `accountId` |
| `jira_move_issue` | Déplacer un ticket vers un autre projet | **Confirmer avant** |
| `jira_delete_issue` | Supprimer définitivement un ticket | **Destructif : confirmer clé exacte + résumé** |

## Commentaires, Worklogs & Liens

| Tool | Purpose | Key Notes |
| :--- | :--- | :--- |
| `jira_add_comment` | Ajouter un commentaire Markdown | Utile pour un résumé de PR ou de décision technique |
| `jira_edit_comment` | Modifier un commentaire existant | — |
| `jira_add_worklog` | Logger du temps (`time_spent`, ex. `"1h 30m"`) | — |
| `jira_create_remote_issue_link` | Ajouter un lien web externe sur un ticket | **Outil principal pour lier une PR GitHub** (`issue_key`, `url`, `title`, `relationship: "implemented by"`) |
| `jira_get_link_types` | Lister les types de liens entre tickets | Ex. `Blocks`, `Relates`, `Duplicate` |
| `jira_create_issue_link` / `jira_remove_issue_link` | Lier ou délier deux tickets Jira | `link_type`, `inward_issue_key`, `outward_issue_key` |
| `jira_link_to_epic` | Rattacher un ticket existant à un Epic | `issue_key`, `epic_key` |

## Exemples JQL utiles pour `AMC`

- **Tickets ouverts triés par mise à jour** :
  `project = AMC AND statusCategory != Done ORDER BY updated DESC`
- **Mes tickets en cours** :
  `project = AMC AND assignee = currentUser() AND status = "En cours"`
- **Tickets en revue** :
  `project = AMC AND status = "Revue en cours" ORDER BY updated DESC`
- **Enfants d'un Epic ou d'une Story** :
  `project = AMC AND parent = AMC-10 ORDER BY created ASC`
- **Recherche de doublon avant création** :
  `project = AMC AND text ~ "oauth" ORDER BY updated DESC`
