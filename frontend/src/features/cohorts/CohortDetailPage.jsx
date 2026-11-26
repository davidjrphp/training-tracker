import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { STATUS_META, formatDateRange, formatGain, formatNumber, formatPercent } from '../../shared/lib/format.js';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Icon,
  KpiCard,
  Loading,
  Notice,
  PhaseBadge,
  Tabs,
  useToast,
} from '../../shared/ui/index.jsx';
import { LabelledBars } from '../../shared/ui/charts.jsx';
import { useSession } from '../workspace/session.jsx';
import { ProgressTab } from './ProgressTab.jsx';
import { AttendanceTab } from './AttendanceTab.jsx';
import { ResourcesTab } from './ResourcesTab.jsx';
import { ResultsTab } from './ResultsTab.jsx';
import { EvaluationsTab } from './EvaluationsTab.jsx';
import { RegistrationsPanel } from '../registrations/RegistrationsPage.jsx';

const STATUS_ACTIONS = {
  draft: [{ status: 'scheduled', label: 'Publish cohort', icon: 'send', variant: 'accent', message: 'Learners will be able to see this cohort, open pre-reading and take the pre-test.' }],
  scheduled: [
    { status: 'completed', label: 'Close cohort', icon: 'lock', variant: 'default', message: 'Closing finalises the cohort. Learners who have not met every rule will be marked Incomplete.' },
    { status: 'draft', label: 'Back to draft', icon: 'edit', variant: 'ghost', message: 'The cohort will be hidden from learners until it is published again.' },
  ],
  completed: [{ status: 'scheduled', label: 'Re-open', icon: 'refresh', variant: 'ghost', message: 'Re-opening lets learners finish outstanding steps.' }],
  cancelled: [{ status: 'draft', label: 'Restore as draft', icon: 'refresh', variant: 'ghost' }],
};

