import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SiteTrainersPanel } from '../admin/trainers/SiteTrainersPanel.jsx';
import { AttendancePanel } from '../admin/attendance/AttendancePanel.jsx';
import { SearchPanel } from '../admin/search/SearchPanel.jsx';
import { FacilitySearchPanel } from '../admin/search/FacilitySearchPanel.jsx';
import { ManagedUsersPanel } from '../admin/users/ManagedUsersPanel.jsx';
import { TrainingCompletionPanel } from '../admin/training/TrainingCompletionPanel.jsx';
import { TrainingResultsPanel } from '../admin/training/TrainingResultsPanel.jsx';
import { OjtResultsPanel } from '../admin/training/OjtResultsPanel.jsx';
import { DeploymentOverviewPanel } from '../admin/deployment/DeploymentOverviewPanel.jsx';
import { DeploymentResultsPanel } from '../admin/deployment/DeploymentResultsPanel.jsx';
import { fetchDeploymentLookups } from '../admin/deployment/api.js';
import { ReportingWorkspacePanel } from '../admin/reporting/ReportingWorkspacePanel.jsx';
import { SystemInformationPanel } from '../admin/system/SystemInformationPanel.jsx';
import { StakeholderEngagementPanel } from '../admin/communications/StakeholderEngagementPanel.jsx';
import { ProfilePanel } from '../profile/ProfilePanel.jsx';
import { fetchDashboardStats } from '../admin/dashboard/api.js';
import {
  createIto,
  createSupervisor,
  deleteIto,
  deleteSupervisor,
  fetchItos,
  fetchSupervisors,
  updateIto,
  updateSupervisor,
} from '../admin/users/api.js';
import { districtLookups, facilityLookups, registrationLookups } from '../auth/api.js';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { Notice } from '../../shared/components/Notice.jsx';
import { apiRequest } from '../../shared/lib/api.js';
import { canAccessSection, getRoleWorkspaceAccess } from './roleAccess.js';
import { useTheme } from '../../app/theme.jsx';

const ADMIN_TABS = [
  { id: 'master_dashboard', label: 'Master Dashboard' },
  { id: 'numbers_by_province', label: 'Numbers by Province' },
  { id: 'hcw_profile', label: "Profile of HCW's Trained" },
  { id: 'assessment', label: 'Assessment and Satisfaction' },
  { id: 'deployment', label: 'CarePro Deployment' },
  { id: 'stakeholder_engagement', label: 'Stakeholder Engagement' },
];

const ADMIN_STAT_CONFIG = {
  master_dashboard: [
    { id: 'registered', label: 'HCWs Registered', tone: 'mint', icon: 'users', format: 'number' },
    { id: 'pretest', label: 'HCWs took Pretest', tone: 'sky', icon: 'clipboard', format: 'number' },
    { id: 'posttest', label: 'HCWs took post test', tone: 'green', icon: 'edit', format: 'number' },
    { id: 'knowledge', label: 'Knowledge Rate', tone: 'blue', icon: 'chart', format: 'percent' },
    { id: 'facilities', label: 'Facilities trained/achieved', tone: 'blue', icon: 'check', format: 'number' },
    { id: 'percentage', label: 'Facilities trained by Percentage', tone: 'blue', icon: 'building', format: 'percent' },
    { id: 'managers', label: 'Program Managers', tone: 'blue', icon: 'team', format: 'number' },
  ],
  numbers_by_province: [
    { id: 'province_registered', label: 'Records in Selected Province', tone: 'mint', icon: 'users', format: 'number' },
    { id: 'province_pretest', label: 'Province Pretests Completed', tone: 'sky', icon: 'clipboard', format: 'number' },
    { id: 'province_posttest', label: 'Province Post Tests', tone: 'green', icon: 'edit', format: 'number' },
    { id: 'province_facilities', label: 'Facilities Covered', tone: 'blue', icon: 'building', format: 'number' },
  ],
  hcw_profile: [
    { id: 'nurses', label: 'Nurses Trained', tone: 'mint', icon: 'users', format: 'number' },
    { id: 'clinicians', label: 'Clinicians Trained', tone: 'sky', icon: 'team', format: 'number' },
    { id: 'data_staff', label: 'Data Staff Trained', tone: 'green', icon: 'clipboard', format: 'number' },
    { id: 'managers_hcw', label: 'Managers Trained', tone: 'blue', icon: 'chart', format: 'number' },
  ],
  assessment: [
    { id: 'assessments', label: 'Competence Assessments', tone: 'mint', icon: 'edit', format: 'number' },
    { id: 'evaluations', label: 'Training Evaluations', tone: 'sky', icon: 'clipboard', format: 'number' },
    { id: 'satisfaction', label: 'Satisfaction Surveys', tone: 'green', icon: 'check', format: 'number' },
    { id: 'ojt', label: 'OJT Checklists Submitted', tone: 'blue', icon: 'building', format: 'number' },
  ],
  deployment: [
    { id: 'deployment_target', label: 'Total No. of Target Facilities (SZI)', tone: 'mint', icon: 'building', format: 'number' },
    { id: 'deployment_activated', label: 'Total Number of Facilities Activated', tone: 'sky', icon: 'check', format: 'number' },
    { id: 'deployment_proportion', label: 'Site Deployment Cumulative Proportion', tone: 'blue', icon: 'chart', format: 'percent' },
  ],
  stakeholder_engagement: [],
};

const PRIMARY_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'chart' },
  { id: 'attendance', label: 'Attendance', icon: 'clipboard' },
  { id: 'itos', label: 'List of ITOs', icon: 'team' },
  { id: 'trainers', label: 'Site Trainers', icon: 'users' },
  { id: 'supervisors', label: 'Supervisors', icon: 'userCheck' },
];

const TRAINING_SUBMENU = [
  { id: 'pre_test_results', label: 'Pre Test Results' },
  { id: 'post_test_results', label: 'Post Test Results' },
  { id: 'manager_pre_test_results', label: "Manager's Pre Test" },
  { id: 'manager_post_test_results', label: "Manager's Post Test" },
  { id: 'training_completion', label: 'Training Completion' },
];

const TRAINING_SECTION_CONFIG = {
  assessment_results: {
    resultType: 'competence_assessment',
    title: 'Assessment Results',
    audienceLabel: 'Facility staff',
  },
  satisfaction_results: {
    resultType: 'end_user_satisfaction',
    title: 'Satisfaction Results',
    audienceLabel: 'Facility staff',
  },
  pre_test_results: {
    resultType: 'pre_test',
    title: 'Pre Test Results',
    audienceLabel: 'Facility staff',
  },
  post_test_results: {
    resultType: 'post_test',
    title: 'Post Test Results',
    audienceLabel: 'Facility staff',
  },
  manager_pre_test_results: {
    resultType: 'manager_pre_test',
    title: "Manager's Pre Test",
    audienceLabel: 'Program managers',
  },
  manager_post_test_results: {
    resultType: 'manager_post_test',
    title: "Manager's Post Test",
    audienceLabel: 'Program managers',
  },
  evaluation_results: {
    resultType: 'training_evaluation',
    title: 'Evaluation Results',
    audienceLabel: 'Facility staff',
  },
};

