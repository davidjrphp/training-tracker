import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { storage, useOnline } from '../../shared/lib/hooks.js';
import { formatPercent } from '../../shared/lib/format.js';
import { Button, Card, ErrorState, Icon, Loading, Notice, ProgressBar } from '../../shared/ui/index.jsx';
import { QuestionInput, isAnswered } from './QuestionInput.jsx';
import { usePortal } from './PortalLayout.jsx';

function newSubmissionId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));

  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function PortalTestPage() {
  const { id, stage } = useParams();
  const navigate = useNavigate();
  const portal = usePortal();
  const online = useOnline();
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [answers, setAnswers] = useState({});
  const [missing, setMissing] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [queued, setQueued] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [result, setResult] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const draftKey = useRef(null);
  const submissionId = useRef(null);
  const autoSubmitted = useRef(false);

  // Load the form (or a previously queued offline submission).
  useEffect(() => {
    let active = true;

    api
      .get('/learner/test', { registration_id: id, stage })
      .then((response) => {
        if (!active) {
          return;
        }

        const data = response.data;
        draftKey.current = `hl-test-draft:${id}:${stage}:${data.attempt_number}`;
        const draft = storage.get(draftKey.current, null);
        submissionId.current = draft?.submission_id || newSubmissionId();
        setAnswers(draft?.answers || {});
        setQueued(Boolean(draft?.queued));
        setForm(data);
        document.title = `${stage === 'prereading' ? 'Pre-reading quiz' : stage === 'pre' ? 'Pre-test' : 'Post-test'} · Healthy Learners`;
      })
      .catch((error) => active && setLoadError(error));

    return () => {
      active = false;
    };
  }, [id, stage]);

  // Persist the draft locally on every change (survives refreshes and lost connections).
  useEffect(() => {
    if (draftKey.current && form && !result) {
      storage.set(draftKey.current, { answers, submission_id: submissionId.current, queued, saved_at: Date.now() });
    }
  }, [answers, queued, form, result]);

  const submit = useCallback(
    async ({ force = false } = {}) => {
      if (!form || submitting) {
        return;
      }

      const unanswered = form.questions.filter((q) => q.is_required && !isAnswered(answers[q.id])).map((q) => q.id);

      if (unanswered.length && !force) {
        setMissing(unanswered);
        document.getElementById(`q-${unanswered[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

        return;
      }

      setSubmitting(true);
      setSubmitError(null);

      try {
        const response = await api.post('/learner/test', {
          registration_id: Number(id),
          stage,
          answers,
          client_submission_id: submissionId.current,
        });
        storage.remove(draftKey.current);
        setQueued(false);
        setResult(response.data);
        portal?.refresh?.();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (error) {
        if (error.status === 0) {
          // Offline: keep everything locally and retry automatically.
          setQueued(true);
        } else {
          setSubmitError(error.message);

          if (error.errors?.missing_question_ids) {
            setMissing(error.errors.missing_question_ids);
          }
        }
      } finally {
        setSubmitting(false);
      }
    },
    [form, submitting, answers, id, stage, portal]
  );

  // Retry a queued submission when the connection returns (and periodically).
  useEffect(() => {
    if (!queued || result) {
      return undefined;
    }

    if (online) {
      submit({ force: true });
    }

    const timer = setInterval(() => navigator.onLine && submit({ force: true }), 15000);

    return () => clearInterval(timer);
  }, [queued, online, result, submit]);

  // Countdown timer with auto-submit.
  useEffect(() => {
    if (!form?.time_limit_minutes || result) {
      return undefined;
    }

    const deadline = new Date(form.started_at).getTime() + form.time_limit_minutes * 60 * 1000;
    const tick = () => {
      const seconds = (deadline - Date.now()) / 1000;
      setRemaining(seconds);

      if (seconds <= 0 && !autoSubmitted.current) {
        autoSubmitted.current = true;
        submit({ force: true });
      }
    };

    tick();
    const timer = setInterval(tick, 1000);

    return () => clearInterval(timer);
  }, [form, result, submit]);

  const answered = useMemo(() => (form ? form.questions.filter((q) => isAnswered(answers[q.id])).length : 0), [form, answers]);

  if (loadError) {
    return (
      <>
        <ErrorState error={loadError} />
        <Button variant="primary" onClick={() => navigate(`/learn/training/${id}`)}>
          Back to my training
        </Button>
      </>
    );
  }

  if (!form) {
    return <Loading label="Preparing your test…" />;
  }

  if (result) {
    const passed = result.passed;
    const pct = result.percentage_score;
    const ringColor = stage === 'post' ? (passed ? 'var(--green-600)' : 'var(--amber-500)') : 'var(--sky-500)';

    return (
      <Card>
        <div className="stack center" style={{ justifyItems: 'center' }}>
          <span className="kicker">{stage === 'prereading' ? 'Pre-reading quiz submitted' : stage === 'pre' ? 'Pre-test submitted' : `Post-test · attempt ${result.attempt_number}`}</span>
          <div className="score-ring" style={{ background: `conic-gradient(${ringColor} ${pct * 3.6}deg, var(--surface-3) 0)` }}>
            <div>
              <span>
                <strong>{formatPercent(pct)}</strong>
                {result.correct}/{result.gradable} correct
              </span>
            </div>
          </div>
          <h2>{stage === 'prereading' ? 'Thank you! Your pre-reading is confirmed.' : stage === 'pre' ? 'Thank you! Your baseline is recorded.' : passed ? 'Congratulations, you passed!' : 'Not quite there yet'}</h2>
          <p className="muted" style={{ maxWidth: 460 }}>
            {stage === 'prereading'
              ? 'Your facilitator can see that you downloaded the materials and completed this quiz. Keep the materials for the training.'
              : stage === 'pre'
              ? 'This score shows what you knew before the training. You will see your progress in the post-test.'
              : passed
                ? 'Your evaluations are now open. Complete them to unlock your certificate.'
                : `The pass mark is ${result.pass_mark_pct}%. Review the sections below with your facilitator${
                    result.ledger?.milestones?.post_test?.state === 'retake_available' ? ', then retake the test.' : '.'
                  }`}
          </p>
        </div>
        <div className="stack-sm" style={{ marginTop: 20 }}>
          {result.sections.map((section) => (
            <div key={section.section} className="stack-sm" style={{ gap: 4 }}>
              <div className="row-between small">
                <span>{section.section}</span>
                <span className="strong">
                  {section.correct}/{section.questions}
                </span>
              </div>
              <ProgressBar value={(section.correct / section.questions) * 100} tone={section.correct === section.questions ? 'green' : 'amber'} label={section.section} />
            </div>
          ))}
        </div>
        <div style={{ marginTop: 22 }}>
          <Button variant="accent" block size="lg" iconRight="arrowRight" onClick={() => navigate(`/learn/training/${id}`)}>
            Continue
          </Button>
        </div>
      </Card>
    );
  }

  const low = remaining !== null && remaining < 120;

  return (
    <>
      <Link to={`/learn/training/${id}`} className="row small" style={{ gap: 4 }}>
        <Icon name="arrowLeft" size={16} /> Back (your answers are saved)
      </Link>

      <div className="test-head">
        <div className="row-between">
          <div>
            <strong>{form.template.name}</strong>
            <div className="small muted">
              {form.cohort.cohort_code}
              {stage === 'post' ? ` · attempt ${form.attempt_number} of ${form.attempts_max} · pass mark ${form.pass_mark_pct}%` : ''}
            </div>
          </div>
          {remaining !== null ? (
            <span className={`timer ${low ? 'low' : ''}`} role="timer" aria-live={low ? 'assertive' : 'off'}>
              <Icon name="clock" />
              {formatClock(remaining)}
            </span>
          ) : null}
        </div>
        <ProgressBar value={(answered / form.questions.length) * 100} label="Questions answered" />
        <span className="tiny muted">
          {answered} of {form.questions.length} answered
        </span>
      </div>

      {form.template.instructions ? <Notice tone="info">{form.template.instructions}</Notice> : null}
      {queued ? (
        <Notice tone="warning" title="Waiting for a connection">
          Your answers are safely stored on this phone and will be submitted automatically as soon as you are back online.
        </Notice>
      ) : null}

      {form.questions.map((question, index) => (
        <QuestionInput
          key={question.id}
          index={index}
          question={question}
          value={answers[question.id]}
          missing={missing.includes(question.id) && !isAnswered(answers[question.id])}
          onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
        />
      ))}

      {submitError ? <Notice tone="danger">{submitError}</Notice> : null}
      <Button variant="accent" size="lg" block icon="send" loading={submitting} onClick={() => submit()}>
        {queued ? 'Retry submission' : 'Submit answers'}
      </Button>
      <p className="center tiny muted">You cannot change your answers after submitting.</p>
    </>
  );
}
