import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { fetchTrainingResultDetails, fetchTrainingResults } from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const OUTCOME_OPTIONS = [
  { value: '', label: 'All outcomes' },
  { value: 'pass', label: 'Pass' },
  { value: 'fail', label: 'Fail' },
];
const COMPETENCE_OUTCOME_OPTIONS = [
  { value: '', label: 'All grades' },
  { value: 'completed', label: 'Completed' },
  { value: 'completed_with_assistance', label: 'Completed with assistance' },
  { value: 'needs_training', label: 'Needs training' },
];

const DEFAULT_SUMMARY = {
  total_attempts: 0,
  pass_count: 0,
  fail_count: 0,
  average_score: null,
  completed_count: 0,
  assistance_count: 0,
  needs_training_count: 0,
  female_count: 0,
  male_count: 0,
  average_responses: null,
};

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function formatDate(value) {
  if (!value) {
    return 'Not submitted';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

function scoreClass(outcome) {
  if (outcome === 'pass') {
    return 'is-pass';
  }

  if (outcome === 'fail') {
    return 'is-fail';
  }

  if (outcome === 'completed_with_assistance') {
    return 'is-warning';
  }

  if (outcome === 'needs_training') {
    return 'is-fail';
  }

  if (outcome === 'completed') {
    return 'is-pass';
  }

  return 'is-neutral';
}

function scoreLabel(item, isCompetencePanel = false) {
  if (isCompetencePanel) {
    return item.grade_label || 'Submitted';
  }

  if (item.percentage_score === null || item.percentage_score === undefined) {
    return 'Not scored';
  }

  const suffix = item.outcome === 'pass' ? 'Pass' : item.outcome === 'fail' ? 'Fail' : 'Scored';

  return `${item.percentage_score.toFixed(0)}% (${suffix})`;
}

function formatRawScore(value) {
  if (value === null || value === undefined) {
    return 'Not scored';
  }

  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return 'Not scored';
  }

  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(1);
}

function answerState(question) {
  if (question.is_correct === true) {
    return {
      className: 'is-correct',
      label: 'Correct',
    };
  }

  if (question.is_correct === false) {
    return {
      className: 'is-wrong',
      label: 'Wrong',
    };
  }

  return {
    className: 'is-neutral',
    label: 'Submitted',
  };
}

export function TrainingResultsPanel({ resultType, title, audienceLabel, onBack = null }) {
  const isCompetencePanel = resultType === 'competence_assessment';
  const isSatisfactionPanel = resultType === 'end_user_satisfaction';
  const isEvaluationPanel = resultType === 'training_evaluation';
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('');
  const [provinceId, setProvinceId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [facilityId, setFacilityId] = useState('');
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [selectedAttempt, setSelectedAttempt] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const deferredSearch = useDeferredValue(search);
  const outcomeOptions = isCompetencePanel
    ? COMPETENCE_OUTCOME_OPTIONS
    : isSatisfactionPanel || isEvaluationPanel
      ? []
      : OUTCOME_OPTIONS;

  useEffect(() => {
    let active = true;

    async function loadProvinces() {
      try {
        const response = await registrationLookups();

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          provinces: response.data.provinces,
        }));
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      }
    }

    loadProvinces();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadDistricts() {
      if (!provinceId) {
        setLookups((current) => ({ ...current, districts: [], facilities: [] }));
        setDistrictId('');
        setFacilityId('');
        return;
      }

      try {
        const response = await districtLookups(provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          districts: response.data.districts,
          facilities: [],
        }));
        setDistrictId('');
        setFacilityId('');
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      }
    }

    loadDistricts();

    return () => {
      active = false;
    };
  }, [provinceId]);

  useEffect(() => {
    let active = true;

    async function loadFacilities() {
      if (!districtId) {
        setLookups((current) => ({ ...current, facilities: [] }));
        setFacilityId('');
        return;
      }

      try {
        const response = await facilityLookups(districtId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          facilities: response.data.facilities,
        }));
        setFacilityId('');
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      }
    }

    loadFacilities();

    return () => {
      active = false;
    };
  }, [districtId]);

  useEffect(() => {
    let active = true;

    async function loadResults() {
      setLoading(true);

      try {
        const response = await fetchTrainingResults({
          resultType,
          page: pagination.page,
          perPage: pagination.per_page,
          search: deferredSearch,
          outcome,
          provinceId,
          districtId,
          facilityId,
        });

        if (!active) {
          return;
        }

        setItems(response.data.items);
        setSummary({
          ...DEFAULT_SUMMARY,
          ...(response.data.summary || {}),
        });
        setPagination((current) => ({
          ...current,
          ...response.data.pagination,
        }));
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

    loadResults();

    return () => {
      active = false;
    };
  }, [resultType, pagination.page, pagination.per_page, deferredSearch, outcome, provinceId, districtId, facilityId]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [resultType, deferredSearch, outcome, provinceId, districtId, facilityId]);

  const averageResponsesValue = Number(summary.average_responses);
  const averageScoreValue = Number(summary.average_score);

  const summaryCards = useMemo(
    () =>
      isCompetencePanel
        ? [
            { id: 'total', label: 'Assessments Submitted', value: summary.total_attempts },
            { id: 'completed', label: 'Completed', value: summary.completed_count },
            { id: 'assistance', label: 'Completed with Assistance', value: summary.assistance_count },
            { id: 'needs_training', label: 'Needs Training', value: summary.needs_training_count },
          ]
        : isSatisfactionPanel || isEvaluationPanel
          ? [
              { id: 'total', label: isEvaluationPanel ? 'Evaluations Submitted' : 'Surveys Submitted', value: summary.total_attempts },
              { id: 'female', label: 'Female Respondents', value: summary.female_count },
              { id: 'male', label: 'Male Respondents', value: summary.male_count },
              {
                id: 'responses',
                label: 'Average Responses',
                value: Number.isFinite(averageResponsesValue) ? averageResponsesValue.toFixed(1) : 'N/A',
              },
            ]
        : [
            { id: 'total', label: 'Tests Submitted', value: summary.total_attempts },
            { id: 'pass', label: 'Passed', value: summary.pass_count },
            { id: 'fail', label: 'Failed', value: summary.fail_count },
            {
              id: 'avg',
              label: 'Average Score',
              value: Number.isFinite(averageScoreValue) ? `${averageScoreValue.toFixed(1)}%` : 'N/A',
            },
          ],
    [averageResponsesValue, averageScoreValue, isCompetencePanel, isEvaluationPanel, isSatisfactionPanel, summary]
  );

  async function handleView(attemptId) {
    setFeedback(null);
    setSelectedAttempt(null);
    setDetailLoading(true);

    try {
      const response = await fetchTrainingResultDetails(attemptId);
      setSelectedAttempt(response.data);
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <section className="admin-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
          <span className="admin-surface-kicker">Training Results</span>
          <h2>{title}</h2>
        </div>
        <div className="admin-board-actions">
          <div className="admin-results-audience">{audienceLabel}</div>
          {onBack ? (
            <button type="button" className="admin-ghost-button" onClick={onBack}>
              Back
            </button>
          ) : null}
        </div>
      </div>

      {feedback ? <Notice tone={feedback.tone} title={feedback.title} /> : null}

      <div className="admin-attendance-summary">
        {summaryCards.map((card) => (
          <article key={card.id} className="admin-attendance-summary-card">
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </article>
        ))}
      </div>

      <div className="admin-trainers-toolbar">
        <div className="admin-trainers-toolbar-right admin-attendance-toolbar">
          <label className="admin-inline-filter">
            <span>Show</span>
            <select
              value={pagination.per_page}
              onChange={(event) =>
                setPagination((current) => ({
                  ...current,
                  page: 1,
                  per_page: Number(event.target.value),
                }))
              }
            >
              {PAGE_SIZE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          {!isSatisfactionPanel && !isEvaluationPanel ? (
            <label className="admin-inline-filter">
              <span>Outcome</span>
              <select value={outcome} onChange={(event) => setOutcome(event.target.value)}>
                {outcomeOptions.map((option) => (
                  <option key={option.value || 'all'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="admin-inline-filter">
            <span>Province</span>
            <select value={provinceId} onChange={(event) => setProvinceId(event.target.value)}>
              <option value="">All provinces</option>
              {lookups.provinces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label ?? item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-inline-filter">
            <span>District</span>
            <select value={districtId} disabled={!provinceId} onChange={(event) => setDistrictId(event.target.value)}>
              <option value="">All districts</option>
              {lookups.districts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label ?? item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-inline-filter">
            <span>Facility</span>
            <select value={facilityId} disabled={!districtId} onChange={(event) => setFacilityId(event.target.value)}>
              <option value="">All facilities</option>
              {lookups.facilities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label ?? item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-search-field">
            <span>Search</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search trainee, phone, email or facility"
            />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="admin-trainers-loading">
          <PageLoader label={`Loading ${title.toLowerCase()}`} />
        </div>
      ) : (
        <>
          <div className="admin-table-shell">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{isCompetencePanel ? 'Assessment Date' : isSatisfactionPanel || isEvaluationPanel ? 'Date' : 'Test Date'}</th>
                  <th>Full Name</th>
                  {isSatisfactionPanel ? <th>NRC</th> : null}
                  {isSatisfactionPanel || isEvaluationPanel ? <th>Gender</th> : null}
                  <th>{isEvaluationPanel ? 'Role' : 'Staff Type'}</th>
                  <th>Province</th>
                  <th>District</th>
                  <th>Facility</th>
                  {isCompetencePanel ? <th>Assessor</th> : null}
                  {isSatisfactionPanel ? <th>Facilitator</th> : null}
                  {isEvaluationPanel ? <th>Trainer</th> : null}
                  {isCompetencePanel ? <th>Module</th> : null}
                  {!isCompetencePanel && !isSatisfactionPanel && !isEvaluationPanel ? <th>Raw Score</th> : null}
                  {!isSatisfactionPanel && !isEvaluationPanel ? <th>{isCompetencePanel ? 'Grade' : 'Percentage Score'}</th> : null}
                  {!isCompetencePanel || isSatisfactionPanel || isEvaluationPanel ? <th>Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td
                      className="admin-empty-row"
                      colSpan={isCompetencePanel ? 10 : isSatisfactionPanel ? 11 : 10}
                    >
                      {isCompetencePanel
                        ? 'No assessment results matched the selected filters.'
                        : isSatisfactionPanel
                          ? 'No satisfaction surveys matched the selected filters.'
                          : isEvaluationPanel
                            ? 'No evaluation results matched the selected filters.'
                            : 'No test results matched the selected filters.'}
                    </td>
                  </tr>
                ) : (
                  items.map((item, index) => (
                    <tr key={item.id}>
                      <td>
                        <div className="admin-table-primary">
                          {(pagination.page - 1) * pagination.per_page + index + 1}
                        </div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{formatDate(item.submitted_at)}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.participant.full_name}</div>
                        <div className="admin-table-secondary">{item.participant.email || item.participant.phone || item.reference_code}</div>
                      </td>
                      {isSatisfactionPanel ? (
                        <td>
                          <div className="admin-table-primary">{item.participant.nrc || 'Not provided'}</div>
                        </td>
                      ) : null}
                      {isSatisfactionPanel || isEvaluationPanel ? (
                        <td>
                          <div className="admin-table-primary">{item.participant.sex || 'Not provided'}</div>
                        </td>
                      ) : null}
                      <td>
                        <div className="admin-table-primary">
                          {isEvaluationPanel
                            ? item.participant.role_name || item.participant.staff_type || audienceLabel
                            : item.participant.staff_type || audienceLabel}
                        </div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.province_name || 'Not set'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.district_name || 'Not set'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.facility_name || item.location.special_place || 'Not set'}</div>
                      </td>
                      {isCompetencePanel ? (
                        <td>
                          <div className="admin-table-primary">{item.assessor_name || 'Not captured'}</div>
                        </td>
                      ) : null}
                      {isSatisfactionPanel ? (
                        <td>
                          <div className="admin-table-primary">{item.facilitator_name || 'Not captured'}</div>
                        </td>
                      ) : null}
                      {isEvaluationPanel ? (
                        <td>
                          <div className="admin-table-primary">{item.facilitator_name || 'Not captured'}</div>
                        </td>
                      ) : null}
                      {isCompetencePanel ? (
                        <td>
                          <div className="admin-table-primary">{item.module_label || 'Not captured'}</div>
                        </td>
                      ) : null}
                      {!isCompetencePanel && !isSatisfactionPanel && !isEvaluationPanel ? (
                        <td>
                          <div className="admin-table-primary">{formatRawScore(item.total_score)}</div>
                        </td>
                      ) : null}
                      {!isSatisfactionPanel && !isEvaluationPanel ? (
                        <td>
                          <span className={`admin-score-pill ${scoreClass(item.outcome)}`}>
                            {scoreLabel(item, isCompetencePanel)}
                          </span>
                        </td>
                      ) : null}
                      {!isCompetencePanel || isSatisfactionPanel || isEvaluationPanel ? (
                        <td>
                          <button
                            type="button"
                            className="admin-table-view-button"
                            onClick={() => handleView(item.attempt_id)}
                          >
                            View
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="admin-table-footer">
            <p>
              Showing {items.length === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1}
              {' '}to {Math.min(pagination.page * pagination.per_page, pagination.total)}
              {' '}of {pagination.total} result records
            </p>

            <div className="admin-pagination">
              <button
                type="button"
                className="admin-pagination-button"
                disabled={pagination.page <= 1}
                onClick={() =>
                  setPagination((current) => ({ ...current, page: current.page - 1 }))
                }
              >
                Previous
              </button>

              {Array.from({ length: pagination.total_pages }, (_, index) => index + 1)
                .filter((pageNumber) => {
                  if (pagination.total_pages <= 7) {
                    return true;
                  }

                  return (
                    pageNumber === 1 ||
                    pageNumber === pagination.total_pages ||
                    Math.abs(pageNumber - pagination.page) <= 1
                  );
                })
                .map((pageNumber) => (
                  <button
                    key={pageNumber}
                    type="button"
                    className={`admin-pagination-button${pageNumber === pagination.page ? ' is-active' : ''}`}
                    onClick={() =>
                      setPagination((current) => ({ ...current, page: pageNumber }))
                    }
                  >
                    {pageNumber}
                  </button>
                ))}

              <button
                type="button"
                className="admin-pagination-button"
                disabled={pagination.page >= pagination.total_pages}
                onClick={() =>
                  setPagination((current) => ({ ...current, page: current.page + 1 }))
                }
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {detailLoading ? (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <section className="admin-modal-card">
            <div className="admin-trainers-loading">
              <PageLoader label="Loading assessment review" />
            </div>
          </section>
        </div>
      ) : null}

      {selectedAttempt ? (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedAttempt(null)}>
          <section className="admin-modal-card admin-modal-card-wide" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">
                  {selectedAttempt.attempt.template_code === 'end_user_satisfaction'
                    ? 'Satisfaction Review'
                    : 'Assessment Review'}
                </span>
                <h3>{selectedAttempt.attempt.participant.full_name}</h3>
              </div>

              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close result details"
                onClick={() => setSelectedAttempt(null)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-modal-details-grid">
              <div className="admin-detail-item">
                <span>Assessment</span>
                <strong>{selectedAttempt.attempt.template_name}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Submitted On</span>
                <strong>{formatDate(selectedAttempt.attempt.submitted_at)}</strong>
              </div>
              {selectedAttempt.attempt.template_code !== 'end_user_satisfaction' ? (
                <div className="admin-detail-item">
                  <span>{selectedAttempt.attempt.template_code === 'competence_assessment' ? 'Grade' : 'Score'}</span>
                  <strong>{scoreLabel(selectedAttempt.attempt, selectedAttempt.attempt.template_code === 'competence_assessment')}</strong>
                </div>
              ) : null}
              <div className="admin-detail-item">
                <span>Staff Type</span>
                <strong>{selectedAttempt.attempt.participant.staff_type || audienceLabel}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Gender</span>
                <strong>{selectedAttempt.attempt.participant.sex || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>NRC</span>
                <strong>{selectedAttempt.attempt.participant.nrc || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Email</span>
                <strong>{selectedAttempt.attempt.participant.email || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Phone Number</span>
                <strong>{selectedAttempt.attempt.participant.phone || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Province</span>
                <strong>{selectedAttempt.attempt.location.province_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>District</span>
                <strong>{selectedAttempt.attempt.location.district_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Facility</span>
                <strong>{selectedAttempt.attempt.location.facility_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Organization</span>
                <strong>{selectedAttempt.attempt.organization_name || 'Not captured'}</strong>
              </div>
              {selectedAttempt.attempt.template_code === 'end_user_satisfaction' ? (
                <div className="admin-detail-item">
                  <span>Facilitator</span>
                  <strong>{selectedAttempt.attempt.facilitator_name || 'Not captured'}</strong>
                </div>
              ) : (
                <>
                  <div className="admin-detail-item">
                    <span>Assessor</span>
                    <strong>{selectedAttempt.attempt.assessor_name || 'Not captured'}</strong>
                  </div>
                  <div className="admin-detail-item">
                    <span>Module</span>
                    <strong>{selectedAttempt.attempt.module_label || 'Not captured'}</strong>
                  </div>
                  <div className="admin-detail-item">
                    <span>Grade</span>
                    <strong>{selectedAttempt.attempt.grade_label || 'Not captured'}</strong>
                  </div>
                </>
              )}
            </div>

            <div className="admin-modal-section">
              <div className="admin-results-review">
                {selectedAttempt.questions.map((question) => {
                  const state = answerState(question);

                  return (
                    <article key={question.question_id} className="admin-result-question">
                      <div className="admin-result-question-head">
                        <div>
                          <span className="admin-surface-kicker">Question {question.sequence_no}</span>
                          <h4>{question.question_text}</h4>
                        </div>
                        <span className={`admin-answer-state ${state.className}`}>
                          {state.label}
                        </span>
                      </div>

                      <div className="admin-result-answer-grid">
                        <div
                          className={`admin-result-answer-card ${
                            question.is_correct === true
                              ? 'is-submitted-correct'
                              : question.is_correct === false
                                ? 'is-submitted-wrong'
                                : 'is-submitted'
                          }`}
                        >
                          <span>Submitted Answer</span>
                          <strong>{question.submitted_answer}</strong>
                        </div>

                        {selectedAttempt.attempt.template_code !== 'end_user_satisfaction' ? (
                          <div className={`admin-result-answer-card ${question.correct_answer ? 'is-correct-answer' : ''}`}>
                            <span>Correct Answer</span>
                            <strong>{question.correct_answer || 'Not applicable'}</strong>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