const SECONDARY_NAV_ITEMS = [
  { id: 'reporting_workspace', label: 'Reporting Workspace', icon: 'building' },
  { id: 'search', label: 'Search', icon: 'search' },
  { id: 'assessment_results', label: 'Assessment Results', icon: 'edit' },
  { id: 'satisfaction_results', label: 'Satisfaction Results', icon: 'check' },
  { id: 'ojt_results', label: 'OJT Checklist Results', icon: 'clipboard' },
  { id: 'evaluation_results', label: 'Evaluation Results', icon: 'chart' },
];

const DEPLOYMENT_SUBMENU = [
  { id: 'deployment_overview', label: 'Deployment Overview' },
  { id: 'deployment_results', label: 'Deployment Results' },
];

const COMMUNICATIONS_NAV_ITEMS = [
  { id: 'stakeholder_engagement', label: 'Stakeholder Engagement', icon: 'edit' },
];

function DashboardIcon({ name }) {
  const paths = {
    menu: 'M4 7h16M4 12h16M4 17h16',
    chevronDown: 'M6 9l6 6 6-6',
    users: 'M6 18v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1M9 9a3 3 0 1 1 0 .01M17 10a2.5 2.5 0 1 0 0 .01M3 17.5A3.5 3.5 0 0 1 6.5 14M17.5 14A3.5 3.5 0 0 1 21 17.5',
    clipboard: 'M9 4h6l1 2h2a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a1 1 0 0 1 1-1h2l1-2zm0 8h6m-6 4h4',
    edit: 'M4 20h4l10-10-4-4L4 16v4zm9-13 4 4',
    chart: 'M6 17V9m6 8V5m6 12v-6M4 20h16',
    check: 'M6 12.5 10 16l8-9',
    building: 'M5 20V7l7-3 7 3v13M9 20v-4h6v4M9 9h.01M15 9h.01M9 13h.01M15 13h.01',
    team: 'M8 11a3 3 0 1 0 0 .01M16 10a2.5 2.5 0 1 0 0 .01M3 18a5 5 0 0 1 10 0M14 18a4 4 0 0 1 7 0',
    userCheck: 'M12 11a4 4 0 1 0 0 .01M4 20a8 8 0 0 1 16 0M17 8l2 2 4-4',
    search: 'm19 19-4-4M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z',
    logout: 'M10 17l5-5-5-5M15 12H5M19 5v14',
  };

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function getDisplayRole(user) {
  if (!user?.role?.name) {
    return 'User';
  }

  return user.role.name === 'Administrator' ? 'Admin' : user.role.name;
}

function getTodayLabel() {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());
}

function getTodayInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function formatStatValue(value, format = 'number') {
  if (value === null || value === undefined) {
    return '0';
  }

  if (format === 'percent') {
    return `${Number(value).toFixed(2)}%`;
  }

  return new Intl.NumberFormat('en-US').format(Number(value));
}

function formatChartValue(value, suffix = '') {
  const numeric = Number(value ?? 0);
  const formatted = Number.isInteger(numeric)
    ? numeric.toLocaleString('en-US')
    : numeric.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });

  return `${formatted}${suffix}`;
}

function getChartMax(value) {
  if (value <= 10) {
    return 10;
  }

  if (value <= 50) {
    return Math.ceil(value / 5) * 5;
  }

  if (value <= 100) {
    return Math.ceil(value / 10) * 10;
  }

  if (value <= 500) {
    return Math.ceil(value / 50) * 50;
  }

  if (value <= 1000) {
    return Math.ceil(value / 100) * 100;
  }

  return Math.ceil(value / 1000) * 1000;
}

