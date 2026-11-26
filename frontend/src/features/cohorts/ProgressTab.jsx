import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadExport } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { STATUS_META, formatGain, formatPercent, formatShortDate } from '../../shared/lib/format.js';
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, Icon, Loading, SelectInput, StatusBadge, TextInput, useToast } from '../../shared/ui/index.jsx';
import { EnrollDialog } from './EnrollDialog.jsx';

/** One coloured cell; every state carries an icon/letter + tooltip so meaning never relies on colour alone. */
function Cell({ tone, icon, text, title }) {
  return (
    <span className={`mcell m-${tone}`} title={title}>
      {icon ? <Icon name={icon} /> : text}
    </span>
  );
}

function milestoneCell(kind, milestone) {
  if (!milestone) {
    return <Cell tone="na" text="–" title="Not applicable" />;
  }

  switch (kind) {
    case 'prereading':
      return milestone.state === 'done' ? (
        <Cell tone="done" text={milestone.quiz_score !== null && milestone.quiz_score !== undefined ? `${Math.round(milestone.quiz_score)}` : undefined} icon={milestone.quiz_score !== null && milestone.quiz_score !== undefined ? undefined : 'check'} title={milestone.quiz_score !== null && milestone.quiz_score !== undefined ? `Pre-reading confirmed · quiz ${milestone.quiz_score}%` : 'Pre-reading confirmed'} />
      ) : milestone.state === 'not_required' ? (
        <Cell tone="na" text="–" title="No pre-reading" />
      ) : (
        <Cell tone={(milestone.mandatory_opened ?? milestone.opened) > 0 ? 'pending' : 'none'} text={`${milestone.mandatory_opened ?? milestone.opened}/${milestone.mandatory_total ?? milestone.total}`} title={`${milestone.mandatory_opened ?? 0} of ${milestone.mandatory_total ?? 0} mandatory files downloaded${milestone.quiz_state === 'available' ? ' · quiz not taken yet' : ''}`} />
      );
    case 'pre_test':
      return milestone.state === 'done' ? (
        <Cell tone="done" text={`${Math.round(milestone.score_pct)}`} title={`Pre-test ${milestone.score_pct}%`} />
      ) : milestone.state === 'closed' ? (
        <Cell tone="fail" icon="x" title="Missed - closed when Day 1 began" />
      ) : milestone.state === 'not_configured' ? (
        <Cell tone="na" text="–" title="No pre-test" />
      ) : (
        <Cell tone="open" icon="clock" title="Open, not taken yet" />
      );
    case 'post_test':
      if (milestone.state === 'not_configured') {
        return <Cell tone="na" text="–" title="No post-test" />;
      }

      if (milestone.best_pct !== null && milestone.best_pct !== undefined) {
        return (
          <Cell
            tone={milestone.state === 'passed' ? 'done' : milestone.state === 'failed' ? 'fail' : 'pending'}
            text={`${Math.round(milestone.best_pct)}`}
            title={`Best ${milestone.best_pct}% · ${milestone.attempts_used}/${milestone.attempts_max} attempts`}
          />
        );
      }

      return milestone.state === 'locked' ? <Cell tone="none" icon="lock" title={milestone.lock_reason} /> : <Cell tone="open" icon="clock" title="Open, not taken yet" />;
    case 'eval':
      return milestone.state === 'done' ? (
        <Cell tone="done" icon="check" title="Submitted" />
      ) : milestone.state === 'not_required' ? (
        <Cell tone="na" text="–" title="Not required" />
      ) : milestone.state === 'available' ? (
        <Cell tone="pending" text={milestone.required ? `${milestone.completed}/${milestone.required}` : '…'} title="Open, awaiting submission" />
      ) : (
        <Cell tone="none" icon="lock" title="Unlocks after passing the post-test" />
      );
    case 'certificate':
      return milestone.state === 'issued' ? (
        <Cell tone="done" icon="award" title={`Issued · ${milestone.serial_number}`} />
      ) : milestone.state === 'revoked' ? (
        <Cell tone="fail" icon="x" title="Revoked" />
      ) : (
        <Cell tone="none" icon="lock" title="Locked" />
      );
    default:
      return null;
  }
}

function attendanceCell(status, isFuture) {
  if (!status) {
    return isFuture ? <Cell tone="na" text="·" title="Upcoming day" /> : <Cell tone="none" text="–" title="Not marked" />;
  }

  const map = {
    present: ['done', 'P', 'Present'],
    late: ['pending', 'L', 'Late'],
    absent: ['fail', 'A', 'Absent'],
    excused: ['none', 'E', 'Excused'],
    pending: ['open', '?', 'Self check-in awaiting verification'],
  };
  const [tone, text, title] = map[status] ?? ['none', '–', status];

  return <Cell tone={tone} text={text} title={title} />;
}

