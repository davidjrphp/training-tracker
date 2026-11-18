import { useEffect, useState } from 'react';
import { api, downloadExport } from '../../shared/lib/api.js';
import { fieldErrors, useApi, useDebounced } from '../../shared/lib/hooks.js';
import { PERSONA_LABELS, formatDate, formatDateTime } from '../../shared/lib/format.js';
import {
  Avatar,
  Badge,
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
  SelectInput,
  Switch,
  TextInput,
  useToast,
} from '../../shared/ui/index.jsx';
import { districtsOf, useSession } from '../workspace/session.jsx';

/* =================================================================== Schools */
export function SchoolsPage() {
  const { lookups, isAdmin, reloadLookups } = useSession();
  const [search, setSearch] = useState('');
  const [provinceId, setProvinceId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const debounced = useDebounced(search);

  useEffect(() => {
    document.title = 'Schools · Healthy Learners';
  }, []);
  useEffect(() => setPage(1), [debounced, provinceId, districtId]);

  const { data, loading, error, reload } = useApi(
    () => api.get('/schools', { search: debounced, province_id: provinceId, district_id: districtId, page, per_page: 25 }),
    [debounced, provinceId, districtId, page]
  );

  return (
    <>
      <PageHeader
        title="Schools"
        description="Master list of schools across Zambia's 10 provinces. Learners are linked to their school for reporting by province, district and zone."
        actions={
          isAdmin ? (
            <Button variant="primary" icon="plus" onClick={() => setEditing({})}>
              Add school
            </Button>
          ) : null
        }
      />

      {data?.summary ? (
        <div className="grid-3">
          <KpiCard label="Active schools" icon="school" value={data.summary.total_schools} />
          <KpiCard label="Districts covered" icon="mapPin" tone="sky" value={data.summary.districts_covered} note="of 116 districts" />
          <KpiCard label="Provinces covered" icon="layers" tone="amber" value={data.summary.provinces_covered} note="of 10 provinces" />
        </div>
      ) : null}

      {data?.items?.some((s) => String(s.emis_code ?? '').startsWith('SAMPLE-')) ? (
        <Notice tone="warning" title="Sample school list">
          The schools prefixed SAMPLE- are demonstration data. Replace them with the official school master list (EMIS codes) before go-live.
        </Notice>
      ) : null}

      <Card padded={false}>
        <div className="card-body filters">
          <TextInput className="wide" icon="search" label="Search" placeholder="School name, EMIS code or zone" value={search} onChange={(e) => setSearch(e.target.value)} />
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
            value={districtId}
            disabled={!provinceId}
            onChange={(e) => setDistrictId(e.target.value)}
            options={districtsOf(lookups, provinceId).map((d) => ({ value: d.id, label: d.name }))}
          />
        </div>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : data.items.length === 0 ? (
          <EmptyState icon="school" title="No schools found" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>Type</th>
                    <th>Zone</th>
                    <th>District / Province</th>
                    <th className="num">Learners</th>
                    {isAdmin ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((school) => (
                    <tr key={school.id}>
                      <td>
                        <div className="cell-title">{school.name}</div>
                        <div className="cell-sub mono">{school.emis_code ?? 'No EMIS code'}</div>
                      </td>
                      <td>
                        {school.school_type ?? '—'}
                        <div className="cell-sub">{school.ownership}</div>
                      </td>
                      <td>{school.zone_name ?? '—'}</td>
                      <td>
                        {school.district_name}
                        <div className="cell-sub">{school.province_name}</div>
                      </td>
                      <td className="num">{school.learner_count}</td>
                      {isAdmin ? (
                        <td className="right">
                          {Number(school.is_active) ? null : <Badge>Inactive</Badge>}
                          <Button size="sm" variant="ghost" icon="edit" aria-label={`Edit ${school.name}`} onClick={() => setEditing(school)} />
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={data.pagination} onPage={setPage} />
          </>
        )}
      </Card>

      <SchoolDialog
        open={Boolean(editing)}
        school={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload({ silent: true });
          reloadLookups();
        }}
      />
    </>
  );
}

function SchoolDialog({ open, school, onClose, onSaved }) {
  const toast = useToast();
  const { lookups } = useSession();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setErrors({});
      setForm({
        name: school?.name ?? '',
        emis_code: school?.emis_code ?? '',
        school_type: school?.school_type ?? 'Primary School',
        ownership: school?.ownership ?? 'Government',
        zone_name: school?.zone_name ?? '',
        head_teacher_name: school?.head_teacher_name ?? '',
        contact_phone: school?.contact_phone ?? '',
        province_id: school?.province_id ? String(school.province_id) : '',
        district_id: school?.district_id ? String(school.district_id) : '',
        is_active: school?.is_active === undefined ? true : Boolean(Number(school.is_active)),
      });
    }
  }, [open, school]);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event?.target ? event.target.value : event, ...(key === 'province_id' ? { district_id: '' } : {}) }));

  async function save() {
    setBusy(true);

    try {
      const response = await api.post('/schools/save', { ...form, id: school?.id });
      toast.success(response.message);
      onSaved();
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={school?.id ? 'Edit school' : 'Add school'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Save school
          </Button>
        </>
      }
    >
      <div className="stack">
        <TextInput label="School name" required value={form.name ?? ''} onChange={set('name')} error={errors.name} />
        <div className="grid-2">
          <SelectInput label="Province" required value={form.province_id ?? ''} onChange={set('province_id')} placeholder="Select" options={(lookups?.geography ?? []).map((p) => ({ value: String(p.id), label: p.name }))} />
          <SelectInput
            label="District"
            required
            value={form.district_id ?? ''}
            onChange={set('district_id')}
            disabled={!form.province_id}
            error={errors.district_id}
            placeholder="Select"
            options={districtsOf(lookups, form.province_id).map((d) => ({ value: String(d.id), label: d.name }))}
          />
          <TextInput label="EMIS code" value={form.emis_code ?? ''} onChange={set('emis_code')} error={errors.emis_code} />
          <TextInput label="Zone / cluster" value={form.zone_name ?? ''} onChange={set('zone_name')} />
          <SelectInput label="School type" value={form.school_type ?? ''} onChange={set('school_type')} error={errors.school_type} options={(lookups?.school_types ?? []).map((t) => ({ value: t, label: t }))} />
          <SelectInput label="Ownership" value={form.ownership ?? ''} onChange={set('ownership')} options={(lookups?.ownership_types ?? []).map((t) => ({ value: t, label: t }))} />
          <TextInput label="Head teacher" value={form.head_teacher_name ?? ''} onChange={set('head_teacher_name')} />
          <TextInput label="Contact phone" value={form.contact_phone ?? ''} onChange={set('contact_phone')} />
        </div>
        <Switch label="Active" checked={form.is_active} onChange={set('is_active')} />
      </div>
    </Modal>
  );
}

