import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { ATTENDANCE_META, formatDate, formatDateRange, formatDateTime, formatPercent, formatShortDate, formatWeekday } from '../../shared/lib/format.js';
import { Badge, Button, ErrorState, Icon, Loading, Notice, ProgressBar, StatusBadge, useToast } from '../../shared/ui/index.jsx';
import { usePortal } from './PortalLayout.jsx';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

function Step({ state, icon, title, badge, children }) {
  const done = state === 'done';

  return (
    <div className={`step ${state}`}>
      <span className="step-dot">
        <Icon name={done ? 'check' : state === 'blocked' ? 'x' : icon} />
      </span>
      <div className="step-card">
        <div className="step-title">
          <h3>{title}</h3>
          {badge}
        </div>
        {children}
      </div>
    </div>
  );
}

export function CheckInForm({ registrationId, dayNumber, initialPin = '', onDone }) {
  const toast = useToast();
  const [pin, setPin] = useState(initialPin);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event?.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await api.post('/learner/check-in', { registration_id: registrationId, pin });
      toast.success(response.message);
      onDone?.();
    } catch (checkInError) {
      setError(checkInError.errors?.pin || checkInError.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialPin && initialPin.length === 6) {
      submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form onSubmit={submit} className="stack-sm">
      <label className="field-label" htmlFor="pin">
        Day {dayNumber} check-in PIN
      </label>
      <div className="row">
        <input
          id="pin"
          className="input"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="6-digit PIN"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          style={{ fontSize: '1.3rem', letterSpacing: '0.3em', textAlign: 'center', fontWeight: 700 }}
        />
        <Button type="submit" variant="accent" loading={busy} disabled={pin.length !== 6}>
          Check in
        </Button>
      </div>
      {error ? <span className="field-error">{error}</span> : <span className="field-hint">Your facilitator displays today&apos;s PIN and QR code.</span>}
    </form>
  );
}

