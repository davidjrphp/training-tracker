<?php

declare(strict_types=1);

/*
 * Healthy Learners - Training Tracking System API (v1).
 *
 * Every response uses the envelope {"success": bool, "message": string, "data"?: ..., "errors"?: ...}.
 * Staff endpoints use the session cookie issued by /auth/login and enforce RBAC through
 * App\Support\Access. Learner endpoints (/learner/*) use a separate learner session.
 *
 * Health-sector (SCHISS) routes are parked in routes/legacy.php and are not loaded.
 */

use App\Core\Action;
use App\Modules\Admin\AuditLogsController;
use App\Modules\Auth\ForgotPasswordController;
use App\Modules\Auth\LoginController;
use App\Modules\Auth\LogoutController;
use App\Modules\Auth\MeController;
use App\Modules\Auth\ResetPasswordController;
use App\Modules\Health\HealthController;
use App\Modules\Training\AssessmentBuilderService;
use App\Modules\Training\AttendanceRegisterService;
use App\Modules\Training\CohortService;
use App\Modules\Training\InsightsService;
use App\Modules\Training\LearnerPortalService;
use App\Modules\Training\LearnerService;
use App\Modules\Training\LookupService;
use App\Modules\Training\RegistrationService;
use App\Modules\Training\ReportService;
use App\Modules\Training\SchoolService;
use App\Modules\Training\StaffUserService;

$app->get('/health', new HealthController());

// Staff authentication & profile ----------------------------------------------
$app->get('/api/v1/auth/me', new MeController());
$app->post('/api/v1/auth/login', new LoginController());
$app->post('/api/v1/auth/logout', new LogoutController());
$app->post('/api/v1/auth/forgot-password', new ForgotPasswordController());
$app->post('/api/v1/auth/reset-password', new ResetPasswordController());
$app->post('/api/v1/me/profile', Action::to(StaffUserService::class, 'updateOwnProfile'));
$app->post('/api/v1/me/password', Action::to(StaffUserService::class, 'changeOwnPassword'));

// Lookups ----------------------------------------------------------------------
$app->get('/api/v1/lookups/training', Action::to(LookupService::class, 'training'));
$app->get('/api/v1/lookups/schools', Action::to(LookupService::class, 'schools'));

// M&E dashboard ----------------------------------------------------------------
$app->get('/api/v1/dashboard', Action::to(InsightsService::class, 'dashboard'));

// Cohorts ----------------------------------------------------------------------
$app->get('/api/v1/cohorts', Action::to(CohortService::class, 'list'));
$app->get('/api/v1/cohorts/show', Action::to(CohortService::class, 'show'));
$app->post('/api/v1/cohorts/save', Action::to(CohortService::class, 'save'));
$app->post('/api/v1/cohorts/status', Action::to(CohortService::class, 'setStatus'));
$app->post('/api/v1/cohorts/resources/save', Action::to(CohortService::class, 'saveResource'));
$app->post('/api/v1/cohorts/resources/delete', Action::to(CohortService::class, 'deleteResource'));
$app->get('/api/v1/cohorts/resources/file', Action::to(CohortService::class, 'downloadResource'));
$app->get('/api/v1/cohorts/prereading', Action::to(CohortService::class, 'prereadingProgress'));
$app->post('/api/v1/cohorts/enroll', Action::to(CohortService::class, 'enroll'));
$app->post('/api/v1/cohorts/withdraw', Action::to(CohortService::class, 'withdraw'));
$app->get('/api/v1/cohorts/progress', Action::to(CohortService::class, 'progress'));
$app->get('/api/v1/cohorts/results', Action::to(InsightsService::class, 'results'));
$app->get('/api/v1/cohorts/evaluations', Action::to(InsightsService::class, 'evaluations'));

// Daily attendance register ----------------------------------------------------
$app->get('/api/v1/cohorts/attendance', Action::to(AttendanceRegisterService::class, 'register'));
$app->post('/api/v1/cohorts/attendance/mark', Action::to(AttendanceRegisterService::class, 'mark'));
$app->post('/api/v1/cohorts/attendance/verify', Action::to(AttendanceRegisterService::class, 'verify'));
$app->post('/api/v1/cohorts/attendance/pin', Action::to(AttendanceRegisterService::class, 'pin'));

// Learners ---------------------------------------------------------------------
$app->get('/api/v1/learners', Action::to(LearnerService::class, 'list'));
$app->get('/api/v1/learners/show', Action::to(LearnerService::class, 'show'));
$app->post('/api/v1/learners/save', Action::to(LearnerService::class, 'save'));

