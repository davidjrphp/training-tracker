import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { useApi, useDebounced } from '../../shared/lib/hooks.js';
import { formatDateRange, formatDateTime } from '../../shared/lib/format.js';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  Tabs,
  TextInput,
  useToast,
} from '../../shared/ui/index.jsx';

const STATUS_TONES = { pending: 'amber', confirmed: 'green', rejected: 'red', cancelled: 'grey' };
const YES_NO = { yes: 'Yes', no: 'No' };

export function shareMessage(learner, cohort) {
  const portal = `${window.location.origin}/learn`;

  return [
    `Dear ${learner.first_name},`,
    '',
    `Your registration for "${cohort.title}" (${formatDateRange(cohort.start_date, cohort.end_date)}${cohort.venue_name ? `, ${cohort.venue_name}` : ''}) has been confirmed.`,
    '',
    `Your Learner ID: ${learner.learner_code}`,
    '',
    `Sign in at ${portal} with your Learner ID and your NRC number. Please download the pre-reading materials and complete the short pre-reading quiz before the training starts.`,
    '',
    'Healthy Learners',
  ].join('\n');
}

function ConfirmedDialog({ result, onClose }) {
  const toast = useToast();

  if (!result) {
    return null;
  }

  const message = shareMessage(result.learner, result.cohort);
  const phone = (result.learner.phone ?? '').replace(/[^\d+]/g, '');

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success('Message copied. Paste it into SMS, WhatsApp or email.');
    } catch {
      toast.error('Copy failed. Select the text and copy it manually.');
    }
  }

  return (
    <Modal
      open
      title="Registration confirmed"
      description="Share the Learner ID with the learner. Automatic SMS/email delivery will be added later."
      onClose={onClose}
      footer={
        <>
          {phone ? (
            <a className="btn" href={`sms:${phone}?body=${encodeURIComponent(message)}`}>
              <Icon name="smartphone" /> SMS
            </a>
          ) : null}
          {result.learner.email ? (
            <a className="btn" href={`mailto:${result.learner.email}?subject=${encodeURIComponent('Your Healthy Learners Learner ID')}&body=${encodeURIComponent(message)}`}>
              <Icon name="mail" /> Email
            </a>
          ) : null}
          <Button variant="primary" icon="copy" onClick={copy}>
            Copy message
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="reference-box">
          <span className="kicker">Learner ID for {result.learner.first_name} {result.learner.last_name}</span>
          <strong className="mono">{result.learner.learner_code}</strong>
          <span className="small muted">
            {result.learner.new_learner ? 'New learner profile created.' : 'Existing learner. Their profile and training history were kept.'}
          </span>
        </div>
        <div className="share-box">{message}</div>
        <span className="small muted">
          Phone {result.learner.phone ?? '—'}
          {result.learner.email ? ` · ${result.learner.email}` : ''}
        </span>
      </div>
    </Modal>
  );
}