function GroupedProvinceChart({
  items,
  title,
  kicker,
  ariaLabel,
  series,
  compact = false,
  labelKey = 'province_name',
  itemKey = 'province_id',
  labelRotation = -16,
  valueSuffix = '',
  emptyMessage = 'No chart data is available for the selected filters.',
  maxValueOverride = null,
}) {
  const [tooltip, setTooltip] = useState(null);

  if (!items?.length) {
    return (
      <div className="admin-chart-empty">
        {emptyMessage}
      </div>
    );
  }

  const chartHeight = compact ? 320 : 360;
  const chartWidth = Math.max(compact ? 520 : 880, items.length * (compact ? 68 : 92));
  const leftPadding = 68;
  const rightPadding = 26;
  const topPadding = 28;
  const bottomPadding = compact ? 88 : 92;
  const plotHeight = chartHeight - topPadding - bottomPadding;
  const plotWidth = chartWidth - leftPadding - rightPadding;
  const groupWidth = plotWidth / items.length;
  const barWidth = Math.min(compact ? 18 : 22, groupWidth / (series.length + 1));
  const maxValue = Math.max(
    1,
    ...items.flatMap((item) => series.map((entry) => item[entry.key] ?? 0))
  );
  const roundedMax = maxValueOverride ?? getChartMax(maxValue);
  const tickCount = 5;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => {
    const value = (roundedMax / tickCount) * (tickCount - index);
    const y = topPadding + (plotHeight / tickCount) * index;

    return { value, y };
  });

  function barHeight(value) {
    return roundedMax > 0 ? (value / roundedMax) * plotHeight : 0;
  }

  function showTooltip(event, item, bar) {
    const container = event.currentTarget.closest('.admin-chart-scroll');

    if (!container) {
      return;
    }

    const rect = container.getBoundingClientRect();

    setTooltip({
      x: event.clientX - rect.left + 14,
      y: event.clientY - rect.top - 18,
      province: item[labelKey],
      label: bar.label,
      value: bar.value,
      color: bar.color,
    });
  }

  return (
    <section className={`admin-chart-panel${compact ? ' is-compact' : ''}`}>
      <div className="admin-chart-head">
        <div>
          <span className="admin-surface-kicker">{kicker}</span>
          <h3>{title}</h3>
        </div>
      </div>

      <div className="admin-chart-legend">
        {series.map((entry) => (
          <span key={entry.key}><i style={{ background: entry.color }} />{entry.label}</span>
        ))}
      </div>

      <div className="admin-chart-scroll">
        <svg
          className="admin-province-chart"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-label={ariaLabel}
          onMouseLeave={() => setTooltip(null)}
        >
          {ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={leftPadding}
                x2={chartWidth - rightPadding}
                y1={tick.y}
                y2={tick.y}
                className="admin-chart-grid-line"
              />
              <text x={leftPadding - 14} y={tick.y + 4} className="admin-chart-tick">
                {formatChartValue(tick.value)}
              </text>
            </g>
          ))}

          <line
            x1={leftPadding}
            x2={leftPadding}
            y1={topPadding}
            y2={chartHeight - bottomPadding}
            className="admin-chart-axis"
          />
          <line
            x1={leftPadding}
            x2={chartWidth - rightPadding}
            y1={chartHeight - bottomPadding}
            y2={chartHeight - bottomPadding}
            className="admin-chart-axis"
          />

          {items.map((item, index) => {
            const groupX = leftPadding + groupWidth * index;
            const baseY = chartHeight - bottomPadding;
            const bars = series.map((entry, entryIndex) => ({
              ...entry,
              value: item[entry.key] ?? 0,
              offset: entryIndex,
            }));

            return (
              <g key={item[itemKey] ?? item[labelKey]}>
                {bars.map((bar) => {
                  const height = barHeight(bar.value);
                  const totalBarsWidth = bars.length * barWidth + (bars.length - 1) * 4;
                  const x = groupX + (groupWidth - totalBarsWidth) / 2 + bar.offset * (barWidth + 4);
                  const y = baseY - height;

                  return (
                    <g key={bar.key}>
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={height}
                        rx="4"
                        fill={bar.color}
                        className="admin-chart-bar"
                        onMouseEnter={(event) => showTooltip(event, item, bar)}
                        onMouseMove={(event) => showTooltip(event, item, bar)}
                        onMouseLeave={() => setTooltip(null)}
                      />
                    </g>
                  );
                })}

                <text
                  x={groupX + groupWidth / 2}
                  y={chartHeight - bottomPadding + 28}
                  className="admin-chart-label"
                  textAnchor="middle"
                  transform={`rotate(${labelRotation} ${groupX + groupWidth / 2} ${chartHeight - bottomPadding + 28})`}
                >
                  {item[labelKey]}
                </text>
              </g>
            );
          })}
        </svg>

        {tooltip ? (
          <div
            className="admin-chart-tooltip"
            style={{
              left: `${tooltip.x}px`,
              top: `${tooltip.y}px`,
            }}
          >
            <strong>{tooltip.province}</strong>
            <span>
              <i style={{ background: tooltip.color }} />
              {tooltip.label}: {formatChartValue(tooltip.value, valueSuffix)}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ProvinceCascadeChart({ items }) {
  return (
    <GroupedProvinceChart
      items={items}
      title="Training Cascade of HCWs by Province"
      kicker="Province Cascade"
      ariaLabel="Training cascade of health care workers by province"
      series={[
        { key: 'registered', label: '# of HCWs Registered for training', color: '#f06482' },
        { key: 'pretest', label: '# of HCWs took Pre-test', color: '#5b9be0' },
        { key: 'posttest', label: '# of HCWs took post test', color: '#ffd467' },
      ]}
    />
  );
}

function HcwProfileCharts({ usedSmartcareItems, currentSmartcareItems }) {
  return (
    <div className="admin-profile-charts">
      <GroupedProvinceChart
        items={usedSmartcareItems}
        title="Have ever used SmartCare by Province"
        kicker="SmartCare History"
        ariaLabel="Have ever used SmartCare by province"
        compact
        series={[
          { key: 'yes', label: 'Yes', color: '#2f7d1f' },
          { key: 'no', label: 'No', color: '#f03b20' },
        ]}
      />

      <GroupedProvinceChart
        items={currentSmartcareItems}
        title="Currently using SmartCare by Province"
        kicker="Current SmartCare Use"
        ariaLabel="Currently using SmartCare by province"
        compact
        series={[
          { key: 'yes', label: 'Yes', color: '#2f7d1f' },
          { key: 'no', label: 'No', color: '#f03b20' },
        ]}
      />
    </div>
  );
}

function DonutChart({
  items,
  title,
  kicker,
  ariaLabel,
  emptyMessage = 'No chart data is available for the selected filters.',
}) {
  const [tooltip, setTooltip] = useState(null);
  const total = (items ?? []).reduce((sum, item) => sum + Number(item.value ?? 0), 0);

  if (!items?.length || total <= 0) {
    return (
      <div className="admin-chart-empty">
        {emptyMessage}
      </div>
    );
  }

  const size = 260;
  const center = size / 2;
  const radius = 78;
  const strokeWidth = 32;
  const circumference = 2 * Math.PI * radius;
  let currentOffset = 0;

  function showTooltip(event, item) {
    const container = event.currentTarget.closest('.admin-donut-wrap');

    if (!container) {
      return;
    }

    const rect = container.getBoundingClientRect();

    setTooltip({
      x: event.clientX - rect.left + 14,
      y: event.clientY - rect.top - 18,
      label: item.label,
      value: item.value,
      color: item.color,
    });
  }

  return (
    <section className="admin-chart-panel is-compact">
      <div className="admin-chart-head">
        <div>
          <span className="admin-surface-kicker">{kicker}</span>
          <h3>{title}</h3>
        </div>
      </div>

      <div className="admin-chart-legend">
        {items.map((entry) => (
          <span key={entry.key}><i style={{ background: entry.color }} />{entry.label}</span>
        ))}
      </div>

      <div className="admin-donut-wrap" onMouseLeave={() => setTooltip(null)}>
        <svg
          className="admin-donut-chart"
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={ariaLabel}
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#edf1f7"
            strokeWidth={strokeWidth}
          />

          {items.map((item) => {
            const value = Number(item.value ?? 0);
            const length = total > 0 ? (value / total) * circumference : 0;
            const dashArray = `${length} ${circumference - length}`;
            const strokeDashoffset = -currentOffset;
            currentOffset += length;

            return (
              <circle
                key={item.key}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="butt"
                transform={`rotate(-90 ${center} ${center})`}
                className="admin-donut-segment"
                onMouseEnter={(event) => showTooltip(event, item)}
                onMouseMove={(event) => showTooltip(event, item)}
                onMouseLeave={() => setTooltip(null)}
              />
            );
          })}

          <text x={center} y={center - 8} textAnchor="middle" className="admin-donut-total-value">
            {formatChartValue(total)}
          </text>
          <text x={center} y={center + 18} textAnchor="middle" className="admin-donut-total-label">
            Responses
          </text>
        </svg>

        {tooltip ? (
          <div
            className="admin-chart-tooltip"
            style={{
              left: `${tooltip.x}px`,
              top: `${tooltip.y}px`,
            }}
          >
            <strong>{tooltip.label}</strong>
            <span>
              <i style={{ background: tooltip.color }} />
              Responses: {formatChartValue(tooltip.value)}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function StackedBarChart({
  items,
  title,
  kicker,
  ariaLabel,
  series,
  labelKey = 'label',
  itemKey = 'key',
  emptyMessage = 'No chart data is available for the selected filters.',
}) {
  const [tooltip, setTooltip] = useState(null);

  if (!items?.length) {
    return (
      <div className="admin-chart-empty">
        {emptyMessage}
      </div>
    );
  }

  const chartHeight = 320;
  const chartWidth = Math.max(420, items.length * 220);
  const leftPadding = 58;
  const rightPadding = 24;
  const topPadding = 28;
  const bottomPadding = 76;
  const plotHeight = chartHeight - topPadding - bottomPadding;
  const plotWidth = chartWidth - leftPadding - rightPadding;
  const groupWidth = plotWidth / items.length;
  const barWidth = Math.min(82, groupWidth * 0.48);
  const maxValue = Math.max(
    1,
    ...items.map((item) => series.reduce((sum, entry) => sum + Number(item[entry.key] ?? 0), 0))
  );
  const roundedMax = getChartMax(maxValue);
  const tickCount = 5;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => {
    const value = (roundedMax / tickCount) * (tickCount - index);
    const y = topPadding + (plotHeight / tickCount) * index;

    return { value, y };
  });

  function sectionHeight(value) {
    return roundedMax > 0 ? (value / roundedMax) * plotHeight : 0;
  }

  function showTooltip(event, item, entry) {
    const container = event.currentTarget.closest('.admin-chart-scroll');

    if (!container) {
      return;
    }

    const rect = container.getBoundingClientRect();

    setTooltip({
      x: event.clientX - rect.left + 14,
      y: event.clientY - rect.top - 18,
      label: item[labelKey],
      seriesLabel: entry.label,
      value: entry.value,
      color: entry.color,
    });
  }

  return (
    <section className="admin-chart-panel is-compact">
      <div className="admin-chart-head">
        <div>
          <span className="admin-surface-kicker">{kicker}</span>
          <h3>{title}</h3>
        </div>
      </div>

      <div className="admin-chart-legend">
        {series.map((entry) => (
          <span key={entry.key}><i style={{ background: entry.color }} />{entry.label}</span>
        ))}
      </div>

      <div className="admin-chart-scroll">
        <svg
          className="admin-province-chart"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-label={ariaLabel}
          onMouseLeave={() => setTooltip(null)}
        >
          {ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={leftPadding}
                x2={chartWidth - rightPadding}
                y1={tick.y}
                y2={tick.y}
                className="admin-chart-grid-line"
              />
              <text x={leftPadding - 14} y={tick.y + 4} className="admin-chart-tick">
                {formatChartValue(tick.value)}
              </text>
            </g>
          ))}

          <line
            x1={leftPadding}
            x2={leftPadding}
            y1={topPadding}
            y2={chartHeight - bottomPadding}
            className="admin-chart-axis"
          />
          <line
            x1={leftPadding}
            x2={chartWidth - rightPadding}
            y1={chartHeight - bottomPadding}
            y2={chartHeight - bottomPadding}
            className="admin-chart-axis"
          />

          {items.map((item, index) => {
            const groupX = leftPadding + groupWidth * index;
            const x = groupX + (groupWidth - barWidth) / 2;
            let runningHeight = 0;

            return (
              <g key={item[itemKey] ?? item[labelKey]}>
                {series.map((entry) => {
                  const value = Number(item[entry.key] ?? 0);
                  const height = sectionHeight(value);
                  const y = chartHeight - bottomPadding - runningHeight - height;
                  runningHeight += height;

                  return (
                    <rect
                      key={entry.key}
                      x={x}
                      y={y}
                      width={barWidth}
                      height={height}
                      rx="6"
                      fill={entry.color}
                      className="admin-chart-bar"
                      onMouseEnter={(event) => showTooltip(event, item, { ...entry, value })}
                      onMouseMove={(event) => showTooltip(event, item, { ...entry, value })}
                      onMouseLeave={() => setTooltip(null)}
                    />
                  );
                })}

                <text
                  x={groupX + groupWidth / 2}
                  y={chartHeight - bottomPadding + 28}
                  className="admin-chart-label"
                  textAnchor="middle"
                >
                  {item[labelKey]}
                </text>
              </g>
            );
          })}
        </svg>

        {tooltip ? (
          <div
            className="admin-chart-tooltip"
            style={{
              left: `${tooltip.x}px`,
              top: `${tooltip.y}px`,
            }}
          >
            <strong>{tooltip.label}</strong>
            <span>
              <i style={{ background: tooltip.color }} />
              {tooltip.seriesLabel}: {formatChartValue(tooltip.value)}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function AssessmentCharts({
  averageScoresItems,
  evaluationSexItems,
  evaluationProvinceSexItems,
  recommendationSexItems,
}) {
  const evaluationSexPalette = {
    male: '#9ee48d',
    female: '#b8d9ec',
  };

  const evaluationSexChartItems = (evaluationSexItems ?? []).map((item) => ({
    ...item,
    color: evaluationSexPalette[item.key] ?? '#d0d5dd',
  }));

  return (
    <div className="admin-assessment-charts">
      <GroupedProvinceChart
        items={averageScoresItems}
        title="Average Pre Test and Post Test Scores by Province"
        kicker="Assessment Scores"
        ariaLabel="Average pre test and post test scores by province"
        compact
        valueSuffix="%"
        maxValueOverride={100}
        series={[
          { key: 'pretest', label: 'Pre Test', color: '#2737ff' },
          { key: 'posttest', label: 'Post Test', color: '#f9b236' },
        ]}
      />

      <DonutChart
        items={evaluationSexChartItems}
        title="Training Evaluation Respondents by Sex"
        kicker="Evaluation Reach"
        ariaLabel="Training evaluation respondents by sex"
      />

      <GroupedProvinceChart
        items={evaluationProvinceSexItems}
        title="Training Evaluation Respondents by Province and Sex"
        kicker="Province Satisfaction Reach"
        ariaLabel="Training evaluation respondents by province and sex"
        compact
        series={[
          { key: 'male', label: 'Male', color: '#b8d9ec' },
          { key: 'female', label: 'Female', color: '#9ee48d' },
        ]}
      />

      <StackedBarChart
        items={recommendationSexItems}
        title="Recommend Classroom Training to Colleagues by Sex"
        kicker="Recommendation Split"
        ariaLabel="Recommendation responses by sex"
        series={[
          { key: 'yes', label: 'Yes', color: '#9ee48d' },
          { key: 'no', label: 'No', color: '#ff5d47' },
        ]}
      />
    </div>
  );
}

function DeploymentCharts({ proportionItems, comparisonItems }) {
  return (
    <div className="admin-assessment-charts">
      <GroupedProvinceChart
        items={proportionItems}
        title="SCPRO Site Deployment Performance by Province"
        kicker="Deployment Performance"
        ariaLabel="CarePro deployment performance by province"
        compact
        valueSuffix="%"
        maxValueOverride={100}
        series={[
          { key: 'proportion', label: 'Proportion', color: '#58a7c9' },
        ]}
      />

      <GroupedProvinceChart
        items={comparisonItems}
        title="SCPRO Site Deployment vs Targets by Province"
        kicker="Deployment vs Target"
        ariaLabel="CarePro site deployment versus targets by province"
        compact
        series={[
          { key: 'activated', label: 'Activated', color: '#58a7c9' },
          { key: 'target', label: 'Target', color: '#4e5685' },
        ]}
      />
    </div>
  );
}

function formatDashboardDate(value) {
  if (!value) {
    return 'Not available';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

function formatDashboardMonth(value) {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) {
    return value || 'Not available';
  }

  const parsed = new Date(`${value}-01T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

function formatDashboardPercent(value, digits = 0) {
  const numeric = Number(value ?? 0);

  return `${numeric.toFixed(digits)}%`;
}

function StakeholderMetricTable({
  title,
  columns,
  rows,
  tone = 'mint',
  emptyMessage = 'No stakeholder engagement records matched the selected reporting period.',
}) {
  return (
    <section className="stakeholder-table-panel">
      <div className={`stakeholder-section-bar tone-${tone}`}>
        <span>{title}</span>
      </div>

      {rows.length ? (
        <div className="stakeholder-table-wrap">
          <table className="stakeholder-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key}>{column.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${title}-${index}`}>
                  {columns.map((column) => (
                    <td key={column.key}>{column.render ? column.render(row) : row[column.key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="stakeholder-table-empty">{emptyMessage}</div>
      )}
    </section>
  );
}

function StakeholderEngagementDashboard({ data, loading }) {
  if (loading) {
    return (
      <div className="stakeholder-dashboard stakeholder-dashboard-loading">
        <PageLoader label="Loading stakeholder engagement dashboard" />
      </div>
    );
  }

  if (data?.schema_ready === false) {
    return (
      <div className="stakeholder-dashboard stakeholder-dashboard-loading">
        <div className="stakeholder-table-empty">
          Stakeholder engagement storage is not ready yet. Run migration `012_create_stakeholder_engagements.sql`.
        </div>
      </div>
    );
  }

  const organizationRows = data?.organization_breakdown ?? [];
  const laneRows = data?.technical_lane_analysis ?? [];
  const meetingTypeRows = data?.meeting_type_breakdown ?? [];
  const frequencyRows = data?.frequency_breakdown ?? [];
  const monthlyRows = data?.monthly_trend ?? [];
  const alertRows = data?.alerts ?? [];
  const monthLabel = data?.current_month_label ?? 'Current month';

  return (
    <div className="stakeholder-dashboard">
      <section className="stakeholder-hero">
        <div className="stakeholder-title-block">
          <span className="stakeholder-title-kicker">Communications dashboard</span>
          <h3>Stakeholder Engagement Communications Dashboard</h3>
          <p>
            Executive reporting view for stakeholder activity, engagement cadence, technical lane demand,
            and communications follow-up risk.
          </p>
        </div>

        <div className="stakeholder-section-bar tone-mint">
          <span>Section 1 — Executive Summary KPIs</span>
        </div>

        <p className="stakeholder-section-copy">
          The following metrics provide a high-level overview of all stakeholder engagement activity for the selected reporting period.
        </p>

        <div className="stakeholder-kpi-grid">
          <article className="stakeholder-kpi-card tone-green">
            <span>Total engagements</span>
            <strong>{formatStatValue(data?.engagement_total ?? 0)}</strong>
            <small>All time in scope</small>
          </article>
          <article className="stakeholder-kpi-card tone-blue">
            <span>Stakeholders reached</span>
            <strong>{formatStatValue(data?.stakeholders_reached ?? 0)}</strong>
            <small>Organizations</small>
          </article>
          <article className="stakeholder-kpi-card tone-amber">
            <span>This month</span>
            <strong>{formatStatValue(data?.engagements_this_month ?? 0)}</strong>
            <small>{monthLabel}</small>
          </article>
          <article className="stakeholder-kpi-card tone-green">
            <span>Invited vs inviting</span>
            <strong>{formatDashboardPercent(data?.invited_share ?? 0)}/{formatDashboardPercent(data?.inviting_share ?? 0)}</strong>
            <small>Invited / inviting</small>
          </article>
          <article className="stakeholder-kpi-card tone-blue">
            <span>Issue resolution rate</span>
            <strong>{formatDashboardPercent(data?.issue_resolution_rate ?? 0)}</strong>
            <small>Issue resolution meetings</small>
          </article>
        </div>
      </section>

      <StakeholderMetricTable
        title="Section 2 — Engagements by Organisation"
        columns={[
          { key: 'organization', label: 'Organisation' },
          { key: 'total', label: 'Total' },
          { key: 'this_month', label: 'This Month' },
          { key: 'frequency_mode', label: 'Freq. Mode' },
          { key: 'meeting_type', label: 'Meeting Type' },
          { key: 'last_engaged', label: 'Last Engaged', render: (row) => formatDashboardDate(row.last_engaged) },
        ]}
        rows={organizationRows}
      />

      <StakeholderMetricTable
        title="Section 3 — Technical Lane Analysis"
        columns={[
          { key: 'technical_lane', label: 'Technical Lane' },
          { key: 'count', label: 'Count' },
          { key: 'share', label: '% of Total', render: (row) => formatDashboardPercent(row.share ?? 0) },
          { key: 'top_organization', label: 'Top Org' },
          { key: 'lead_responsible', label: 'Lead Responsible' },
        ]}
        rows={laneRows}
      />

      <div className="stakeholder-grid-two">
        <StakeholderMetricTable
          title="Section 4 — Meeting Type"
          columns={[
            { key: 'label', label: 'Type' },
            { key: 'count', label: 'Count' },
            { key: 'share', label: '% Share', render: (row) => formatDashboardPercent(row.share ?? 0) },
          ]}
          rows={meetingTypeRows}
        />

        <StakeholderMetricTable
          title="Section 4 — Frequency"
          columns={[
            { key: 'label', label: 'Frequency' },
            { key: 'count', label: 'Count' },
            { key: 'share', label: '% Share', render: (row) => formatDashboardPercent(row.share ?? 0) },
          ]}
          rows={frequencyRows}
          tone="blue"
        />
      </div>

      <StakeholderMetricTable
        title="Section 5 — Monthly Engagement Trend"
        columns={[
          { key: 'month', label: 'Month', render: (row) => formatDashboardMonth(row.month) },
          { key: 'engagements', label: 'Engagements' },
          {
            key: 'vs_previous',
            label: 'vs Prev Month',
            render: (row) => (
              row.vs_previous === null
                ? '—'
                : `${row.vs_previous > 0 ? '+' : ''}${formatDashboardPercent(row.vs_previous, 1)}`
            ),
          },
          { key: 'top_organization', label: 'Top Org' },
          { key: 'top_lane', label: 'Top Lane' },
          { key: 'top_type', label: 'Top Type' },
        ]}
        rows={monthlyRows}
      />

      <StakeholderMetricTable
        title="Section 7 — Flags & Alerts for Comms Team"
        tone="alert"
        emptyMessage="No communication alerts were flagged for MoH, CDC, or Smart Zambia in the selected reporting period."
        columns={[
          { key: 'organization', label: 'Organisation' },
          { key: 'alert_type', label: 'Alert Type' },
          { key: 'detail', label: 'Detail' },
          { key: 'recommended_action', label: 'Recommended Action' },
        ]}
        rows={alertRows}
      />
    </div>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('master_dashboard');
  const [provinceId, setProvinceId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [facilityId, setFacilityId] = useState('');
  const [deploymentPhaseId, setDeploymentPhaseId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [trainingMenuOpen, setTrainingMenuOpen] = useState(false);
  const [deploymentMenuOpen, setDeploymentMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [dashboardStats, setDashboardStats] = useState({});
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState(null);
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
    deploymentPhases: [],
  });

  const roleCode = user?.role?.code ?? '';
  const access = useMemo(() => getRoleWorkspaceAccess(roleCode), [roleCode]);
  const visibleDashboardTabs = useMemo(
    () => ADMIN_TABS.filter((tab) => access.dashboardTabs.includes(tab.id)),
    [access.dashboardTabs]
  );
  const visiblePrimaryNavItems = useMemo(
    () => PRIMARY_NAV_ITEMS.filter((item) => canAccessSection(access, item.id)),
    [access]
  );
  const visibleTrainingSubmenu = useMemo(
    () => TRAINING_SUBMENU.filter((item) => canAccessSection(access, item.id)),
    [access]
  );
  const visibleSecondaryNavItems = useMemo(
    () => SECONDARY_NAV_ITEMS.filter((item) => canAccessSection(access, item.id)),
    [access]
  );
  const visibleDeploymentSubmenu = useMemo(
    () => DEPLOYMENT_SUBMENU.filter((item) => canAccessSection(access, item.id)),
    [access]
  );
  const visibleCommunicationNavItems = useMemo(
    () => COMMUNICATIONS_NAV_ITEMS.filter((item) => canAccessSection(access, item.id)),
    [access]
  );
  const stats = ADMIN_STAT_CONFIG[activeTab] ?? [];
  const todayLabel = getTodayLabel();
  const trainingSection = canAccessSection(access, activeSection)
    ? (TRAINING_SECTION_CONFIG[activeSection] ?? null)
    : null;
  const isStakeholderDashboard = activeTab === 'stakeholder_engagement';
  const isDeploymentDashboard = activeTab === 'deployment';

  useEffect(() => {
    let active = true;

    async function loadSession() {
      try {
        const response = await apiRequest('/auth/me', { method: 'GET' });

        if (!active) {
          return;
        }

        const nextUser = response.data.user;
        const nextAccess = getRoleWorkspaceAccess(nextUser?.role?.code ?? '');

        setUser(nextUser);
        setActiveSection(nextAccess.defaultSection);
        setActiveTab(nextAccess.defaultDashboardTab);
      } catch (requestError) {
        if (!active) {
          return;
        }

        setError(requestError.message);
        navigate('/');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSession();

    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    let active = true;

    async function loadProvinces() {
      try {
        const response = await registrationLookups();

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          provinces: response.data.provinces,
        }));
      } catch (requestError) {
        if (active) {
          setDashboardError(requestError.message);
        }
      }
    }

    loadProvinces();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadDeploymentPhases() {
      if (!access.canAccessDeployment) {
        if (active) {
          setLookups((current) => ({
            ...current,
            deploymentPhases: [],
          }));
        }
        return;
      }

      try {
        const response = await fetchDeploymentLookups(provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          deploymentPhases: response.data?.phases ?? [],
        }));
      } catch (requestError) {
        if (active) {
          setDashboardError(requestError.message);
        }
      }
    }

    loadDeploymentPhases();

    return () => {
      active = false;
    };
  }, [provinceId, access.canAccessDeployment]);

  useEffect(() => {
    if (!user) {
      return;
    }

    if (!access.dashboardTabs.includes(activeTab)) {
      setActiveTab(access.defaultDashboardTab);
    }

    if (!canAccessSection(access, activeSection)) {
      setActiveSection(access.defaultSection);
    }
  }, [user, access, activeSection, activeTab]);

  useEffect(() => {
    let active = true;

    async function loadDistricts() {
      if (!provinceId) {
        setLookups((current) => ({ ...current, districts: [], facilities: [] }));
        setDistrictId('');
        setFacilityId('');
        return;
      }

      try {
        const response = await districtLookups(provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          districts: response.data.districts,
          facilities: [],
        }));
        setDistrictId('');
        setFacilityId('');
      } catch (requestError) {
        if (active) {
          setDashboardError(requestError.message);
        }
      }
    }

    loadDistricts();

    return () => {
      active = false;
    };
  }, [provinceId]);

  useEffect(() => {
    let active = true;

    async function loadFacilities() {
      if (!districtId) {
        setLookups((current) => ({ ...current, facilities: [] }));
        setFacilityId('');
        return;
      }

      try {
        const response = await facilityLookups(districtId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          facilities: response.data.facilities,
        }));
        setFacilityId('');
      } catch (requestError) {
        if (active) {
          setDashboardError(requestError.message);
        }
      }
    }

    loadFacilities();

    return () => {
      active = false;
    };
  }, [districtId]);

  useEffect(() => {
    let active = true;

    async function loadDashboardStats() {
      if (activeSection !== 'dashboard' || !access.dashboardTabs.includes(activeTab)) {
        return;
      }

      setDashboardLoading(true);
      setDashboardError(null);

      try {
        const response = await fetchDashboardStats({
          tab: activeTab,
          provinceId,
          districtId,
          facilityId,
          deploymentPhaseId,
          startDate,
          endDate,
        });

        if (!active) {
          return;
        }

        setDashboardStats(response.data.values);
      } catch (requestError) {
        if (active) {
          setDashboardError(requestError.message);
        }
      } finally {
        if (active) {
          setDashboardLoading(false);
        }
      }
    }

    loadDashboardStats();

    return () => {
      active = false;
    };
  }, [activeSection, activeTab, provinceId, districtId, facilityId, deploymentPhaseId, startDate, endDate, access.dashboardTabs]);

  function handleTodayFilter() {
    const today = getTodayInputValue();
    setStartDate(today);
    setEndDate(today);
  }

  async function handleLogout() {
    setMessage(null);
    setError(null);

    try {
      const response = await apiRequest('/auth/logout', {
        method: 'POST',
      });

      setMessage(response.message);
      navigate('/');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function handleSectionChange(sectionId) {
    if (sectionId !== 'dashboard' && !canAccessSection(access, sectionId)) {
      return;
    }

    setActiveSection(sectionId);
    setSidebarOpen(false);
  }

  function handleMenuToggle() {
    if (window.innerWidth <= 960) {
      setSidebarOpen((open) => !open);
      return;
    }

    setSidebarCollapsed((collapsed) => !collapsed);
  }

  if (loading) {
    return (
      <main className="admin-app admin-app-loading">
        <div className="admin-loading-card">
          <PageLoader label="Loading admin workspace" />
        </div>
      </main>
    );
  }

  if (!user) {
    return null;
  }

  if (!access.canAccessDashboard && !access.allowedSections.size) {
    return (
      <main className="dashboard-shell">
        <section className="dashboard-card">
          <span className="auth-kicker">Protected Workspace</span>
          <h1 className="dashboard-title">Welcome back, {user.first_name}.</h1>
          <p className="dashboard-copy">
            Your account does not have an assigned workspace yet. Contact the system administrator if this access should be enabled.
          </p>

          {error ? <Notice tone="error" title={error} /> : null}
          {message ? <Notice tone="success" title={message} /> : null}

          <div className="dashboard-actions">
            <button type="button" className="primary-button" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={`admin-app${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ''}${sidebarCollapsed ? ' is-collapsed' : ''}`}>
        <div className="admin-sidebar-brand">
          <img src="/Zambia.png" alt="Zambia crest" className="admin-sidebar-logo" />
          <div>
            <strong>CarePro Tracker</strong>
            <span>Training administration</span>
          </div>
        </div>

        <nav className="admin-nav" aria-label="Admin navigation">
          <p className="admin-nav-label">Workspace</p>
          {visiblePrimaryNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-nav-item${activeSection === item.id ? ' is-active' : ''}`}
              onClick={() => handleSectionChange(item.id)}
            >
              <span className="admin-nav-icon">
                <DashboardIcon name={item.icon} />
              </span>
              <span>{item.label}</span>
            </button>
          ))}

          {visibleTrainingSubmenu.length ? (
            <>
              <p className="admin-nav-label">Training</p>
              <div className="admin-nav-group">
                <button
                  type="button"
                  className="admin-nav-item admin-nav-item-section"
                  onClick={() => setTrainingMenuOpen((open) => !open)}
                >
                  <span className="admin-nav-icon">
                    <DashboardIcon name="clipboard" />
                  </span>
                  <span>CarePro Training</span>
                  <span className={`admin-nav-chevron${trainingMenuOpen ? ' is-open' : ''}`}>
                    <DashboardIcon name="chevronDown" />
                  </span>
                </button>

                {trainingMenuOpen ? (
                  <div className="admin-submenu">
                    {visibleTrainingSubmenu.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`admin-submenu-item${activeSection === item.id ? ' is-active' : ''}`}
                        onClick={() => handleSectionChange(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {visibleSecondaryNavItems.length ? (
            <>
              <p className="admin-nav-label">Reporting</p>
              {visibleSecondaryNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`admin-nav-item${activeSection === item.id ? ' is-active' : ''}`}
                  onClick={() => handleSectionChange(item.id)}
                >
                  <span className="admin-nav-icon">
                    <DashboardIcon name={item.icon} />
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </>
          ) : null}

          {visibleCommunicationNavItems.length ? (
            <>
              <p className="admin-nav-label">Communications</p>
              {visibleCommunicationNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`admin-nav-item${activeSection === item.id ? ' is-active' : ''}`}
                  onClick={() => handleSectionChange(item.id)}
                >
                  <span className="admin-nav-icon">
                    <DashboardIcon name={item.icon} />
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </>
          ) : null}

          {visibleDeploymentSubmenu.length ? (
            <>
              <p className="admin-nav-label">Operations</p>
              <div className="admin-nav-group">
                <button
                  type="button"
                  className="admin-nav-item admin-nav-item-section"
                  onClick={() => setDeploymentMenuOpen((open) => !open)}
                >
                  <span className="admin-nav-icon">
                    <DashboardIcon name="building" />
                  </span>
                  <span>Care Deployment</span>
                  <span className={`admin-nav-chevron${deploymentMenuOpen ? ' is-open' : ''}`}>
                    <DashboardIcon name="chevronDown" />
                  </span>
                </button>

                {deploymentMenuOpen ? (
                  <div className="admin-submenu">
                    {visibleDeploymentSubmenu.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`admin-submenu-item${activeSection === item.id ? ' is-active' : ''}`}
                        onClick={() => handleSectionChange(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {access.systemInformation ? (
            <button
              type="button"
              className={`admin-nav-item${activeSection === 'system_information' ? ' is-active' : ''}`}
              onClick={() => handleSectionChange('system_information')}
            >
              <span className="admin-nav-icon">
                <DashboardIcon name="clipboard" />
              </span>
              <span>System Information</span>
            </button>
          ) : null}
        </nav>

        <div className="admin-sidebar-footer">
          <button
            type="button"
            className="admin-theme-button"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            THEME: {theme === 'dark' ? 'DARK' : 'LIGHT'}
          </button>
        </div>
      </aside>

      {sidebarOpen ? (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-menu-toggle"
              onClick={handleMenuToggle}
              aria-label="Toggle navigation"
            >
              <DashboardIcon name="menu" />
            </button>
            <div className="admin-topbar-copy">
              <span className="admin-topbar-eyebrow">SCHISS Training Tracker</span>
              <span className="admin-topbar-title">{getSectionTitle(activeSection)}</span>
            </div>
          </div>

          <div className="admin-topbar-right">
            <div className="admin-topbar-date">{todayLabel}</div>

            <div className="admin-user-dropdown">
              <button
                type="button"
                className="admin-user-button"
                onClick={() => setUserMenuOpen((open) => !open)}
              >
                <span className="admin-user-avatar">{user.first_name.slice(0, 1)}{user.last_name?.slice(0, 1) ?? ''}</span>
                <span>{getDisplayRole(user)}</span>
                <span className={`admin-nav-chevron${userMenuOpen ? ' is-open' : ''}`}>
                  <DashboardIcon name="chevronDown" />
                </span>
              </button>

              {userMenuOpen ? (
                <div className="admin-user-panel">
                  <p className="admin-user-name">{user.full_name}</p>
                  <p className="admin-user-meta">{user.email}</p>
                  <button
                    type="button"
                    className="admin-user-action"
                    onClick={() => {
                      setUserMenuOpen(false);
                      handleSectionChange('profile');
                    }}
                  >
                    <DashboardIcon name="users" />
                    <span>Profile</span>
                  </button>
                  <button type="button" className="admin-user-action" onClick={handleLogout}>
                    <DashboardIcon name="logout" />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <section className="admin-content">
          {message ? <Notice tone="success" title={message} /> : null}
          {error ? <Notice tone="error" title={error} /> : null}
          {activeSection === 'dashboard' ? (
            <>
              {dashboardError ? <Notice tone="error" title={dashboardError} /> : null}

              <div className="admin-page-header">
                <div>
                  <span className="admin-page-kicker">Overview</span>
                  <h1>Welcome back, {user.first_name}</h1>
                  <p>
                    {roleCode === 'itsm'
                      ? 'Deployment dashboards and facility activation workflows are available in one workspace.'
                      : roleCode === 'trainer'
                        ? 'Training dashboards, attendance tracking, assessments, and reporting are available in one workspace.'
                        : 'National training operations, reporting filters, and performance snapshots are available in one workspace.'}
                  </p>
                </div>
                <div className="admin-page-actions">
                  <button type="button" className="admin-ghost-button">
                    Export snapshot
                  </button>
                  {access.canAccessReportingWorkspace ? (
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => handleSectionChange('reporting_workspace')}
                    >
                      Open reporting workspace
                    </button>
                  ) : null}
                </div>
              </div>

              <section className="admin-board">
                <div className="admin-board-head">
                  <div>
                    <span className="admin-surface-kicker">Reporting views</span>
                    <h2>Dashboard modules</h2>
                  </div>
                </div>

                <div className="admin-tabs" role="tablist" aria-label="Dashboard sections">
                  {visibleDashboardTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      className={`admin-tab${activeTab === tab.id ? ' is-active' : ''}`}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <section className="admin-filters-panel">
                  <div className="admin-filters-head">
                    <div>
                      <span className="admin-surface-kicker">Filters</span>
                      <h3>Reporting scope</h3>
                    </div>
                    <p>
                      {isStakeholderDashboard
                        ? 'Use the reporting period below to review stakeholder communication activity and follow-up patterns.'
                        : isDeploymentDashboard
                          ? 'Filter by location, deployment phase, and activation period to review deployment progress against targets.'
                          : 'Apply location filters to narrow the dashboard view before drilling into detailed modules.'}
                    </p>
                  </div>

                  <div className={`admin-filters${isStakeholderDashboard ? ' is-date-only' : ''}`}>
                    {!isStakeholderDashboard ? (
                      <>
                        <label className="admin-filter">
                          <span>Province</span>
                          <select value={provinceId} onChange={(event) => setProvinceId(event.target.value)}>
                            <option value="">Please select here</option>
                            {lookups.provinces.map((province) => (
                              <option key={province.id} value={province.id}>
                                {province.label ?? province.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="admin-filter">
                          <span>District</span>
                          <select value={districtId} disabled={!provinceId} onChange={(event) => setDistrictId(event.target.value)}>
                            <option value="">Please select here</option>
                            {lookups.districts.map((district) => (
                              <option key={district.id} value={district.id}>
                                {district.label ?? district.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="admin-filter">
                          <span>Facility</span>
                          <select value={facilityId} disabled={!districtId} onChange={(event) => setFacilityId(event.target.value)}>
                            <option value="">Please select here</option>
                            {lookups.facilities.map((facility) => (
                              <option key={facility.id} value={facility.id}>
                                {facility.label ?? facility.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        {isDeploymentDashboard ? (
                          <label className="admin-filter">
                            <span>Deployment phase</span>
                            <select
                              value={deploymentPhaseId}
                              onChange={(event) => setDeploymentPhaseId(event.target.value)}
                            >
                              <option value="">All phases</option>
                              {lookups.deploymentPhases.map((phase) => (
                                <option key={phase.id} value={phase.id}>
                                  {phase.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                      </>
                    ) : null}

                    <label className="admin-filter">
                      <span>Start date</span>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(event) => setStartDate(event.target.value)}
                      />
                    </label>

                    <label className="admin-filter">
                      <span>End date</span>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(event) => setEndDate(event.target.value)}
                      />
                    </label>

                    <div className="admin-filter admin-filter-action">
                      <span>Quick filter</span>
                      <button type="button" className="admin-ghost-button admin-filter-button" onClick={handleTodayFilter}>
                        Today
                      </button>
                    </div>
                  </div>
                </section>

                {stats.length ? (
                  <div className="admin-stats-grid">
                    {stats.map((stat) => (
                      <article key={stat.id} className="admin-stat-card">
                        <div className={`admin-stat-icon tone-${stat.tone}`}>
                          <DashboardIcon name={stat.icon} />
                        </div>
                        <div className="admin-stat-copy">
                          <span>{stat.label}</span>
                          <strong>
                            {dashboardLoading
                              ? '...'
                              : formatStatValue(dashboardStats[stat.id] ?? 0, stat.format)}
                          </strong>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : null}

                {activeTab === 'numbers_by_province' ? (
                  <ProvinceCascadeChart items={dashboardStats.cascade_chart ?? []} />
                ) : null}

                {activeTab === 'hcw_profile' ? (
                  <HcwProfileCharts
                    usedSmartcareItems={dashboardStats.used_smartcare_chart ?? []}
                    currentSmartcareItems={dashboardStats.current_smartcare_chart ?? []}
                  />
                ) : null}

                {activeTab === 'assessment' ? (
                  <AssessmentCharts
                    averageScoresItems={dashboardStats.average_scores_chart ?? []}
                    evaluationSexItems={dashboardStats.evaluation_by_sex_chart ?? []}
                    evaluationProvinceSexItems={dashboardStats.evaluation_by_province_sex_chart ?? []}
                    recommendationSexItems={dashboardStats.recommendation_by_sex_chart ?? []}
                  />
                ) : null}

                {activeTab === 'deployment' ? (
                  <DeploymentCharts
                    proportionItems={dashboardStats.deployment_proportion_chart ?? []}
                    comparisonItems={dashboardStats.deployment_vs_target_chart ?? []}
                  />
                ) : null}

                {activeTab === 'stakeholder_engagement' ? (
                  <StakeholderEngagementDashboard
                    data={dashboardStats}
                    loading={dashboardLoading}
                  />
                ) : null}
              </section>
            </>
          ) : null}

          {activeSection === 'trainers' ? (
            <SiteTrainersPanel currentUser={user} onBack={() => handleSectionChange('dashboard')} />
          ) : null}

          {activeSection === 'attendance' ? (
            <AttendancePanel onBack={() => handleSectionChange('dashboard')} />
          ) : null}

          {activeSection === 'supervisors' ? (
            <ManagedUsersPanel
              title="Supervisors"
              entityLabel="Supervisor"
              pluralLabel="Supervisors"
              fetchUsers={fetchSupervisors}
              createUser={createSupervisor}
              updateUser={updateSupervisor}
              deleteUser={deleteSupervisor}
              includeTechnicalLane
              currentUser={user}
              onBack={() => handleSectionChange('dashboard')}
            />
          ) : null}

          {activeSection === 'itos' ? (
            <ManagedUsersPanel
              title="List of ITOs"
              entityLabel="ITO"
              pluralLabel="ITOs"
              fetchUsers={fetchItos}
              createUser={createIto}
              updateUser={updateIto}
              deleteUser={deleteIto}
              currentUser={user}
              onBack={() => handleSectionChange('dashboard')}
            />
          ) : null}

          {activeSection === 'search' ? (
            <SearchPanel
              onBack={() => handleSectionChange('dashboard')}
              onSearchFacility={() => handleSectionChange('search_facility')}
            />
          ) : null}

          {activeSection === 'reporting_workspace' ? (
            <ReportingWorkspacePanel
              currentUser={user}
              onBack={() => handleSectionChange('dashboard')}
            />
          ) : null}

          {activeSection === 'profile' ? (
            <ProfilePanel
              currentUser={user}
              onBack={() => handleSectionChange('dashboard')}
              onUserUpdated={setUser}
            />
          ) : null}

          {activeSection === 'search_facility' ? (
            <FacilitySearchPanel onBack={() => handleSectionChange('search')} />
          ) : null}

          {trainingSection ? (
            <TrainingResultsPanel
              resultType={trainingSection.resultType}
              title={trainingSection.title}
              audienceLabel={trainingSection.audienceLabel}
              onBack={() => handleSectionChange('dashboard')}
            />
          ) : null}

          {activeSection === 'ojt_results' ? (
            <OjtResultsPanel onBack={() => handleSectionChange('dashboard')} />
          ) : null}

          {activeSection === 'training_completion' ? (
            <TrainingCompletionPanel onBack={() => handleSectionChange('dashboard')} />
          ) : null}

          {activeSection === 'deployment_overview' ? (
            <DeploymentOverviewPanel
              currentUser={user}
              onBack={() => handleSectionChange('dashboard')}
            />
          ) : null}

          {activeSection === 'deployment_results' ? (
            <DeploymentResultsPanel onBack={() => handleSectionChange('dashboard')} />
          ) : null}

          {activeSection === 'system_information' ? (
            <SystemInformationPanel onBack={() => handleSectionChange('dashboard')} />
          ) : null}

          {activeSection === 'stakeholder_engagement' ? (
            <StakeholderEngagementPanel
              currentUser={user}
              onBack={() => handleSectionChange('dashboard')}
            />
          ) : null}

        </section>

        <footer className="admin-footer">
          <span>Copyright &copy; 2026.</span>
          <span>IHM Southern Africa</span>
        </footer>
      </div>
    </main>
  );
}

function getSectionTitle(section) {
  const labels = {
    dashboard: 'Dashboard',
    attendance: 'Attendance',
    itos: 'List of ITOs',
    trainers: 'Site Trainers',
    supervisors: 'Supervisors',
    reporting_workspace: 'Reporting Workspace',
    profile: 'Profile',
    assessment_results: 'Assessment Results',
    satisfaction_results: 'Satisfaction Results',
    ojt_results: 'OJT Checklist Results',
    search_facility: 'Search Facility',
    pre_test_results: 'Pre Test Results',
    post_test_results: 'Post Test Results',
    manager_pre_test_results: "Manager's Pre Test",
    manager_post_test_results: "Manager's Post Test",
    training_completion: 'Training Completion',
    deployment_overview: 'CarePro Deployment',
    deployment_results: 'Deployment Results',
    system_information: 'System Information',
    stakeholder_engagement: 'Stakeholder Engagement',
  };

  return labels[section] ?? 'Admin Workspace';
}
