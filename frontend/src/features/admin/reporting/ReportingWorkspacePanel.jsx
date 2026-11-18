import { useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { fetchAttendance } from '../attendance/api.js';
import { fetchStakeholderEngagements } from '../communications/api.js';
import { fetchDeployments } from '../deployment/api.js';
import { fetchTrainingCompletion, fetchTrainingResultDetails, fetchTrainingResults } from '../training/api.js';
import { fetchSiteTrainers } from '../trainers/api.js';
import { getRoleWorkspaceAccess } from '../../app/roleAccess.js';

const PAGE_SIZE = 100;

const REPORT_GROUPS = [
  {
    id: 'core',
    items: [
      {
        id: 'participants_registry',
        label: 'Participants Registry',
        title: 'Participants Registry',
        description: 'Registration details, reporting location, organization, and participant progress.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchAttendance({
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.registration_date,
        columns: [
          { key: 'Reference', value: (item) => item.reference },
          { key: 'Registration Date', value: (item) => item.registration_date },
          { key: 'Full Name', value: (item) => item.participant.full_name },
          { key: 'NRC', value: (item) => item.participant.nrc },
          { key: 'Email', value: (item) => item.participant.email || '' },
          { key: 'Phone Number', value: (item) => item.participant.phone || '' },
          { key: 'Staff Type', value: (item) => item.participant.staff_type || '' },
          { key: 'Role', value: (item) => item.participant.role_name || '' },
          { key: 'Organization', value: (item) => item.organization_name || '' },
          { key: 'Training Type', value: (item) => item.training.label || '' },
          { key: 'Province', value: (item) => item.location.province_name || '' },
          { key: 'District', value: (item) => item.location.district_name || '' },
          { key: 'Facility', value: (item) => item.location.facility_name || item.location.specific_facility_name || '' },
          { key: 'Special Place', value: (item) => item.location.special_place || '' },
          { key: 'Evaluation Submitted', value: (item) => (item.progress.evaluation.completed ? 'Yes' : 'No') },
        ],
      },
      {
        id: 'site_trainers',
        label: 'Site Trainers',
        title: 'Site Trainers',
        description: 'Trainer directory with facility assignment, trainer type, and authorization status.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchSiteTrainers({
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.created_at,
        columns: [
          { key: 'Created At', value: (item) => formatDateTime(item.created_at) },
          { key: 'Full Name', value: (item) => item.full_name },
          { key: 'Username', value: (item) => item.username },
          { key: 'Email', value: (item) => item.email || '' },
          { key: 'Phone', value: (item) => item.phone || '' },
          { key: 'Organization', value: (item) => item.organization?.name || '' },
          { key: 'Job Title', value: (item) => item.job_title?.name || '' },
          { key: 'Province', value: (item) => item.province?.name || '' },
          { key: 'District', value: (item) => item.district?.name || '' },
          { key: 'Facility', value: (item) => item.facility?.name || '' },
          { key: 'Supervisor', value: (item) => item.supervisor?.name || '' },
          { key: 'Trainer Type', value: (item) => item.trainer_type || '' },
          { key: 'Account Status', value: (item) => item.account_status || '' },
        ],
      },
    ],
  },
  {
    id: 'training',
    label: 'CarePro Training',
    items: [
      createTrainingResultsReport('pre_test_results', 'Pre Test Results', 'pre_test'),
      createTrainingResultsReport('post_test_results', 'Post Test Results', 'post_test'),
      createTrainingResultsReport('manager_pre_test_results', "Manager's Pre Test", 'manager_pre_test'),
      createTrainingResultsReport('manager_post_test_results', "Manager's Post Test", 'manager_post_test'),
      {
        id: 'training_completion',
        label: 'Training Completion',
        title: 'Training Completion',
        description: 'Facility in-charge validation submissions and reported training coverage.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchTrainingCompletion({
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.visit_date,
        columns: [
          { key: 'Reference', value: (item) => item.reference },
          { key: 'Visit Date', value: (item) => item.visit_date },
          { key: 'Province', value: (item) => item.province_name || '' },
          { key: 'District', value: (item) => item.district_name || '' },
          { key: 'Facility', value: (item) => item.facility_name || '' },
          { key: 'Special Place', value: (item) => item.special_place || '' },
          { key: 'Incharge Name', value: (item) => item.incharge_name || '' },
          { key: 'Incharge Contact', value: (item) => item.incharge_contact || '' },
          { key: 'Incharge Email', value: (item) => item.incharge_email || '' },
          { key: 'Total Staff', value: (item) => item.total_staff },
          { key: 'Trained Staff', value: (item) => item.trained_staff },
          { key: 'Coverage Percentage', value: (item) => `${Number(item.coverage_percentage ?? 0).toFixed(1)}%` },
        ],
      },
    ],
  },
  {
    id: 'results',
    items: [
      {
        id: 'assessment_results',
        label: 'Assessment Results',
        title: 'Assessment Results',
        description: 'Competence assessment outcomes by module, assessor, facility, and score.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchTrainingResults({
              resultType: 'competence_assessment',
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.submitted_at,
        columns: [
          { key: 'Assessment Date', value: (item) => formatDateTime(item.submitted_at) },
          { key: 'Reference', value: (item) => item.reference_code },
          { key: 'Registration Reference', value: (item) => item.registration_reference || '' },
          { key: 'Full Name', value: (item) => item.participant.full_name || '' },
          { key: 'Email', value: (item) => item.participant.email || '' },
          { key: 'Phone', value: (item) => item.participant.phone || '' },
          { key: 'Staff Type', value: (item) => item.participant.staff_type || '' },
          { key: 'Province', value: (item) => item.location.province_name || '' },
          { key: 'District', value: (item) => item.location.district_name || '' },
          { key: 'Facility', value: (item) => item.location.facility_name || '' },
          { key: 'Assessor', value: (item) => item.assessor_name || '' },
          { key: 'Module', value: (item) => item.module_label || '' },
          { key: 'Grade', value: (item) => item.grade_label || '' },
          { key: 'Outcome', value: (item) => item.outcome || '' },
        ],
      },
      {
        id: 'satisfaction_results',
        label: 'Satisfaction Results',
        title: 'Satisfaction Results',
        description: 'End-user satisfaction responses submitted after training and assessment.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchTrainingResults({
              resultType: 'end_user_satisfaction',
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.submitted_at,
        columns: [
          { key: 'Date', value: (item) => formatDateTime(item.submitted_at) },
          { key: 'Reference', value: (item) => item.reference_code },
          { key: 'Full Name', value: (item) => item.participant.full_name || '' },
          { key: 'NRC', value: (item) => item.participant.nrc || '' },
          { key: 'Sex', value: (item) => item.participant.sex || '' },
          { key: 'Staff Type', value: (item) => item.participant.staff_type || '' },
          { key: 'Province', value: (item) => item.location.province_name || '' },
          { key: 'District', value: (item) => item.location.district_name || '' },
          { key: 'Facility', value: (item) => item.location.facility_name || '' },
          { key: 'Facilitator', value: (item) => item.facilitator_name || '' },
          { key: 'Responses Submitted', value: (item) => item.response_count ?? '' },
        ],
      },
      createEvaluationResultsReport(),
      {
        id: 'ojt_results',
        label: 'OJT Checklist Results',
        title: 'OJT Checklist Results',
        description: 'OJT checklist completion records by trainee and facility.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchTrainingResults({
              resultType: 'ojt_checklist',
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.submitted_at || item.ojt_end_date || item.ojt_start_date,
        columns: [
          { key: 'Reference', value: (item) => item.reference_code },
          { key: 'Submitted At', value: (item) => formatDateTime(item.submitted_at) },
          { key: 'NRC', value: (item) => item.participant.nrc || '' },
          { key: 'Trainee Name', value: (item) => item.participant.full_name || '' },
          { key: 'Facility', value: (item) => item.location.facility_name || '' },
          { key: 'OJT Start', value: (item) => item.ojt_start_date || '' },
          { key: 'OJT End', value: (item) => item.ojt_end_date || '' },
          { key: 'Completed Sections', value: (item) => `${item.completed_sections ?? 0}/${item.total_sections ?? 0}` },
          { key: 'Status', value: (item) => item.outcome || '' },
        ],
      },
      {
        id: 'deployment_results',
        label: 'CarePro Deployment',
        title: 'CarePro Deployment',
        description: 'Deployment records with activation status, facility codes, network setup, and submission details.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchDeployments({
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.activated_at || item.created_at,
        columns: [
          { key: 'Activation Date', value: (item) => item.activated_at || '' },
          { key: 'Created At', value: (item) => formatDateTime(item.created_at) },
          { key: 'Updated At', value: (item) => formatDateTime(item.updated_at) },
          { key: 'MFL Code', value: (item) => item.facility?.mfl_code || '' },
          { key: 'Facility', value: (item) => item.facility?.name || '' },
          { key: 'District', value: (item) => item.district?.name || '' },
          { key: 'Province', value: (item) => item.province?.name || '' },
          { key: 'Deployment Phase', value: (item) => item.phase_name || '' },
          { key: 'Latest Tx Cur (Last Month)', value: (item) => item.latest_tx_cur ?? '' },
          { key: 'Tx New (Last Month)', value: (item) => item.latest_tx_new ?? '' },
          { key: 'Network Type', value: (item) => item.network_type || '' },
          { key: 'Antenna Installed', value: (item) => formatBoolean(item.antenna_installed) },
          { key: 'Latency (ms)', value: (item) => item.latency_ms ?? '' },
          { key: 'RSSI Before', value: (item) => item.rssi_before ?? '' },
          { key: 'RSSI After', value: (item) => item.rssi_after ?? '' },
          { key: 'Primary IP Address', value: (item) => item.primary_ip_address || '' },
          { key: 'Secondary IP Address', value: (item) => item.secondary_ip_address || '' },
          { key: 'Primary Network', value: (item) => item.primary_network || '' },
          { key: 'Secondary Network', value: (item) => item.secondary_network || '' },
          { key: 'Primary Phone Number', value: (item) => item.primary_phone_number || '' },
          { key: 'Power Backup Available', value: (item) => formatBoolean(item.has_power_backup) },
          { key: 'CarePro Accessible', value: (item) => formatBoolean(item.carepro_accessible) },
          { key: 'Legacy Data Searchable', value: (item) => formatBoolean(item.legacy_searchable) },
          { key: 'Legacy System Uninstalled', value: (item) => formatBoolean(item.legacy_uninstalled) },
          { key: 'Boosting Required', value: (item) => formatBoolean(item.boosting_required) },
          { key: 'Status', value: (item) => item.status || '' },
          { key: 'Notes', value: (item) => item.notes || '' },
          { key: 'Submitted By', value: (item) => item.submitted_by_name || '' },
        ],
      },
      {
        id: 'stakeholder_engagement_report',
        label: 'Stakeholder Engagement',
        title: 'Stakeholder Engagement',
        description: 'Stakeholder communication records with meeting type, technical lane, invitation mode, and follow-up ownership.',
        fetchAll: async () =>
          collectPaginated((page) =>
            fetchStakeholderEngagements({
              page,
              perPage: PAGE_SIZE,
            })
          ),
        getDate: (item) => item.engagement_date || item.created_at,
        columns: [
          { key: 'Engagement Date', value: (item) => item.engagement_date || '' },
          { key: 'Reference', value: (item) => item.reference_code || '' },
          { key: 'Stakeholder Name', value: (item) => item.stakeholder_name || '' },
          { key: 'Organisation', value: (item) => item.stakeholder_organization || '' },
          { key: 'Meeting Title', value: (item) => item.meeting_title || '' },
          { key: 'Technical Lane', value: (item) => item.technical_lane_label || item.technical_lane || '' },
          {
            key: 'Engagement Frequency',
            value: (item) => (item.engagement_frequencies || []).join(', '),
          },
          { key: 'Meeting Type', value: (item) => item.meeting_type_label || item.meeting_type || '' },
          { key: 'Technical Lead', value: (item) => item.technical_lead_name || '' },
          { key: 'Invitation Direction', value: (item) => item.invitation_direction_label || '' },
          { key: 'Submitted By', value: (item) => item.created_by_name || '' },
          { key: 'Created At', value: (item) => formatDateTime(item.created_at) },
          { key: 'Attachment Count', value: (item) => item.attachment_count ?? 0 },
        ],
      },
    ],
  },
];

function createTrainingResultsReport(id, label, resultType) {
  return {
    id,
    label,
    title: label,
    description: 'Knowledge assessment export with individual raw score, percentage score, and reporting location.',
    fetchAll: async () =>
      collectPaginated((page) =>
        fetchTrainingResults({
          resultType,
          page,
          perPage: PAGE_SIZE,
        })
      ),
    getDate: (item) => item.submitted_at,
    columns: [
      { key: 'Test Date', value: (item) => formatDateTime(item.submitted_at) },
      { key: 'Reference', value: (item) => item.reference_code },
      { key: 'Registration Reference', value: (item) => item.registration_reference || '' },
      { key: 'Full Name', value: (item) => item.participant.full_name || '' },
      { key: 'Email', value: (item) => item.participant.email || '' },
      { key: 'Phone', value: (item) => item.participant.phone || '' },
      { key: 'Staff Type', value: (item) => item.participant.staff_type || '' },
      { key: 'Province', value: (item) => item.location.province_name || '' },
      { key: 'District', value: (item) => item.location.district_name || '' },
      { key: 'Facility', value: (item) => item.location.facility_name || '' },
      { key: 'Raw Score', value: (item) => formatRawScore(item.total_score) },
      { key: 'Percentage Score', value: (item) => formatPercent(item.percentage_score) },
      { key: 'Outcome', value: (item) => item.outcome || '' },
    ],
  };
}

function createEvaluationResultsReport() {
  return {
    id: 'evaluation_results',
    label: 'Evaluation Results',
    title: 'Evaluation Results',
    description: 'Training evaluation submissions with participant profile, reporting location, trainer, and response coverage.',
    fetchAll: async () => enrichEvaluationRows(
      await collectPaginated((page) =>
        fetchTrainingResults({
          resultType: 'training_evaluation',
          page,
          perPage: PAGE_SIZE,
        })
      )
    ),
    getDate: (item) => item.submitted_at,
    columns: [
      { key: 'Date', value: (item) => formatDateTime(item.submitted_at) },
      { key: 'Reference', value: (item) => item.reference_code },
      { key: 'Registration Reference', value: (item) => item.registration_reference || '' },
      { key: 'Full Name', value: (item) => item.participant.full_name || '' },
      { key: 'Email', value: (item) => item.participant.email || '' },
      { key: 'Phone', value: (item) => item.participant.phone || '' },
      { key: 'NRC', value: (item) => item.participant.nrc || '' },
      { key: 'Gender', value: (item) => item.participant.sex || '' },
      { key: 'Role', value: (item) => item.participant.role_name || item.participant.staff_type || '' },
      { key: 'Staff Type', value: (item) => item.participant.staff_type || '' },
      { key: 'Organization', value: (item) => item.organization_name || '' },
      { key: 'Province', value: (item) => item.location.province_name || '' },
      { key: 'District', value: (item) => item.location.district_name || '' },
      { key: 'Facility', value: (item) => item.location.facility_name || '' },
      { key: 'Special Place', value: (item) => item.location.special_place || '' },
      { key: 'Trainer', value: (item) => item.facilitator_name || '' },
      { key: 'Responses Submitted', value: (item) => item.response_count ?? '' },
      { key: 'Evaluation Responses', value: (item) => item.evaluation_responses || '' },
    ],
  };
}

async function enrichEvaluationRows(items) {
  const enriched = [];

  for (const item of items) {
    try {
      const details = await fetchTrainingResultDetails(item.attempt_id);
      const questions = details.data?.questions ?? [];
      enriched.push({
        ...item,
        evaluation_responses: questions
          .map((question) => {
            const answer = question.submitted_answer ?? '';
            return `${question.sequence_no}. ${question.question_text}: ${answer}`;
          })
          .join(' | '),
      });
    } catch {
      enriched.push({
        ...item,
        evaluation_responses: '',
      });
    }
  }

  return enriched;
}

async function collectPaginated(fetchPage) {
  let page = 1;
  let totalPages = 1;
  const items = [];

  while (page <= totalPages) {
    const response = await fetchPage(page);
    const payload = response.data ?? {};
    const pageItems = payload.items ?? [];
    const pagination = payload.pagination ?? {};

    items.push(...pageItems);
    totalPages = Number(pagination.total_pages ?? 1);
    page += 1;
  }

  return items;
}

function formatRawScore(value) {
  if (value === null || value === undefined || value === '') {
    return '';
  }

  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return '';
  }

  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(1);
}

