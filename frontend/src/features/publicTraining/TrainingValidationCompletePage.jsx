import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { publicTrainingValidation } from './api.js';

function booleanLabel(value) {
  return value ? 'Yes' : 'No';
}

export function TrainingValidationCompletePage() {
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
        const response = await publicTrainingValidation(reference);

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
          <PageLoader label="Loading training validation summary" />
        ) : feedback ? (
          <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
        ) : (
          <div className="public-complete-card">
            <span className="public-training-eyebrow">Validation Complete</span>
            <h1>Training validation submitted successfully.</h1>

            <div className="public-reference-card public-reference-card-inline">
              <span>Validation Reference</span>
              <strong>{payload.visit.reference}</strong>
            </div>

            <div className="public-validation-summary">
              <article>
                <span>Facility</span>
                <strong>{payload.visit.location.facility.name}</strong>
              </article>
              <article>
                <span>District / Province</span>
                <strong>
                  {payload.visit.location.district.name}, {payload.visit.location.province.name}
                </strong>
              </article>
              <article>
                <span>Activity Date</span>
                <strong>{payload.visit.visit_date}</strong>
              </article>
              <article>
                <span>Last Training Date</span>
                <strong>{payload.visit.last_training_date}</strong>
              </article>
              <article>
                <span>Facility In-Charge</span>
                <strong>{payload.visit.incharge.name}</strong>
              </article>
              <article>
                <span>Contact</span>
                <strong>{payload.visit.incharge.contact}</strong>
              </article>
              <article>
                <span>Total Staff</span>
                <strong>{payload.visit.staffing.total_staff}</strong>
              </article>
              <article>
                <span>Staff Trained</span>
                <strong>{payload.visit.staffing.trained_staff}</strong>
              </article>
            </div>

            <div className="public-validation-checks">
              <article>
                <span>Biometrics Training</span>
                <strong>{booleanLabel(payload.visit.training_confirmation.biometrics_training)}</strong>
              </article>
              <article>
                <span>Classroom Training</span>
                <strong>{booleanLabel(payload.visit.training_confirmation.classroom_training)}</strong>
              </article>
              <article>
                <span>On-the-Job Training</span>
                <strong>{booleanLabel(payload.visit.training_confirmation.ojt_training)}</strong>
              </article>
            </div>

            <div className="public-form-actions public-form-actions-inline">
              <button
                type="button"
                className="public-secondary-button"
                onClick={() => navigate('/training/validation')}
              >
                Submit another validation
              </button>
              <button
                type="button"
                className="public-primary-button"
                onClick={() => navigate('/training/register')}
              >
                Open trainee forms
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
