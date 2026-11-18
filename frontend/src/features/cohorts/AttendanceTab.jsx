import { useEffect, useMemo, useState } from 'react';
import { api, downloadExport } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { formatShortDate, formatWeekday } from '../../shared/lib/format.js';
import { Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Icon, Loading, Notice, useToast } from '../../shared/ui/index.jsx';

const OPTIONS = [
  { value: 'present', label: 'Present' },
  { value: 'late', label: 'Late' },
  { value: 'absent', label: 'Absent' },
  { value: 'excused', label: 'Excused' },
];

export function checkInUrl(cohortCode, pin) {
  return `${window.location.origin}/learn/check-in?cohort=${encodeURIComponent(cohortCode)}&pin=${pin}`;
}

function PinPanel({ cohort, day, onIssued }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(null);

  useEffect(() => {
    let active = true;

    if (!day.pin) {
      setQr(null);

      return undefined;
    }

    import('qrcode').then(({ default: QRCode }) =>
      QRCode.toDataURL(checkInUrl(cohort.cohort_code, day.pin), { margin: 1, width: 336, color: { dark: '#0b2554', light: '#ffffff' } })
        .then((url) => active && setQr(url))
        .catch(() => {})
    );

    return () => {
      active = false;
    };
  }, [cohort.cohort_code, day.pin]);

  async function issue() {
    setBusy(true);

    try {
      const response = await api.post('/cohorts/attendance/pin', { cohort_id: cohort.id, day_number: day.day_number });
      toast.success(response.message);
      onIssued();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!cohort.self_checkin_enabled) {
    return <Notice tone="info">Self check-in is switched off for this cohort. Use the roll call.</Notice>;
  }

  if (!day.is_today) {
    return <Notice tone="info">A check-in PIN can be issued on the training day itself. Use roll call for past days.</Notice>;
  }

  if (!day.pin) {
    return (
      <div className="pin-display">
        <Icon name="qr" size={40} />
        <div>
          <strong>Learner self check-in</strong>
          <p style={{ color: '#c9d6ee', fontSize: '0.86rem', marginTop: 4 }}>Display a PIN and QR code. Learners check in from their phones; you verify.</p>
        </div>
        <Button variant="accent" icon="key" loading={busy} onClick={issue} disabled={cohort.status !== 'scheduled'}>
          Open check-in for Day {day.day_number}
        </Button>
        {cohort.status !== 'scheduled' ? <span className="small" style={{ color: '#c9d6ee' }}>Publish the cohort first.</span> : null}
      </div>
    );
  }

  return (
    <div className="pin-display">
      <span className="small" style={{ color: '#c9d6ee' }}>
        Day {day.day_number} check-in PIN · valid until midnight
      </span>
      <div className="pin-digits" aria-label={`PIN ${day.pin.split('').join(' ')}`}>
        {day.pin}
      </div>
      {qr ? (
        <div className="pin-qr">
          <img src={qr} alt="QR code that opens the learner check-in page" />
        </div>
      ) : null}
      <span className="small" style={{ color: '#c9d6ee' }}>
        Scan, or open the learner portal → today&apos;s training → Check in
      </span>
      <Button variant="soft" size="sm" icon="refresh" loading={busy} onClick={issue}>
        Rotate PIN
      </Button>
    </div>
  );
}

export function AttendanceTab({ cohort, onChanged }) {
  const toast = useToast();
  const [dayNumber, setDayNumber] = useState(0);
  const [marks, setMarks] = useState({});
  const [saving, setSaving] = useState(false);
  const [reasonPrompt, setReasonPrompt] = useState(null);
  const { data, loading, error, reload } = useApi(() => api.get('/cohorts/attendance', { cohort_id: cohort.id, day_number: dayNumber || undefined }), [cohort.id, dayNumber]);

  useEffect(() => setMarks({}), [data?.day?.day_number]);

  const roster = data?.roster ?? [];
  const day = data?.day;
  const pending = roster.filter((row) => row.verification_status === 'pending');
  const changed = useMemo(() => Object.entries(marks).filter(([id, status]) => roster.find((row) => String(row.registration_id) === id)?.status !== status || roster.find((row) => String(row.registration_id) === id)?.verification_status === 'pending'), [marks, roster]);

  async function save(reason) {
    setSaving(true);

    try {
      const response = await api.post('/cohorts/attendance/mark', {
        cohort_id: cohort.id,
        day_number: day.day_number,
        marks: changed.map(([registrationId, status]) => ({ registration_id: Number(registrationId), status })),
        reason,
      });
      toast.success(response.message);
      setReasonPrompt(null);
      setMarks({});
      reload({ silent: true });
      onChanged?.();
    } catch (saveError) {
      if (saveError.errors?.reason && !reason) {
        setReasonPrompt({ count: Number(saveError.errors.override_count || 1) });
      } else {
        toast.error(saveError.message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function verify(ids, decision) {
    try {
      const response = await api.post('/cohorts/attendance/verify', { cohort_id: cohort.id, day_number: day.day_number, registration_ids: ids, decision });
      toast.success(response.message);
      reload({ silent: true });
      onChanged?.();
    } catch (verifyError) {
      toast.error(verifyError.message);
    }
  }

  function markAll(status) {
    setMarks(Object.fromEntries(roster.filter((row) => !row.status).map((row) => [String(row.registration_id), status])));
  }

  if (loading && !data) {
    return <Loading label="Loading the attendance register…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  if (!day) {
    return (
      <Card>
        <EmptyState icon="calendar" title="No training days scheduled">Edit the cohort to add its schedule.</EmptyState>
      </Card>
    );
  }

  const unmarked = roster.filter((row) => !row.status).length;

  return (
    <div className="stack">
      <div className="day-strip" role="group" aria-label="Training days">
        {data.days.map((item) => {
          const total = roster.length || 1;

          return (
            <button
              key={item.day_number}
              type="button"
              className={`day-pill ${item.session_date === new Date().toISOString().slice(0, 10) ? 'today' : ''}`}
              aria-pressed={item.day_number === day.day_number}
              onClick={() => setDayNumber(item.day_number)}
            >
              <strong>Day {item.day_number}</strong>
              <span>
                {formatWeekday(item.session_date)} {formatShortDate(item.session_date)}
              </span>
              <span>
                {item.present} present{item.pending ? ` · ${item.pending} pending` : ''}
              </span>
              <span className="day-meter">
                <i style={{ width: `${(item.present / total) * 100}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="split-2-1">
        <Card
          padded={false}
          title={`Day ${day.day_number} roll call`}
          subtitle={`${formatWeekday(day.session_date)} ${formatShortDate(day.session_date)} · ${roster.length} learners${unmarked ? ` · ${unmarked} not marked` : ''}`}
          actions={
            <>
              <Button size="sm" icon="download" onClick={() => downloadExport('/exports/attendance', { cohort_id: cohort.id }).catch((e) => toast.error(e.message))}>
                Sheet
              </Button>
              {!day.is_future && unmarked > 0 ? (
                <Button size="sm" variant="soft" icon="check" onClick={() => markAll('present')}>
                  Mark unmarked present
                </Button>
              ) : null}
            </>
          }
          footer={
            !day.is_future ? (
              <>
                <span className="small muted grow">{changed.length ? `${changed.length} unsaved change${changed.length === 1 ? '' : 's'}` : 'All changes saved'}</span>
                <Button variant="primary" icon="check" disabled={!changed.length} loading={saving} onClick={() => save()}>
                  Save attendance
                </Button>
              </>
            ) : null
          }
        >
          {day.is_future ? (
            <div className="card-body">
              <Notice tone="info">This day has not happened yet. Attendance can be recorded from {formatShortDate(day.session_date)}.</Notice>
            </div>
          ) : null}
          {pending.length > 0 ? (
            <div className="card-body" style={{ paddingBottom: 0 }}>
              <Notice tone="warning" title={`${pending.length} self check-in${pending.length === 1 ? '' : 's'} to verify`}>
                <div className="row-wrap" style={{ marginTop: 8 }}>
                  <Button size="sm" variant="primary" icon="check" onClick={() => verify(pending.map((row) => row.registration_id), 'approve')}>
                    Verify all
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => verify(pending.map((row) => row.registration_id), 'reject')}>
                    Reject all
                  </Button>
                </div>
              </Notice>
            </div>
          ) : null}
          {roster.length === 0 ? (
            <EmptyState icon="userPlus" title="No learners enrolled">Enrol learners from the Learners &amp; progress tab.</EmptyState>
          ) : (
            <div className="roll">
              {roster.map((row) => {
                const current = marks[String(row.registration_id)] ?? row.status;

                return (
                  <div className="roll-row" key={row.registration_id}>
                    <div className="person">
                      <Avatar name={row.name} />
                      <div style={{ minWidth: 0 }}>
                        <div className="strong">{row.name}</div>
                        <div className="small muted row-wrap" style={{ gap: 6 }}>
                          <span className="mono">{row.learner_code}</span>
                          {row.check_in_method === 'self_check_in' ? (
                            <Badge tone={row.verification_status === 'pending' ? 'sky' : row.verification_status === 'rejected' ? 'red' : 'green'}>
                              {row.verification_status === 'pending' ? 'Self check-in · verify' : row.verification_status === 'rejected' ? 'Check-in rejected' : 'Self check-in'}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      {row.verification_status === 'pending' ? (
                        <Button size="sm" variant="soft" icon="check" onClick={() => verify([row.registration_id], 'approve')}>
                          Verify
                        </Button>
                      ) : null}
                      <div className="roll-actions" role="radiogroup" aria-label={`Attendance for ${row.name}`}>
                        {OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={current === option.value}
                            data-active={current === option.value ? option.value : undefined}
                            disabled={day.is_future}
                            onClick={() => setMarks((m) => ({ ...m, [String(row.registration_id)]: option.value }))}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <PinPanel cohort={data.cohort} day={day} onIssued={() => reload({ silent: true })} />
      </div>

      <ConfirmDialog
        open={Boolean(reasonPrompt)}
        title="Reason for changing recorded attendance"
        message={`${reasonPrompt?.count ?? 1} learner(s) already had verified attendance for this day. Changes to recorded attendance are logged with your name, the time and this reason.`}
        confirmLabel="Save with reason"
        requireReason
        busy={saving}
        onClose={() => setReasonPrompt(null)}
        onConfirm={(reason) => save(reason)}
      />
    </div>
  );
}