function formatPercent(value) {
  if (value === null || value === undefined || value === '') {
    return '';
  }

  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return '';
  }

  return `${numeric.toFixed(0)}%`;
}

function formatBoolean(value) {
  if (value === null || value === undefined || value === '') {
    return '';
  }

  return value ? 'Yes' : 'No';
}

function formatDateTime(value) {
  if (!value) {
    return '';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value));
}

function toDateValue(value) {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function isWithinRange(value, startDate, endDate) {
  const date = toDateValue(value);

  if (!date) {
    return false;
  }

  if (startDate) {
    const start = new Date(`${startDate}T00:00:00`);
    if (date < start) {
      return false;
    }
  }

  if (endDate) {
    const end = new Date(`${endDate}T23:59:59`);
    if (date > end) {
      return false;
    }
  }

  return true;
}

function escapeCsvCell(value) {
  const normalized = String(value ?? '');

  if (normalized.includes('"') || normalized.includes(',') || normalized.includes('\n')) {
    return `"${normalized.replaceAll('"', '""')}"`;
  }

  return normalized;
}

function downloadCsv(filename, columns, rows) {
  const headerRow = columns.map((column) => escapeCsvCell(column.key)).join(',');
  const bodyRows = rows.map((row) =>
    columns.map((column) => escapeCsvCell(column.value(row))).join(',')
  );
  const csv = ['\uFEFF' + headerRow, ...bodyRows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function printAsPdf(title, columns, rows, startDate, endDate) {
  const popup = window.open('', '_blank', 'width=1200,height=900');

  if (!popup) {
    throw new Error('The browser blocked the print window. Allow popups and try again.');
  }

  const periodLabel = [startDate || 'Any start date', endDate || 'Any end date'].join(' - ');
  const tableHead = columns.map((column) => `<th>${column.key}</th>`).join('');
  const tableRows = rows
    .map(
      (row) => `<tr>${columns.map((column) => `<td>${String(column.value(row) ?? '')}</td>`).join('')}</tr>`
    )
    .join('');

  popup.document.write(`
    <html>
      <head>
        <title>${title}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #111827; }
          h1 { margin: 0 0 8px; font-size: 24px; }
          p { margin: 0 0 18px; color: #475467; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #d0d7e2; padding: 8px; text-align: left; vertical-align: top; }
          th { background: #f3f6fb; }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        <p>Date Range: ${periodLabel}</p>
        <p>Rows Exported: ${rows.length}</p>
        <table>
          <thead><tr>${tableHead}</tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </body>
    </html>
  `);
  popup.document.close();
  popup.focus();
  popup.print();
}

function ReportingNavIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 4h8l4 4v12H7zM15 4v5h5M10 12h6M10 16h6" />
    </svg>
  );
}

function ChevronIcon({ open = false }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={open ? 'is-open' : ''}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function resolveReport(reportId) {
  for (const group of REPORT_GROUPS) {
    const matched = group.items.find((item) => item.id === reportId);
    if (matched) {
      return matched;
    }
  }

  return REPORT_GROUPS[0].items[0];
}

function resolveAvailableReportGroups(reportIds) {
  return REPORT_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => reportIds.includes(item.id)),
    }))
    .filter((group) => group.items.length > 0);
}

