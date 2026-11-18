const DASHBOARD_TABS = [
  'master_dashboard',
  'numbers_by_province',
  'hcw_profile',
  'assessment',
  'deployment',
  'stakeholder_engagement',
];

const TRAINING_SECTIONS = [
  'pre_test_results',
  'post_test_results',
  'manager_pre_test_results',
  'manager_post_test_results',
  'training_completion',
];

const REPORTING_SECTIONS = [
  'reporting_workspace',
  'search',
  'search_facility',
  'assessment_results',
  'satisfaction_results',
  'ojt_results',
  'evaluation_results',
];

const PRIMARY_SECTIONS = [
  'dashboard',
  'attendance',
  'itos',
  'trainers',
  'supervisors',
];

const DEPLOYMENT_SECTIONS = [
  'deployment_overview',
  'deployment_results',
];

const COMMUNICATIONS_SECTIONS = [
  'stakeholder_engagement',
];

const SYSTEM_SECTIONS = [
  'system_information',
];

const GLOBAL_SECTIONS = [
  'profile',
];

const REPORT_IDS = [
  'participants_registry',
  'site_trainers',
  'pre_test_results',
  'post_test_results',
  'manager_pre_test_results',
  'manager_post_test_results',
  'training_completion',
  'assessment_results',
  'satisfaction_results',
  'evaluation_results',
  'ojt_results',
  'deployment_results',
  'stakeholder_engagement_report',
];

function buildAccess(config) {
  const allowedSections = new Set([
    ...GLOBAL_SECTIONS,
    ...config.primarySections,
    ...config.trainingSections,
    ...config.reportingSections,
    ...config.deploymentSections,
    ...config.communicationSections,
    ...(config.systemInformation ? SYSTEM_SECTIONS : []),
  ]);

  return {
    ...config,
    allowedSections,
    canAccessDashboard: config.dashboardTabs.length > 0,
    canAccessReportingWorkspace: config.reportingSections.includes('reporting_workspace'),
    canAccessDeployment: config.dashboardTabs.includes('deployment') || config.deploymentSections.length > 0,
  };
}

export function getRoleWorkspaceAccess(roleCode) {
  switch (roleCode) {
    case 'admin':
    case 'supervisor':
      return buildAccess({
        dashboardTabs: DASHBOARD_TABS,
        primarySections: PRIMARY_SECTIONS,
        trainingSections: TRAINING_SECTIONS,
        reportingSections: REPORTING_SECTIONS,
        deploymentSections: DEPLOYMENT_SECTIONS,
        communicationSections: COMMUNICATIONS_SECTIONS,
        systemInformation: true,
        reportingReportIds: REPORT_IDS,
        defaultSection: 'dashboard',
        defaultDashboardTab: 'master_dashboard',
      });

    case 'trainer':
      return buildAccess({
        dashboardTabs: DASHBOARD_TABS.slice(0, 4),
        primarySections: ['dashboard', 'attendance'],
        trainingSections: TRAINING_SECTIONS,
        reportingSections: REPORTING_SECTIONS,
        deploymentSections: [],
        communicationSections: [],
        systemInformation: false,
        reportingReportIds: [
          'participants_registry',
          'pre_test_results',
          'post_test_results',
          'manager_pre_test_results',
          'manager_post_test_results',
          'training_completion',
          'assessment_results',
          'satisfaction_results',
          'evaluation_results',
          'ojt_results',
        ],
        defaultSection: 'dashboard',
        defaultDashboardTab: 'master_dashboard',
      });

    case 'itsm':
      return buildAccess({
        dashboardTabs: ['deployment'],
        primarySections: ['dashboard'],
        trainingSections: [],
        reportingSections: ['reporting_workspace'],
        deploymentSections: DEPLOYMENT_SECTIONS,
        communicationSections: [],
        systemInformation: false,
        reportingReportIds: ['deployment_results'],
        defaultSection: 'dashboard',
        defaultDashboardTab: 'deployment',
      });

    default:
      return buildAccess({
        dashboardTabs: [],
        primarySections: [],
        trainingSections: [],
        reportingSections: [],
        deploymentSections: [],
        communicationSections: [],
        systemInformation: false,
        reportingReportIds: [],
        defaultSection: 'dashboard',
        defaultDashboardTab: 'master_dashboard',
      });
  }
}

export function canAccessSection(access, sectionId) {
  return access.allowedSections.has(sectionId);
}