export function ProgressTab({ cohort, canManage, onChanged }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useApi(() => api.get('/cohorts/progress', { id: cohort.id }), [cohort.id]);
  const today = new Date().toISOString().slice(0, 10);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();

    return (data?.learners ?? []).filter((row) => {
      if (status && row.ledger?.status !== status) {
        return false;
      }

      return !term || `${row.name} ${row.learner_code} ${row.school_name ?? ''}`.toLowerCase().includes(term);
    });
  }, [data, search, status]);

  async function withdraw(reason) {
    setBusy(true);

    try {
      const response = await api.post('/cohorts/withdraw', { registration_id: withdrawing.registration_id, reason });
      toast.success(response.message);
      setWithdrawing(null);
      reload({ silent: true });
      onChanged?.();
    } catch (withdrawError) {
      toast.error(withdrawError.message);
    } finally {
      setBusy(false);
    }
  }

  async function exportMatrix() {
    try {
      const name = await downloadExport('/exports/progress', { cohort_id: cohort.id });
      toast.success(`Downloaded ${name}`);
    } catch (exportError) {
      toast.error(exportError.message);
    }
  }

  if (loading && !data) {
    return <Loading label="Building the progress matrix…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  const days = data.days;

  return (
    <Card
      padded={false}
      title="Learner progress matrix"
      subtitle="Every learner across every milestone. Hover a cell for details."
      actions={
        <>
          <Button icon="download" size="sm" onClick={exportMatrix}>
            Export
          </Button>
          {canManage && !['completed', 'cancelled'].includes(cohort.status) ? (
            <Button icon="userPlus" size="sm" variant="primary" onClick={() => setEnrolOpen(true)}>
              Enrol learners
            </Button>
          ) : null}
        </>
      }
    >
      <div className="card-body filters" style={{ paddingBottom: 12 }}>
        <TextInput className="wide" icon="search" label="Search" placeholder="Name, Learner ID or school" value={search} onChange={(e) => setSearch(e.target.value)} />
        <SelectInput
          label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="All statuses"
          options={Object.entries(STATUS_META).map(([value, meta]) => ({ value, label: meta.label }))}
        />
      </div>
      <div className="card-body legend" style={{ paddingTop: 0 }}>
        <span><Cell tone="done" icon="check" /> Done / passed</span>
        <span><Cell tone="pending" text="L" /> Partial / late</span>
        <span><Cell tone="open" icon="clock" /> Open</span>
        <span><Cell tone="fail" text="A" /> Absent / failed</span>
        <span><Cell tone="none" icon="lock" /> Locked</span>
      </div>

      {data.learners.length === 0 ? (
        <EmptyState
          icon="userPlus"
          title="No learners enrolled yet"
          action={canManage ? <Button variant="primary" icon="userPlus" onClick={() => setEnrolOpen(true)}>Enrol learners</Button> : null}
        >
          Enrol teachers individually, or register new learners as their registration forms arrive.
        </EmptyState>
      ) : (
        <div className="table-wrap" style={{ maxHeight: '70vh' }}>
          <table className="table matrix">
            <thead>
              <tr>
                <th className="sticky">Learner</th>
                <th>Status</th>
                <th className="center">Pre-read</th>
                {days.map((day) => (
                  <th key={day.day_number} className="center" title={formatShortDate(day.session_date)}>
                    D{day.day_number}
                  </th>
                ))}
                <th className="num">Attend.</th>
                <th className="center">Pre</th>
                <th className="center">Post</th>
                <th className="num">Gain</th>
                <th className="center">Trainer eval</th>
                <th className="center">Training eval</th>
                <th className="center">Cert.</th>
                {canManage ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const m = row.ledger?.milestones;

                return (
                  <tr key={row.registration_id}>
                    <td className="sticky">
                      <Link to={`/app/learners/${row.learner_id}`} className="cell-title" style={{ color: 'var(--text)' }}>
                        {row.name}
                      </Link>
                      <div className="cell-sub">
                        <span className="mono">{row.learner_code}</span> · {row.school_name}
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={row.ledger?.status} />
                    </td>
                    <td className="center">{milestoneCell('prereading', m?.prereading)}</td>
                    {days.map((day) => (
                      <td key={day.day_number} className="center">
                        {attendanceCell(m?.attendance.by_day[day.day_number], day.session_date > today)}
                      </td>
                    ))}
                    <td className="num">
                      <span className={m?.attendance.met ? 'text-success strong' : ''}>{formatPercent(m?.attendance.pct)}</span>
                    </td>
                    <td className="center">{milestoneCell('pre_test', m?.pre_test)}</td>
                    <td className="center">{milestoneCell('post_test', m?.post_test)}</td>
                    <td className="num nowrap">{row.ledger?.knowledge_gain === null ? '—' : formatGain(row.ledger?.knowledge_gain)}</td>
                    <td className="center">{milestoneCell('eval', m?.trainer_eval)}</td>
                    <td className="center">{milestoneCell('eval', m?.training_eval)}</td>
                    <td className="center">{milestoneCell('certificate', m?.certificate)}</td>
                    {canManage ? (
                      <td className="right">
                        {row.ledger?.status !== 'withdrawn' ? (
                          <Button size="sm" variant="ghost" icon="x" title="Withdraw learner" aria-label={`Withdraw ${row.name}`} onClick={() => setWithdrawing(row)} />
                        ) : (
                          <span className="small muted" title={row.withdrawn_reason}>Withdrawn</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <EnrollDialog
        open={enrolOpen}
        cohort={cohort}
        onClose={() => setEnrolOpen(false)}
        onEnrolled={() => {
          reload({ silent: true });
          onChanged?.();
        }}
      />
      <ConfirmDialog
        open={Boolean(withdrawing)}
        title={`Withdraw ${withdrawing?.name ?? ''}?`}
        message="The learner's records are kept, but they will no longer count towards this cohort's completion figures."
        confirmLabel="Withdraw learner"
        tone="danger"
        requireReason
        busy={busy}
        onClose={() => setWithdrawing(null)}
        onConfirm={withdraw}
      />
    </Card>
  );
}
