import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { publicTrainingRegistration } from './api.js';

function FlowSteps({ steps }) {
  const orderedSteps = [
    { id: 'pre_test', label: 'Pre-Test' },
    { id: 'post_test', label: 'Post-Test' },
    { id: 'evaluation', label: 'Training Evaluation' },
  ];

  return (
    <div className="public-step-strip">
      {orderedSteps.map((step) => (
        <div
          key={step.id}
          className={`public-step-chip${
            steps?.[step.id]?.completed
              ? ' is-complete'
              : steps?.[step.id]?.available
                ? ' is-available'
                : ''
          }`}
        >
          <span>{step.label}</span>
          <small>
            {steps?.[step.id]?.completed
              ? 'Completed'
              : steps?.[step.id]?.available
                ? 'Ready'
                : step.id === 'post_test' && steps?.[step.id]?.wait_minutes
                  ? `Ready in ${steps[step.id].wait_minutes} min`
                  : 'Locked'}
          </small>
        </div>
      ))}
    </div>
  );
}

function SuccessShell({ children }) {
  return (
    <main className="public-training-shell public-training-shell-compact">
      <section className="public-training-card">{children}</section>
    </main>
  );
}

export function TrainingRegistrationSuccessPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const reference = searchParams.get('ref') || '';
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await publicTrainingRegistration(reference);

        if (!active) {
          return;
        }

        setPayload(response.data);
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [reference]);

  const nextRoute = useMemo(() => {
    if (!payload?.steps) {
      return {
        route: null,
        label: 'Continue Workflow',
        disabled: true,
        helper: null,
      };
    }

    if (!payload.steps.pre_test?.completed) {
      return {
        route: `/training/pre-test?ref=${encodeURIComponent(reference)}`,
        label: 'Start Pre-Test',
        disabled: false,
        helper: null,
      };
    }

    if (!payload.steps.post_test?.completed) {
      if (!payload.steps.post_test?.available) {
        return {
          route: null,
          label: 'Post-Test Locked',
          disabled: true,
          helper:
            payload.steps.post_test?.message ||
            'The post-test will automatically be enabled after the physical training.',
        };
      }

      return {
        route: `/training/post-test?ref=${encodeURIComponent(reference)}`,
        label: 'Start Post-Test',
        disabled: false,
        helper: null,
      };
    }

    if (!payload.steps.evaluation?.completed) {
      return {
        route: `/training/evaluation?ref=${encodeURIComponent(reference)}`,
        label: 'Continue To Training Evaluation',
        disabled: false,
        helper: null,
      };
    }

    return {
      route: `/training/evaluation-complete?ref=${encodeURIComponent(reference)}`,
      label: 'View Completion',
      disabled: false,
      helper: null,
    };
  }, [payload, reference]);

  return (
    <SuccessShell>
      {loading ? (
        <PageLoader label="Loading training registration summary" />
      ) : feedback ? (
        <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
      ) : (
        <>
          <div className="public-success-header">
            <div>
              <span className="public-training-eyebrow">Registration Confirmed</span>
              <h1>{payload.registration.participant.full_name}, you are now registered.</h1>
              <p>
                Your public training record is ready. Continue through the correct
                assessment flow below using the same registration reference.
              </p>
            </div>
            <div className="public-reference-card">
              <span>Reference</span>
              <strong>{payload.registration.reference}</strong>
            </div>
          </div>

          <FlowSteps steps={payload.steps} />

          <div className="public-summary-grid">
            <article className="public-summary-card">
              <span>Training Type</span>
              <strong>{payload.registration.training.training_label}</strong>
              <p>{payload.registration.training.event_title}</p>
            </article>
            <article className="public-summary-card">
              <span>Training Location</span>
              <strong>{payload.registration.training.facility.name}</strong>
              <p>
                {payload.registration.training.district.name}, {payload.registration.training.province.name}
              </p>
            </article>
            <article className="public-summary-card">
              <span>Organization</span>
              <strong>{payload.registration.participant.organization_name}</strong>
              <p>{payload.registration.participant.staff_type}</p>
            </article>
          </div>

          <div className="public-form-actions public-form-actions-inline">
            {/* <button
              type="button"
              className="public-secondary-button"
              onClick={() => navigate('/training/register')}
            >
              Register Another Trainee
            </button> */}
            <button
              type="button"
              className="public-primary-button"
              disabled={nextRoute.disabled}
              onClick={() => {
                if (nextRoute.route) {
                  navigate(nextRoute.route);
                }
              }}
            >
              {nextRoute.label}
            </button>
          </div>
          {nextRoute.helper ? <p className="public-inline-hint">{nextRoute.helper}</p> : null}
        </>
      )}
    </SuccessShell>
  );
}