function buildFilename(report, extension, startDate, endDate) {
  const dateSuffix = `${startDate || 'all'}_${endDate || 'all'}`.replaceAll('/', '-');
  return `${report.id}_${dateSuffix}.${extension}`;
}

export function ReportingWorkspacePanel({ currentUser = null, onBack = null }) {
  const access = useMemo(
    () => getRoleWorkspaceAccess(currentUser?.role?.code ?? ''),
    [currentUser?.role?.code]
  );
  const availableGroups = useMemo(
    () => resolveAvailableReportGroups(access.reportingReportIds),
    [access.reportingReportIds]
  );
  const defaultReportId = availableGroups[0]?.items[0]?.id ?? 'participants_registry';
  const [activeReportId, setActiveReportId] = useState(defaultReportId);
  const [trainingOpen, setTrainingOpen] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [downloading, setDownloading] = useState('');
  const [feedback, setFeedback] = useState(null);

  const activeReport = useMemo(() => {
    const allowedMatch = availableGroups
      .flatMap((group) => group.items)
      .find((item) => item.id === activeReportId);

    return allowedMatch ?? resolveReport(defaultReportId);
  }, [activeReportId, availableGroups, defaultReportId]);

  const coreReports = availableGroups.find((group) => group.id === 'core')?.items ?? [];
  const trainingReports = availableGroups.find((group) => group.id === 'training')?.items ?? [];
  const resultReports = availableGroups.find((group) => group.id === 'results')?.items ?? [];

  if (!availableGroups.length) {
    return (
      <section className="reporting-workspace reporting-workspace-launcher">
        <Notice tone="error" title="Reporting workspace is not available for this account." />
      </section>
    );
  }

  async function runDownload(mode) {
    if (startDate && endDate && startDate > endDate) {
      setFeedback({
        tone: 'error',
        title: 'The end date must be the same as or later than the start date.',
      });
      return;
    }

    setDownloading(mode);
    setFeedback(null);

    try {
      const allItems = await activeReport.fetchAll();
      const filtered = allItems.filter((item) => {
        const dateValue = activeReport.getDate(item);

        if (!startDate && !endDate) {
          return true;
        }

        return isWithinRange(dateValue, startDate, endDate);
      });

      if (filtered.length === 0) {
        setFeedback({
          tone: 'error',
          title: 'No records matched the selected report and date range.',
        });
        return;
      }

      if (mode === 'excel') {
        downloadCsv(
          buildFilename(activeReport, 'csv', startDate, endDate),
          activeReport.columns,
          filtered
        );
        setFeedback({
          tone: 'success',
          title: `${filtered.length} rows exported for ${activeReport.title}.`,
        });
        return;
      }

      printAsPdf(activeReport.title, activeReport.columns, filtered, startDate, endDate);
      setFeedback({
        tone: 'success',
        title: `Print-ready PDF opened for ${activeReport.title}.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        title: error.message || 'Unable to prepare the selected report.',
      });
    } finally {
      setDownloading('');
    }
  }

  return (
    <section className="reporting-workspace reporting-workspace-launcher">
      <div className="reporting-workspace-launcher-shell">
        <aside className="reporting-workspace-launcher-sidebar">
          <nav className="reporting-workspace-launcher-nav">
            {coreReports.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`reporting-workspace-launcher-nav-item${activeReportId === item.id ? ' is-active' : ''}`}
                onClick={() => setActiveReportId(item.id)}
              >
                <ReportingNavIcon />
                <span>{item.label}</span>
              </button>
            ))}

            {trainingReports.length ? (
              <div className="reporting-workspace-launcher-group">
                <button
                  type="button"
                  className={`reporting-workspace-launcher-nav-item${trainingReports.some((item) => item.id === activeReportId) ? ' is-active' : ''}`}
                  onClick={() => setTrainingOpen((current) => !current)}
                >
                  <ReportingNavIcon />
                  <span>CarePro Training</span>
                  <span className="reporting-workspace-launcher-chevron">
                    <ChevronIcon open={trainingOpen} />
                  </span>
                </button>

                {trainingOpen ? (
                  <div className="reporting-workspace-launcher-subnav">
                    {trainingReports.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`reporting-workspace-launcher-subnav-item${activeReportId === item.id ? ' is-active' : ''}`}
                        onClick={() => setActiveReportId(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {resultReports.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`reporting-workspace-launcher-nav-item${activeReportId === item.id ? ' is-active' : ''}`}
                onClick={() => setActiveReportId(item.id)}
              >
                <ReportingNavIcon />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        <div className="reporting-workspace-launcher-stage">
          <div className="reporting-workspace-launcher-stage-head">
            <div className="reporting-workspace-launcher-stage-meta">
              {currentUser?.facility?.name || currentUser?.organization?.name ? (
                <span className="reporting-workspace-chip">
                  {currentUser?.facility?.name || currentUser?.organization?.name}
                </span>
              ) : null}
              {onBack ? (
                <button type="button" className="admin-ghost-button" onClick={onBack}>
                  Back
                </button>
              ) : null}
            </div>
          </div>

          {feedback ? <Notice tone={feedback.tone} title={feedback.title} /> : null}

          <section className="reporting-workspace-launcher-card">
            <h3>{activeReport.title}</h3>
            <p>{activeReport.description}</p>

            <div className="reporting-workspace-launcher-form">
              <label className="reporting-workspace-launcher-field">
                <span>Start Date:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </label>

              <label className="reporting-workspace-launcher-field">
                <span>End Date:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </label>
            </div>

            <div className="reporting-workspace-launcher-actions">
              <button
                type="button"
                className="reporting-workspace-launcher-button"
                disabled={downloading !== ''}
                onClick={() => runDownload('excel')}
              >
                {downloading === 'excel' ? 'Preparing Excel...' : 'Download Excel'}
              </button>

              <button
                type="button"
                className="reporting-workspace-launcher-button"
                disabled={downloading !== ''}
                onClick={() => runDownload('pdf')}
              >
                {downloading === 'pdf' ? 'Preparing PDF...' : 'Download PDF'}
              </button>
            </div>

            <small>
              Powered by the Institute for Health Measurement (IHM) Southern Africa
            </small>
          </section>
        </div>
      </div>
    </section>
  );
}
