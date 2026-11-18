import { Suspense, lazy } from 'react';
import { Link, Navigate, createBrowserRouter } from 'react-router-dom';
import { App } from './App.jsx';
import { EmptyState, Loading } from '../shared/ui/index.jsx';

/*
 * Healthy Learners TTS routes.
 *   /login            staff sign-in             /app/*           staff workspace (RBAC)
 *   /learn            learner sign-in           /learn/*         learner self-service portal
 *   /verify/:serial   public certificate verification
 *
 * Route-level code splitting keeps the first load small for low-bandwidth sites (SRS NFR-1).
 * The legacy SCHISS health pages under features/publicTraining and features/admin are hidden
 * for the MVP (not routed) but kept in the codebase.
 */
const named = (loader, name) => lazy(() => loader().then((module) => ({ default: module[name] })));

const LoginPage = named(() => import('../features/auth/LoginPage.jsx'), 'LoginPage');
const WorkspaceLayout = named(() => import('../features/workspace/WorkspaceLayout.jsx'), 'WorkspaceLayout');
const DashboardPage = named(() => import('../features/dashboard/DashboardPage.jsx'), 'DashboardPage');
const CohortListPage = named(() => import('../features/cohorts/CohortListPage.jsx'), 'CohortListPage');
const CohortFormPage = named(() => import('../features/cohorts/CohortFormPage.jsx'), 'CohortFormPage');
const CohortDetailPage = named(() => import('../features/cohorts/CohortDetailPage.jsx'), 'CohortDetailPage');
const LearnersPage = named(() => import('../features/learners/LearnersPage.jsx'), 'LearnersPage');
const LearnerProfilePage = named(() => import('../features/learners/LearnersPage.jsx'), 'LearnerProfilePage');
const AssessmentLibraryPage = named(() => import('../features/assessments/AssessmentLibraryPage.jsx'), 'AssessmentLibraryPage');
const AssessmentEditorPage = named(() => import('../features/assessments/AssessmentEditorPage.jsx'), 'AssessmentEditorPage');
const SchoolsPage = named(() => import('../features/admin/AdminPages.jsx'), 'SchoolsPage');
const UsersPage = named(() => import('../features/admin/AdminPages.jsx'), 'UsersPage');
const AuditLogPage = named(() => import('../features/admin/AdminPages.jsx'), 'AuditLogPage');
const ReportsPage = named(() => import('../features/admin/AdminPages.jsx'), 'ReportsPage');
const ProfilePage = named(() => import('../features/admin/AdminPages.jsx'), 'ProfilePage');
const PortalLoginPage = named(() => import('../features/portal/PortalLoginPage.jsx'), 'PortalLoginPage');
const PortalLayout = named(() => import('../features/portal/PortalLayout.jsx'), 'PortalLayout');
const PortalHomePage = named(() => import('../features/portal/PortalHomePage.jsx'), 'PortalHomePage');
const PortalEnrolmentPage = named(() => import('../features/portal/PortalEnrolmentPage.jsx'), 'PortalEnrolmentPage');
const PortalTestPage = named(() => import('../features/portal/PortalTestPage.jsx'), 'PortalTestPage');
const PortalEvaluationPage = named(() => import('../features/portal/PortalEvaluationPage.jsx'), 'PortalEvaluationPage');
const PortalCertificatePage = named(() => import('../features/portal/PortalMiscPages.jsx'), 'PortalCertificatePage');
const PortalCheckInPage = named(() => import('../features/portal/PortalMiscPages.jsx'), 'PortalCheckInPage');
const VerifyPage = named(() => import('../features/portal/PortalMiscPages.jsx'), 'VerifyPage');

const page = (element) => <Suspense fallback={<Loading />}>{element}</Suspense>;

function NotFound() {
  return (
    <div className="auth-panel" style={{ minHeight: '100vh' }}>
      <div className="card card-pad" style={{ maxWidth: 460 }}>
        <EmptyState
          icon="alert"
          title="Page not found"
          action={
            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              <Link className="btn btn-primary" to="/app">
                Staff workspace
              </Link>
              <Link className="btn" to="/learn">
                Learner portal
              </Link>
            </div>
          }
        >
          The link may be out of date.
        </EmptyState>
      </div>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    element: <App />,
    children: [
      { path: '/', element: <Navigate to="/login" replace /> },
      { path: '/login', element: page(<LoginPage />) },
      {
        path: '/app',
        element: page(<WorkspaceLayout />),
        children: [
          { index: true, element: page(<DashboardPage />) },
          { path: 'cohorts', element: page(<CohortListPage />) },
          { path: 'cohorts/new', element: page(<CohortFormPage />) },
          { path: 'cohorts/:id', element: page(<CohortDetailPage />) },
          { path: 'cohorts/:id/edit', element: page(<CohortFormPage />) },
          { path: 'learners', element: page(<LearnersPage />) },
          { path: 'learners/:id', element: page(<LearnerProfilePage />) },
          { path: 'assessments', element: page(<AssessmentLibraryPage />) },
          { path: 'assessments/:id', element: page(<AssessmentEditorPage />) },
          { path: 'reports', element: page(<ReportsPage />) },
          { path: 'schools', element: page(<SchoolsPage />) },
          { path: 'users', element: page(<UsersPage />) },
          { path: 'audit', element: page(<AuditLogPage />) },
          { path: 'profile', element: page(<ProfilePage />) },
        ],
      },
      { path: '/learn', element: page(<PortalLoginPage />) },
      {
        path: '/learn',
        element: page(<PortalLayout />),
        children: [
          { path: 'home', element: page(<PortalHomePage />) },
          { path: 'check-in', element: page(<PortalCheckInPage />) },
          { path: 'training/:id', element: page(<PortalEnrolmentPage />) },
          { path: 'training/:id/test/:stage', element: page(<PortalTestPage />) },
          { path: 'training/:id/evaluate/:type', element: page(<PortalEvaluationPage />) },
          { path: 'training/:id/evaluate/:type/:trainerId', element: page(<PortalEvaluationPage />) },
          { path: 'training/:id/certificate', element: page(<PortalCertificatePage />) },
        ],
      },
      { path: '/verify', element: page(<VerifyPage />) },
      { path: '/verify/:serial', element: page(<VerifyPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
