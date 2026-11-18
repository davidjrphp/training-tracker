import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { fetchTrainingResults } from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const DEFAULT_SUMMARY = {
  total_attempts: 0,
  submitted_count: 0,
  draft_count: 0,
  average_completed_sections: null,
};

function formatDate(value) {
  if (!value) {
    return 'Not captured';
  }

  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

function formatDateTime(value) {
  if (!value) {
    return 'Not updated';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function statusClass(status) {
  return status === 'submitted' ? 'is-pass' : 'is-warning';
}

export function OjtResultsPanel({ onBack = null }) {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [search, setSearch] = useState('');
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
  const deferredSearch = useDeferredValue(search);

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
          resultType: 'ojt_checklist',
          page: pagination.page,
          perPage: pagination.per_page,
          search: deferredSearch,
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
  }, [pagination.page, pagination.per_page, deferredSearch, provinceId, districtId, facilityId]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, provinceId, districtId, facilityId]);

  const averageCompletedSections = Number(summary.average_completed_sections);

  const summaryCards = useMemo(
    () => [
      { id: 'total', label: 'Checklist Records', value: summary.total_attempts },
      { id: 'submitted', label: 'Submitted', value: summary.submitted_count },
      { id: 'draft', label: 'Draft', value: summary.draft_count },
      {
        id: 'avg_sections',
        label: 'Average Sections Saved',
        value: Number.isFinite(averageCompletedSections) ? `${averageCompletedSections.toFixed(1)} / 4` : 'N/A',
      },
    ],
    [averageCompletedSections, summary]
  );

  return (
    <section className="admin-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
          <span className="admin-surface-kicker">OJT Tracking</span>
          <h2>OJT Checklist Results</h2>
        </div>
        <div className="admin-board-actions">
          <div className="admin-results-audience">Facility staff</div>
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
              placeholder="Search NRC, trainee or facility"
            />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="admin-trainers-loading">
          <PageLoader label="Loading OJT checklist results" />
        </div>
      ) : (
        <>
          <div className="admin-table-shell">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>NRC</th>
                  <th>Trainee Name</th>
                  <th>Facility</th>
                  <th>OJT Start</th>
                  <th>OJT End</th>
                  <th>Sections</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td className="admin-empty-row" colSpan={8}>
                      No OJT checklist results matched the selected filters.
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
                        <div className="admin-table-primary">{item.participant.nrc || 'Not provided'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.participant.full_name || 'Unnamed trainee'}</div>
                        <div className="admin-table-secondary">
                          {item.location.province_name || 'Province not set'}
                          {' • '}
                          {item.location.district_name || 'District not set'}
                        </div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.facility_name || 'Not set'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{formatDate(item.ojt_start_date)}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{formatDate(item.ojt_end_date)}</div>
                      </td>
                      <td>
                        <span className={`admin-score-pill ${statusClass(item.status)}`}>
                          {item.completed_sections} / 4 - {item.status === 'submitted' ? 'Submitted' : 'Draft'}
                        </span>
                      </td>
                      <td>
                        <div className="admin-table-primary">{formatDateTime(item.updated_at)}</div>
                        <div className="admin-table-secondary">
                          ({item.status === 'submitted' ? 'Submitted' : 'Draft'})
                        </div>
                      </td>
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
              {' '}of {pagination.total} checklist records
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
    </section>
  );
}
