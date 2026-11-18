import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { fetchTrainingCompletion, fetchTrainingCompletionDetails } from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function formatDate(value) {
  if (!value) {
    return 'Not provided';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function formatBoolean(value) {
  return value ? 'Yes' : 'No';
}

export function TrainingCompletionPanel({ onBack = null }) {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    total_visits: 0,
    total_staff: 0,
    total_trained_staff: 0,
    average_coverage: null,
  });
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
  const [detailLoading, setDetailLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [selectedVisit, setSelectedVisit] = useState(null);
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

    async function loadRecords() {
      setLoading(true);

      try {
        const response = await fetchTrainingCompletion({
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
        setSummary(response.data.summary);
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

    loadRecords();

    return () => {
      active = false;
    };
  }, [pagination.page, pagination.per_page, deferredSearch, provinceId, districtId, facilityId]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, provinceId, districtId, facilityId]);

  const summaryCards = useMemo(
    () => [
      { id: 'visits', label: 'Validation Visits', value: summary.total_visits },
      { id: 'staff', label: 'Reported Staff', value: summary.total_staff },
      { id: 'trained', label: 'Reported Trained Staff', value: summary.total_trained_staff },
      {
        id: 'coverage',
        label: 'Average Coverage',
        value: summary.average_coverage !== null ? `${summary.average_coverage.toFixed(1)}%` : 'N/A',
      },
    ],
    [summary]
  );

  async function handleView(visitId) {
    setFeedback(null);
    setSelectedVisit(null);
    setDetailLoading(true);

    try {
      const response = await fetchTrainingCompletionDetails(visitId);
      setSelectedVisit(response.data.visit);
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
          <span className="admin-surface-kicker">Training Validation</span>
          <h2>Training Completion</h2>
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
              placeholder="Search facility, district, in-charge or contact"
            />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="admin-trainers-loading">
          <PageLoader label="Loading training completion records" />
        </div>
      ) : (
        <>
          <div className="admin-table-shell">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Province</th>
                  <th>District</th>
                  <th>Facility</th>
                  <th>Visit Date</th>
                  <th>Incharge Name</th>
                  <th>Incharge Contact</th>
                  <th>No. of Staff</th>
                  <th>Trained Staff</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td className="admin-empty-row" colSpan={10}>
                      No training completion records matched the selected filters.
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
                        <div className="admin-table-primary">{item.province_name}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.district_name}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.facility_name}</div>
                        <div className="admin-table-secondary">{item.special_place || item.reference}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{formatDate(item.visit_date)}</div>
                        <div className="admin-table-secondary">
                          Coverage {item.coverage_percentage.toFixed(0)}%
                        </div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.incharge_name}</div>
                        <div className="admin-table-secondary">{item.incharge_email || 'No email'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.incharge_contact}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.total_staff}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.trained_staff}</div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="admin-table-view-button"
                          onClick={() => handleView(item.id)}
                        >
                          View
                        </button>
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
              {' '}of {pagination.total} training completion records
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
        </>
      )}

      {detailLoading ? (
        <div className="admin-modal-backdrop">
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Loading record</span>
                <h3>Training completion details</h3>
              </div>
            </div>
            <div className="admin-modal-section">
              <PageLoader label="Loading visit details" />
            </div>
          </div>
        </div>
      ) : null}

      {selectedVisit ? (
        <div className="admin-modal-backdrop" onClick={() => setSelectedVisit(null)}>
          <div className="admin-modal-card admin-modal-card-wide" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Validation Summary</span>
                <h3>{selectedVisit.location.facility.name}</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close details"
                onClick={() => setSelectedVisit(null)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-modal-details-grid">
              <div className="admin-detail-item">
                <span>Reference</span>
                <strong>{selectedVisit.reference}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Visit Date</span>
                <strong>{formatDate(selectedVisit.visit_date)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Province</span>
                <strong>{selectedVisit.location.province.name}</strong>
              </div>
              <div className="admin-detail-item">
                <span>District</span>
                <strong>{selectedVisit.location.district.name}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Facility</span>
                <strong>{selectedVisit.location.facility.name}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Submitted Facility</span>
                <strong>{selectedVisit.location.submitted_facility_name || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Incharge Name</span>
                <strong>{selectedVisit.incharge.name}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Incharge Contact</span>
                <strong>{selectedVisit.incharge.contact}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Incharge Email</span>
                <strong>{selectedVisit.incharge.email || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Submitted By</span>
                <strong>{selectedVisit.incharge.submitted_name || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Total Staff</span>
                <strong>{selectedVisit.staffing.total_staff}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Trained Staff</span>
                <strong>
                  {selectedVisit.staffing.trained_staff} ({selectedVisit.staffing.coverage_percentage.toFixed(1)}%)
                </strong>
              </div>
              <div className="admin-detail-item">
                <span>Last Training Date</span>
                <strong>{formatDate(selectedVisit.last_training_date)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Created</span>
                <strong>{formatDate(selectedVisit.created_at)}</strong>
              </div>
            </div>

            <div className="admin-modal-section">
              <div className="admin-modal-details-grid">
                <div className="admin-detail-item">
                  <span>Biometrics Training</span>
                  <strong>{formatBoolean(selectedVisit.training_confirmation.biometrics_training)}</strong>
                </div>
                <div className="admin-detail-item">
                  <span>Classroom Training</span>
                  <strong>{formatBoolean(selectedVisit.training_confirmation.classroom_training)}</strong>
                </div>
                <div className="admin-detail-item">
                  <span>OJT Training</span>
                  <strong>{formatBoolean(selectedVisit.training_confirmation.ojt_training)}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
