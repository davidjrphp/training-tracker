import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { publicTrainingRegistration } from './api.js';

export function TrainingOjtCompletePage() {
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

  return (
    <main className="public-training-shell public-training-shell-compact">
      <section className="public-training-card">
        {loading ? (
          <PageLoader label="Loading OJT summary" />
        ) : feedback ? (
          <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
        ) : (
          <div className="public-complete-card">
            <span className="public-training-eyebrow">OJT Complete</span>
            <h1>OJT checklist submitted successfully.</h1>
            <p>
              The OJT checklist for {payload.registration.participant.full_name} has been captured and is now
              available in the reporting workspace.
            </p>
            <div className="public-reference-card public-reference-card-inline">
              <span>Registration Reference</span>
              <strong>{payload.registration.reference}</strong>
            </div>

            <div className="public-form-actions public-form-actions-inline">
              <button
                type="button"
                className="public-secondary-button"
                onClick={() => navigate(`/training/registration-success?ref=${encodeURIComponent(reference)}`)}
              >
                View Summary
              </button>
              <button
                type="button"
                className="public-secondary-button"
                onClick={() => navigate('/training/register')}
              >
                Register Another Trainee
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