function RequestCard({ row, showCohort, onConfirm, onReject, busy }) {
  const details = row.registration_details ?? {};

  return (
    <div className="card card-pad stack-sm" style={{ boxShadow: 'none' }}>
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="person">
          <Avatar name={`${row.first_name} ${row.last_name}`} />
          <div>
            <div className="strong">
              {row.first_name} {row.last_name}{' '}
              {row.existing_learner_code ? (
                <Badge tone="navy" dot={false}>
                  Returning learner {row.existing_learner_code}
                </Badge>
              ) : null}
            </div>
            <div className="small muted">
              {row.job_title} · {row.school_name} · {row.district_name}, {row.province_name}
            </div>
          </div>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          <Badge tone={STATUS_TONES[row.status]}>{row.status}</Badge>
          <span className="mono tiny muted">{row.reference_code}</span>
        </div>
      </div>

      <dl className="kv small" style={{ gridTemplateColumns: '120px minmax(0,1fr)', gap: '4px 12px' }}>
        <dt>NRC</dt>
        <dd className="mono">{row.nrc}</dd>
        <dt>Phone</dt>
        <dd>{row.phone ?? '—'}</dd>
        {row.email ? (
          <>
            <dt>Email</dt>
            <dd>{row.email}</dd>
          </>
        ) : null}
        <dt>Sex</dt>
        <dd style={{ textTransform: 'capitalize' }}>{row.sex}</dd>
        {row.highest_education || row.experience_band ? (
          <>
            <dt>Background</dt>
            <dd>{[row.highest_education, row.experience_band].filter(Boolean).join(' · ')}</dd>
          </>
        ) : null}
        {details.previous_shn_training || details.school_has_health_club ? (
          <>
            <dt>SHN context</dt>
            <dd>
              Prior SHN training: {YES_NO[details.previous_shn_training] ?? '—'} · Health club: {YES_NO[details.school_has_health_club] ?? '—'} · Feeding:{' '}
              {YES_NO[details.school_feeding_programme] ?? '—'}
              {details.grades_taught ? ` · ${details.grades_taught}` : ''}
            </dd>
          </>
        ) : null}
        {showCohort ? (
          <>
            <dt>Training</dt>
            <dd>
              <Link to={`/app/cohorts/${row.cohort_id}?tab=registrations`}>{row.cohort_title}</Link>{' '}
              <span className="muted">({formatDateRange(row.start_date, row.end_date)})</span>
            </dd>
          </>
        ) : null}
        <dt>Registered</dt>
        <dd>{formatDateTime(row.created_at)}</dd>
        {row.status !== 'pending' ? (
          <>
            <dt>Reviewed</dt>
            <dd>
              {formatDateTime(row.reviewed_at)} by {row.reviewed_by_name ?? '—'}
              {row.review_note ? ` · "${row.review_note}"` : ''}
              {row.learner_code && row.status === 'confirmed' ? (
                <>
                  {' · '}
                  <span className="mono strong">{row.learner_code}</span>
                </>
              ) : null}
            </dd>
          </>
        ) : null}
      </dl>

      {row.status === 'pending' ? (
        <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
          <Button size="sm" variant="ghost" icon="x" onClick={() => onReject(row)}>
            Reject
          </Button>
          <Button size="sm" variant="primary" icon="check" loading={busy === row.id} onClick={() => onConfirm(row)}>
            Confirm &amp; issue Learner ID
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Pending/decided self-registrations. Used as a page (all cohorts the user may manage)
 * and as a cohort tab (cohortId given).
 */
export function RegistrationsPanel({ cohortId, onChanged }) {
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [confirmed, setConfirmed] = useState(null);
  const debounced = useDebounced(search);

  useEffect(() => setPage(1), [status, debounced, cohortId]);

  const { data, loading, error, reload } = useApi(
    () => api.get('/registrations', { status, search: debounced, cohort_id: cohortId, page, per_page: 20 }),
    [status, debounced, cohortId, page]
  );

  async function confirm(row) {
    setBusy(row.id);

    try {
      const response = await api.post('/registrations/confirm', { id: row.id });
      toast.success(response.message);
      setConfirmed(response.data);
      reload({ silent: true });
      onChanged?.();
    } catch (confirmError) {
      toast.error(Object.values(confirmError.errors ?? {})[0] || confirmError.message);
    } finally {
      setBusy(null);
    }
  }

  async function reject(reason) {
    setBusy(rejecting.id);

    try {
      const response = await api.post('/registrations/reject', { id: rejecting.id, reason });
      toast.success(response.message);
      setRejecting(null);
      reload({ silent: true });
      onChanged?.();
    } catch (rejectError) {
      toast.error(rejectError.message);
    } finally {
      setBusy(null);
    }
  }

  const counts = data?.counts;

  return (
    <Card padded={false}>
      <div style={{ padding: '0 20px' }}>
        <Tabs
          label="Registration status"
          value={status}
          onChange={setStatus}
          tabs={[
            { id: 'pending', label: 'Awaiting confirmation', count: cohortId ? undefined : counts?.pending },
            { id: 'confirmed', label: 'Confirmed' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ]}
        />
      </div>
      <div className="card-body filters" style={{ paddingBottom: 8 }}>
        <TextInput className="wide" icon="search" label="Search" placeholder="Name, NRC, phone or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <EmptyState icon="userPlus" title={status === 'pending' ? 'No registrations waiting' : 'Nothing here yet'}>
          {status === 'pending' ? 'New self-registrations for your cohorts appear here for confirmation.' : 'Try another tab.'}
        </EmptyState>
      ) : (
        <>
          <div className="card-body stack-sm">
            {status === 'pending' ? (
              <Notice tone="info">
                Check each learner&apos;s details (NRC, school and phone) before confirming. Confirming issues their Learner ID and enrols them. Share the ID
                with the learner so they can sign in and start the pre-reading.
              </Notice>
            ) : null}
            {data.items.map((row) => (
              <RequestCard key={row.id} row={row} showCohort={!cohortId} busy={busy} onConfirm={confirm} onReject={setRejecting} />
            ))}
          </div>
          <Pagination pagination={data.pagination} onPage={setPage} />
        </>
      )}

      <ConfirmDialog
        open={Boolean(rejecting)}
        title={`Reject ${rejecting?.first_name ?? ''} ${rejecting?.last_name ?? ''}?`}
        message="The learner will see this reason when they check their registration."
        confirmLabel="Reject registration"
        tone="danger"
        requireReason
        busy={busy === rejecting?.id}
        onClose={() => setRejecting(null)}
        onConfirm={reject}
      />
      <ConfirmedDialog result={confirmed} onClose={() => setConfirmed(null)} />
    </Card>
  );
}

export function RegistrationsPage() {
  const toast = useToast();

  useEffect(() => {
    document.title = 'Registrations · Healthy Learners';
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/register`);
      toast.success('Registration link copied. Share it with schools and teachers.');
    } catch {
      toast.error('Copy failed. The link is shown below the list.');
    }
  }

  return (
    <>
      <PageHeader
        title="Learner registrations"
        description="Teachers register themselves for open trainings near their school. Confirm each registration to issue their Learner ID."
        actions={
          <Button icon="copy" onClick={copyLink}>
            Copy registration link
          </Button>
        }
      />
      <RegistrationsPanel />
      <p className="small muted">
        Public registration link: <span className="mono">{window.location.origin}/register</span> · Learners check their status at{' '}
        <span className="mono">{window.location.origin}/register/status</span>. Registration for a cohort stays open until the end of Day 1.
      </p>
    </>
  );
}
