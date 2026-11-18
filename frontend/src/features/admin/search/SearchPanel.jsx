import { useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { fetchTraineeSearch } from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const EMPTY_FILTERS = {
  firstName: '',
  lastName: '',
  phone: '',
  nrc: '',
};

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function DotsVerticalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  );
}

export function SearchPanel({ onBack = null, onSearchFacility = null }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [submittedFilters, setSubmittedFilters] = useState(EMPTY_FILTERS);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [satisfactionOpen, setSatisfactionOpen] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState(null);
  const [assessmentTarget, setAssessmentTarget] = useState(null);
  const [satisfactionTarget, setSatisfactionTarget] = useState(null);

  useEffect(() => {
    if (!hasSearched) {
      setLoading(false);
      setItems([]);
      setPagination((current) => ({
        ...current,
        page: 1,
        total: 0,
        total_pages: 1,
      }));
      return undefined;
    }

    let active = true;

    async function load() {
      setLoading(true);

      try {
        const response = await fetchTraineeSearch({
          page: pagination.page,
          perPage: pagination.per_page,
          firstName: submittedFilters.firstName,
          lastName: submittedFilters.lastName,
          phone: submittedFilters.phone,
          nrc: submittedFilters.nrc,
        });

        if (!active) {
          return;
        }

        setItems(response.data.items);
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

    load();

    return () => {
      active = false;
    };
  }, [hasSearched, pagination.page, pagination.per_page, submittedFilters]);

  const hasActiveFilters = useMemo(
    () => Object.values(submittedFilters).some((value) => value.trim() !== ''),
    [submittedFilters]
  );

  function handleSearch(event) {
    event.preventDefault();
    setFeedback(null);
    setHasSearched(true);
    setMenuOpenId(null);
    setPagination((current) => ({ ...current, page: 1 }));
    setSubmittedFilters({
      firstName: filters.firstName.trim(),
      lastName: filters.lastName.trim(),
      phone: filters.phone.trim(),
      nrc: filters.nrc.trim(),
    });
  }

  function handleClear() {
    setFeedback(null);
    setMenuOpenId(null);
    setFilters(EMPTY_FILTERS);
    setSubmittedFilters(EMPTY_FILTERS);
    setHasSearched(false);
    setItems([]);
    setPagination((current) => ({ ...current, page: 1 }));
  }

  function handleOpenAssessment(item) {
    const reference = item.latest_registration?.reference || '';

    if (!reference) {
      setFeedback({
        tone: 'error',
        title: 'This trainee does not have a registration reference yet, so the assessment cannot be opened.',
      });
      setMenuOpenId(null);
      return;
    }

    setAssessmentTarget({
      fullName: item.full_name,
      reference,
    });
    setAssessmentOpen(true);
    setMenuOpenId(null);
  }

  function handleOpenSatisfaction(item) {
    const reference = item.latest_registration?.reference || '';

    if (!reference) {
      setFeedback({
        tone: 'error',
        title: 'This trainee does not have a registration reference yet, so user satisfaction cannot be opened.',
      });
      setMenuOpenId(null);
      return;
    }

    setSatisfactionTarget({
      fullName: item.full_name,
      reference,
    });
    setSatisfactionOpen(true);
    setMenuOpenId(null);
  }

  return (
    <section className="admin-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
          <span className="admin-surface-kicker">Reporting Search</span>
          <h2>Search</h2>
        </div>
        <div className="admin-board-actions">
          {onBack ? (
            <button type="button" className="admin-ghost-button" onClick={onBack}>
              Back
            </button>
          ) : null}
        </div>
      </div>

      {feedback ? <Notice tone={feedback.tone} title={feedback.title} /> : null}

      <div className="admin-search-panel">
        <div className="admin-search-panel-head">
          <div>
            <h3>Search Trainee</h3>
            <p>Find a registered trainee by name, phone number, or NRC, then continue with assessment or satisfaction workflows.</p>
          </div>
        </div>

        <form className="admin-search-form" onSubmit={handleSearch}>
          <label className="admin-search-form-field">
            <span>Surname</span>
            <input
              type="text"
              value={filters.lastName}
              onChange={(event) => setFilters((current) => ({ ...current, lastName: event.target.value }))}
              placeholder="Surname"
            />
          </label>

          <label className="admin-search-form-field">
            <span>First name</span>
            <input
              type="text"
              value={filters.firstName}
              onChange={(event) => setFilters((current) => ({ ...current, firstName: event.target.value }))}
              placeholder="First name"
            />
          </label>

          <label className="admin-search-form-field">
            <span>Phone Number</span>
            <input
              type="text"
              value={filters.phone}
              onChange={(event) => setFilters((current) => ({ ...current, phone: event.target.value }))}
              placeholder="Phone Number"
            />
          </label>

          <label className="admin-search-form-field">
            <span>NRC #</span>
            <input
              type="text"
              value={filters.nrc}
              onChange={(event) => setFilters((current) => ({ ...current, nrc: event.target.value.toUpperCase() }))}
              placeholder="NRC #"
            />
          </label>

          <div className="admin-search-form-actions">
            <button type="submit" className="admin-primary-button">
              Search
            </button>
            <button type="button" className="admin-ghost-button" onClick={handleClear}>
              Clear
            </button>
            <button
              type="button"
              className="admin-search-register-button"
              onClick={() => setRegistrationOpen(true)}
            >
              Register Trainee
            </button>
            <button
              type="button"
              className="admin-search-facility-button"
              onClick={() => (onSearchFacility ? onSearchFacility() : null)}
            >
              Search Facility
            </button>
          </div>
        </form>
      </div>

      <div className="admin-table-shell">
        {!hasSearched ? (
          <div className="admin-chart-empty">
            Enter the trainee details above, then press `Search` or hit `Enter` to load matching records.
          </div>
        ) : loading ? (
          <div className="admin-trainers-loading">
            <PageLoader label="Loading trainee records" />
          </div>
        ) : (
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>NRC</th>
                <th>Age</th>
                <th>Phone</th>
                <th>Province</th>
                <th>District</th>
                <th>Facility</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td className="admin-empty-row" colSpan={9}>
                    {hasActiveFilters
                      ? 'No trainees matched the current search filters.'
                      : 'No trainee records found yet.'}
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
                      <div className="admin-table-primary">{item.full_name}</div>
                      <div className="admin-table-secondary">
                        {item.organization_name || item.staff_category || 'Trainee'}
                      </div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.nrc}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.age_label}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.phone || 'Not recorded'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.province_name || 'Not set'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.district_name || 'Not set'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.facility_name || 'Not set'}</div>
                    </td>
                    <td className="admin-table-actions-cell">
                      <div className="admin-row-menu">
                        <button
                          type="button"
                          className="admin-row-menu-trigger"
                          onClick={() => setMenuOpenId((current) => (current === item.id ? null : item.id))}
                          aria-label={`Open actions for ${item.full_name}`}
                        >
                          <DotsVerticalIcon />
                        </button>

                        {menuOpenId === item.id ? (
                          <div className="admin-row-menu-dropdown">
                            <button type="button" onClick={() => handleOpenAssessment(item)}>
                              Assess trainee
                            </button>
                            <button type="button" onClick={() => handleOpenSatisfaction(item)}>
                              User satisfaction
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {hasSearched && !loading ? (
        <div className="admin-table-footer">
          <p>
            Showing {items.length === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1}
            {' '}to {Math.min(pagination.page * pagination.per_page, pagination.total)}
            {' '}of {pagination.total} trainee records
          </p>

          <div className="admin-search-footer-actions">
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
                    className={`admin-pagination-button ${pageNumber === pagination.page ? 'is-active' : ''}`}
                    onClick={() => setPagination((current) => ({ ...current, page: pageNumber }))}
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
        </div>
      ) : null}

      {registrationOpen ? (
        <div className="admin-modal-backdrop" onClick={() => setRegistrationOpen(false)}>
          <div className="admin-modal-card admin-modal-card-shell" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">In-Shell Registration</span>
                <h3>Register Trainee</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close registration"
                onClick={() => setRegistrationOpen(false)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-shell-embed-note">
              Use the form below to register a trainee without leaving the current workspace. After submission, close this window and run the search again if you want to confirm the new record.
            </div>

            <div className="admin-shell-embed-frame-wrap">
              <iframe
                title="Register trainee"
                src="/training/register"
                className="admin-shell-embed-frame"
              />
            </div>
          </div>
        </div>
      ) : null}

      {assessmentOpen && assessmentTarget ? (
        <div className="admin-modal-backdrop" onClick={() => setAssessmentOpen(false)}>
          <div className="admin-modal-card admin-modal-card-shell" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">In-Shell Assessment</span>
                <h3>Assess Trainee</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close assessment"
                onClick={() => setAssessmentOpen(false)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-shell-embed-note">
              Complete the competence assessment for <strong>{assessmentTarget.fullName}</strong>.
              After submission, close this window to continue working in the admin shell.
            </div>

            <div className="admin-shell-embed-frame-wrap">
              <iframe
                title={`Assess ${assessmentTarget.fullName}`}
                src={`/training/competence-assessment?ref=${encodeURIComponent(assessmentTarget.reference)}`}
                className="admin-shell-embed-frame"
              />
            </div>
          </div>
        </div>
      ) : null}

      {satisfactionOpen && satisfactionTarget ? (
        <div className="admin-modal-backdrop" onClick={() => setSatisfactionOpen(false)}>
          <div className="admin-modal-card admin-modal-card-shell" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">In-Shell Satisfaction</span>
                <h3>User Satisfaction</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close satisfaction form"
                onClick={() => setSatisfactionOpen(false)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-shell-embed-note">
              Complete the end user satisfaction form for <strong>{satisfactionTarget.fullName}</strong>.
              This step is available after the competence assessment has been submitted.
            </div>

            <div className="admin-shell-embed-frame-wrap">
              <iframe
                title={`User satisfaction for ${satisfactionTarget.fullName}`}
                src={`/training/user-satisfaction?ref=${encodeURIComponent(satisfactionTarget.reference)}`}
                className="admin-shell-embed-frame"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
