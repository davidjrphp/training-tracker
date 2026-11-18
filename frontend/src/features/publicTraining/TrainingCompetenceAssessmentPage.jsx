import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import {
  publicTrainingAssessment,
  submitPublicTrainingAssessment,
} from './api.js';

const MODULE_GUIDES = {
  Antenatal_Care_ANC_Module: [
    'Start a visit and assign the client to the correct queue after retrieval or registration.',
    'Record relevant antenatal history and request the appropriate investigations.',
    'Prescribe or dispense medication correctly and update the antenatal card.',
  ],
  OPD: [
    'Search and open the patient record correctly, including use of the Safe Motherhood number where applicable.',
    'Capture the clinical history, examinations, diagnosis, investigations, and management plan.',
    'Use the OPD workflow without skipping required documentation steps.',
  ],
  Labour_and_Delivery: [
    'Open the patient record and document labour and delivery activity accurately.',
    'Capture the relevant assessments, admission information, and delivery observations.',
    'Complete the labour workflow using the right SmartCare process steps.',
  ],
  Post_Delivery_Discharge: [
    'Review the patient record and capture post-delivery discharge details correctly.',
    'Update discharge decisions, counselling, and follow-up information.',
    'Close the discharge workflow with complete documentation.',
  ],
  Post_Natal_Care: [
    'Retrieve the correct mother-baby record and document post-natal findings.',
    'Record investigations, care plans, and counselling details accurately.',
    'Complete the post-natal visit workflow without missing required sections.',
  ],
  Family_Planning: [
    'Open the client record and document the family planning encounter correctly.',
    'Capture counselling, service details, and method selection accurately.',
    'Complete the visit using the right workflow steps and follow-up plan.',
  ],
  Search_Registration: [
    'Search for the correct client without creating duplicate records.',
    'Register a new client correctly and assign the visit to the right queue.',
    'Capture demographic and identification details accurately.',
  ],
  Pharmacy: [
    'Retrieve the correct patient and process medication orders accurately.',
    'Dispense the right medicines with correct quantities and documentation.',
    'Complete the pharmacy workflow and update the record properly.',
  ],
  Laboratory: [
    'Locate the correct patient and process laboratory requests accurately.',
    'Capture specimen, test, and result details correctly.',
    'Use the laboratory workflow in the correct order without missing required fields.',
  ],
  ART: [
    'Retrieve the correct ART client record and capture the visit details accurately.',
    'Document regimen, adherence, clinical review, and investigations correctly.',
    'Complete the ART workflow with accurate follow-up planning.',
  ],
};

function validateCompetenceAnswers(questions, answers) {
  const errors = {};

  questions.forEach((question) => {
    if (!answers[question.id]?.option_id) {
      errors[`question_${question.id}`] = 'Select one option.';
    }
  });

  return errors;
}

export function TrainingCompetenceAssessmentPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const reference = searchParams.get('ref') || '';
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
        const response = await publicTrainingAssessment(reference, 'competence');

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
  }, [reference]);

  const registration = payload?.registration;
  const questions = payload?.questions || [];
  const moduleQuestion = questions.find((question) => question.sequence_no === 1) || null;
  const gradeQuestion = questions.find((question) => question.sequence_no === 2) || null;

  const selectedModule = useMemo(() => {
    if (!moduleQuestion) {
      return null;
    }

    return moduleQuestion.options.find(
      (option) => option.id === answers[moduleQuestion.id]?.option_id
    ) || null;
  }, [answers, moduleQuestion]);

  const moduleGuide = selectedModule ? MODULE_GUIDES[selectedModule.value] || [] : [];
  const todayLabel = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  function updateOption(questionId, optionId) {
    setAnswers((current) => ({
      ...current,
      [questionId]: {
        question_id: questionId,
        option_id: optionId,
      },
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const validationErrors = validateCompetenceAnswers(questions, answers);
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
        step: 'competence',
        answers: Object.values(answers),
      });

      navigate(`/training/competence-complete?ref=${encodeURIComponent(reference)}`);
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
          <PageLoader label="Loading competence assessment" />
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
              <div className="public-progress-pill">Competence Assessment</div>
            </div>

            <div className="public-training-hero public-training-hero-tight">
              <div>
                <span className="public-training-eyebrow">Observed Assessment</span>
                <h1>Trainee competence assessment</h1>
                <p>
                  Record the module assessed and the overall competence outcome for this trainee.
                  The trainee context below is pulled from the registration already on file.
                </p>
              </div>
            </div>

            {feedback ? (
              <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
            ) : null}

            <form className="public-assessment-form" onSubmit={handleSubmit}>
              <div className="public-training-section-title">
                <span>Assessment Context</span>
                <h2>Confirm the trainee details</h2>
              </div>

              <div className="public-form-grid">
                <label className="public-field">
                  <span>Date of assessment</span>
                  <input type="text" value={todayLabel} readOnly />
                </label>
                <label className="public-field">
                  <span>Type of staff</span>
                  <input type="text" value={registration.participant.staff_type || 'Not provided'} readOnly />
                </label>
                <label className="public-field">
                  <span>Province where training is taking place</span>
                  <input type="text" value={registration.training.province.name || 'Not provided'} readOnly />
                </label>
                <label className="public-field">
                  <span>District where training is taking place</span>
                  <input type="text" value={registration.training.district.name || 'Not provided'} readOnly />
                </label>
                <label className="public-field">
                  <span>Facility where training is taking place</span>
                  <input type="text" value={registration.training.facility.name || 'Not provided'} readOnly />
                </label>
                <label className="public-field">
                  <span>Registration reference</span>
                  <input type="text" value={registration.reference} readOnly />
                </label>
                <label className="public-field">
                  <span>First name</span>
                  <input type="text" value={registration.participant.first_name || ''} readOnly />
                </label>
                <label className="public-field">
                  <span>Last name</span>
                  <input type="text" value={registration.participant.last_name || ''} readOnly />
                </label>
                <label className="public-field public-field-full">
                  <span>NRC</span>
                  <input type="text" value={registration.participant.nrc || ''} readOnly />
                </label>
              </div>

              {moduleQuestion ? (
                <article className="public-question-card">
                  <div className="public-question-header">
                    <span>Module selection</span>
                    <h2>{moduleQuestion.question_text}</h2>
                  </div>

                  <div className="public-question-options">
                    {moduleQuestion.options.map((option) => (
                      <label key={option.id} className="public-question-option">
                        <input
                          type="radio"
                          name={`question-${moduleQuestion.id}`}
                          checked={answers[moduleQuestion.id]?.option_id === option.id}
                          onChange={() => updateOption(moduleQuestion.id, option.id)}
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </div>

                  {errors[`question_${moduleQuestion.id}`] ? (
                    <small className="public-field-error">{errors[`question_${moduleQuestion.id}`]}</small>
                  ) : null}
                </article>
              ) : null}

              {selectedModule ? (
                <section className="public-validation-confirmation">
                  <p>
                    <strong>Observation guide:</strong> assess the trainee against the expected
                    workflow for <strong>{selectedModule.label}</strong>.
                  </p>
                  <div className="public-stack" style={{ marginTop: '16px' }}>
                    {moduleGuide.map((item) => (
                      <div key={item} className="admin-detail-item">
                        <strong>{item}</strong>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {gradeQuestion ? (
                <article className="public-question-card">
                  <div className="public-question-header">
                    <span>Outcome</span>
                    <h2>{gradeQuestion.question_text}</h2>
                  </div>

                  <div className="public-question-options">
                    {gradeQuestion.options.map((option) => (
                      <label key={option.id} className="public-question-option">
                        <input
                          type="radio"
                          name={`question-${gradeQuestion.id}`}
                          checked={answers[gradeQuestion.id]?.option_id === option.id}
                          onChange={() => updateOption(gradeQuestion.id, option.id)}
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </div>

                  {errors[`question_${gradeQuestion.id}`] ? (
                    <small className="public-field-error">{errors[`question_${gradeQuestion.id}`]}</small>
                  ) : null}
                </article>
              ) : null}

              <div className="public-form-actions">
                <button type="submit" className="public-primary-button" disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Submit Assessment'}
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
