import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, downloadExport } from '../../shared/lib/api.js';
import { fieldErrors, useApi, useDebounced } from '../../shared/lib/hooks.js';
import { formatDate, formatDateRange, formatGain, formatPercent } from '../../shared/lib/format.js';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  KpiCard,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  ProgressBar,
  SelectInput,
  StatusBadge,
  TextInput,
  useToast,
} from '../../shared/ui/index.jsx';
import { districtsOf, useSession } from '../workspace/session.jsx';
import { EMPTY_LEARNER, LearnerFields } from './LearnerFields.jsx';

export function LearnersPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { lookups, isManager } = useSession();
  const [search, setSearch] = useState('');
  const [provinceId, setProvinceId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const debounced = useDebounced(search);

  useEffect(() => {
    document.title = 'Learners · Healthy Learners';
  }, []);

  useEffect(() => setPage(1), [debounced, provinceId, districtId]);

  const { data, loading, error, reload } = useApi(
    () => api.get('/learners', { search: debounced, province_id: provinceId, district_id: districtId, page, per_page: 20 }),
    [debounced, provinceId, districtId, page]
  );

  return (
    <>
      <PageHeader
        title="Learners"
        description="Every teacher keeps one persistent Learner ID and a full training transcript across cohorts and years."
        actions={
          isManager ? (
            <>
              <Button icon="download" onClick={() => downloadExport('/exports/learners').then((n) => toast.success(`Downloaded ${n}`)).catch((e) => toast.error(e.message))}>
                Export registry
              </Button>
              <Button variant="primary" icon="userPlus" onClick={() => setCreating(true)}>
                Register learner
              </Button>
            </>
          ) : null
        }
      />

      <Card padded={false}>
        <div className="card-body filters">
          <TextInput className="wide" icon="search" label="Search" placeholder="Name, Learner ID, NRC, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <SelectInput
            label="Province"
            placeholder="All provinces"
            value={provinceId}
            onChange={(e) => {
              setProvinceId(e.target.value);
              setDistrictId('');
            }}
            options={(lookups?.geography ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
          <SelectInput
            label="District"
            placeholder="All districts"
            disabled={!provinceId}
            value={districtId}
            onChange={(e) => setDistrictId(e.target.value)}
            options={districtsOf(lookups, provinceId).map((d) => ({ value: d.id, label: d.name }))}
          />
        </div>

        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : data.items.length === 0 ? (
          <EmptyState icon="learner" title="No learners found">
            Learners are added when they are enrolled into a cohort or registered here.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Learner</th>
                    <th>Job title</th>
                    <th>School</th>
                    <th className="num">Trainings</th>
                    <th className="num">Completed</th>
                    <th className="num">Certificates</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={row.id} className="clickable" onClick={() => navigate(`/app/learners/${row.id}`)}>
                      <td>
                        <div className="person">
                          <Avatar name={`${row.first_name} ${row.last_name}`} />
                          <div>
                            <div className="cell-title">
                              {row.first_name} {row.last_name}
                            </div>
                            <div className="cell-sub mono">{row.learner_code}</div>
                          </div>
                        </div>
                      </td>
                      <td>{row.job_title}</td>
                      <td>
                        <div>{row.school_name ?? '—'}</div>
                        <div className="cell-sub">
                          {row.district_name}
                          {row.province_name ? `, ${row.province_name}` : ''}
                        </div>
                      </td>
                      <td className="num">{row.enrolments}</td>
                      <td className="num">{row.completed}</td>
                      <td className="num">
                        {Number(row.certificates) > 0 ? (
                          <span className="badge badge-amber no-dot">
                            <Icon name="award" size={13} /> {row.certificates}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={data.pagination} onPage={setPage} />
          </>
        )}
      </Card>

      <LearnerDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(id) => {
          setCreating(false);
          navigate(`/app/learners/${id}`);
        }}
      />
    </>
  );
}

export function LearnerDialog({ open, learner, onClose, onSaved }) {
  const toast = useToast();
  const [value, setValue] = useState(EMPTY_LEARNER);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setErrors({});
    setMessage(null);
    setValue(
      learner
        ? {
            first_name: learner.first_name,
            last_name: learner.last_name,
            sex: learner.sex,
            nrc: learner.nrc,
            employee_number: learner.employee_number ?? '',
            phone: learner.phone ?? '',
            email: learner.email ?? '',
            job_title: learner.job_title ?? '',
            highest_education: learner.highest_education ?? '',
            experience_band: learner.experience_band ?? '',
            province_id: learner.province_id ? String(learner.province_id) : '',
            district_id: learner.district_id ? String(learner.district_id) : '',
            school_id: learner.school_id ? String(learner.school_id) : '',
          }
        : EMPTY_LEARNER
    );
  }, [open, learner]);

  async function save() {
    setBusy(true);

    try {
      const response = await api.post('/learners/save', { ...value, id: learner?.id });
      toast.success(`${response.message} Learner ID ${response.data.learner_code}.`);
      onSaved(response.data.id);
    } catch (error) {
      setErrors(fieldErrors(error));
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      size="lg"
      title={learner ? 'Edit learner profile' : 'Register a learner'}
      description={learner ? learner.learner_code : 'A unique Learner ID (HL-LRN-xxxxx) is generated automatically.'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Save learner
          </Button>
        </>
      }
    >
      <div className="stack">
        {message ? <Notice tone="danger">{message}</Notice> : null}
        <LearnerFields value={value} onChange={setValue} errors={errors} />
      </div>
    </Modal>
  );
}

export function LearnerProfilePage() {
  const { id } = useParams();
  const { isManager } = useSession();
  const [editing, setEditing] = useState(false);
  const { data, loading, error, reload } = useApi(() => api.get('/learners/show', { id }), [id]);

  useEffect(() => {
    if (data?.learner) {
      document.title = `${data.learner.first_name} ${data.learner.last_name} · Healthy Learners`;
    }
  }, [data]);

  if (loading && !data) {
    return <Loading label="Loading learner…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  const { learner, transcript } = data;
  const name = `${learner.first_name} ${learner.last_name}`;
  const completed = transcript.filter((t) => t.status === 'completed').length;
  const hours = transcript.filter((t) => t.status === 'completed').reduce((sum, t) => sum + (Number(t.cohort?.contact_hours) || 0), 0);

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/app/learners">Learners</Link>
        <Icon name="chevronRight" />
        <span>{learner.learner_code}</span>
      </nav>

      <Card>
        <div className="row-between" style={{ alignItems: 'flex-start' }}>
          <div className="row" style={{ gap: 16 }}>
            <Avatar name={name} size="lg" />
            <div className="stack-sm" style={{ gap: 4 }}>
              <h1>{name}</h1>
              <div className="row-wrap">
                <span className="mono badge badge-navy no-dot">{learner.learner_code}</span>
                <span className="muted">{learner.job_title}</span>
              </div>
              <div className="row-wrap small muted">
                <span className="row" style={{ gap: 4 }}>
                  <Icon name="school" size={15} />
                  {learner.school_name ?? 'No school'}
                  {learner.school_emis_code ? ` (${learner.school_emis_code})` : ''}
                </span>
                <span className="row" style={{ gap: 4 }}>
                  <Icon name="mapPin" size={15} />
                  {[learner.zone_name, learner.district_name, learner.province_name].filter(Boolean).join(', ')}
                </span>
              </div>
            </div>
          </div>
          {isManager ? (
            <Button icon="edit" onClick={() => setEditing(true)}>
              Edit profile
            </Button>
          ) : null}
        </div>
        <hr className="divider" style={{ margin: '18px 0' }} />
        <dl className="kv">
          <dt>NRC / ID</dt>
          <dd className="mono">{learner.nrc}</dd>
          <dt>TS / employee no.</dt>
          <dd>{learner.employee_number ?? '—'}</dd>
          <dt>Phone</dt>
          <dd>{learner.phone ?? '—'}</dd>
          <dt>Email</dt>
          <dd>{learner.email ?? '—'}</dd>
          <dt>Qualification</dt>
          <dd>{learner.highest_education ?? '—'}</dd>
          <dt>Experience</dt>
          <dd>{learner.experience_band ?? '—'}</dd>
          <dt>Last portal sign-in</dt>
          <dd>{learner.last_portal_login_at ? formatDate(learner.last_portal_login_at) : 'Never'}</dd>
        </dl>
      </Card>

      <div className="grid-3">
        <KpiCard label="Trainings enrolled" icon="cohorts" value={transcript.length} />
        <KpiCard label="Trainings completed" icon="checkCircle" tone="green" value={completed} />
        <KpiCard label="Contact hours earned" icon="clock" tone="amber" value={hours || 0} suffix="hrs" />
      </div>

      <Card title="Training transcript" subtitle="Every cohort this learner has attended, newest first" padded={false}>
        {transcript.length === 0 ? (
          <EmptyState icon="book" title="No trainings yet" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Training</th>
                  <th>Dates</th>
                  <th>Status</th>
                  <th className="num">Attendance</th>
                  <th className="num">Pre</th>
                  <th className="num">Post</th>
                  <th className="num">Gain</th>
                  <th>Certificate</th>
                </tr>
              </thead>
              <tbody>
                {transcript.map((item) => {
                  const m = item.ledger?.milestones;

                  return (
                    <tr key={item.registration_id}>
                      <td>
                        <Link to={`/app/cohorts/${item.cohort.id}`} className="cell-title" style={{ color: 'var(--text)' }}>
                          {item.cohort.title}
                        </Link>
                        <div className="cell-sub mono">{item.cohort.cohort_code}</div>
                      </td>
                      <td className="nowrap">{formatDateRange(item.cohort.start_date, item.cohort.end_date)}</td>
                      <td>
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="num" style={{ minWidth: 120 }}>
                        <div className="stack-sm" style={{ gap: 4 }}>
                          <span>{formatPercent(m?.attendance.pct)}</span>
                          <ProgressBar value={m?.attendance.pct ?? 0} tone={m?.attendance.met ? 'green' : 'amber'} label="Attendance" />
                        </div>
                      </td>
                      <td className="num">{formatPercent(m?.pre_test.score_pct)}</td>
                      <td className="num">{formatPercent(m?.post_test.best_pct)}</td>
                      <td className="num nowrap">{item.ledger?.knowledge_gain === null ? '—' : formatGain(item.ledger?.knowledge_gain)}</td>
                      <td>
                        {m?.certificate.serial_number ? (
                          <Link to={`/verify/${m.certificate.serial_number}`} className="mono small" target="_blank">
                            {m.certificate.serial_number}
                          </Link>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <LearnerDialog
        open={editing}
        learner={learner}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          reload({ silent: true });
        }}
      />
    </>
  );
}
