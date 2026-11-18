import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { fetchAttendance } from './api.js';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'registered', label: 'Registered' },
  { value: 'attended', label: 'Attended' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50];

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function formatStatus(status) {
  return {
    registered: 'Registered',
    attended: 'Attended',
    completed: 'Completed',
    cancelled: 'Cancelled',
  }[status] ?? status;
}

function statusClass(status) {
  return {
    registered: 'is-pending',
    attended: 'is-active',
    completed: 'is-active',
    cancelled: 'is-disabled',
  }[status] ?? 'is-pending';
}

function renderProgress(progress, label) {
  if (!progress?.completed) {
    return (
      <>
        <span className="admin-status-pill is-pending">Pending</span>
        <div className="admin-table-secondary">{label} not submitted</div>
      </>
    );
  }

  return (
    <>
      <span className="admin-status-pill is-active">Completed</span>
      <div className="admin-table-secondary">
        {progress.score !== null && progress.score !== undefined
          ? `Score: ${progress.score.toFixed(0)}%`
          : 'Submitted'}
      </div>
    </>
  );
}

export function AttendancePanel({
  onBack = null,
  title = 'Attendance',
  kicker = 'Attendance Management',
}) {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    total_registrations: 0,
    registered_count: 0,
    attended_count: 0,
    completed_count: 0,
    pretest_completed_count: 0,
    posttest_completed_count: 0,
    evaluation_completed_count: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [provinceId, setProvinceId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [facilityId, setFacilityId] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
  });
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

    async function loadAttendance() {
      setLoading(true);

      try {
        const response = await fetchAttendance({
          page: pagination.page,
          perPage: pagination.per_page,
          search: deferredSearch,
          status,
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

    loadAttendance();

    return () => {
      active = false;
    };
  }, [pagination.page, pagination.per_page, deferredSearch, status, provinceId, districtId, facilityId]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, status, provinceId, districtId, facilityId]);

  const summaryCards = useMemo(
    () => [
      { id: 'total', label: 'Trainees Registered', value: summary.total_registrations },
      { id: 'pre', label: 'Pre-Tests Completed', value: summary.pretest_completed_count },
      { id: 'post', label: 'Post-Tests Completed', value: summary.posttest_completed_count },
      { id: 'eval', label: 'Evaluations Submitted', value: summary.evaluation_completed_count },
    ],
    [summary]
  );

  return (
    <section className="admin-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
            <span className="admin-surface-kicker">{kicker}</span>
            <h2>{title}</h2>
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
            <span>Status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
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
              placeholder="Search trainee, NRC, facility or ref"
            />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="admin-trainers-loading">
          <PageLoader label="Loading attendance records" />
        </div>
      ) : (
        <>
          <div className="admin-table-shell">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Full Name</th>
                  <th>Email</th>
                  <th>Phone Number</th>
                  <th>Province</th>
                  <th>District</th>
                  <th>Facility</th>
                  <th>Special Place</th>
                  <th>Organization</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td className="admin-empty-row" colSpan={10}>
                      No attendance records matched the selected filters.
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
                        <div className="admin-table-primary">{item.participant.full_name}</div>
                        <div className="admin-table-secondary">{item.reference}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.participant.email || 'Not provided'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.participant.phone || 'Not provided'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.province_name || 'Not set'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.district_name || 'Not set'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">
                          {item.location.facility_name || item.location.specific_facility_name || 'Not set'}
                        </div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.location.special_place || 'Not provided'}</div>
                      </td>
                      <td>
                        <div className="admin-table-primary">{item.organization_name || 'Not captured'}</div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="admin-table-view-button"
                          onClick={() => setSelectedItem(item)}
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
              {' '}of {pagination.total} attendance records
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

      {selectedItem ? (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <section className="admin-modal-card admin-modal-card-wide">
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Trainee Details</span>
                <h3>{selectedItem.participant.full_name}</h3>
              </div>

              <button
                type="button"
                className="admin-modal-close"
                aria-label="Close details"
                onClick={() => setSelectedItem(null)}
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-modal-details-grid">
              <div className="admin-detail-item">
                <span>Reference</span>
                <strong>{selectedItem.reference}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Status</span>
                <strong>{formatStatus(selectedItem.registration_status)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Email</span>
                <strong>{selectedItem.participant.email || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Phone Number</span>
                <strong>{selectedItem.participant.phone || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>NRC</span>
                <strong>{selectedItem.participant.nrc}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Organization</span>
                <strong>{selectedItem.organization_name || 'Not captured'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Staff Type</span>
                <strong>{selectedItem.participant.staff_type || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Role</span>
                <strong>{selectedItem.participant.role_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Province</span>
                <strong>{selectedItem.location.province_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>District</span>
                <strong>{selectedItem.location.district_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Facility</span>
                <strong>{selectedItem.location.facility_name || selectedItem.location.specific_facility_name || 'Not set'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Special Place</span>
                <strong>{selectedItem.location.special_place || 'Not provided'}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Training Type</span>
                <strong>{selectedItem.training.label}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Training Event</span>
                <strong>{selectedItem.training.event_title}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Date of Registration</span>
                <strong>{selectedItem.registration_date}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Pre-Test</span>
                <strong>
                  {selectedItem.progress.pre_test.completed
                    ? selectedItem.progress.pre_test.score !== null
                      ? `Completed (${selectedItem.progress.pre_test.score.toFixed(0)}%)`
                      : 'Completed'
                    : 'Pending'}
                </strong>
              </div>
              <div className="admin-detail-item">
                <span>Post-Test</span>
                <strong>
                  {selectedItem.progress.post_test.completed
                    ? selectedItem.progress.post_test.score !== null
                      ? `Completed (${selectedItem.progress.post_test.score.toFixed(0)}%)`
                      : 'Completed'
                    : 'Pending'}
                </strong>
              </div>
              <div className="admin-detail-item">
                <span>Evaluation</span>
                <strong>{selectedItem.progress.evaluation.completed ? 'Completed' : 'Pending'}</strong>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
