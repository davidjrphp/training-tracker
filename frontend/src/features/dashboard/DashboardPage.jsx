import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, downloadExport } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { STATUS_META, formatDateRange, formatGain, formatNumber, formatPercent } from '../../shared/lib/format.js';
import { Button, Card, EmptyState, ErrorState, KpiCard, PageHeader, SelectInput, TextInput, useToast } from '../../shared/ui/index.jsx';
import { GroupedBarChart, LabelledBars } from '../../shared/ui/charts.jsx';
import { districtsOf, useSession } from '../workspace/session.jsx';

const EMPTY_FILTERS = { date_from: '', date_to: '', province_id: '', district_id: '', zone: '', program_id: '', cohort_id: '', trainer_id: '' };

export function DashboardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, lookups, isTrainer } = useSession();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [exporting, setExporting] = useState(false);
  const { data, loading, error, reload } = useApi(() => api.get('/dashboard', filters), [JSON.stringify(filters)]);
  const cohortOptions = useApi(() => api.get('/cohorts', { per_page: 200 }), []);

  useEffect(() => {
    document.title = 'Dashboard · Healthy Learners';
  }, []);

  const set = (key) => (event) => {
    const value = event.target.value;
    setFilters((current) => ({ ...current, [key]: value, ...(key === 'province_id' ? { district_id: '' } : {}) }));
  };

  const activeFilters = Object.values(filters).filter(Boolean).length;
  const kpi = data?.kpis;

  const cohortChart = useMemo(
    () =>
      (data?.cohorts ?? [])
        .filter((row) => row.avg_pre !== null || row.avg_post !== null)
        .slice(0, 10)
        .reverse()
        .map((row) => ({ label: row.cohort_code.replace('HL-COH-', ''), values: { pre: row.avg_pre, post: row.avg_post } })),
    [data]
  );

  const provinceChart = useMemo(
    () => (data?.by_province ?? []).map((row) => ({ label: row.province, values: { enrolled: row.enrolled, completed: row.completed } })),
    [data]
  );

  const statusItems = useMemo(
    () =>
      ['not_started', 'in_progress', 'pending_evaluation', 'completed', 'incomplete'].map((key) => ({
        key,
        label: STATUS_META[key].label,
        value: data?.status_counts?.[key] ?? 0,
        color: STATUS_META[key].color,
      })),
    [data]
  );

  async function exportCsv() {
    setExporting(true);

    try {
      const name = await downloadExport('/exports/cohorts', filters);
      toast.success(`Downloaded ${name}`);
    } catch (exportError) {
      toast.error(exportError.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user.first_name}`}
        description={
          isTrainer
            ? 'Performance of the cohorts you facilitate.'
            : 'Monitoring & evaluation overview of School Health & Nutrition training across Zambia.'
        }
        actions={
          <Button icon="download" onClick={exportCsv} loading={exporting}>
            Export CSV
          </Button>
        }
      />

      <Card padded={false}>
        <div className="card-body filters">
          <TextInput label="From" type="date" value={filters.date_from} onChange={set('date_from')} />
          <TextInput label="To" type="date" value={filters.date_to} onChange={set('date_to')} />
          <SelectInput
            label="Province"
            value={filters.province_id}
            onChange={set('province_id')}
            placeholder="All provinces"
            options={(lookups?.geography ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
          <SelectInput
            label="District"
            value={filters.district_id}
            onChange={set('district_id')}
            placeholder="All districts"
            disabled={!filters.province_id}
            options={districtsOf(lookups, filters.province_id).map((d) => ({ value: d.id, label: d.name }))}
          />
          <SelectInput
            label="School zone"
            value={filters.zone}
            onChange={set('zone')}
            placeholder="All zones"
            options={(lookups?.zones ?? []).map((z) => ({ value: z, label: z }))}
          />
          <SelectInput
            label="Programme"
            value={filters.program_id}
            onChange={set('program_id')}
            placeholder="All programmes"
            options={(lookups?.programs ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
          <SelectInput
            label="Cohort"
            value={filters.cohort_id}
            onChange={set('cohort_id')}
            placeholder="All cohorts"
            options={(cohortOptions.data?.items ?? []).filter((c) => c.status !== 'draft').map((c) => ({ value: c.id, label: `${c.cohort_code} · ${c.title}` }))}
          />
          {!isTrainer ? (
            <SelectInput
              label="Trainer"
              value={filters.trainer_id}
              onChange={set('trainer_id')}
              placeholder="All trainers"
              options={(lookups?.trainers ?? []).map((t) => ({ value: t.id, label: t.name }))}
            />
          ) : null}
          {activeFilters > 0 ? (
            <Button variant="ghost" icon="x" onClick={() => setFilters(EMPTY_FILTERS)}>
              Clear ({activeFilters})
            </Button>
          ) : null}
        </div>
      </Card>

      {error ? (
        <Card>
          <ErrorState error={error} onRetry={reload} />
        </Card>
      ) : (
        <>
          <div className="grid-4">
            <KpiCard loading={loading} label="Learners enrolled" icon="cohorts" value={formatNumber(kpi?.learners)} note={`${formatNumber(kpi?.schools)} schools · ${formatNumber(kpi?.cohorts)} cohorts`} />
            <KpiCard loading={loading} label="Daily attendance rate" icon="calendar" tone="sky" value={formatPercent(kpi?.attendance_rate, 1)} note="Verified present or late, days held so far" />
            <KpiCard
              loading={loading}
              label="Average knowledge gain"
              icon="trendingUp"
              tone="green"
              value={kpi?.avg_gain === null || kpi?.avg_gain === undefined ? '—' : formatGain(kpi.avg_gain).replace(' pts', '')}
              suffix={kpi?.avg_gain !== null && kpi?.avg_gain !== undefined ? 'pts' : null}
              note={`Pre ${formatPercent(kpi?.avg_pre, 1)} → post ${formatPercent(kpi?.avg_post, 1)}`}
            />
            <KpiCard loading={loading} label="Certificates issued" icon="award" tone="amber" value={formatNumber(kpi?.certificates)} note={`${formatPercent(kpi?.completion_rate, 1)} of enrolments completed`} />
            <KpiCard loading={loading} label="Average pre-test" icon="clipboard" value={formatPercent(kpi?.avg_pre, 1)} note={`${formatNumber(kpi?.pre_taken)} learners tested`} />
            <KpiCard loading={loading} label="Average post-test (best)" icon="target" tone="sky" value={formatPercent(kpi?.avg_post, 1)} note={`Pass rate ${formatPercent(kpi?.post_pass_rate, 1)}`} />
            <KpiCard loading={loading} label="Evaluation completion" icon="star" tone="violet" value={formatPercent(kpi?.evaluation_completion_rate, 1)} note="Of learners who passed the post-test" />
            <KpiCard loading={loading} label="Completed training" icon="checkCircle" tone="green" value={formatNumber(kpi?.completed)} note={`of ${formatNumber(kpi?.enrolments)} enrolments`} />
          </div>

          <div className="grid-2">
            <Card title="Knowledge: pre-test vs post-test" subtitle="Average score per cohort (best post-test attempt)">
              <GroupedBarChart
                ariaLabel="Average pre-test and post-test score per cohort"
                data={cohortChart}
                maxValue={100}
                format={(v) => `${Math.round(v)}%`}
                series={[
                  { key: 'pre', label: 'Pre-test', color: 'var(--chart-2)' },
                  { key: 'post', label: 'Post-test', color: 'var(--chart-1)' },
                ]}
                emptyLabel="Test results will appear once learners sit the pre- and post-tests."
              />
            </Card>
            <Card title="Learner journey status" subtitle="Where every enrolment currently stands">
              <LabelledBars items={statusItems} format={(v) => formatNumber(v)} />
              <p className="small muted" style={{ marginTop: 14 }}>
                Status is computed live from each cohort&apos;s completion rules: pre-reading, attendance, post-test pass mark and evaluations.
              </p>
            </Card>
          </div>

          <Card title="Reach by province" subtitle="Learners enrolled and completed, by the province of their school">
            <GroupedBarChart
              ariaLabel="Learners enrolled and completed by province"
              data={provinceChart}
              format={(v) => formatNumber(v)}
              series={[
                { key: 'enrolled', label: 'Enrolled', color: 'var(--chart-1)' },
                { key: 'completed', label: 'Completed', color: 'var(--chart-4)' },
              ]}
            />
          </Card>

          <Card title="Cohort performance" subtitle="Click a cohort to open it" padded={false}>
            {(data?.cohorts ?? []).length === 0 && !loading ? (
              <EmptyState icon="cohorts" title="No cohorts match these filters">
                Adjust the filters, or create and publish a cohort to start tracking training.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Cohort</th>
                      <th>Province</th>
                      <th>Dates</th>
                      <th className="num">Enrolled</th>
                      <th className="num">Attendance</th>
                      <th className="num">Pre</th>
                      <th className="num">Post</th>
                      <th className="num">Gain</th>
                      <th className="num">Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.cohorts ?? []).map((row) => (
                      <tr key={row.id} className="clickable" onClick={() => navigate(`/app/cohorts/${row.id}`)}>
                        <td>
                          <div className="cell-title">{row.title}</div>
                          <div className="cell-sub mono">{row.cohort_code}</div>
                        </td>
                        <td>{row.province_name}</td>
                        <td className="nowrap">{formatDateRange(row.start_date, row.end_date)}</td>
                        <td className="num">{row.enrolled}</td>
                        <td className="num">{formatPercent(row.attendance_rate)}</td>
                        <td className="num">{formatPercent(row.avg_pre)}</td>
                        <td className="num">{formatPercent(row.avg_post)}</td>
                        <td className="num">
                          {row.avg_gain === null ? '—' : <span className={`delta ${row.avg_gain < 0 ? 'neg' : ''}`}>{formatGain(row.avg_gain)}</span>}
                        </td>
                        <td className="num">
                          <span className="strong">{row.completed}</span>
                          <span className="muted">/{row.enrolled}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
