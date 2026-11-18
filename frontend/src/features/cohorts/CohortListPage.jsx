import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { useApi, useDebounced } from '../../shared/lib/hooks.js';
import { formatDateRange, formatNumber } from '../../shared/lib/format.js';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Loading,
  PageHeader,
  Pagination,
  PhaseBadge,
  ProgressBar,
  SelectInput,
  Tabs,
  TextInput,
} from '../../shared/ui/index.jsx';
import { useSession } from '../workspace/session.jsx';

const PHASES = [
  { id: '', label: 'All cohorts' },
  { id: 'ongoing', label: 'In session' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Ended' },
];

export function CohortListPage() {
  const navigate = useNavigate();
  const { lookups, isManager } = useSession();
  const [phase, setPhase] = useState('');
  const [search, setSearch] = useState('');
  const [provinceId, setProvinceId] = useState('');
  const [programId, setProgramId] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search);

  useEffect(() => {
    document.title = 'Cohorts · Healthy Learners';
  }, []);

  useEffect(() => setPage(1), [phase, debouncedSearch, provinceId, programId]);

  const { data, loading, error, reload } = useApi(
    () => api.get('/cohorts', { phase, search: debouncedSearch, province_id: provinceId, program_id: programId, page, per_page: 12 }),
    [phase, debouncedSearch, provinceId, programId, page]
  );

  return (
    <>
      <PageHeader
        title="Training cohorts"
        description="Each cohort is one scheduled delivery of a programme: its days, facilitators, learners and completion rules."
        actions={
          isManager ? (
            <Button variant="primary" icon="plus" onClick={() => navigate('/app/cohorts/new')}>
              New cohort
            </Button>
          ) : null
        }
      />

      <Card padded={false}>
        <div style={{ padding: '0 20px' }}>
          <Tabs tabs={PHASES} value={phase} onChange={setPhase} label="Cohort phase" />
        </div>
        <div className="card-body filters">
          <TextInput className="wide" label="Search" icon="search" placeholder="Title, cohort code or venue" value={search} onChange={(e) => setSearch(e.target.value)} />
          <SelectInput
            label="Province"
            placeholder="All provinces"
            value={provinceId}
            onChange={(e) => setProvinceId(e.target.value)}
            options={(lookups?.geography ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
          <SelectInput
            label="Programme"
            placeholder="All programmes"
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
            options={(lookups?.programs ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
        </div>
      </Card>

      {error ? (
        <Card>
          <ErrorState error={error} onRetry={reload} />
        </Card>
      ) : loading && !data ? (
        <Loading label="Loading cohorts…" />
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon="cohorts"
            title="No cohorts found"
            action={isManager ? <Button variant="primary" icon="plus" onClick={() => navigate('/app/cohorts/new')}>Create the first cohort</Button> : null}
          >
            {isManager ? 'Try a different filter, or schedule a new cohort.' : 'You have not been assigned to any cohorts yet.'}
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid-3">
            {data.items.map((cohort) => {
              const completion = cohort.enrolled > 0 ? (cohort.completed / cohort.enrolled) * 100 : 0;

              return (
                <Link key={cohort.id} to={`/app/cohorts/${cohort.id}`} className="card card-pad stack" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div className="row-between">
                    <span className="mono muted">{cohort.cohort_code}</span>
                    <PhaseBadge phase={cohort.phase} />
                  </div>
                  <div className="stack-sm">
                    <h3>{cohort.title}</h3>
                    <span className="small muted">{cohort.program_name}</span>
                  </div>
                  <div className="row-wrap">
                    <span className="chip">
                      <Icon name="calendar" />
                      {formatDateRange(cohort.start_date, cohort.end_date)} · {cohort.day_count} day{cohort.day_count === 1 ? '' : 's'}
                    </span>
                    <span className="chip">
                      <Icon name="mapPin" />
                      {cohort.district_name ? `${cohort.district_name}, ` : ''}
                      {cohort.province_name ?? '—'}
                    </span>
                  </div>
                  <div className="stack-sm">
                    <div className="row-between small">
                      <span className="muted">
                        {formatNumber(cohort.completed)} of {formatNumber(cohort.enrolled)} completed
                      </span>
                      <span className="strong">{Math.round(completion)}%</span>
                    </div>
                    <ProgressBar value={completion} tone="green" label="Completion" />
                  </div>
                  <div className="small muted row" style={{ gap: 6 }}>
                    <Icon name="users" size={15} />
                    {cohort.trainer_names || 'No facilitators assigned'}
                  </div>
                </Link>
              );
            })}
          </div>
          <Card padded={false}>
            <Pagination pagination={data.pagination} onPage={setPage} />
          </Card>
        </>
      )}
    </>
  );
}