export function CohortDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { isManager } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useApi(() => api.get('/cohorts/show', { id }), [id]);

  useEffect(() => {
    if (data?.cohort) {
      document.title = `${data.cohort.cohort_code} · Healthy Learners`;
    }
  }, [data]);

  if (loading && !data) {
    return <Loading label="Loading cohort…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  const { cohort, summary, trainers, days, resources } = data;
  const setTab = (next) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true });

  async function changeStatus(reason) {
    setBusy(true);

    try {
      const response = await api.post('/cohorts/status', { id: cohort.id, status: pending.status, reason });
      toast.success(response.message);
      setPending(null);
      reload({ silent: true });
    } catch (statusError) {
      toast.error(statusError.errors?.checklist?.[0] ?? statusError.message);
      reload({ silent: true });
    } finally {
      setBusy(false);
    }
  }

  const tabs = [
    { id: 'overview', label: 'Overview', icon: 'dashboard' },
    { id: 'progress', label: 'Learners & progress', icon: 'cohorts', count: summary.enrolled },
    { id: 'attendance', label: 'Attendance', icon: 'calendar', count: summary.pending_verifications || undefined },
    { id: 'registrations', label: 'Registrations', icon: 'userPlus', count: data.pending_requests || undefined },
    { id: 'prereading', label: 'Pre-reading', icon: 'book', count: resources.length },
    { id: 'results', label: 'Test results', icon: 'chart' },
    { id: 'evaluations', label: 'Evaluations', icon: 'star' },
  ];

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/app/cohorts">Cohorts</Link>
        <Icon name="chevronRight" />
        <span>{cohort.cohort_code}</span>
      </nav>

      <section className="card cohort-hero">
        <div className="row-between" style={{ alignItems: 'flex-start' }}>
          <div className="stack-sm">
            <div className="row-wrap">
              <span className="mono">{cohort.cohort_code}</span>
              <PhaseBadge phase={cohort.phase} />
            </div>
            <h1>{cohort.title}</h1>
            <span style={{ color: '#c9d6ee' }}>{cohort.program.name}</span>
          </div>
          {isManager ? (
            <div className="row-wrap">
              {(STATUS_ACTIONS[cohort.status] ?? []).map((action) => (
                <Button key={action.status} variant={action.variant === 'ghost' ? 'soft' : action.variant} icon={action.icon} onClick={() => setPending(action)}>
                  {action.label}
                </Button>
              ))}
              <Button variant="soft" icon="edit" onClick={() => navigate(`/app/cohorts/${cohort.id}/edit`)}>
                Edit
              </Button>
              {cohort.status !== 'cancelled' ? (
                <Button
                  variant="soft"
                  icon="xCircle"
                  aria-label="Cancel cohort"
                  title="Cancel cohort"
                  onClick={() => setPending({ status: 'cancelled', label: 'Cancel cohort', variant: 'danger', requireReason: true, message: 'Cancelled cohorts are excluded from dashboards. This is recorded in the audit trail.' })}
                />
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="row-wrap">
          <span className="chip">
            <Icon name="calendar" />
            {formatDateRange(cohort.start_date, cohort.end_date)} · {days.length} day{days.length === 1 ? '' : 's'} from {cohort.daily_start_time}
          </span>
          <span className="chip">
            <Icon name="mapPin" />
            {[cohort.venue_name, cohort.district_name, cohort.province_name].filter(Boolean).join(', ') || 'Venue to be confirmed'}
          </span>
          <span className="chip">
            <Icon name="users" />
            {trainers.map((t) => t.name + (t.is_lead ? ' (lead)' : '')).join(', ') || 'No facilitators'}
          </span>
          {cohort.contact_hours ? (
            <span className="chip">
              <Icon name="clock" />
              {cohort.contact_hours} contact hours
            </span>
          ) : null}
        </div>
      </section>

      {cohort.status === 'draft' ? (
        (data.publish_checklist ?? []).length > 0 ? (
          <Notice tone="warning" title="Draft: complete these steps before publishing">
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {data.publish_checklist.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Notice>
        ) : (
          <Notice tone="success" title="Ready to publish">
            Publishing opens self-registration for teachers in {cohort.province_name ?? 'the province'} and gives confirmed learners access to the pre-reading.
          </Notice>
        )
      ) : null}
      {cohort.status === 'draft' && (data.publish_warnings ?? []).length > 0 ? (
        <Notice tone="warning" title="Less than two weeks before Day 1">
          {data.publish_warnings.join(' ')}
        </Notice>
      ) : null}
      {data.pending_requests > 0 && tab !== 'registrations' ? (
        <Notice tone="info" title={`${data.pending_requests} registration${data.pending_requests === 1 ? '' : 's'} awaiting confirmation`}>
          <button type="button" className="btn btn-sm btn-soft" style={{ marginTop: 6 }} onClick={() => setTab('registrations')}>
            Review registrations
          </button>
        </Notice>
      ) : null}

      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Cohort sections" />

      {tab === 'overview' ? <Overview data={data} onTab={setTab} /> : null}
      {tab === 'progress' ? <ProgressTab cohort={cohort} canManage={isManager} onChanged={() => reload({ silent: true })} /> : null}
      {tab === 'attendance' ? <AttendanceTab cohort={cohort} onChanged={() => reload({ silent: true })} /> : null}
      {tab === 'registrations' ? <RegistrationsPanel cohortId={cohort.id} onChanged={() => reload({ silent: true })} /> : null}
      {tab === 'prereading' ? <ResourcesTab cohort={cohort} resources={resources} onChanged={() => reload({ silent: true })} /> : null}
      {tab === 'results' ? <ResultsTab cohort={cohort} /> : null}
      {tab === 'evaluations' ? <EvaluationsTab cohort={cohort} /> : null}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.label}
        message={pending?.message}
        confirmLabel={pending?.label}
        tone={pending?.variant === 'danger' ? 'danger' : 'primary'}
        requireReason={pending?.requireReason}
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={changeStatus}
      />
    </>
  );
}

function Overview({ data, onTab }) {
  const { cohort, summary } = data;
  const rules = cohort.rules;
  const statusItems = ['not_started', 'in_progress', 'pending_evaluation', 'completed', 'incomplete', 'withdrawn'].map((key) => ({
    key,
    label: STATUS_META[key].label,
    value: summary.status_counts[key] ?? 0,
    color: STATUS_META[key].color,
  }));

  return (
    <div className="stack">
      {summary.pending_verifications > 0 ? (
        <Notice tone="info" title={`${summary.pending_verifications} self check-in${summary.pending_verifications === 1 ? '' : 's'} awaiting verification`}>
          <button type="button" className="btn btn-sm btn-soft" style={{ marginTop: 6 }} onClick={() => onTab('attendance')}>
            Open the attendance register
          </button>
        </Notice>
      ) : null}

      <div className="grid-4">
        <KpiCard label="Learners enrolled" icon="cohorts" value={formatNumber(summary.enrolled)} note={summary.withdrawn ? `${summary.withdrawn} withdrawn` : 'Active enrolments'} />
        <KpiCard label="Attendance rate" icon="calendar" tone="sky" value={formatPercent(summary.attendance_rate, 1)} note={`Minimum required: ${rules.min_attendance_pct}%`} />
        <KpiCard
          label="Knowledge gain"
          icon="trendingUp"
          tone="green"
          value={summary.avg_gain === null ? '—' : formatGain(summary.avg_gain).replace(' pts', '')}
          suffix={summary.avg_gain === null ? null : 'pts'}
          note={`Pre ${formatPercent(summary.avg_pre, 1)} → post ${formatPercent(summary.avg_post, 1)}`}
        />
        <KpiCard label="Certificates issued" icon="award" tone="amber" value={formatNumber(summary.certificates)} note={`${summary.status_counts.completed} completed`} />
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="Learner status" subtitle="Live from the completion rules">
          <LabelledBars items={statusItems} format={formatNumber} />
        </Card>
        <Card title="Completion rules" subtitle="All must be satisfied before the certificate unlocks">
          <div className="rule-list">
            <Rule icon="book" title="Pre-reading" on={rules.require_prereading} text={cohort.templates.prereading_quiz ? `Download every mandatory file, then complete the ${cohort.templates.prereading_quiz.question_count}-question pre-reading quiz (deadline ${cohort.prereading_deadline}).` : 'Download every mandatory file and confirm review.'} />
            <Rule icon="clipboard" title="Pre-test" on={Boolean(cohort.templates.pre_test)} text={cohort.templates.pre_test ? `${cohort.templates.pre_test.name}${rules.lock_pretest_on_day1 ? ' · closes when Day 1 starts' : ''}` : 'Not configured'} />
            <Rule icon="calendar" title="Attendance" on text={`At least ${rules.min_attendance_pct}% of training days (present or late, verified).`} />
            <Rule
              icon="target"
              title="Post-test"
              on={Boolean(cohort.templates.post_test)}
              text={cohort.templates.post_test ? `Pass mark ${rules.pass_mark_pct}% · ${rules.max_post_attempts} attempt(s)${rules.test_time_limit_minutes ? ` · ${rules.test_time_limit_minutes} min limit` : ''} · opens on the final day` : 'Not configured'}
            />
            <Rule icon="star" title="Evaluations" on={rules.require_evaluations} text="Trainer evaluation for each facilitator plus the training evaluation." />
          </div>
        </Card>
      </div>
    </div>
  );
}

function Rule({ icon, title, text, on }) {
  return (
    <div className="rule" style={on ? undefined : { opacity: 0.6 }}>
      <span className="rule-icon">
        <Icon name={icon} />
      </span>
      <div className="grow">
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      <span className={`badge ${on ? 'badge-green' : 'badge-grey'}`}>{on ? 'Required' : 'Off'}</span>
    </div>
  );
}
