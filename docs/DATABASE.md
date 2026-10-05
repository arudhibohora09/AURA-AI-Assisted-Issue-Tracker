# Database

PostgreSQL, managed by Prisma. The schema is `prisma/schema.prisma`; migrations are in `prisma/migrations/`.

## Enums

| Enum | Values |
|---|---|
| `UserRole` | `ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `QA`, `SALES`, `CLIENT` |
| `TaskStatus` | `BACKLOG`, `TASK_BREAKDOWN`, `REVERTED`, `TODO`, `IN_PROGRESS`, `TESTING_IN_DEVELOPMENT`, `READY_FOR_STAGING`, `READY_FOR_TESTING`, `QA_TESTING`, `VERIFICATION`, `COMPLETED` |
| `TaskPriority` | `LOW`, `NORMAL`, `HIGH`, `URGENT` |
| `TaskType` | `FEATURE`, `BUG_FIXES`, `MISCELLANEOUS`, `CLIENT_CONCERN`, `STORY`, `EPIC`, `IMPROVEMENT`, `CHANGE_REQUEST`, `ISSUE` |
| `SprintStatus` | `PLANNED`, `ACTIVE`, `COMPLETED` |
| `RiskLevel` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` (shown as "Severity" for bugs) |
| `NotificationType` | `MENTION`, `ASSIGNMENT`, `STATUS_CHANGE`, `COMMENT`, `REMINDER` |
| `ProjectRole` | `LEAD`, `QA`, `DEVELOPER` |
| `AttachmentKind` | `IMAGE`, `FILE`, `VOICE`, `AUDIO`, `VIDEO` |
| `DeployTarget` | `STAGING`, `PRODUCTION` |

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
- **Task**: the central table. Fields: `number` (auto-increment display number, unique), `projectId`, optional `parentTaskId` (subtasks are tasks), optional `sprintId`, `name`, `description` (sanitised HTML), `rawDescription` (original steps), `status`, `priority`, `taskType`, `deadline`, `estimatedMinutes`, `storyPoints`, `isHalted`, `riskLevel`, `deployTarget`, `aiSummary`, `createdById`.
- **TaskAssignee**: many-to-many task to user.
- **TaskStatusEvent**: append-only status history (`fromStatus`, `toStatus`, `changedById`, `changedAt`, `note`). Source for analytics, resolution times and burndown.
- **TimeLogEntry**: minutes logged against a task.
- **Comment**: task discussion.
- **TaskAttachment**: file metadata plus optional caption; the file itself is on disk.
- **TaskPresence**: at most one row per task, recording who currently has it open. Stale after 45 s.

### Messaging
- **ProjectMessage** with **MessageAttachment**: staff-only project group chat, with `mentionedUserIds`.
- **ClientMessage** with **ClientMessageAttachment**: private thread between one client and the project staff, with mentions.

## Relations in brief

```
Project 1-* Task *-* User (TaskAssignee)
Project 1-* Sprint 1-* Task
Task 1-* Task (parentTaskId, subtasks)
Task 1-* TaskStatusEvent / TimeLogEntry / Comment / TaskAttachment
Task 1-1 TaskPresence
Project 1-* ProjectMember *-1 User
Project 1-* ProjectMessage 1-* MessageAttachment
Project 1-* ClientMessage (per client user) 1-* ClientMessageAttachment
User 1-1 ClientProfile *-1 Project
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

Existing sprints created before the sprint-lifecycle migration were set to `PLANNED`.
