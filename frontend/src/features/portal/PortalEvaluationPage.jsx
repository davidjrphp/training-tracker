import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { storage } from '../../shared/lib/hooks.js';
import { Button, Card, EmptyState, ErrorState, Icon, Loading, Notice } from '../../shared/ui/index.jsx';
import { QuestionInput, isAnswered } from './QuestionInput.jsx';
import { usePortal } from './PortalLayout.jsx';

export function PortalEvaluationPage() {
  const { id, type, trainerId } = useParams();
  const navigate = useNavigate();
  const portal = usePortal();
  const draftKey = `hl-eval-draft:${id}:${type}:${trainerId ?? 0}`;
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [answers, setAnswers] = useState(() => storage.get(draftKey, {}));
  const [missing, setMissing] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);

  useEffect(() => {
    api
      .get('/learner/evaluation', { registration_id: id, type, trainer_id: trainerId })
      .then((response) => {
        setForm(response.data);
        document.title = `${type === 'trainer' ? 'Trainer' : 'Training'} evaluation · Healthy Learners`;
      })
      .catch(setLoadError);
  }, [id, type, trainerId]);

  useEffect(() => {
    if (!done) {
      storage.set(draftKey, answers);
    }
  }, [answers, draftKey, done]);

  async function submit() {
    const unanswered = form.questions.filter((q) => q.is_required && !isAnswered(answers[q.id])).map((q) => q.id);

    if (unanswered.length) {
      setMissing(unanswered);
      document.getElementById(`q-${unanswered[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

      return;
    }

    setBusy(true);
    setError(null);

    try {
      const response = await api.post('/learner/evaluation', { registration_id: Number(id), type, trainer_id: trainerId ? Number(trainerId) : undefined, answers });
      storage.remove(draftKey);
      setDone(response.data);
      portal?.refresh?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (submitError) {
      setError(submitError.status === 0 ? 'You are offline. Your answers are saved; try again when you reconnect.' : submitError.message);
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <Card>
        <ErrorState error={loadError} />
        <Button block variant="primary" onClick={() => navigate(`/learn/training/${id}`)}>
          Back to my training
        </Button>
      </Card>
    );
  }

  if (!form) {
    return <Loading label="Loading the evaluation…" />;
  }

  if (done) {
    return (
      <Card>
        <EmptyState
          icon={done.certificate_issued ? 'award' : 'heart'}
          title={done.certificate_issued ? 'Thank you, and your certificate is ready!' : 'Thank you for your feedback'}
          action={
            <Button variant="accent" size="lg" iconRight="arrowRight" onClick={() => navigate(done.certificate_issued ? `/learn/training/${id}/certificate` : `/learn/training/${id}`)}>
              {done.certificate_issued ? 'Get my certificate' : 'Continue'}
            </Button>
          }
        >
          Your responses were recorded anonymously and help Healthy Learners improve future trainings.
        </EmptyState>
      </Card>
    );
  }

  return (
    <>
      <Link to={`/learn/training/${id}`} className="row small" style={{ gap: 4 }}>
        <Icon name="arrowLeft" size={16} /> Back
      </Link>
      <section className="portal-hero">
        <h1>{form.trainer ? `Evaluate ${form.trainer.name}` : 'Evaluate the training'}</h1>
        <p>{form.cohort.title}</p>
      </section>
      <Notice tone="info" title="Your feedback is anonymous">
        {form.template.instructions || 'Your name is never stored with these answers.'}
      </Notice>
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
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button variant="accent" size="lg" block icon="send" loading={busy} onClick={submit}>
        Submit evaluation
      </Button>
    </>
  );
}
