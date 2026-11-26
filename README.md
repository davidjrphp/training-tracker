# Healthy Learners: Training Tracking System (TTS)

A web platform (mobile-responsive, API-first) for **Healthy Learners** to plan, deliver, track and evaluate
School Health & Nutrition training for teachers in schools across **Zambia's 10 provinces**.

It ties every training touchpoint to an individual learner profile: pre-reading, daily attendance, pre/post
tests, trainer and training evaluations, and a verifiable certificate. It replaces paper registers and
spreadsheets. Requirements: [`docs/Healthy_Learners_Training_Tracking_System_SRS.docx`](docs/Healthy_Learners_Training_Tracking_System_SRS.docx).

> This codebase was adapted from the SCHISS / CarePro health-worker training tracker. The shared platform
> (PHP API core, authentication, users and roles, provinces and districts, audit trail and the generic
> assessment engine) was kept. The health-specific modules are **hidden, not deleted**: see
> [Legacy health-sector code](#legacy-health-sector-code).

## Contents

- [Who uses it](#who-uses-it)
- [Learner journey](#learner-journey)
- [SRS coverage](#srs-coverage)
- [Tech stack and architecture](#tech-stack-and-architecture)
- [Getting started](#getting-started)
- [Demo data and sample training materials](#demo-data-and-sample-training-materials)
- [API overview](#api-overview)
- [Database](#database)
- [Deployment](#deployment)
- [Legacy health-sector code](#legacy-health-sector-code)
- [Conventions for contributors](#conventions-for-contributors)

## Who uses it

| Persona (role code) | Can do |
|---|---|
| **System Administrator** (`admin`) | Everything below, plus user provisioning and roles, school master data, and the audit trail. |
| **Training Coordinator / M&E Officer** (`coordinator`) | Create and schedule cohorts, upload pre-reading, confirm registrations or enrol learners directly, build tests, quizzes and evaluation forms, view the M&E dashboard, export reports. |
| **Trainer / Facilitator** (`trainer`) | Only their assigned cohorts: confirm or reject self-registrations, upload pre-reading, see who downloaded it and their quiz scores, daily roll call, self check-in PIN/QR, aggregated results, and their own anonymised evaluation summary. |
| **Learner** (no account) | Registers at `/register`, then (once confirmed) uses the learner portal at `/learn`: sign in with **Learner ID + NRC**, download pre-reading, take the pre-reading quiz, check in, take tests, give feedback, download the certificate. |

## Learner journey

1. **Self-registration.** The teacher opens `/register`, enters their province, district and school, and picks
   from the **open** cohorts matching that location (their district first, then the rest of the province;
   the soonest one is recommended). Registration stays open until the end of Day 1. They get a reference number
   (`HL-REG-XXXXXX`) and can check progress at `/register/status`.
2. **Confirmation.** A facilitator assigned to the cohort (or a coordinator/admin) reviews the registration under
   **Registrations** and confirms or rejects it (rejections need a reason, which the learner sees). Confirming
   creates the enrolment and issues the persistent **Learner ID** (`HL-LRN-00001`, reused across future trainings).
   The facilitator shares the ID manually for now: the confirmation dialog has a ready-made message with
   copy, SMS and email buttons. Automatic SMS/email delivery is planned. Coordinators can still enrol someone
   directly (confirmed immediately).
3. **Pre-reading.** A cohort can be published once its mandatory pre-reading files are uploaded and a
   pre-reading quiz is selected. Publishing **at least 14 days before Day 1** is recommended so learners get two
   weeks; for now, publishing within the last two weeks is also allowed, with a warning on the cohort page.
   Learners download each mandatory file (every download is logged) and then take the short
   **pre-reading quiz** (about 5 questions). Completing the quiz confirms the pre-reading whatever the score;
   staff and facilitators see downloads and quiz scores per learner. Materials added after the deadline are
   allowed but flagged as late.
4. **Pre-test.** Baseline test. It locks automatically when Day 1 instruction begins.
5. **Daily attendance.** Facilitator roll call (present / late / absent / excused), or learner self check-in with a
   daily 6-digit PIN or QR code, awaiting facilitator verification.
6. **Post-test.** Opens on the final day once minimum attendance is met (default 80%). Auto-graded, with a
   configurable pass mark (75%), attempt limit (2) and time limit.
7. **Evaluations.** Passing unlocks an anonymous trainer evaluation (one per facilitator) and a training evaluation.
8. **Certificate.** Issued automatically the moment every rule is met. It is a branded PDF with a serial number and a QR
   code linking to the public verification page (`/verify/<serial>`).

Status is computed live (FR-1.3): **Not started → In progress → Pending evaluation → Completed**, or
**Incomplete** (cohort ended or closed without meeting the rules) or **Withdrawn**. See
[`CompletionEngine.php`](backend/src/Modules/Training/CompletionEngine.php).

## SRS coverage

| SRS | Requirement | MVP status |
|---|---|---|
| FR-1.1 | Unique learner ID, profile, job title, school | ✅ `HL-LRN-xxxxx`; NRC is the unique identity key |
| FR-1.2 | Unified progress ledger per cohort | ✅ |
| FR-1.3 | Automated completion state engine | ✅ 5 statuses + withdrawn |
| FR-1.4 | Historical transcript | ✅ Learner profile → transcript; learner portal history |
| FR-2.1 | Pre-reading resources, mandatory/optional | ✅ Uploaded files (PDF, Office, images, MP3/MP4, max 25 MB) or external links; required to publish (14-day lead time recommended, not enforced) |
| FR-2.2 | First-click timestamp + acknowledgement | ✅ Every download logged (first time + count); confirmation by a short pre-reading quiz, with scores visible to staff |
| FR-3.1 | Multi-day schedules, register per day | ✅ Consecutive days, skip-weekends, or any set of dates (≤ 60) |
| FR-3.2 | Roll call + self check-in (rotating PIN/QR) with verification | ✅ PIN valid for the day, rotatable on demand |
| FR-3.3 | Attendance gating threshold | ✅ Gates the post-test and the certificate |
| FR-4.1 | Builder: single/multi choice, true/false, short answer, question banks, randomised order | ✅ Templates act as reusable banks; per-learner stable shuffle |
| FR-4.2 | Pre/post pairing + knowledge gain | ✅ Learner, cohort and dashboard level |
| FR-4.3 | Auto-grading, time limit, pass mark, retakes | ✅ |
| FR-4.4 | Pre-test locks at Day 1; post-test gated by final day + attendance | ✅ |
| FR-5.1 / 5.2 | Trainer (per facilitator) and training evaluations; Likert, stars, choice, open text | ✅ |
| FR-5.3 | Completion flags on profile, responses without PII | ✅ Responses have no learner reference; date-only timestamps; details hidden under 3 responses |
| FR-6.1 | Certificate gating engine | ✅ |
| FR-6.2 | Branded PDF certificate | ✅ Generated in the browser (jsPDF); co-branded with the Ministry of Education (Zambian coat of arms + HL logo, flag-colour ribbons); signatories from `app_settings.certificate.signatories` |
| FR-6.3 | Serial number + QR verification page | ✅ |
| FR-7.1 | KPI cards | ✅ Enrolled, attendance rate, avg pre/post, knowledge gain, evaluation completion, certificates |
| FR-7.2 | Filters: dates, province/district, school zone, programme, cohort, trainer | ✅ |
| FR-7.3 | Colour-coded progress matrix | ✅ Icons and letters too, so colour is never the only cue |
| FR-7.4 | Exports | ✅ CSV (opens in Excel). ⏳ Native .xlsx deferred |
| IR-1 | Versioned REST/JSON API | ✅ `/api/v1`. ⏳ OpenAPI document and OAuth2/JWT deferred (session cookies today) |
| IR-2 / IR-3 | Webhooks / xAPI | 🟡 Lifecycle events are written to the `integration_events` outbox (`learner.created`, `attendance.recorded`, `assessment.submitted`, `training.completed`, `certificate.issued`). ⏳ The signed webhook dispatcher and xAPI export are deferred |
| IR-4 | SSO (OIDC/SAML) | ⏳ Deferred |
| IR-5 | Bulk ETL / OneRoster export | 🟡 CSV registry and progress exports. ⏳ OneRoster mapping deferred |
| NFR-1 | Low bandwidth, offline tolerance | ✅ ~90 KB gzipped first load, route code-splitting, local draft caching and automatic retry with idempotent submission IDs for tests |
| NFR-2 | TLS 1.3, encryption at rest | ⚙️ Infrastructure: terminate TLS at the reverse proxy; enable MySQL/disk encryption |
| NFR-3 | Audit trail with reason for overrides | ✅ Attendance overrides, withdrawals, cancellations and certificate revocations require a reason |
| NFR-4 | Uptime, daily encrypted backups | ⚙️ Infrastructure |
| §6 | Enrolment, then SMS/email invitation | ✅ Learner self-registration matched to open cohorts by location, confirmed by facilitators. ⏳ Automatic SMS/email of the Learner ID deferred; facilitators share it from the confirmation dialog |

## Tech stack and architecture

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + React Router; hand-built design system ([`hl.css`](frontend/src/shared/styles/hl.css)) with light/dark themes; SVG charts; lazy-loaded `jspdf` and `qrcode` |
| Backend | PHP 8.2 with no framework: a small HTTP core in [`backend/src/Core`](backend/src/Core) |
| Database | MySQL 8, numbered raw-SQL migrations |
| Deployment | Docker Compose: `api` (Apache + PHP) and `web` (Nginx static + `/api` proxy) |

```
backend/src/
  Core/                App, Request, Response (incl. CSV), Action (route → service method), exceptions
  Support/             Database, Env, AuditLogger, Access (RBAC), IntegrationEvents (outbox), EmailService
  Modules/Auth/        staff login, logout, password reset (kept from v2)
  Modules/Training/    ← Healthy Learners TTS
    CompletionEngine     milestone ledger, status, certificate auto-issue
    CohortService        cohorts, schedule, trainers, pre-reading, enrolment, progress matrix
    AttendanceRegisterService  roll call, PIN, verification, overrides
    LearnerService       learner registry + transcript
    AssessmentBuilderService   templates, questions, programmes
    LearnerPortalService learner sign-in, journey, tests, evaluations, check-in, certificate, verification
    InsightsService      dashboard, results, item analysis, evaluation summaries, certificate revocation
    ReportService        CSV exports
    SchoolService, StaffUserService, LookupService
frontend/src/features/
  workspace/ dashboard/ cohorts/ learners/ assessments/ admin/   staff app (/app)
  portal/                                                        learner portal (/learn) + /verify
```

## Getting started

**Prerequisites:** Docker Desktop (or PHP 8.2 with `pdo_mysql`, Node 20 and MySQL 8 for non-Docker development).

Docker Compose runs three services: `db` (MySQL 8), `api` (PHP) and `web` (Nginx).

1. Create the env files and set the passwords in `.env` (`DB_PASSWORD`, `DB_ROOT_PASSWORD`):
   ```bash
   cp .env.docker.example .env
   cp backend/.env.example backend/.env
   ```
   Database settings for the API come from the root `.env`; you do not need to edit `DB_*` in `backend/.env`.
2. Start everything:
   ```bash
   docker compose up -d --build
   docker compose ps          # wait until all three show (healthy)
   ```
   On the **first** start MySQL runs every migration in `database/migrations/` automatically. This can take
   ~10 minutes on Docker Desktop for Windows; later starts take seconds.
3. Open `http://localhost:8083` (staff) or `http://localhost:8083/learn` (learners).
4. *(Optional)* Load demonstration data: `docker compose exec api php bin/seed-demo.php`

Useful commands: `docker compose logs -f api`, `docker compose down` (stop; data is kept in the `hl_tts_db_data`
volume), `docker compose down -v` (**deletes the database** so the next start re-runs all migrations). Database
tools can connect on `127.0.0.1:3307` with the credentials from `.env`.

**Local development:** `cd backend && php -S localhost:8000 -t public public/index.php`, then
`cd frontend && npm install && npm run dev` (Vite proxies `/api` to `VITE_BACKEND_PROXY_TARGET`).

**Bootstrap administrator:** `admin` / `Admin1234!` (from migration 003). **Change it immediately.**

## Demo data and sample training materials

- `php backend/bin/seed-demo.php` creates 6 staff accounts (password `Demo1234!`, e.g.
  `coordinator@demo.healthylearners.local`, `chanda.mulenga@demo.healthylearners.local`), 7 cohorts in different
  states, ~110 learners with attendance, graded tests, anonymous evaluations and certificates. It prints a
  sample learner sign-in. All names, NRCs (`DEMO-…`) and phone numbers are fictitious. It refuses to run when
  `APP_ENV=production` and re-running it replaces the previous demo data.
- **Sample schools:** migration 018 seeds 40 schools (4 per province) with `SAMPLE-` EMIS codes. Replace them
  with the official school list before go-live.
- **Sample training materials** (registration form, pre-test and post-test with answer keys, evaluation forms):
  [`docs/training-materials/`](docs/training-materials/README.md). They are seeded by migration 019 and need
  review by the Healthy Learners programme and health teams.

## API overview

All routes are under `/api/v1` (see [`backend/routes/api.php`](backend/routes/api.php)) and return
`{"success": bool, "message": string, "data"?: …, "errors"?: {…}}`. Routes map to service methods with
`Action::to(Service::class, 'method')`; services are only constructed when their route matches.

| Area | Endpoints |
|---|---|
| Auth / self | `auth/login`, `auth/logout`, `auth/me`, `auth/forgot-password`, `auth/reset-password`, `me/profile`, `me/password` |
| Lookups | `lookups/training`, `lookups/schools` |
| Dashboard | `dashboard?date_from&date_to&province_id&district_id&zone&program_id&cohort_id&trainer_id` |
| Cohorts | `cohorts`, `cohorts/show`, `cohorts/save`, `cohorts/status`, `cohorts/resources/save\|delete`, `cohorts/enroll`, `cohorts/withdraw`, `cohorts/progress`, `cohorts/results`, `cohorts/evaluations` |
| Attendance | `cohorts/attendance`, `cohorts/attendance/mark`, `cohorts/attendance/verify`, `cohorts/attendance/pin` |
| Learners | `learners`, `learners/show`, `learners/save` |
| Assessments | `assessments`, `assessments/show`, `assessments/save`, `assessments/duplicate`, `assessments/questions/save\|delete\|reorder`, `programs/save` |
| Certificates | `certificates/verify` (public), `certificates/revoke` |
| Admin | `schools`, `schools/save`, `users`, `users/save`, `admin/system/audit-logs` |
| Exports (CSV) | `exports/progress`, `exports/attendance`, `exports/item-analysis`, `exports/evaluations`, `exports/learners`, `exports/cohorts` |
| Learner portal | `learner/login`, `learner/logout`, `learner/me`, `learner/enrolment`, `learner/resource-open`, `learner/acknowledge`, `learner/test` (GET/POST), `learner/evaluation` (GET/POST), `learner/check-in`, `learner/certificate` |

## Database

Apply migrations `001`–`021` in order on MySQL 8. Highlights:

- `017_healthy_learners_domain.sql` covers the education domain and the cohort engine. `facilities` → schools (EMIS code, zone,
  ownership); `participants` → learners (`learner_code`); `training_events` → cohorts (schedule and rules);
  new tables `cohort_days`, `cohort_resources`, `resource_access_logs`, `evaluation_receipts`, `certificates`,
  `integration_events`; roles `admin` / `coordinator` / `trainer`.
- `018_seed_sample_schools.sql` contains the 40 sample schools.
- `019_seed_shn_training_materials.sql` contains the SHN programme, pre/post tests and both evaluation forms.
- `020_self_registration_and_prereading_quiz.sql` adds `registration_requests` (self-registration awaiting confirmation), uploaded pre-reading files, the `prereading_quiz` template kind with a sample 5-question SHN pre-reading quiz, and the cohort `self_registration_open` / `published_at` settings.
- `021_certificate_ministry_signatory.sql` makes the default certificate signatories a Healthy Learners and a Ministry of Education official (certificates are co-awarded with the Ministry; up to three signatories print).

Internal table names keep their original (health-era) names to avoid churn; the mapping above is the
vocabulary used throughout the code and UI. Legacy health data imports (old `006` and `016`) were moved to
[`database/legacy-schiss/`](database/legacy-schiss) and are **not** applied to a Healthy Learners database.

## Deployment

`docker compose up -d --build` builds `api` (PHP 8.2 + Apache, `/health` healthcheck) and `web` (Nginx with gzip,
long-cache hashed assets, SPA fallback, and an `/api` proxy). Put a TLS-terminating reverse proxy in front of `web`,
set `SESSION_SECURE_COOKIE=true`, use a dedicated MySQL user, and schedule daily encrypted database backups (NFR-2, NFR-4).

## Legacy health-sector code

Hidden for the MVP and kept for reference: the CarePro deployment tracker, ITSM, OJT checklist, end-user satisfaction,
facility training validation, stakeholder engagement, the public SmartCare training flow and the old dashboard. That is
`backend/src/Modules/Admin/*` (except the audit-log controller), `backend/src/Modules/PublicTraining`, and
`frontend/src/features/{publicTraining,admin/*,app}`. Their routes live in
[`backend/routes/legacy.php`](backend/routes/legacy.php), which is **not loaded**. Background:
[`docs/legacy-review.md`](docs/legacy-review.md), [`docs/database-remodel.md`](docs/database-remodel.md).

## Conventions for contributors

- **New endpoint:** add a method to a service in `Modules/Training` (or a new `BaseService` subclass) and register it
  in `routes/api.php` with `Action::to(...)`. Guard it with `$this->access->require($request, [...personas])` and
  scope trainer queries with `cohortScope()`.
- **Anything that changes learner progress** must call `CompletionEngine::refreshCohort()` or `refreshRegistration()`
  so status and certificates stay correct.
- **Database:** add the next numbered migration and never edit an applied one. Use the guarded `hl_add_column` pattern from 017.
- **Frontend:** use the shared components in `src/shared/ui` and the tokens in `hl.css`. Chart colours are the
  validated `--chart-1..4` palette (assigned in fixed order); status colours (`--st-*`) are reserved for status.
- **No framework creep:** keep the backend dependency-free.
