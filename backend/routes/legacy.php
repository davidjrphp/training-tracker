<?php

declare(strict_types=1);

/*
 * LEGACY SCHISS (health-sector) routes - NOT LOADED.
 *
 * Hidden for the Healthy Learners MVP. The modules (CarePro deployment, ITSM, OJT, satisfaction,
 * facility validation, stakeholder engagement, public SmartCare training flow) are kept in
 * src/Modules/Admin and src/Modules/PublicTraining so they can be revived. To re-enable a route,
 * move it back into routes/api.php.
 */
use App\Modules\Admin\SiteTrainersController;
use App\Modules\Admin\AttendanceController;
use App\Modules\Admin\SupervisorsController;
use App\Modules\Admin\ItosController;
use App\Modules\Admin\CreateSupervisorController;
use App\Modules\Admin\CreateItoController;
use App\Modules\Admin\UpdateSupervisorController;
use App\Modules\Admin\DeleteSupervisorController;
use App\Modules\Admin\UpdateItoController;
use App\Modules\Admin\DeleteItoController;
use App\Modules\Admin\UpdateSiteTrainerController;
use App\Modules\Admin\UpdateSiteTrainerStatusController;
use App\Modules\Admin\DashboardAnalyticsController;
use App\Modules\Admin\SearchController;
use App\Modules\Admin\SearchDetailsController;
use App\Modules\Admin\SearchFacilityController;
use App\Modules\Admin\TrainingCompletionController;
use App\Modules\Admin\TrainingCompletionDetailsController;
use App\Modules\Admin\TrainingResultsController;
use App\Modules\Admin\TrainingResultDetailsController;
use App\Modules\Admin\DeploymentLookupsController;
use App\Modules\Admin\CreateDeploymentController;
use App\Modules\Admin\DeploymentsController;
use App\Modules\Admin\UpdateDeploymentController;
use App\Modules\Admin\FacilitiesController;
use App\Modules\Admin\CreateFacilityController;
use App\Modules\Admin\UpdateFacilityController;
use App\Modules\Admin\SystemSettingsLookupsController;
use App\Modules\Admin\CreateDeploymentPhaseController;
use App\Modules\Admin\UpdateDeploymentPhaseController;
use App\Modules\Admin\CreateProvincialTargetController;
use App\Modules\Admin\CreateStakeholderEngagementController;
use App\Modules\Admin\StakeholderEngagementAttachmentDownloadController;
use App\Modules\Admin\StakeholderEngagementDetailsController;
use App\Modules\Admin\StakeholderEngagementsController;
use App\Modules\PublicTraining\PublicTrainingAssessmentFormController;
use App\Modules\PublicTraining\PublicTrainingAssessmentSubmitController;
use App\Modules\PublicTraining\PublicTrainingLookupsController;
use App\Modules\PublicTraining\PublicTrainingRegisterController;
use App\Modules\PublicTraining\PublicTrainingRegistrationController;
use App\Modules\PublicTraining\PublicTrainingScoreController;
use App\Modules\PublicTraining\PublicTrainingValidationSubmitController;
use App\Modules\PublicTraining\PublicTrainingValidationSummaryController;
$app->get('/api/v1/admin/trainers', new SiteTrainersController());
$app->get('/api/v1/admin/attendance', new AttendanceController());
$app->get('/api/v1/admin/dashboard-stats', new DashboardAnalyticsController());
$app->get('/api/v1/admin/search', new SearchController());
$app->get('/api/v1/admin/search/details', new SearchDetailsController());
$app->get('/api/v1/admin/search/facility', new SearchFacilityController());
$app->get('/api/v1/admin/training-completion', new TrainingCompletionController());
$app->get('/api/v1/admin/training-completion/details', new TrainingCompletionDetailsController());
$app->get('/api/v1/admin/training-results', new TrainingResultsController());
$app->get('/api/v1/admin/training-results/details', new TrainingResultDetailsController());
$app->get('/api/v1/admin/deployments/lookups', new DeploymentLookupsController());
$app->get('/api/v1/admin/deployments', new DeploymentsController());
$app->post('/api/v1/admin/deployments', new CreateDeploymentController());
$app->post('/api/v1/admin/deployments/update', new UpdateDeploymentController());
$app->get('/api/v1/admin/system/facilities', new FacilitiesController());
$app->post('/api/v1/admin/system/facilities/create', new CreateFacilityController());
$app->post('/api/v1/admin/system/facilities/update', new UpdateFacilityController());
$app->get('/api/v1/admin/system/lookups', new SystemSettingsLookupsController());
$app->post('/api/v1/admin/system/deployment-phases/create', new CreateDeploymentPhaseController());
$app->post('/api/v1/admin/system/deployment-phases/update', new UpdateDeploymentPhaseController());
$app->post('/api/v1/admin/system/provincial-targets/create', new CreateProvincialTargetController());
$app->get('/api/v1/admin/communications/stakeholder-engagements', new StakeholderEngagementsController());
$app->get('/api/v1/admin/communications/stakeholder-engagements/details', new StakeholderEngagementDetailsController());
$app->get('/api/v1/admin/communications/stakeholder-engagements/attachments/file', new StakeholderEngagementAttachmentDownloadController());
$app->post('/api/v1/admin/communications/stakeholder-engagements', new CreateStakeholderEngagementController());
$app->post('/api/v1/admin/trainers/status', new UpdateSiteTrainerStatusController());
$app->post('/api/v1/admin/trainers/update', new UpdateSiteTrainerController());
$app->get('/api/v1/admin/supervisors', new SupervisorsController());
$app->post('/api/v1/admin/supervisors/create', new CreateSupervisorController());
$app->post('/api/v1/admin/supervisors/update', new UpdateSupervisorController());
$app->post('/api/v1/admin/supervisors/delete', new DeleteSupervisorController());
$app->get('/api/v1/admin/itos', new ItosController());
$app->post('/api/v1/admin/itos/create', new CreateItoController());
$app->post('/api/v1/admin/itos/update', new UpdateItoController());
$app->post('/api/v1/admin/itos/delete', new DeleteItoController());
$app->get('/api/v1/public-training/lookups', new PublicTrainingLookupsController());
$app->post('/api/v1/public-training/register', new PublicTrainingRegisterController());
$app->get('/api/v1/public-training/registration', new PublicTrainingRegistrationController());
$app->get('/api/v1/public-training/assessment', new PublicTrainingAssessmentFormController());
$app->post('/api/v1/public-training/assessment', new PublicTrainingAssessmentSubmitController());
$app->get('/api/v1/public-training/score', new PublicTrainingScoreController());
$app->post('/api/v1/public-training/validation', new PublicTrainingValidationSubmitController());
$app->get('/api/v1/public-training/validation', new PublicTrainingValidationSummaryController());
