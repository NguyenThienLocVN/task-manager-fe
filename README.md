This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Authentication

Set `BACKEND_URL` in `.env` to the NestJS API base URL (for example,
`http://localhost:3001/api`). The Next.js server proxies API requests and stores
the backend access token in an `HttpOnly`, `SameSite=Lax` cookie; browser
JavaScript does not receive or persist the token.

The backend must provide `POST /auth/login`, `POST /auth/refresh`,
`GET /auth/me`, and `POST /auth/logout`. Login must issue an `HttpOnly`
`refresh_token` cookie. The frontend refreshes the access token when restoring
a session or retrying a request rejected with `401`; an invalid or expired
refresh token sends the user back to login.

“Ghi nhớ đăng nhập” keeps the refresh cookie for at most 15 days from login;
without it, the limit is seven days. Refreshing access tokens does not extend
that deadline. Access-token cookies never outlive the token or the session
deadline. Production deployments must use HTTPS so the session cookies are
marked Secure.
Production deployments must use HTTPS so the session cookie is marked Secure.

## Incoming document classification and visibility

Apply
`database/migrations/20261203_document_access_and_classification.sql`
before deploying the matching backend. The incoming-document page uses
`GET /documents/inbox` for its list and sends `processingType` when filtering
for `NEEDS_PROCESSING` or `READ_ONLY`. New documents default to
`NEEDS_PROCESSING`; users can choose `READ_ONLY` when adding one. Read-only
documents do not offer the processing-assignment workflow. The backend sets a
new document's organization and receiver from the authenticated account, so
the frontend does not submit those values.

The page describes the organization-based visibility rules and relies on the
backend to scope the list, document details, and file previews/downloads.
Administrators and organization leaders see all documents in their
organization. Department leaders see documents in mapped fields and documents
routed or assigned to them or their department by an organization leader.
Specialists see only documents directly assigned to them by an organization or
department leader. The backend evaluates active assignments/routes linked to
tasks by `documentId`.

Administrators and organization leaders can manage field/department mappings
from the incoming-document page. The interface loads each field's
`departmentIds` from `GET /document-fields` and saves changes with
`PUT /document-fields/{fieldId}/departments`, sending
`{"departmentIds":["<department UUID>"]}`. Clearing all selected departments
removes the mapping. The backend must authorize mapping updates to
`QUAN_TRI_VIEN` and `LANH_DAO_CO_QUAN`.

## Task report

The report at `/bao-cao` requires an authenticated account with the `ADMIN` or
`LANH_DAO_CO_QUAN` role. It loads its department breakdown and summary from
`GET /tasks/statistics/report?groupBy=department` and `GET /tasks/statistics`.
It contains aggregate data only: confidential tasks, task content, and
individual names are not displayed. The department table always includes the
seven configured departments in their configured order; departments without
matching report rows are displayed with zero metrics, and other departments
are hidden. The page can filter by due-date range with `dueDateFrom` and
`dueDateTo`. Its weekly and monthly presets run from Monday or the first day of
the current month through today; the quarterly preset covers the full current
quarter.

## Task workflows

The task dashboard and workspace reuse the authenticated NestJS API through the
same Next.js proxy. They do not create separate user, role, organization,
department, or document modules.

The dashboard reads `GET /tasks/statistics`, `GET /tasks`, and
`GET /tasks/my-tasks`. The task workspace uses the task, inbox, route, accept,
delegate, assignment, progress, comments, history, submit-review, and review
endpoints under `/tasks` (including `GET /tasks/workflow/my-inbox`). Task
statuses are `NEW`, `ASSIGNED`, `IN_PROGRESS`, `PENDING_REVIEW`, `COMPLETED`,
and `CANCELLED`.

Shared tasks can be created with `departmentIds` when the user has both
`TASK_CREATE` and `TASK_ASSIGN`. The creator chooses a `mainDepartmentId` from
the selected departments; the other departments coordinate. The workspace
displays each route's `department_role` and does not infer a main department
for older tasks where that field is null. Department roles do not change the
workflow, permissions or notifications. The backend must have the multi-department
task migration applied before this feature is deployed. The API creates the
routes and sends deduplicated internal notifications; it does not send email
on assignment. The workspace warns when a department has no eligible leader.