// Programmes & assessment builder ----------------------------------------------
$app->get('/api/v1/assessments', Action::to(AssessmentBuilderService::class, 'list'));
$app->get('/api/v1/assessments/show', Action::to(AssessmentBuilderService::class, 'show'));
$app->post('/api/v1/assessments/save', Action::to(AssessmentBuilderService::class, 'saveTemplate'));
$app->post('/api/v1/assessments/duplicate', Action::to(AssessmentBuilderService::class, 'duplicate'));
$app->post('/api/v1/assessments/questions/save', Action::to(AssessmentBuilderService::class, 'saveQuestion'));
$app->post('/api/v1/assessments/questions/delete', Action::to(AssessmentBuilderService::class, 'deleteQuestion'));
$app->post('/api/v1/assessments/questions/reorder', Action::to(AssessmentBuilderService::class, 'reorder'));
$app->post('/api/v1/programs/save', Action::to(AssessmentBuilderService::class, 'saveProgram'));

// Certificates -----------------------------------------------------------------
$app->post('/api/v1/certificates/revoke', Action::to(InsightsService::class, 'revokeCertificate'));
$app->get('/api/v1/certificates/verify', Action::to(LearnerPortalService::class, 'verify'));

// Master data & administration -------------------------------------------------
$app->get('/api/v1/schools', Action::to(SchoolService::class, 'list'));
$app->post('/api/v1/schools/save', Action::to(SchoolService::class, 'save'));
$app->get('/api/v1/users', Action::to(StaffUserService::class, 'list'));
$app->post('/api/v1/users/save', Action::to(StaffUserService::class, 'save'));
$app->get('/api/v1/admin/system/audit-logs', new AuditLogsController());

// Exports (CSV) ----------------------------------------------------------------
$app->get('/api/v1/exports/progress', Action::to(ReportService::class, 'progress'));
$app->get('/api/v1/exports/attendance', Action::to(ReportService::class, 'attendance'));
$app->get('/api/v1/exports/item-analysis', Action::to(ReportService::class, 'itemAnalysis'));
$app->get('/api/v1/exports/evaluations', Action::to(ReportService::class, 'evaluations'));
$app->get('/api/v1/exports/learners', Action::to(ReportService::class, 'learners'));
$app->get('/api/v1/exports/cohorts', Action::to(ReportService::class, 'cohorts'));

// Learner self-registration (public) + facilitator confirmation ------------------
$app->get('/api/v1/public/registration/lookups', Action::to(RegistrationService::class, 'lookups'));
$app->get('/api/v1/public/registration/schools', Action::to(RegistrationService::class, 'schools'));
$app->get('/api/v1/public/registration/cohorts', Action::to(RegistrationService::class, 'openCohorts'));
$app->post('/api/v1/public/registration', Action::to(RegistrationService::class, 'submit'));
$app->get('/api/v1/public/registration/status', Action::to(RegistrationService::class, 'status'));
$app->get('/api/v1/registrations', Action::to(RegistrationService::class, 'list'));
$app->get('/api/v1/registrations/summary', Action::to(RegistrationService::class, 'summary'));
$app->post('/api/v1/registrations/confirm', Action::to(RegistrationService::class, 'confirm'));
$app->post('/api/v1/registrations/reject', Action::to(RegistrationService::class, 'reject'));

// Learner self-service portal --------------------------------------------------
$app->post('/api/v1/learner/login', Action::to(LearnerPortalService::class, 'login'));
$app->post('/api/v1/learner/logout', Action::to(LearnerPortalService::class, 'logout'));
$app->get('/api/v1/learner/me', Action::to(LearnerPortalService::class, 'me'));
$app->get('/api/v1/learner/enrolment', Action::to(LearnerPortalService::class, 'enrolment'));
$app->post('/api/v1/learner/resource-open', Action::to(LearnerPortalService::class, 'openResource'));
$app->get('/api/v1/learner/resource-file', Action::to(LearnerPortalService::class, 'downloadResource'));
$app->post('/api/v1/learner/acknowledge', Action::to(LearnerPortalService::class, 'acknowledge'));
$app->get('/api/v1/learner/test', Action::to(LearnerPortalService::class, 'testForm'));
$app->post('/api/v1/learner/test', Action::to(LearnerPortalService::class, 'submitTest'));
$app->get('/api/v1/learner/evaluation', Action::to(LearnerPortalService::class, 'evaluationForm'));
$app->post('/api/v1/learner/evaluation', Action::to(LearnerPortalService::class, 'submitEvaluation'));
$app->post('/api/v1/learner/check-in', Action::to(LearnerPortalService::class, 'checkIn'));
$app->get('/api/v1/learner/certificate', Action::to(LearnerPortalService::class, 'certificate'));
