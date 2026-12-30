# Database

PostgreSQL, managed by Prisma. 41 models and 38 migrations at the time of writing. The schema is `prisma/schema.prisma`; migrations are in `prisma/migrations/`.

## Enums

| Enum | Values |
|---|---|
| `UserRole` | `ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `QA`, `SALES`, `BUSINESS_MANAGER`, `CLIENT` |
| `TaskStatus` | `BACKLOG`, `TASK_BREAKDOWN`, `REVERTED`, `TODO`, `IN_PROGRESS`, `TESTING_IN_DEVELOPMENT`, `READY_FOR_STAGING`, `READY_FOR_TESTING`, `QA_TESTING`, `VERIFICATION`, `COMPLETED` |
| `TaskPriority` | `LOW`, `NORMAL`, `HIGH`, `URGENT` |
| `TaskType` | `FEATURE`, `BUG_FIXES`, `MISCELLANEOUS`, `CLIENT_CONCERN`, `STORY`, `EPIC`, `IMPROVEMENT`, `CHANGE_REQUEST`, `ISSUE` |
| `SprintStatus` | `PLANNED`, `ACTIVE`, `COMPLETED` |
| `RiskLevel` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` (shown as "Severity" for bugs) |
| `NotificationType` | `MENTION`, `ASSIGNMENT`, `STATUS_CHANGE`, `COMMENT`, `REMINDER` |
| `ProjectRole` | `LEAD`, `QA`, `DEVELOPER` |
| `AttachmentKind` | `IMAGE`, `FILE`, `VOICE`, `AUDIO`, `VIDEO` |
| `DeployTarget` | `STAGING`, `PRODUCTION` |
| `LeadStatus` | `NEW`, `CONTACTED`, `QUALIFIED`, `WON`, `LOST` |
| `ConcernStatus` | `NEW`, `FORWARDED`, `RESOLVED`, `DECLINED` |
| `BillingInterval` | `MONTHLY`, `YEARLY` |
| `SubscriptionStatus` | `ACTIVE`, `CANCELLED` |
| `SubscriptionEventType` | `STARTED`, `UPGRADED`, `DOWNGRADED`, `CHANGED`, `CANCELLED`, `REACTIVATED` |
| `InvoiceStatus` | `DRAFT`, `SENT`, `PAID`, `VOID` |
| `EnvironmentType` | `DEVELOPMENT`, `TESTING`, `STAGING`, `PRODUCTION` |
| `DevLinkKind` | `BRANCH`, `COMMIT`, `PULL_REQUEST`, `DEPLOYMENT` |
| `ReleaseLevel` | `FIRST`, `MAJOR`, `MINOR`, `BUGFIX`, `PATCH`: which version number a release raised (`FIRST` is the project's starting version) |

The board pipeline order is `BACKLOG`, `TASK_BREAKDOWN`, `TODO`, `IN_PROGRESS`, `TESTING_IN_DEVELOPMENT`, `READY_FOR_STAGING`, `READY_FOR_TESTING`, `QA_TESTING`, `VERIFICATION`, `COMPLETED`, with `REVERTED` as an exception lane.

## Models

### Identity and access
- **User**: name, unique email, bcrypt `passwordHash`, `role`, `isActive`, `avatarUrl`, `reminderLeadDays` (default 1; how many days before a sprint deadline to remind this user). Staff and client accounts share this table.
- **ClientProfile**: one per client user (`userId` unique): company name, phone, notes, and the `projectId` the client belongs to.
- **ProjectMember**: links a user to a project with a `ProjectRole`. Unique on `(projectId, userId)`.
- **Notification**: per-user message with a `link`, `type` and `isRead`. Optional `dedupeKey`, unique per user, so generated reminders are created once. Indexed on `(userId, isRead, createdAt)`.

### Projects and sprints
- **Project**: name, unique `slug`, `clientName`, description.
- **Sprint**: `projectId`, name, goal, `status` (default `PLANNED`), `startDate`, `devSubmissionDate` (developers hand to QA), `qaHandoverDate` (QA hands to department), `endDate` (final sprint deadline), `completedAt`, `createdById`. Deleting a sprint sets its tasks' `sprintId` to null; deleting a project cascades.
- **Tag** and **TaskTag**: per-project tags attached to tasks.

### Work items
- **Task**: the central table. Fields: `number` (auto-increment display number, unique), `projectId`, optional `parentTaskId` (subtasks are tasks), optional `sprintId`, `name`, `description` (sanitised HTML), `rawDescription` (original steps), `status`, `priority`, `taskType`, `deadline`, `estimatedMinutes`, `storyPoints`, `isHalted`, `riskLevel`, `deployTarget`, `aiSummary`, `architecturalChange` (a lead marked it as a structural change, so its release raises X), optional `releaseId` (the release it shipped in), `createdById`.
- **TaskAssignee**: many-to-many task to user.
- **TaskStatusEvent**: append-only status history (`fromStatus`, `toStatus`, `changedById`, `changedAt`, `note`). Source for analytics, resolution times and burndown.
- **TimeLogEntry**: minutes logged against a task.
- **Comment**: task discussion.
- **TaskAttachment**: file metadata plus optional caption; the file itself is on disk.
- **TaskPresence**: at most one row per task, recording who currently has it open. Stale after 45 s.

### Messaging
- **ProjectMessage** with **MessageAttachment**: the project group chat (developers, QA, managers), with `mentionedUserIds`.
- **BdMessage** with **BdMessageAttachment**: each project's developer and business development conversation. Clients are not part of it.
- **ClientMessage** with **ClientMessageAttachment**: the private conversation between one client and the BD team, with mentions.
- **DirectThread**, **DirectMessage**, **DirectMessageAttachment**: person-to-person messages, one thread per pair (smaller user id first) with a last-read marker for each side. Built but switched off.
- Every attachment table has the same shape: `kind` (image, file, voice, audio, video), `storagePath`, `filename`, `mimeType`, `sizeBytes`. Only the path is stored; the file is on disk under `uploads/`.

### Client issues
- **ClientConcern** (with **ClientConcernAttachment**): an issue a client raised: subject, description, priority, `status`, the client and project, and, once forwarded, `taskId` (unique) pointing at the developer ticket, `forwardedById` and `forwardedAt`. `resolution` is what BD told the client when closing it.
- A forwarded concern becomes a **Task** of type `CLIENT_CONCERN` created from BD's own brief; BD's direct issues are plain `ISSUE` tasks with no concern. The client's files are copied to the ticket, so the developers never need access to the client's conversation.

### Files
- **ProjectDocument**: a document filed in a project's library: `projectId`, `uploadedById`, `category` (default "General"), optional `description`, `storagePath`, `filename`, `mimeType`, `sizeBytes`. Indexed on `(projectId, createdAt)`.
- The Files page reads the library together with `MessageAttachment`, `TaskAttachment`, `BdMessageAttachment`, `ClientMessageAttachment` and `ClientConcernAttachment`; there is no separate index to keep in sync.

### Development (GitHub)
- **Project** also holds `keyPrefix` (unique), `githubRepo` (unique), `githubSecret`, `smartCommits`, `stages` (the stages the project uses), `startDate`, `endDate`, and `leadKey` and `leadOrigins` for the website form.
- **DevEnvironment**: maps a GitHub environment name to an `EnvironmentType` per project.
- **DevLink**: a branch, commit, pull request or deployment attached to a task (`DevLinkKind`).
- **GithubDelivery**: ids of webhook deliveries already processed, so repeats are ignored.
- **Release**: a production release identified from GitHub. `projectId`, `version` (`X.Y.Z.A`, unique per project), the four numbers `major`, `minor`, `bugfix`, `patch`, `level` (`ReleaseLevel`), `externalId` (deployment id or `push:<sha>`, unique per project, so one delivery never makes two releases), `sha`, `environment`, `createdAt`. A task points to its release with `Task.releaseId` (set null if the release is deleted). **Project** also holds `startVersion` (default `1.0.0.0`), the version of its first release.
- **ProjectMeeting**: client meetings of a project that members are reminded about.

### Business development, leads and billing
- **Lead** and **LeadMessage**: website enquiries and the replies to them; `status`, `ownerId`, optional `projectId` (null for aura's own site).
- **ProjectBusinessMember**: which BD members are assigned to which project.
- **ClientProfile** also holds `ownerId` (the BD owner), the company logo and phone.
- **Plan**, **Subscription**, **SubscriptionEvent**, **Invoice**, **InvoiceItem**: plans, a client's subscription with an append-only history, and invoices with line items. Amounts are whole minor units.
- **WorkspaceSettings**: a single row of workspace-wide settings such as the contact e-mail.

## Relations in brief

```
Project 1-* Task *-* User (TaskAssignee)
Project 1-* Sprint 1-* Task
Task 1-* Task (parentTaskId, subtasks)
Task 1-* TaskStatusEvent / TimeLogEntry / Comment / TaskAttachment
Task 1-1 TaskPresence
Project 1-* ProjectMember *-1 User
Project 1-* ProjectMessage 1-* MessageAttachment
Project 1-* BdMessage 1-* BdMessageAttachment
Project 1-* ClientMessage (per client user) 1-* ClientMessageAttachment
Project 1-* ClientConcern 1-* ClientConcernAttachment
ClientConcern 0..1-1 Task (taskId, set when forwarded)
Project 1-* ProjectDocument *-1 User (uploader)
Project 1-* DevEnvironment / DevLink / GithubDelivery / ProjectMeeting
Project 1-* Release 1-* Task (Task.releaseId)
Project 1-* Lead 1-* LeadMessage
Project 1-* ProjectBusinessMember *-1 User
User 1-1 ClientProfile *-1 Project
ClientProfile 1-* Subscription 1-* SubscriptionEvent;  ClientProfile 1-* Invoice 1-* InvoiceItem
```

## Migration history

| Migration | Purpose |
|---|---|
| `20260823154736_init` | Initial schema |
| `20260823160000_status_workflow_and_history` | Status pipeline and `TaskStatusEvent` |
| `20260825150413_subtasks_timelog_discussion_chat` | Subtasks, time logs, comments, project chat |
| `20260825152904_notifications` | Notifications |
| `20260913140316_project_teams_and_attachments` | Project rosters and attachments |
| `20260916012144_business_directory_clients` | Business directory and client profiles |
| `20260916162627_task_attachments_and_kinds` | Task attachments and task types |
| `20260916164208_subtask_description_mentions` | Subtask descriptions and mentions |
| `20260916164951_subtasks_as_tasks` | Subtasks become tasks with `parentTaskId` |
| `20260917151448_client_direct_messages` | Client private threads |
| `20260922150237_add_task_deploy_target` | Deploy target |
| `20260922153322_add_task_presence` | Ticket presence |
| `20260926054955_client_message_attachments_and_mentions` | Client chat attachments and mentions |
| `20260926063454_task_attachment_caption` | Attachment captions |
| `20260927162315_task_display_number` | Auto-increment ticket number |
| `20260930144200_add_sprint_planning` | `Sprint` table and `Task.sprintId` |
| `20261001145041_sprint_lifecycle_story_points_types` | `SprintStatus`, `Sprint.status` and `completedAt`, `Task.storyPoints`, new task types `STORY`, `EPIC`, `IMPROVEMENT` |

| `20261001155008_sales_role_change_request_incident` | `UserRole.SALES`, `TaskType.CHANGE_REQUEST` and `TaskType.ISSUE` |
| `20261001160500_rename_incident_to_issue` | Renames `TaskType.INCIDENT` to `ISSUE` in place |
| `20261001170000_sprint_milestones_and_reminders` | `Sprint.devSubmissionDate` and `qaHandoverDate`, `User.reminderLeadDays`, `Notification.dedupeKey` (unique per user), `NotificationType.REMINDER` |
| `20261003071310_workspace_settings_and_contact_email` | `WorkspaceSettings` |
| `20261005145645_company_logo` | Company logo on `ClientProfile` |
| `20261010000000_project_stages` | `Project.stages` |
| `20261010010000_project_duration_meetings` | Project dates and `ProjectMeeting` |
| `20261010020000_sprint_stages` | Per-sprint stages and end stage |
| `20261010030000_leads` | `Lead`, `LeadMessage`, website form key |
| `20261010040000_billing` | Plans, subscriptions, invoices |
| `20261010050000_business_manager` | `UserRole.BUSINESS_MANAGER`, client owner |
| `20261010060000_project_leads` | Project leads and who to notify |
| `20261010070000_project_business_members` | `ProjectBusinessMember` |
| `20261011000000_github_integration` | Ticket keys, GitHub repo and secret, environments, dev links, deliveries |
| `20261012000000_user_profile_details` | Staff profile details |
| `20261012010000_client_concerns` | `ClientConcern`, its attachments, `ConcernStatus` |
| `20261012020000_bd_messages` | `BdMessage` (developer and BD conversation) |
| `20261012030000_bd_message_files` | `BdMessageAttachment` and mentions on BD messages |
| `20261012040000_direct_messages` | `DirectThread`, `DirectMessage`, `DirectMessageAttachment` |
| `20261013010000_project_documents` | `ProjectDocument`, the project document library |
| `20261029010000_project_releases` | `Release`, `ReleaseLevel`, `Project.startVersion`, `Task.architecturalChange` and `Task.releaseId` |

Existing sprints created before the sprint-lifecycle migration were set to `PLANNED`.
| `20261030000000_linked_projects_shared_tickets` | `Project.linkGroup` and `Task.sharedId` (one copy of a shared ticket per project) |