/* ===================================================================== Users */
export function UsersPage() {
  const { user: me } = useSession();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const debounced = useDebounced(search);

  useEffect(() => {
    document.title = 'Users & roles · Healthy Learners';
  }, []);
  useEffect(() => setPage(1), [debounced, role]);

  const { data, loading, error, reload } = useApi(() => api.get('/users', { search: debounced, role, page, per_page: 25 }), [debounced, role, page]);

  const statusTone = { active: 'green', suspended: 'amber', disabled: 'red', pending: 'grey' };

  return (
    <>
      <PageHeader
        title="Users & roles"
        description="Provision staff accounts. Learners do not need accounts. They sign in to the portal with their Learner ID and NRC."
        actions={
          <Button variant="primary" icon="userPlus" onClick={() => setEditing({})}>
            Add user
          </Button>
        }
      />

      <div className="grid-3">
        {Object.entries({
          admin: 'Full configuration, users, master data and audit trail.',
          coordinator: 'Cohorts, enrolment, assessments, dashboards and exports.',
          trainer: 'Assigned cohorts: rosters, daily attendance and results.',
        }).map(([code, text]) => (
          <div key={code} className="card card-pad stack-sm">
            <span className="row strong">
              <Icon name={code === 'admin' ? 'shield' : code === 'coordinator' ? 'chart' : 'cohorts'} size={18} />
              {PERSONA_LABELS[code]}
            </span>
            <span className="small muted">{text}</span>
          </div>
        ))}
      </div>

      <Card padded={false}>
        <div className="card-body filters">
          <TextInput className="wide" icon="search" label="Search" placeholder="Name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <SelectInput
            label="Role"
            placeholder="All roles"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            options={Object.entries(PERSONA_LABELS).map(([value, label]) => ({ value, label }))}
          />
        </div>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="num">Cohorts</th>
                    <th>Last sign-in</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="person">
                          <Avatar name={`${row.first_name} ${row.last_name}`} />
                          <div>
                            <div className="cell-title">
                              {row.first_name} {row.last_name} {row.id === me.id ? <span className="muted small">(you)</span> : null}
                            </div>
                            <div className="cell-sub">{row.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>{row.persona ? PERSONA_LABELS[row.persona] : <span className="muted">{row.role_name} (legacy)</span>}</td>
                      <td>
                        <Badge tone={statusTone[row.account_status] ?? 'grey'}>{row.account_status}</Badge>
                      </td>
                      <td className="num">{row.cohort_count}</td>
                      <td className="small muted nowrap">{row.last_login_at ? formatDateTime(row.last_login_at) : 'Never'}</td>
                      <td className="right">
                        <Button size="sm" variant="ghost" icon="edit" aria-label="Edit user" onClick={() => setEditing(row)} />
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

      <UserDialog
        open={Boolean(editing)}
        account={editing}
        jobTitles={data?.job_titles ?? []}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload({ silent: true });
        }}
      />
    </>
  );
}

