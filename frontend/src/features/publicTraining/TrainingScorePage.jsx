import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { publicTrainingScore } from './api.js';

function labelsForStep(step) {
  return step === 'pre_test'
    ? {
        eyebrow: 'Step 3 of 5',
        title: 'Pre-test score',
        nextRoute: null,
        nextLabel: 'Return To Summary',
      }
    : {
        eyebrow: 'Step 4 of 5',
        title: 'Post-test score',
        nextRoute: 'evaluation',
        nextLabel: 'Proceed To Training Evaluation',
      };
}

export function TrainingScorePage({ step }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const reference = searchParams.get('ref') || '';
  const labels = labelsForStep(step);
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await publicTrainingScore(reference, step);

        if (!active) {
          return;
        }

        setPayload(response.data);
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
            details: Object.values(requestError.errors || {}),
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
  }, [reference, step]);

  const scoreClass = useMemo(() => {
    const percentage = payload?.score?.percentage_score ?? 0;
    return percentage >= 50 ? 'is-pass' : 'is-fail';
  }, [payload]);

  return (
    <main className="public-training-shell public-training-shell-compact">
      <section className="public-training-card">
        {loading ? (
          <PageLoader label="Loading score" />
        ) : feedback ? (
          <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
        ) : (
          <>
            <div className="public-training-toolbar">
              <button
                type="button"
                className="public-ghost-button"
                onClick={() => navigate(`/training/registration-success?ref=${encodeURIComponent(reference)}`)}
              >
                Back To Summary
              </button>
              <div className="public-progress-pill">{labels.eyebrow}</div>
            </div>

            <div className="public-score-layout">
              <div className={`public-score-ring ${scoreClass}`}>
                <span>{payload.score.percentage_score?.toFixed(0) || 0}%</span>
              </div>

              <div className="public-score-copy">
                <span className="public-training-eyebrow">{labels.eyebrow}</span>
                <h1>{labels.title}</h1>
                <p>
                  {payload.registration.participant.full_name} scored{' '}
                  <strong>{payload.score.percentage_score?.toFixed(2)}%</strong> with an
                  outcome of <strong>{payload.score.outcome}</strong>.
                </p>
                {step === 'pre_test' ? (
                  <p>
                    The post-test will automatically be enabled after 15 minutes to allow time
                    for the physical training session.
                  </p>
                ) : null}
                <div className="public-score-meta">
                  <div>
                    <span>Total score</span>
                    <strong>{payload.score.total_score?.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span>Training type</span>
                    <strong>{payload.registration.training.training_label}</strong>
                  </div>
                  <div>
                    <span>Facility</span>
                    <strong>{payload.registration.training.facility.name}</strong>
                  </div>
                </div>

                <div className="public-form-actions public-form-actions-inline">
                  <button
                    type="button"
                    className="public-secondary-button"
                    onClick={() => navigate(`/training/registration-success?ref=${encodeURIComponent(reference)}`)}
                  >
                    Review Summary
                  </button>
                  <button
                    type="button"
                    className="public-primary-button"
                    onClick={() =>
                      navigate(
                        labels.nextRoute
                          ? `/training/${labels.nextRoute}?ref=${encodeURIComponent(reference)}`
                          : `/training/registration-success?ref=${encodeURIComponent(reference)}`
                      )
                    }
                  >
                    {labels.nextLabel}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
