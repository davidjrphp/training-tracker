# Database Remodel

## Design goals

- unify authentication into one `users` table
- separate system users from trainees and other participants
- replace repeated test and survey tables with reusable assessment structures
- normalize geography and facility data
- make training event based instead of record-per-page based
- support auditability, password reset, remember-me, and cleaner reporting

## Main structural changes

### 1. Authentication and user management

Legacy:

- `users`
- `trainers`
- `itsm_users`

v2:

- `roles`
- `departments`
- `organizations`
- `job_titles`
- `users`
- `user_password_resets`
- `user_remember_tokens`

Notes:

- all login-capable accounts move into `users`
- `email` is now part of the standard user model
- role, job title, organization, and optional supervisor are normalized
- password reset and remember-me are first-class database features

### 2. Master data

Legacy:

- `province`
- `district`
- `facility`
- `tracker_facilities_with_mfl_code`
- `stakeholders`
- `job_description`

v2:

- `provinces`
- `districts`
- `facilities`
- `facility_aliases`
- `organizations`
- `job_titles`

Notes:

- facilities now support `mfl_code`
- alias matching is separated from the main facility table
- geography has explicit foreign keys

### 3. Training operations

Legacy:

- `registration`
- attendance-related pages and exports

v2:

- `training_programs`
- `training_events`
- `training_event_trainers`
- `participants`
- `training_registrations`
- `attendance_records`

Notes:

- a participant is stored once and may attend many training events
- event registrations capture training context and SmartCare experience at the time of registration
- reporting becomes event based instead of reconstructing context from multiple tables

### 4. Tests, evaluation, satisfaction, OJT, and competence assessment

Legacy:

- `pre_test`
- `post_test`
- `manager_test`
- `manager_post_test`
- `assessment`
- `evaluation`
- `satisfaction`
- `on_job_training`
- `ojt_sessions`
- `ojt_sections`
- question tables such as `questions`, `carepro`, `manager_pre_test`, `ojt_questions`

v2:

- `assessment_templates`
- `assessment_questions`
- `assessment_question_options`
- `assessment_attempts`
- `assessment_attempt_answers`
- `assessment_attempt_sections`

Notes:

- all structured forms and tests share one engine
- pre-test, post-test, manager tests, evaluations, satisfaction, OJT, and competence assessment become template-driven
- OJT draft sections remain supported through `assessment_attempt_sections`

### 5. Deployment tracking

Legacy:

- `carepro_deployment`
- `temp_deployment`
- `provincial_targets`

v2:

- `deployment_phases`
- `provincial_targets`
- `facility_deployments`

Notes:

- deployment is tied to a real facility foreign key
- submission metadata and verification fields are explicit
- staging tables such as `temp_deployment` should live outside the core transactional schema

### 6. Validation and system metadata

Legacy:

- `training_validation`
- `system_settings`

v2:

- `training_validation_visits`
- `app_settings`
- `audit_logs`

## Legacy to v2 mapping summary

| Legacy table | v2 destination |
| --- | --- |
| `users`, `trainers`, `itsm_users` | `users`, `roles`, supporting auth tables |
| `province` | `provinces` |
| `district` | `districts` |
| `facility` | `facilities` |
| `stakeholders` | `organizations` |
| `job_description` | `job_titles` |
| `registration` | `participants` + `training_registrations` |
| `pre_test`, `post_test`, `manager_test`, `manager_post_test` | `assessment_attempts` + `assessment_attempt_answers` |
| `assessment` | `assessment_attempts` + `assessment_attempt_answers` |
| `evaluation` | `assessment_attempts` + `assessment_attempt_answers` |
| `satisfaction` | `assessment_attempts` + `assessment_attempt_answers` |
| `on_job_training`, `ojt_sessions`, `ojt_sections` | `assessment_attempts`, `assessment_attempt_answers`, `assessment_attempt_sections` |
| `carepro_deployment` | `facility_deployments` |
| `provincial_targets` | `provincial_targets` |
| `training_validation` | `training_validation_visits` |
| `system_settings` | `app_settings` |

## Important migration notes

- active user accounts without email addresses will need backfilling before full cutover
- participant identity should be deduplicated primarily by normalized `NRC`
- existing reporting views should be rebuilt after data migration against the new event and assessment model
- temporary import and staging tables should not be part of the production core schema