function UserDialog({ open, account, jobTitles, onClose, onSaved }) {
  const toast = useToast();
  const { lookups, reloadLookups } = useSession();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const isNew = !account?.id;

  useEffect(() => {
    if (open) {
      setErrors({});
      setForm({
        first_name: account?.first_name ?? '',
        last_name: account?.last_name ?? '',
        email: account?.email ?? '',
        phone: account?.phone ?? '',
        role: account?.persona ?? 'trainer',
        account_status: account?.account_status ?? 'active',
        province_id: account?.province_id ? String(account.province_id) : '',
        job_title_id: account?.job_title_id ? String(account.job_title_id) : '',
        password: '',
      });
    }
  }, [open, account]);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function save() {
    setBusy(true);

    try {
      const response = await api.post('/users/save', { ...form, id: account?.id });
      toast.success(response.message);
      reloadLookups();
      onSaved();
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={isNew ? 'Add a staff user' : 'Edit user'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            {isNew ? 'Create user' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="grid-2">
          <TextInput label="First name" required value={form.first_name ?? ''} onChange={set('first_name')} error={errors.first_name} />
          <TextInput label="Last name" required value={form.last_name ?? ''} onChange={set('last_name')} error={errors.last_name} />
          <TextInput label="Email" type="email" required value={form.email ?? ''} onChange={set('email')} error={errors.email} className="span-2" hint="Used to sign in and for password resets." />
          <TextInput label="Phone" value={form.phone ?? ''} onChange={set('phone')} />
          <SelectInput label="Role" required value={form.role ?? ''} onChange={set('role')} error={errors.role} options={Object.entries(PERSONA_LABELS).map(([value, label]) => ({ value, label }))} />
          <SelectInput
            label="Status"
            value={form.account_status ?? ''}
            onChange={set('account_status')}
            error={errors.account_status}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'disabled', label: 'Disabled' },
            ]}
          />
          <SelectInput label="Job title" value={form.job_title_id ?? ''} onChange={set('job_title_id')} placeholder="Select" options={jobTitles.map((j) => ({ value: String(j.id), label: j.title }))} />
          <SelectInput label="Province" value={form.province_id ?? ''} onChange={set('province_id')} placeholder="National / none" options={(lookups?.geography ?? []).map((p) => ({ value: String(p.id), label: p.name }))} />
          <TextInput
            label={isNew ? 'Temporary password' : 'Reset password'}
            type="password"
            autoComplete="new-password"
            required={isNew}
            placeholder={isNew ? '' : 'Leave blank to keep the current password'}
            value={form.password ?? ''}
            onChange={set('password')}
            error={errors.password}
            className="span-2"
            hint="At least 8 characters with upper-case, lower-case and a number. Share it securely; the user can change it under My profile."
          />
        </div>
      </div>
    </Modal>
  );
}

