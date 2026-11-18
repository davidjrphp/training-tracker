# Legacy Review Notes

## Files inspected

- `schiss-training/login.php`
- `schiss-training/index.php`
- `schiss-training/home.php`
- `schiss-training/registration.php`
- `schiss-training/carepro_deployment_tracker.php`
- `schiss-training/manage_account.php`
- `schiss-training/sidebar.php`
- `schiss-training/topbar.php`
- `schiss-training/footer.php`
- `schiss-training/connect.php`
- `schiss-training/server_scripts/connect.php`
- `schiss-training/server_scripts/loginAuth.php`
- `schiss-training/server_scripts/auth_action.php`
- `schiss-training/server_scripts/save_user.php`
- `schiss-training/server_scripts/admin_class.php`

## Functional picture

The current app is a monolithic PHP page-per-feature system with jQuery-driven form submits and small server-side handlers. Core workflows include:

- login and profile management
- trainer registration and account approval
- training registration
- pre-test and post-test capture
- manager pre-test and post-test capture
- assessment, satisfaction, evaluation, and OJT workflows
- deployment tracking
- dashboards, filtering, charts, and exports

## Observed data domains

- `users`
- `trainers`
- `itsm_users`
- `registration`
- `pre_test`
- `post_test`
- `manager_pre_test`
- `manager_post_test`
- `manager_test`
- `assessment`
- `satisfaction`
- `evaluation`
- `carepro_deployment`
- `province`
- `district`
- `facility`
- `stakeholders`
- `job_description`
- `system_settings`

## Main issues to correct in v2

- DB access is duplicated via raw `mysqli` connection files.
- Business logic, validation, persistence, and HTML rendering are mixed together.
- Auth currently checks multiple tables for the same login.
- Route loading is dynamic through `index.php?page=...`, which is fragile and hard to secure.
- Validation is inconsistent and mostly server-script specific.
- Success and error payloads are not standardized.
- Role handling depends on session variables and magic numeric types.
- Some queries and table names are interpolated directly into SQL.
- Shared UI behavior is jQuery-heavy and tightly coupled to server-rendered markup.
- Loaders, modals, and toasts exist, but not within a cohesive design system.

## v2 direction

### Frontend

- React SPA with route-level layouts
- auth screens first, including Remember Me and Forgot Password
- API-driven forms with reusable validation and feedback components
- consistent loading states and branded process overlays

### Backend

- single `users` table with roles and credentials
- REST endpoints grouped by module
- controllers, validators, services, and repositories
- standardized JSON response envelope
- stateless auth design ready for tokens or secure session cookies

### Database

- normalized foreign keys for geography, facilities, training events, trainees, assessments, and submissions
- audit columns on major tables
- unique and supporting indexes
- password reset and remember-token support
- soft-delete strategy only where justified