When creating a task, users may link an incoming document or upload one source
file, or leave the source empty. Source uploads use the task multipart API and
do not create incoming documents. The backend must apply the task source-file
migration (and grant its database role the documented table permissions).
Uploaded sources can be downloaded from task details and are separate from
result files; the backend validates file signatures and Office archives.
The task list's Excel export includes links on `https://qlcv.aiphuongtankhai.vn`
to source files for all matching tasks. Opening a link requires an authenticated
account with access to the file.

For shared tasks, the workspace loads the routes when the task is opened,
including from a notification. Organization leaders can select a route;
department leaders are automatically assigned the route matching their
account's department ID. Other users cannot switch routes and are automatically
assigned a route only when exactly one lists them as responsible. If no unique
route can be determined, the workspace displays a warning. The backend remains
responsible for authorizing every action. Acceptance status and work status are displayed
separately. Results and files belong to their respective routes. The issuer
can complete the shared task independently of the routes, so its average
progress may remain below 100% and unfinished routes can still be processed.
Legacy tasks retain their existing workflow without `routeId`.
Users with `TASK_ASSIGN` and the `LANH_DAO_CO_QUAN` role can delegate an
assigned, unassigned department task to a user in that department. Shared
tasks require selecting a pending or accepted department route. The backend remains
responsible for authorizing delegation and validating the assignee.

The legacy email reminder is shown to users with `TASK_SEND_NOTI` who are
department leaders, organization leaders, or the task's assigning user. The
separate **GỬI CẢNH BÁO** action is available in the task list and details to
active, unlocked organization and department leaders. Organization leaders can
alert the current responsible user or a department leader; department leaders
can alert the responsible specialist in their department. Both internal
notifications and email are supported. For shared tasks, select a pending or
accepted route so the recipient is matched to that route. Alert history displays
delivery statuses; do not blindly retry alerts whose status is `PENDING`.

The backend authorizes alert sending and history access for active accounts
with either the `LANH_DAO_CO_QUAN` or `LANH_DAO_PHONG` role, verifying roles
from the database. Department leaders can alert only the responsible
`CHUYEN_VIEN` in their department; organization leaders can also alert a
department leader. The backend remains responsible for validating task, route,
recipient role and department membership; frontend filtering is only for
presenting eligible choices.

Apply `database/migrations/20261218_task_alerts.sql` before deploying this
feature, and grant the backend role `SELECT, INSERT, UPDATE, DELETE` on
`public.task_alerts` if the migration uses a different role.

The task workflow tests can be run with Node.js 22.18 or newer:
`node --test tests/task-route-selection.test.mjs tests/task-departments.test.mjs tests/task-reminder.test.mjs tests/task-alerts.test.mjs tests/task-source.test.mjs`.

## System guide

The guide page embeds a YouTube video and previews the PDF guide in `public`.
If `NEXT_PUBLIC_GUIDE_PDF_URL` is configured, it displays that PDF instead and
provides a link to download the local PDF guide. The backend must provide these authenticated
endpoints for the shared update log:

- `GET /app-updates`: returns an array with `id`, `version`, `title`, `content`,
  `releasedAt` (nullable), and `createdAt`. Unreleased updates are included.
- `POST /app-updates`: accepts `version`, `title`, `content`, and optional
  `releasedAt` (an ISO 8601 date-time with timezone, or `null`).
- `PATCH /app-updates/:id`: accepts the same fields; `releasedAt: null` clears
  the release date.
- `DELETE /app-updates/:id`.

The interface only offers create, edit, and delete actions to users with the
`ADMIN` role. The backend must enforce the same authorization on these
endpoints: the current API only checks for a valid access token, so frontend
controls alone cannot prevent other users from modifying updates.

## File preview

Document and task-result previews are loaded through the authenticated API
proxy and rendered locally in the browser; file contents are not sent to an
external viewer. PDF, PNG, JPEG, DOC, DOCX, XLS and XLSX are supported.
Word formatting may differ from the original. Excel previews show up to 500 rows
and 100 columns per sheet. XLSX previews apply cell font colors, solid fills and
borders; XLS previews show cell values without styling, merged cells or charts.
XLS preview supports BIFF8 (Excel 97–2003), not older or encrypted workbooks.
Download the original if a file cannot be previewed or to see its full formatting.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