/* ================================================================ Audit log */
export function AuditLogPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);
  const debounced = useDebounced(search);

  useEffect(() => {
    document.title = 'Audit trail · Healthy Learners';
  }, []);
  useEffect(() => setPage(1), [debounced]);

  const { data, loading, error, reload } = useApi(() => api.get('/admin/system/audit-logs', { search: debounced, page, per_page: 25 }), [debounced, page]);

  return (
    <>
      <PageHeader title="Audit trail" description="Immutable log of sign-ins, configuration changes, attendance overrides, certificate actions and exports, with who, when and why." />
      <Card padded={false}>
        <div className="card-body filters">
          <TextInput className="wide" icon="search" label="Search" placeholder="Action, entity or user" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : (data?.items ?? []).length === 0 ? (
          <EmptyState icon="list" title="No audit entries" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Record</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => (
                    <tr key={row.id} className="clickable" onClick={() => setExpanded(expanded === row.id ? null : row.id)}>
                      <td className="nowrap small">{formatDateTime(row.created_at)}</td>
                      <td>
                        {row.actor?.full_name ?? <span className="muted">System / public</span>}
                        <div className="cell-sub">{row.actor?.role_name}</div>
                      </td>
                      <td>
                        <Badge tone={/override|revoke|withdraw|cancel|delete/.test(row.action) ? 'amber' : 'navy'} dot={false}>
                          {row.action.replaceAll('_', ' ')}
                        </Badge>
                      </td>
                      <td className="small">
                        {row.entity_type.replaceAll('_', ' ')} {row.entity_id ? `#${row.entity_id}` : ''}
                      </td>
                      <td className="small" style={{ maxWidth: 380 }}>
                        {row.new_values?.reason ? <div><strong>Reason:</strong> {row.new_values.reason}</div> : null}
                        {expanded === row.id ? (
                          <pre className="mono" style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: '0.74rem' }}>
                            {JSON.stringify({ before: row.old_values, after: row.new_values }, null, 2)}
                          </pre>
                        ) : (
                          <span className="muted">Click to view changes</span>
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
    </>
  );
}

/* ================================================================== Reports */
export function ReportsPage() {
  const toast = useToast();
  const { isManager } = useSession();
  const [cohortId, setCohortId] = useState('');
  const [busy, setBusy] = useState(null);
  const cohorts = useApi(() => api.get('/cohorts', { per_page: 200 }), []);

  useEffect(() => {
    document.title = 'Reports & exports · Healthy Learners';
  }, []);

  async function run(key, path, params) {
    setBusy(key);

    try {
      const name = await downloadExport(path, params);
      toast.success(`Downloaded ${name}`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(null);
    }
  }

  const cohortReports = [
    { key: 'progress', icon: 'cohorts', title: 'Learner progress matrix', text: 'Every learner across pre-reading, daily attendance, tests, evaluations and certificate.', path: '/exports/progress' },
    { key: 'attendance', icon: 'calendar', title: 'Attendance sheet', text: 'One row per learner per training day, with check-in method and verification.', path: '/exports/attendance' },
    { key: 'items', icon: 'chart', title: 'Assessment item analysis', text: 'Percent correct for every pre- and post-test question.', path: '/exports/item-analysis' },
    { key: 'evals', icon: 'star', title: 'Evaluation summary', text: 'Anonymised averages, distributions and comments.', path: '/exports/evaluations' },
  ];

  return (
    <>
      <PageHeader title="Reports & exports" description="One-click CSV exports that open directly in Excel or Google Sheets." />

      <Card title="Cohort reports" subtitle="Choose a cohort, then download any report.">
        <div className="stack">
          <SelectInput
            label="Cohort"
            value={cohortId}
            onChange={(e) => setCohortId(e.target.value)}
            placeholder={cohorts.loading ? 'Loading…' : 'Select a cohort'}
            options={(cohorts.data?.items ?? []).map((c) => ({ value: c.id, label: `${c.cohort_code} · ${c.title}` }))}
          />
          <div className="grid-2">
            {cohortReports.map((report) => (
              <div key={report.key} className="rule" style={{ alignItems: 'center' }}>
                <span className="rule-icon">
                  <Icon name={report.icon} />
                </span>
                <div className="grow">
                  <strong>{report.title}</strong>
                  <span>{report.text}</span>
                </div>
                <Button size="sm" icon="download" disabled={!cohortId} loading={busy === report.key} onClick={() => run(report.key, report.path, { cohort_id: cohortId })}>
                  CSV
                </Button>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card title="Programme-wide reports">
        <div className="grid-2">
          <div className="rule" style={{ alignItems: 'center' }}>
            <span className="rule-icon">
              <Icon name="dashboard" />
            </span>
            <div className="grow">
              <strong>Cohort performance summary</strong>
              <span>Attendance, pre/post averages, knowledge gain and completions for every cohort. Use the dashboard export for filtered versions.</span>
            </div>
            <Button size="sm" icon="download" loading={busy === 'cohorts'} onClick={() => run('cohorts', '/exports/cohorts', {})}>
              CSV
            </Button>
          </div>
          {isManager ? (
            <div className="rule" style={{ alignItems: 'center' }}>
              <span className="rule-icon">
                <Icon name="learner" />
              </span>
              <div className="grow">
                <strong>Learner registry</strong>
                <span>All learners with IDs, contacts, schools, enrolments and completions.</span>
              </div>
              <Button size="sm" icon="download" loading={busy === 'learners'} onClick={() => run('learners', '/exports/learners', {})}>
                CSV
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      <Notice tone="info" title="Data protection">
        Exports contain personal information. Store them securely and share only with authorised staff. Every export is recorded in the audit trail.
      </Notice>
    </>
  );
}

/* ================================================================== Profile */
export function ProfilePage() {
  const toast = useToast();
  const { user, persona, setUser } = useSession();
  const [profile, setProfile] = useState({ first_name: user.first_name, last_name: user.last_name, email: user.email, phone: user.phone ?? '' });
  const [password, setPassword] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    document.title = 'My profile · Healthy Learners';
  }, []);

  async function saveProfile(event) {
    event.preventDefault();
    setBusy('profile');
    setErrors({});

    try {
      const response = await api.post('/me/profile', profile);
      toast.success(response.message);
      setUser({ ...user, ...profile, full_name: `${profile.first_name} ${profile.last_name}` });
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(null);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setBusy('password');
    setErrors({});

    try {
      const response = await api.post('/me/password', password);
      toast.success(response.message);
      setPassword({ current_password: '', password: '', password_confirmation: '' });
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="My profile" description={`${PERSONA_LABELS[persona]} · member since ${formatDate(user.created_at, 'recently')}`} />
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form onSubmit={saveProfile}>
          <Card
            title="Personal details"
            footer={
              <Button type="submit" variant="primary" loading={busy === 'profile'}>
                Save details
              </Button>
            }
          >
            <div className="grid-2">
              <TextInput label="First name" value={profile.first_name} onChange={(e) => setProfile({ ...profile, first_name: e.target.value })} error={errors.first_name} />
              <TextInput label="Last name" value={profile.last_name} onChange={(e) => setProfile({ ...profile, last_name: e.target.value })} error={errors.last_name} />
              <TextInput label="Email" type="email" className="span-2" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} error={errors.email} />
              <TextInput label="Phone" className="span-2" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
            </div>
          </Card>
        </form>
        <form onSubmit={savePassword}>
          <Card
            title="Change password"
            footer={
              <Button type="submit" variant="primary" loading={busy === 'password'}>
                Update password
              </Button>
            }
          >
            <div className="stack">
              <TextInput label="Current password" type="password" autoComplete="current-password" value={password.current_password} onChange={(e) => setPassword({ ...password, current_password: e.target.value })} error={errors.current_password} />
              <TextInput label="New password" type="password" autoComplete="new-password" value={password.password} onChange={(e) => setPassword({ ...password, password: e.target.value })} error={errors.password} hint="At least 8 characters with upper-case, lower-case and a number." />
              <TextInput label="Confirm new password" type="password" autoComplete="new-password" value={password.password_confirmation} onChange={(e) => setPassword({ ...password, password_confirmation: e.target.value })} error={errors.password_confirmation} />
            </div>
          </Card>
        </form>
      </div>
    </>
  );
}
