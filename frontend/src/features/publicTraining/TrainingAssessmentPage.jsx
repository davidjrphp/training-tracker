import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import {
  publicTrainingAssessment,
  submitPublicTrainingAssessment,
} from './api.js';

function stepLabels(step) {
  return {
    pre_test: {
      eyebrow: 'Step 2 of 5',
      title: 'Complete the pre-test',
      intro: 'Answer each question carefully before practical training begins.',
      submit: 'Submit Pre-Test',
    },
    post_test: {
      eyebrow: 'Step 4 of 5',
      title: 'Complete the post-test',
      intro: 'Submit the post-test once practical training has been completed.',
      submit: 'Submit Post-Test',
    },
    evaluation: {
      eyebrow: 'Step 5 of 5',
      title: 'Complete training evaluation',
      intro: 'Share your feedback on the training experience.',
      submit: 'Submit Evaluation',
    },
    satisfaction: {
      eyebrow: 'Post-Assessment',
      title: 'Complete end user satisfaction',
      intro: 'Capture how the trainee experiences SmartCare Pro after the observed assessment.',
      submit: 'Submit Satisfaction',
    },
    ojt: {
      eyebrow: 'OJT Follow-Up',
      title: 'Complete OJT checklist',
      intro: 'Capture post-training support feedback for the selected trainee.',
      submit: 'Submit OJT Checklist',
    },
  }[step];
}

function validateAnswers(questions, answers) {
  const errors = {};

  questions.forEach((question) => {
    const answer = answers[question.id];

    if (question.question_type === 'text') {
      if (!String(answer?.answer_text || '').trim()) {
        errors[`question_${question.id}`] = 'This response is required.';
      }
      return;
    }

    if (!answer?.option_id) {
      errors[`question_${question.id}`] = 'Select one option.';
    }
  });

  return errors;
}

export function TrainingAssessmentPage({ step }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const reference = searchParams.get('ref') || '';
  const labels = stepLabels(step);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [payload, setPayload] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [errors, setErrors] = useState({});
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await publicTrainingAssessment(reference, step);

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

  const registration = payload?.registration;
  const questions = payload?.questions || [];

  const subtitle = useMemo(() => {
    if (!registration) {
      return '';
    }

    return `${registration.participant.full_name} • ${registration.training.training_label} • ${registration.training.facility.name}`;
  }, [registration]);

  function updateOption(questionId, optionId) {
    setAnswers((current) => ({
      ...current,
      [questionId]: {
        question_id: questionId,
        option_id: optionId,
      },
    }));
  }

  function updateText(questionId, answerText) {
    setAnswers((current) => ({
      ...current,
      [questionId]: {
        question_id: questionId,
        answer_text: answerText,
      },
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const validationErrors = validateAnswers(questions, answers);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    setFeedback(null);

    try {
      await submitPublicTrainingAssessment({
        reference,
        step,
        answers: Object.values(answers),
      });

      if (step === 'evaluation') {
        navigate(`/training/evaluation-complete?ref=${encodeURIComponent(reference)}`);
      } else if (step === 'satisfaction') {
        navigate(`/training/user-satisfaction-complete?ref=${encodeURIComponent(reference)}`);
      } else if (step === 'ojt') {
        navigate(`/training/ojt-complete?ref=${encodeURIComponent(reference)}`);
      } else if (step === 'pre_test') {
        navigate(`/training/pre-test-score?ref=${encodeURIComponent(reference)}`);
      } else {
        navigate(`/training/post-test-score?ref=${encodeURIComponent(reference)}`);
      }
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="public-training-shell">
      <section className="public-training-card">
        {loading ? (
          <PageLoader label="Loading assessment form" />
        ) : feedback && !payload ? (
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

            <div className="public-training-hero public-training-hero-tight">
              <div>
                <span className="public-training-eyebrow">{labels.eyebrow}</span>
                <h1>{labels.title}</h1>
                <p>{labels.intro}</p>
                <div className="public-inline-meta">{subtitle}</div>
              </div>
            </div>

            {feedback ? (
              <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
            ) : null}

            <form className="public-assessment-form" onSubmit={handleSubmit}>
              {questions.map((question) => (
                <article key={question.id} className="public-question-card">
                  <div className="public-question-header">
                    <span>Question {question.sequence_no}</span>
                    <h2>{question.question_text}</h2>
                  </div>

                  {question.question_type === 'text' ? (
                    <textarea
                      rows={4}
                      value={answers[question.id]?.answer_text || ''}
                      onChange={(event) => updateText(question.id, event.target.value)}
                      placeholder="Enter your response"
                    />
                  ) : (
                    <div className="public-question-options">
                      {question.options.map((option) => (
                        <label key={option.id} className="public-question-option">
                          <input
                            type="radio"
                            name={`question-${question.id}`}
                            checked={answers[question.id]?.option_id === option.id}
                            onChange={() => updateOption(question.id, option.id)}
                          />
                          <span>{option.label}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {errors[`question_${question.id}`] ? (
                    <small className="public-field-error">{errors[`question_${question.id}`]}</small>
                  ) : null}
                </article>
              ))}

              <div className="public-form-actions">
                <button type="submit" className="public-primary-button" disabled={submitting}>
                  {submitting ? 'Submitting...' : labels.submit}
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
