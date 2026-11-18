import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { publicTrainingRegistration } from './api.js';

export function TrainingCompetenceCompletePage() {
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
          <PageLoader label="Loading completion summary" />
        ) : feedback ? (
          <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
        ) : (
          <div className="public-complete-card">
            <span className="public-training-eyebrow">Assessment Complete</span>
            <h1>Trainee assessment submitted successfully.</h1>
            <p>
              The competence assessment for {payload.registration.participant.full_name} has been
              recorded against this training registration and is now available to reporting workflows.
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
                className="public-primary-button"
                onClick={() => navigate(`/training/user-satisfaction?ref=${encodeURIComponent(reference)}`)}
              >
                Proceed To User Satisfaction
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
