import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { fetchDeployments, updateDeployment } from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'activated', label: 'Activated' },
  { value: 'completed', label: 'Completed' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'cancelled', label: 'Cancelled' },
];
const NETWORK_OPTIONS = ['None', 'Starlink', 'APN'];
const MOBILE_NETWORK_OPTIONS = ['Starlink', 'Zamtel', 'Airtel', 'MTN', 'GWAN'];

function EllipsisIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ToggleField({ label, value, onChange, disabled = false }) {
  return (
    <div className="admin-deployment-toggle-field">
      <span>{label}</span>
      <div className={`admin-deployment-toggle${disabled ? ' is-disabled' : ''}`}>
        <button
          type="button"
          className={value === 'yes' ? 'is-selected' : ''}
          disabled={disabled}
          onClick={() => onChange('yes')}
        >
          Yes
        </button>
        <button
          type="button"
          className={value === 'no' ? 'is-selected' : ''}
          disabled={disabled}
          onClick={() => onChange('no')}
        >
          No
        </button>
      </div>
    </div>
  );
}

function DetailItem({ label, value }) {
  return (
    <div className="admin-detail-item">
      <span>{label}</span>
      <strong>{value || 'Not available'}</strong>
    </div>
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

function formatStatus(value) {
  return {
    pending: 'Pending',
    activated: 'Activated',
    completed: 'Completed',
    on_hold: 'On hold',
    cancelled: 'Cancelled',
  }[value] ?? value;
}

function statusClass(value) {
  return {
    pending: 'is-pending',
    activated: 'is-active',
    completed: 'is-active',
    on_hold: 'is-pending',
    cancelled: 'is-disabled',
  }[value] ?? 'is-pending';
}

function toToggleValue(value) {
  if (value === true) {
    return 'yes';
  }

  if (value === false) {
    return 'no';
  }

  return '';
}

function normalizeBoolean(value) {
  if (value === 'yes') {
    return true;
  }

  if (value === 'no') {
    return false;
  }

  return null;
}

function createEditForm() {
  return {
    deploymentId: null,
    activatedAt: '',
    phaseName: '',
    provinceName: '',
    districtName: '',
    facilityName: '',
    mflCode: '',
    latestTxCur: '',
    latestTxNew: '',
    networkType: '',
    antennaInstalled: '',
    latencyMs: '',
    rssiBefore: '',
    rssiAfter: '',
    primaryIpAddress: '',
    secondaryIpAddress: '',
    primaryNetwork: '',
    secondaryNetwork: '',
    primaryPhoneNumber: '',
    hasPowerBackup: '',
    careproAccessible: '',
    legacySearchable: '',
    legacyUninstalled: '',
    boostingRequired: '',
    status: 'pending',
    notes: '',
  };
}

export function DeploymentResultsPanel({ onBack = null }) {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    total_deployments: 0,
    pending_count: 0,
    activated_count: 0,
    completed_count: 0,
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
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [menuDeploymentId, setMenuDeploymentId] = useState(null);
  const [selectedDeployment, setSelectedDeployment] = useState(null);
  const [editForm, setEditForm] = useState(createEditForm());
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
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

    async function loadDeployments() {
      setLoading(true);

      try {
        const response = await fetchDeployments({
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

        setItems(response.data.items ?? []);
        setSummary(response.data.summary ?? {});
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

    loadDeployments();

    return () => {
      active = false;
    };
  }, [pagination.page, pagination.per_page, deferredSearch, status, provinceId, districtId, facilityId]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, status, provinceId, districtId, facilityId]);

  function openEditModal(item) {
    setMenuDeploymentId(null);
    setErrors({});
    setSelectedDeployment(item);
    setEditForm({
      deploymentId: item.id,
      activatedAt: item.activated_at ?? '',
      phaseName: item.phase_name ?? 'Not assigned',
      provinceName: item.province?.name ?? '',
      districtName: item.district?.name ?? '',
      facilityName: item.facility?.name ?? '',
      mflCode: item.facility?.mfl_code ?? '',
      latestTxCur: String(item.latest_tx_cur ?? ''),
      latestTxNew: String(item.latest_tx_new ?? ''),
      networkType: item.network_type ?? '',
      antennaInstalled: toToggleValue(item.antenna_installed),
      latencyMs: item.latency_ms ?? '',
      rssiBefore: item.rssi_before ?? '',
      rssiAfter: item.rssi_after ?? '',
      primaryIpAddress: item.primary_ip_address ?? '',
      secondaryIpAddress: item.secondary_ip_address ?? '',
      primaryNetwork: item.primary_network ?? '',
      secondaryNetwork: item.secondary_network ?? '',
      primaryPhoneNumber: item.primary_phone_number ?? '',
      hasPowerBackup: toToggleValue(item.has_power_backup),
      careproAccessible: toToggleValue(item.carepro_accessible),
      legacySearchable: toToggleValue(item.legacy_searchable),
      legacyUninstalled: toToggleValue(item.legacy_uninstalled),
      boostingRequired: toToggleValue(item.boosting_required),
      status: item.status ?? 'pending',
      notes: item.notes ?? '',
    });
  }

  function closeModal() {
    setSelectedDeployment(null);
    setEditForm(createEditForm());
    setErrors({});
    setSaving(false);
  }

  function updateEditField(key, value) {
    setEditForm((current) => ({
      ...current,
      [key]: value,
    }));

    setErrors((current) => {
      if (!current[key]) {
        return current;
      }

      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function handleNetworkTypeChange(value) {
    setEditForm((current) => ({
      ...current,
      networkType: value,
      antennaInstalled: value === 'Starlink' ? '' : current.antennaInstalled,
      rssiBefore: value === 'Starlink' ? '' : current.rssiBefore,
      rssiAfter: value === 'Starlink' ? '' : current.rssiAfter,
    }));
  }

  function handleAntennaChange(value) {
    setEditForm((current) => ({
      ...current,
      antennaInstalled: value,
      rssiBefore: value === 'yes' ? current.rssiBefore : '',
      rssiAfter: value === 'yes' ? current.rssiAfter : '',
    }));
  }

  function validateClient() {
    const nextErrors = {};

    if (!editForm.networkType) {
      nextErrors.network_type = 'Select the network type installed.';
    }

    if (!editForm.primaryNetwork) {
      nextErrors.primary_network = 'Select the primary mobile network.';
    }

    if (!editForm.status) {
      nextErrors.status = 'Select the activation status.';
    }

    ['hasPowerBackup', 'careproAccessible', 'legacySearchable', 'legacyUninstalled', 'boostingRequired'].forEach((key) => {
      if (!editForm[key]) {
        nextErrors[key] = 'Select Yes or No.';
      }
    });

    if (editForm.networkType === 'APN') {
      if (!String(editForm.primaryIpAddress).trim()) {
        nextErrors.primary_ip_address = 'Primary IP address is required for APN.';
      }

      if (!String(editForm.primaryPhoneNumber).trim()) {
        nextErrors.primary_phone_number = 'Primary phone number is required for APN.';
      }
    }

    if (editForm.networkType !== 'Starlink' && editForm.antennaInstalled === 'yes') {
      if (!String(editForm.rssiBefore).trim()) {
        nextErrors.rssi_before = 'RSSI before boosting is required when antenna is installed.';
      }

      if (!String(editForm.rssiAfter).trim()) {
        nextErrors.rssi_after = 'RSSI after boosting is required when antenna is installed.';
      }
    }

    return nextErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFeedback(null);

    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      setFeedback({
        tone: 'error',
        title: 'Please complete the required deployment update fields.',
      });
      return;
    }

    setSaving(true);

    try {
      const response = await updateDeployment({
        deployment_id: editForm.deploymentId,
        latest_tx_cur: editForm.latestTxCur,
        latest_tx_new: editForm.latestTxNew,
        network_type: editForm.networkType,
        antenna_installed: normalizeBoolean(editForm.antennaInstalled),
        latency_ms: editForm.latencyMs,
        rssi_before: editForm.rssiBefore,
        rssi_after: editForm.rssiAfter,
        primary_ip_address: editForm.primaryIpAddress,
        secondary_ip_address: editForm.secondaryIpAddress,
        primary_network: editForm.primaryNetwork,
        secondary_network: editForm.secondaryNetwork,
        primary_phone_number: editForm.primaryPhoneNumber,
        has_power_backup: normalizeBoolean(editForm.hasPowerBackup),
        carepro_accessible: normalizeBoolean(editForm.careproAccessible),
        legacy_searchable: normalizeBoolean(editForm.legacySearchable),
        legacy_uninstalled: normalizeBoolean(editForm.legacyUninstalled),
        boosting_required: normalizeBoolean(editForm.boostingRequired),
        status: editForm.status,
        notes: editForm.notes,
      });

      setItems((current) =>
        current.map((item) => (item.id === editForm.deploymentId ? response.data.deployment : item))
      );
      setFeedback({
        tone: 'success',
        title: response.message,
      });
      closeModal();
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setSaving(false);
    }
  }

  const visiblePages = useMemo(() => {
    const totalPages = pagination.total_pages || 1;
    const current = pagination.page || 1;
    const pages = [];

    for (let page = Math.max(1, current - 1); page <= Math.min(totalPages, current + 1); page += 1) {
      pages.push(page);
    }

    return pages;
  }, [pagination.page, pagination.total_pages]);

  const showingFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1;
  const showingTo = Math.min(pagination.page * pagination.per_page, pagination.total);

  return (
    <>
      <section className="admin-board">
        <div className="admin-board-head admin-board-head-trainers">
          <div>
            <span className="admin-surface-kicker">Deployment Tracking</span>
            <h2>Deployment Results</h2>
          </div>
          <div className="admin-board-actions">
            {onBack ? (
              <button type="button" className="admin-ghost-button" onClick={onBack}>
                Back
              </button>
            ) : null}
          </div>
        </div>

        {feedback ? <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} /> : null}

        <div className="admin-attendance-summary">
          <article className="admin-attendance-summary-card">
            <span>Total deployments</span>
            <strong>{summary.total_deployments ?? 0}</strong>
          </article>
          <article className="admin-attendance-summary-card">
            <span>Pending</span>
            <strong>{summary.pending_count ?? 0}</strong>
          </article>
          <article className="admin-attendance-summary-card">
            <span>Activated</span>
            <strong>{summary.activated_count ?? 0}</strong>
          </article>
          <article className="admin-attendance-summary-card">
            <span>Completed</span>
            <strong>{summary.completed_count ?? 0}</strong>
          </article>
        </div>

        <div className="admin-trainers-toolbar admin-attendance-toolbar">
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
            <span>entries</span>
          </label>

          <div className="admin-trainers-toolbar-right">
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
                {lookups.provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.label ?? province.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-inline-filter">
              <span>District</span>
              <select value={districtId} disabled={!provinceId} onChange={(event) => setDistrictId(event.target.value)}>
                <option value="">All districts</option>
                {lookups.districts.map((district) => (
                  <option key={district.id} value={district.id}>
                    {district.label ?? district.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-inline-filter">
              <span>Facility</span>
              <select value={facilityId} disabled={!districtId} onChange={(event) => setFacilityId(event.target.value)}>
                <option value="">All facilities</option>
                {lookups.facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.label ?? facility.name}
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
                placeholder="Search facility, MFL, phone, province"
              />
            </label>
          </div>
        </div>

        {loading ? (
          <div className="admin-trainers-loading">
            <PageLoader label="Loading deployment results" compact />
          </div>
        ) : (
          <>
            <div className="admin-table-shell">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>MFL Code</th>
                    <th>Activation Date</th>
                    <th>Facility</th>
                    <th>District</th>
                    <th>Province</th>
                    <th>Network Type</th>
                    <th>Phone Number</th>
                    <th>Submitted By</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length > 0 ? (
                    items.map((item, index) => (
                      <tr key={item.id}>
                        <td>{showingFrom + index}</td>
                        <td>{item.facility?.mfl_code || 'Not set'}</td>
                        <td>{formatDate(item.activated_at)}</td>
                        <td>{item.facility?.name || 'Not assigned'}</td>
                        <td>{item.district?.name || 'Not assigned'}</td>
                        <td>{item.province?.name || 'Not assigned'}</td>
                        <td>{item.network_type || 'Not set'}</td>
                        <td>{item.primary_phone_number || 'Not provided'}</td>
                        <td>{item.submitted_by_name || 'Unknown'}</td>
                        <td>
                          <span className={`admin-status-pill ${statusClass(item.status)}`}>
                            {formatStatus(item.status)}
                          </span>
                        </td>
                        <td className="admin-table-actions-cell">
                          <div className="admin-row-menu">
                            <button
                              type="button"
                              className="admin-row-menu-trigger"
                              onClick={() => setMenuDeploymentId((current) => (current === item.id ? null : item.id))}
                              aria-label={`Open actions for ${item.facility?.name || 'deployment'}`}
                            >
                              <EllipsisIcon />
                            </button>

                            {menuDeploymentId === item.id ? (
                              <div className="admin-row-menu-dropdown">
                                <button type="button" onClick={() => openEditModal(item)}>
                                  Update facility
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="11" className="admin-empty-row">
                        No deployment records matched the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="admin-table-footer">
              <p>
                Showing {showingFrom} to {showingTo} of {pagination.total} deployment records
              </p>

              <div className="admin-pagination">
                <button
                  type="button"
                  className="admin-pagination-button"
                  disabled={pagination.page <= 1}
                  onClick={() =>
                    setPagination((current) => ({ ...current, page: Math.max(1, current.page - 1) }))
                  }
                >
                  Previous
                </button>

                {visiblePages.map((page) => (
                  <button
                    key={page}
                    type="button"
                    className={`admin-pagination-button${page === pagination.page ? ' is-active' : ''}`}
                    onClick={() => setPagination((current) => ({ ...current, page }))}
                  >
                    {page}
                  </button>
                ))}

                <button
                  type="button"
                  className="admin-pagination-button"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() =>
                    setPagination((current) => ({
                      ...current,
                      page: Math.min(current.total_pages, current.page + 1),
                    }))
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {selectedDeployment ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section
            className="admin-modal-card admin-modal-card-wide"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Deployment Update</span>
                <h3>Update Facility Deployment</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close deployment update form">
                <CloseIcon />
              </button>
            </div>

            <form className="admin-edit-form" onSubmit={handleSubmit}>
              <div className="admin-modal-details-grid">
                <DetailItem label="Activation Date" value={formatDate(editForm.activatedAt)} />
                <DetailItem label="Deployment Phase" value={editForm.phaseName} />
                <DetailItem label="Province" value={editForm.provinceName} />
                <DetailItem label="District" value={editForm.districtName} />
                <DetailItem label="Facility" value={editForm.facilityName} />
                <DetailItem label="MFL Code" value={editForm.mflCode} />
              </div>

              <div className="admin-filters admin-deployment-grid admin-deployment-form-grid">
                <label className="admin-filter">
                  <span>Latest Tx Cur (last month)</span>
                  <input
                    type="number"
                    min="0"
                    value={editForm.latestTxCur}
                    onChange={(event) => updateEditField('latestTxCur', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>Tx New (last month)</span>
                  <input
                    type="number"
                    min="0"
                    value={editForm.latestTxNew}
                    onChange={(event) => updateEditField('latestTxNew', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>Network type installed</span>
                  <select value={editForm.networkType} onChange={(event) => handleNetworkTypeChange(event.target.value)}>
                    <option value="">Select network type</option>
                    {NETWORK_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <ToggleField
                  label="High gain antenna installed"
                  value={editForm.antennaInstalled}
                  disabled={editForm.networkType === 'Starlink'}
                  onChange={handleAntennaChange}
                />

                <label className="admin-filter">
                  <span>Latency (ms)</span>
                  <input
                    type="number"
                    min="0"
                    value={editForm.latencyMs}
                    onChange={(event) => updateEditField('latencyMs', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>RSSI before boosting</span>
                  <input
                    type="number"
                    min="-150"
                    max="0"
                    step="0.01"
                    disabled={editForm.networkType === 'Starlink' || editForm.antennaInstalled !== 'yes'}
                    value={editForm.rssiBefore}
                    onChange={(event) => updateEditField('rssiBefore', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>RSSI after boosting</span>
                  <input
                    type="number"
                    min="-150"
                    max="0"
                    step="0.01"
                    disabled={editForm.networkType === 'Starlink' || editForm.antennaInstalled !== 'yes'}
                    value={editForm.rssiAfter}
                    onChange={(event) => updateEditField('rssiAfter', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>Primary IP address</span>
                  <input
                    type="text"
                    value={editForm.primaryIpAddress}
                    onChange={(event) => updateEditField('primaryIpAddress', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>Secondary IP address</span>
                  <input
                    type="text"
                    value={editForm.secondaryIpAddress}
                    onChange={(event) => updateEditField('secondaryIpAddress', event.target.value)}
                  />
                </label>

                <label className="admin-filter">
                  <span>Primary mobile network</span>
                  <select value={editForm.primaryNetwork} onChange={(event) => updateEditField('primaryNetwork', event.target.value)}>
                    <option value="">Select primary network</option>
                    {MOBILE_NETWORK_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="admin-filter">
                  <span>Secondary mobile network</span>
                  <select value={editForm.secondaryNetwork} onChange={(event) => updateEditField('secondaryNetwork', event.target.value)}>
                    <option value="">Select secondary network</option>
                    {MOBILE_NETWORK_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="admin-filter">
                  <span>Primary phone number</span>
                  <input
                    type="text"
                    value={editForm.primaryPhoneNumber}
                    onChange={(event) => updateEditField('primaryPhoneNumber', event.target.value)}
                  />
                </label>

                <div className="admin-deployment-toggle-stack">
                  <ToggleField
                    label="Power backup installed"
                    value={editForm.hasPowerBackup}
                    onChange={(value) => updateEditField('hasPowerBackup', value)}
                  />
                  <ToggleField
                    label="CarePro accessible on all devices"
                    value={editForm.careproAccessible}
                    onChange={(value) => updateEditField('careproAccessible', value)}
                  />
                </div>

                <div className="admin-deployment-toggle-stack">
                  <ToggleField
                    label="Users can search legacy EHR records"
                    value={editForm.legacySearchable}
                    onChange={(value) => updateEditField('legacySearchable', value)}
                  />
                  <ToggleField
                    label="Legacy SmartCare uninstalled"
                    value={editForm.legacyUninstalled}
                    onChange={(value) => updateEditField('legacyUninstalled', value)}
                  />
                </div>

                <div className="admin-deployment-toggle-stack">
                  <ToggleField
                    label="Network signal boosting required"
                    value={editForm.boostingRequired}
                    onChange={(value) => updateEditField('boostingRequired', value)}
                  />
                  <label className="admin-filter">
                    <span>Activation status</span>
                    <select value={editForm.status} onChange={(event) => updateEditField('status', event.target.value)}>
                      {STATUS_OPTIONS.filter((option) => option.value).map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="admin-filter admin-deployment-notes">
                  <span>Notes</span>
                  <textarea
                    value={editForm.notes}
                    onChange={(event) => updateEditField('notes', event.target.value)}
                    placeholder="Optional deployment notes"
                  />
                </label>
              </div>

              {Object.keys(errors).length > 0 ? (
                <div className="admin-deployment-errors">
                  {Object.entries(errors).map(([key, message]) => (
                    <div key={key}>{message}</div>
                  ))}
                </div>
              ) : null}

              <div className="admin-modal-actions">
                <button type="button" className="admin-ghost-button" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={saving}>
                  {saving ? 'Saving...' : 'Update facility'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
