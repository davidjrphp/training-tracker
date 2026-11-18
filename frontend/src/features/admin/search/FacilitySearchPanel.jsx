import { useEffect, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { fetchFacilityTrainees } from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

const EMPTY_FILTERS = {
  provinceId: '',
  districtId: '',
  facilityId: '',
};

export function FacilitySearchPanel({ onBack = null }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [submittedFilters, setSubmittedFilters] = useState(EMPTY_FILTERS);
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
  });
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
  const [ojtOpen, setOjtOpen] = useState(false);
  const [ojtTarget, setOjtTarget] = useState(null);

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
      if (!filters.provinceId) {
        setLookups((current) => ({ ...current, districts: [], facilities: [] }));
        setFilters((current) => ({ ...current, districtId: '', facilityId: '' }));
        return;
      }

      try {
        const response = await districtLookups(filters.provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          districts: response.data.districts,
          facilities: [],
        }));
        setFilters((current) => ({ ...current, districtId: '', facilityId: '' }));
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
  }, [filters.provinceId]);

  useEffect(() => {
    let active = true;

    async function loadFacilities() {
      if (!filters.districtId) {
        setLookups((current) => ({ ...current, facilities: [] }));
        setFilters((current) => ({ ...current, facilityId: '' }));
        return;
      }

      try {
        const response = await facilityLookups(filters.districtId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          facilities: response.data.facilities,
        }));
        setFilters((current) => ({ ...current, facilityId: '' }));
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
  }, [filters.districtId]);

  useEffect(() => {
    if (!hasSearched) {
      setItems([]);
      setLoading(false);
      return undefined;
    }

    let active = true;

    async function load() {
      setLoading(true);

      try {
        const response = await fetchFacilityTrainees({
          page: pagination.page,
          perPage: pagination.per_page,
          provinceId: submittedFilters.provinceId,
          districtId: submittedFilters.districtId,
          facilityId: submittedFilters.facilityId,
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

  function handleSearch(event) {
    event.preventDefault();
    setFeedback(null);

    if (!filters.provinceId || !filters.districtId || !filters.facilityId) {
      setFeedback({
        tone: 'error',
        title: 'Select province, district, and facility before searching.',
      });
      return;
    }

    setHasSearched(true);
    setPagination((current) => ({ ...current, page: 1 }));
    setSubmittedFilters({
      provinceId: filters.provinceId,
      districtId: filters.districtId,
      facilityId: filters.facilityId,
    });
  }

  function handleClear() {
    setFeedback(null);
    setHasSearched(false);
    setItems([]);
    setSubmittedFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setLookups((current) => ({
      ...current,
      districts: [],
      facilities: [],
    }));
    setPagination((current) => ({
      ...current,
      page: 1,
      total: 0,
      total_pages: 1,
    }));
  }

  function handleOpenOjt(item) {
    const reference = item.latest_registration?.reference || '';

    if (!reference) {
      setFeedback({
        tone: 'error',
        title: 'This trainee does not have a registration reference yet, so the OJT checklist cannot be opened.',
      });
      return;
    }

    setOjtTarget({
      fullName: item.full_name,
      reference,
    });
    setOjtOpen(true);
  }

  return (
    <section className="admin-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
          <span className="admin-surface-kicker">Reporting Search</span>
          <h2>Search Facility</h2>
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
            <h3>Search Facility</h3>
            <p>Select the reporting location to load all trainees attached to that facility for OJT follow-up.</p>
          </div>
        </div>

        <form className="admin-search-form" onSubmit={handleSearch}>
          <label className="admin-search-form-field">
            <span>Province</span>
            <select
              value={filters.provinceId}
              onChange={(event) => setFilters((current) => ({ ...current, provinceId: event.target.value }))}
            >
              <option value="">Select province</option>
              {lookups.provinces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label ?? item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-search-form-field">
            <span>District</span>
            <select
              value={filters.districtId}
              disabled={!filters.provinceId}
              onChange={(event) => setFilters((current) => ({ ...current, districtId: event.target.value }))}
            >
              <option value="">Select district</option>
              {lookups.districts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label ?? item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-search-form-field">
            <span>Facility</span>
            <select
              value={filters.facilityId}
              disabled={!filters.districtId}
              onChange={(event) => setFilters((current) => ({ ...current, facilityId: event.target.value }))}
            >
              <option value="">Select facility</option>
              {lookups.facilities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label ?? item.name}
                </option>
              ))}
            </select>
          </label>

          <div className="admin-search-form-actions">
            <button type="submit" className="admin-primary-button">
              Search
            </button>
            <button type="button" className="admin-ghost-button" onClick={handleClear}>
              Clear
            </button>
          </div>
        </form>
      </div>

      <div className="admin-table-shell">
        {!hasSearched ? (
          <div className="admin-chart-empty">
            Select the facility above, then press `Search` to load all trainees registered against that location.
          </div>
        ) : loading ? (
          <div className="admin-trainers-loading">
            <PageLoader label="Loading facility trainees" />
          </div>
        ) : (
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Trainee Name</th>
                <th>NRC</th>
                <th>Phone</th>
                <th>Staff Type</th>
                <th>Organization</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td className="admin-empty-row" colSpan={7}>
                    No trainees were found for the selected facility.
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
                      <div className="admin-table-secondary">{item.email || item.latest_registration?.reference || 'Registered trainee'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.nrc || 'Not provided'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.phone || 'Not recorded'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.staff_category || 'Not set'}</div>
                    </td>
                    <td>
                      <div className="admin-table-primary">{item.organization_name || 'Not captured'}</div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="admin-table-view-button"
                        onClick={() => handleOpenOjt(item)}
                      >
                        OJT Checklist
                      </button>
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

              {Array.from({ length: pagination.total_pages }, (_, index) => index + 1).map((pageNumber) => (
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

      {ojtOpen && ojtTarget ? (
        <div className="admin-modal-backdrop" onClick={() => setOjtOpen(false)}>
          <div className="admin-modal-card admin-modal-card-shell" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">In-Shell OJT</span>
                <h3>OJT Checklist</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close OJT checklist"
                onClick={() => setOjtOpen(false)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-shell-embed-note">
              Complete the OJT checklist for <strong>{ojtTarget.fullName}</strong>.
              After submission, close this window to continue working in the facility trainee list.
            </div>

            <div className="admin-shell-embed-frame-wrap">
              <iframe
                title={`OJT checklist for ${ojtTarget.fullName}`}
                src={`/training/ojt-checklist?ref=${encodeURIComponent(ojtTarget.reference)}`}
                className="admin-shell-embed-frame"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