export function PortalEnrolmentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const portal = usePortal();
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useApi(() => api.get('/learner/enrolment', { id }), [id]);

  useEffect(() => {
    if (data?.cohort) {
      document.title = `${data.cohort.title} · Healthy Learners`;
    }
  }, [data]);

  if (loading && !data) {
    return <Loading label="Loading your training…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  const { cohort, ledger, resources, trainers, days, check_in: checkIn } = data;
  const m = ledger.milestones;
  const next = data.next_step?.key;
  const stepState = (key, done, blocked = false) => (done ? 'done' : blocked ? 'blocked' : next === key ? 'current' : '');

  function logOpen(resourceId) {
    // Fire-and-forget: the link itself opens synchronously so pop-up blockers do not interfere.
    api
      .post('/learner/resource-open', { registration_id: Number(id), resource_id: resourceId })
      .then(() => reload({ silent: true }))
      .catch(() => {});
  }

  async function acknowledge() {
    setBusy(true);

    try {
      const response = await api.post('/learner/acknowledge', { registration_id: Number(id) });
      toast.success(response.message);
      reload({ silent: true });
      portal.refresh();
    } catch (ackError) {
      toast.error(ackError.message);
    } finally {
      setBusy(false);
    }
  }

  const unopenedMandatory = resources.filter((r) => r.is_mandatory && !r.opened).length;

  return (
    <>
      <Link to="/learn/home" className="row small" style={{ gap: 4 }}>
        <Icon name="arrowLeft" size={16} /> My trainings
      </Link>

      <section className="portal-hero">
        <div className="row-wrap" style={{ position: 'relative', zIndex: 1 }}>
          <StatusBadge status={ledger.status} />
          <span className="mono small" style={{ color: '#dbe9f8' }}>
            {cohort.cohort_code}
          </span>
        </div>
        <h1>{cohort.title}</h1>
        <p>
          {formatDateRange(cohort.start_date, cohort.end_date)} · starts {cohort.daily_start_time}
          {cohort.venue_name ? ` · ${cohort.venue_name}` : ''}
        </p>
      </section>

      {ledger.status === 'completed' ? (
        <Notice tone="success" title="Congratulations, you completed this training!">
          Your certificate is ready to download below.
        </Notice>
      ) : null}

      <div className="journey">
        {/* 1. Pre-reading */}
        {m.prereading.state !== 'not_required' ? (
          <Step
            state={stepState('prereading', m.prereading.state === 'done')}
            icon="book"
            title="Pre-reading"
            badge={
              m.prereading.state === 'done' ? (
                <Badge tone="green">
                  Confirmed {formatShortDate(m.prereading.acknowledged_at)}
                  {m.prereading.quiz_score !== null && m.prereading.quiz_score !== undefined ? ` · quiz ${formatPercent(m.prereading.quiz_score)}` : ''}
                </Badge>
              ) : (
                <Badge tone="amber">{`${m.prereading.mandatory_opened ?? 0}/${m.prereading.mandatory_total ?? 0} downloaded`}</Badge>
              )
            }
          >
            {m.prereading.state !== 'done' ? (
              <p className="small muted">
                Download and study these materials before Day 1 ({formatShortDate(cohort.start_date)}).
                {m.prereading.quiz_state !== 'not_configured' ? ' When you have downloaded every mandatory file, take the short quiz to confirm your reading.' : ''}
              </p>
            ) : null}
            <div className="stack-sm">
              {resources.map((resource) =>
                resource.has_file ? (
                  <a
                    key={resource.id}
                    href={`${API_BASE}/learner/resource-file?registration_id=${id}&resource_id=${resource.id}`}
                    download
                    onClick={() => setTimeout(() => reload({ silent: true }), 2500)}
                    className="choice"
                    style={{ textDecoration: 'none', color: 'inherit' }}
                  >
                    <Icon name={resource.resource_type === 'video' ? 'video' : 'file'} size={20} />
                    <span className="grow">
                      {resource.title}
                      <span className="small muted">
                        {' '}
                        · {resource.is_mandatory ? 'Mandatory' : 'Optional'}
                        {resource.file_size ? ` · ${resource.file_size > 1048576 ? `${(resource.file_size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(resource.file_size / 1024))} KB`}` : ''}
                      </span>
                    </span>
                    {resource.opened ? <Icon name="checkCircle" size={18} style={{ color: 'var(--green-600)' }} /> : <Icon name="download" size={18} />}
                  </a>
                ) : (
                  <a
                    key={resource.id}
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => logOpen(resource.id)}
                    className="choice"
                    style={{ textDecoration: 'none', color: 'inherit' }}
                  >
                    <Icon name={resource.resource_type === 'folder' ? 'folder' : 'link'} size={20} />
                    <span className="grow">
                      {resource.title}
                      <span className="small muted"> · {resource.is_mandatory ? 'Mandatory' : 'Optional'}</span>
                    </span>
                    {resource.opened ? <Icon name="checkCircle" size={18} style={{ color: 'var(--green-600)' }} /> : <Icon name="external" size={18} />}
                  </a>
                )
              )}
            </div>
            {m.prereading.state !== 'done' && m.prereading.quiz_state !== 'not_configured' ? (
              <div className="stack-sm">
                <Button variant="accent" icon="play" disabled={m.prereading.quiz_state !== 'available'} onClick={() => navigate(`/learn/training/${id}/test/prereading`)}>
                  Take the pre-reading quiz
                </Button>
                {m.prereading.quiz_state !== 'available' ? (
                  <span className="field-hint">Download the {unopenedMandatory} remaining mandatory file(s) first.</span>
                ) : (
                  <span className="field-hint">Short quiz on the materials. Completing it confirms your pre-reading.</span>
                )}
              </div>
            ) : null}
            {m.prereading.state !== 'done' && m.prereading.quiz_state === 'not_configured' ? (
              <div className="stack-sm">
                <label className="check">
                  <input type="checkbox" checked={ack} disabled={unopenedMandatory > 0} onChange={(e) => setAck(e.target.checked)} />
                  I confirm I have reviewed the pre-reading materials.
                </label>
                {unopenedMandatory > 0 ? <span className="field-hint">Open the {unopenedMandatory} remaining mandatory item(s) first.</span> : null}
                <Button variant="primary" disabled={!ack} loading={busy} onClick={acknowledge}>
                  Confirm pre-reading
                </Button>
              </div>
            ) : null}
          </Step>
        ) : null}

        {/* 2. Pre-test */}
        {m.pre_test.state !== 'not_configured' ? (
          <Step
            state={stepState('pre_test', m.pre_test.state === 'done', m.pre_test.state === 'closed')}
            icon="clipboard"
            title="Pre-test"
            badge={m.pre_test.state === 'done' ? <Badge tone="green">Score {formatPercent(m.pre_test.score_pct)}</Badge> : null}
          >
            {m.pre_test.state === 'available' ? (
              <>
                <p className="small muted">
                  Measures what you know before the training. It does not affect your certificate.
                  {m.pre_test.closes_at ? ` Closes ${formatDateTime(m.pre_test.closes_at)}.` : ''}
                </p>
                <Button variant="accent" icon="play" onClick={() => navigate(`/learn/training/${id}/test/pre`)}>
                  Start pre-test
                </Button>
              </>
            ) : m.pre_test.state === 'done' ? (
              <p className="small muted">Submitted {formatDateTime(m.pre_test.submitted_at)}.</p>
            ) : m.pre_test.state === 'closed' ? (
              <p className="small muted">The pre-test closed when Day 1 instruction began.</p>
            ) : (
              <p className="small muted">Opens when the cohort is published.</p>
            )}
          </Step>
        ) : null}

        {/* 3. Attendance */}
        <Step
          state={stepState('attendance', m.attendance.met && m.attendance.days_attended === m.attendance.days_total, false)}
          icon="calendar"
          title="Daily attendance"
          badge={<Badge tone={m.attendance.met ? 'green' : 'grey'}>{`${m.attendance.days_attended}/${m.attendance.days_total} days · need ${m.attendance.required_pct}%`}</Badge>}
        >
          <ProgressBar value={m.attendance.pct} tone={m.attendance.met ? 'green' : 'amber'} label="Attendance" />
          <div className="row-wrap" style={{ gap: 6 }}>
            {days.map((day) => {
              const status = m.attendance.by_day[day.day_number];
              const meta = status ? ATTENDANCE_META[status] : null;

              return (
                <span key={day.day_number} className="chip" title={meta?.label ?? 'Not marked'}>
                  <strong>D{day.day_number}</strong> {formatWeekday(day.session_date)} {formatShortDate(day.session_date)}
                  {meta ? <Badge tone={meta.tone}>{meta.label}</Badge> : <span className="muted">–</span>}
                </span>
              );
            })}
          </div>
          {checkIn.today_is_session && checkIn.enabled ? (
            checkIn.record ? (
              <Notice tone={checkIn.record.verification_status === 'pending' ? 'info' : 'success'}>
                {checkIn.record.verification_status === 'pending'
                  ? `You checked in for Day ${checkIn.day_number}. Awaiting your facilitator's verification.`
                  : `Your attendance for Day ${checkIn.day_number} is recorded.`}
              </Notice>
            ) : checkIn.pin_open ? (
              <CheckInForm registrationId={Number(id)} dayNumber={checkIn.day_number} onDone={() => reload({ silent: true })} />
            ) : (
              <Notice tone="info">Today is Day {checkIn.day_number}. Check-in opens when your facilitator displays the PIN.</Notice>
            )
          ) : null}
        </Step>

        {/* 4. Post-test */}
        {m.post_test.state !== 'not_configured' ? (
          <Step
            state={stepState('post_test', m.post_test.state === 'passed', m.post_test.state === 'failed')}
            icon="target"
            title="Post-test"
            badge={
              m.post_test.best_pct !== null ? (
                <Badge tone={m.post_test.state === 'passed' ? 'green' : 'amber'}>Best {formatPercent(m.post_test.best_pct)}</Badge>
              ) : (
                <Badge>Pass mark {m.post_test.pass_mark}%</Badge>
              )
            }
          >
            {m.post_test.state === 'locked' ? (
              <p className="small muted row" style={{ gap: 6 }}>
                <Icon name="lock" size={15} /> {m.post_test.lock_reason}
              </p>
            ) : m.post_test.state === 'passed' ? (
              <p className="small muted">You passed. Well done! Evaluations are now open.</p>
            ) : m.post_test.state === 'failed' ? (
              <p className="small muted">You have used all {m.post_test.attempts_max} attempts. Please speak to your coordinator.</p>
            ) : (
              <>
                <p className="small muted">
                  Pass mark {m.post_test.pass_mark}% · attempt {m.post_test.attempts_used + 1} of {m.post_test.attempts_max}
                  {cohort.rules.test_time_limit_minutes ? ` · ${cohort.rules.test_time_limit_minutes} minutes` : ''}
                </p>
                <Button variant="accent" icon="play" onClick={() => navigate(`/learn/training/${id}/test/post`)}>
                  {m.post_test.state === 'retake_available' ? 'Retake post-test' : 'Start post-test'}
                </Button>
              </>
            )}
          </Step>
        ) : null}

        {/* 5. Evaluations */}
        {m.trainer_eval.state !== 'not_required' || m.training_eval.state !== 'not_required' ? (
          <Step
            state={stepState(next === 'trainer_eval' ? 'trainer_eval' : 'training_eval', ['done', 'not_required'].includes(m.trainer_eval.state) && ['done', 'not_required'].includes(m.training_eval.state))}
            icon="star"
            title="Evaluations"
            badge={<Badge tone="sky">Anonymous</Badge>}
          >
            {m.trainer_eval.state === 'locked' && m.training_eval.state === 'locked' ? (
              <p className="small muted row" style={{ gap: 6 }}>
                <Icon name="lock" size={15} /> Open after you pass the post-test.
              </p>
            ) : (
              <div className="stack-sm">
                {m.trainer_eval.state !== 'not_required'
                  ? trainers.map((trainer) => (
                      <div key={trainer.id} className="choice" style={{ cursor: 'default' }}>
                        <Icon name="learner" size={20} />
                        <span className="grow">
                          Rate <strong>{trainer.name}</strong>
                          {trainer.is_lead ? <span className="small muted"> · lead facilitator</span> : null}
                        </span>
                        {trainer.evaluated ? (
                          <Badge tone="green">Done</Badge>
                        ) : (
                          <Button size="sm" variant="primary" disabled={m.trainer_eval.state === 'locked'} onClick={() => navigate(`/learn/training/${id}/evaluate/trainer/${trainer.id}`)}>
                            Evaluate
                          </Button>
                        )}
                      </div>
                    ))
                  : null}
                {m.training_eval.state !== 'not_required' ? (
                  <div className="choice" style={{ cursor: 'default' }}>
                    <Icon name="star" size={20} />
                    <span className="grow">Rate the training</span>
                    {m.training_eval.state === 'done' ? (
                      <Badge tone="green">Done</Badge>
                    ) : (
                      <Button size="sm" variant="primary" disabled={m.training_eval.state === 'locked'} onClick={() => navigate(`/learn/training/${id}/evaluate/training`)}>
                        Evaluate
                      </Button>
                    )}
                  </div>
                ) : null}
                <span className="field-hint">Your answers are stored without your name. Facilitators only see combined results.</span>
              </div>
            )}
          </Step>
        ) : null}

        {/* 6. Certificate */}
        <Step state={m.certificate.state === 'issued' ? 'done' : ''} icon="award" title="Certificate" badge={m.certificate.serial_number ? <span className="mono small">{m.certificate.serial_number}</span> : null}>
          {m.certificate.state === 'issued' ? (
            <>
              <p className="small muted">Issued {formatDate(m.certificate.issued_at)}. Anyone can verify it by scanning its QR code.</p>
              <Button variant="accent" icon="download" onClick={() => navigate(`/learn/training/${id}/certificate`)}>
                View &amp; download certificate
              </Button>
            </>
          ) : m.certificate.state === 'revoked' ? (
            <p className="small muted">This certificate has been revoked. Please contact your coordinator.</p>
          ) : (
            <p className="small muted row" style={{ gap: 6 }}>
              <Icon name="lock" size={15} /> Unlocks automatically when every step above is complete.
            </p>
          )}
        </Step>
      </div>
    </>
  );
}
