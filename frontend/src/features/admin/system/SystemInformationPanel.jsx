import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, registrationLookups } from '../../auth/api.js';
import {
  createDeploymentPhase,
  createFacility,
  createProvincialTarget,
  fetchAuditLogs,
  fetchFacilities,
  fetchSystemLookups,
  updateFacility,
  updateDeploymentPhase,
} from './api.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active only' },
  { value: 'inactive', label: 'Inactive only' },
];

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

function emptyForm() {
  return {
    facilityId: null,
    provinceId: '',
    districtId: '',
    name: '',
    mflCode: '',
    facilityType: '',
    isActive: 'true',
  };
}

function emptyPhaseForm() {
  return {
    phaseId: null,
    code: '',
    name: '',
    description: '',
    isActive: 'true',
  };
}

function emptyTargetForm() {
  return {
    provinceId: '',
    deploymentPhaseId: '',
    target: '',
    startDate: '',
    endDate: '',
  };
}

function DetailItem({ label, value }) {
  return (
    <div className="admin-detail-item">
      <span>{label}</span>
      <strong>{value || 'Not available'}</strong>
    </div>
  );
}

export function SystemInformationPanel({ onBack = null }) {
  const [items, setItems] = useState([]);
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
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [menuFacilityId, setMenuFacilityId] = useState(null);
  const [modalMode, setModalMode] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [lookups, setLookups] = useState({
    provinces: [],
    filterDistricts: [],
    formDistricts: [],
    deploymentPhases: [],
    recentTargets: [],
  });
  const [phaseForm, setPhaseForm] = useState(emptyPhaseForm());
  const [phaseErrors, setPhaseErrors] = useState({});
  const [targetForm, setTargetForm] = useState(emptyTargetForm());
  const [targetErrors, setTargetErrors] = useState({});
  const [auditItems, setAuditItems] = useState([]);
  const [auditPagination, setAuditPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditEntityType, setAuditEntityType] = useState('');
  const [auditFilters, setAuditFilters] = useState({
    actions: [],
    entity_types: [],
  });
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditSchemaReady, setAuditSchemaReady] = useState(true);
  const [selectedAuditItem, setSelectedAuditItem] = useState(null);
  const deferredSearch = useDeferredValue(search);
  const deferredAuditSearch = useDeferredValue(auditSearch);

  useEffect(() => {
    let active = true;

    async function loadProvinces() {
      try {
        const [registrationResponse, systemResponse] = await Promise.all([
          registrationLookups(),
          fetchSystemLookups(),
        ]);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          provinces: registrationResponse.data.provinces,
          deploymentPhases: systemResponse.data.deployment_phases ?? [],
          recentTargets: systemResponse.data.recent_targets ?? [],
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

    async function loadFilterDistricts() {
      if (!provinceId) {
        setLookups((current) => ({
          ...current,
          filterDistricts: [],
        }));
        setDistrictId('');
        return;
      }

      try {
        const response = await districtLookups(provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          filterDistricts: response.data.districts,
        }));
        setDistrictId('');
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      }
    }

    loadFilterDistricts();

    return () => {
      active = false;
    };
  }, [provinceId]);

  useEffect(() => {
    let active = true;

    async function loadFormDistricts() {
      if (!modalMode || !form.provinceId) {
        setLookups((current) => ({
          ...current,
          formDistricts: [],
        }));
        return;
      }

      try {
        const response = await districtLookups(form.provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          formDistricts: response.data.districts,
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

    loadFormDistricts();

    return () => {
      active = false;
    };
  }, [modalMode, form.provinceId]);

  useEffect(() => {
    let active = true;

    async function loadFacilitiesList() {
      setLoading(true);

      try {
        const response = await fetchFacilities({
          page: pagination.page,
          perPage: pagination.per_page,
          search: deferredSearch,
          status,
          provinceId,
          districtId,
        });

        if (!active) {
          return;
        }

        setItems(response.data.items ?? []);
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

    loadFacilitiesList();

    return () => {
      active = false;
    };
  }, [pagination.page, pagination.per_page, deferredSearch, status, provinceId, districtId]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, status, provinceId, districtId]);

  useEffect(() => {
    let active = true;

    async function loadAuditList() {
      setAuditLoading(true);

      try {
        const response = await fetchAuditLogs({
          page: auditPagination.page,
          perPage: auditPagination.per_page,
          search: deferredAuditSearch,
          action: auditAction,
          entityType: auditEntityType,
        });

        if (!active) {
          return;
        }

        setAuditItems(response.data.items ?? []);
        setAuditFilters(response.data.filters ?? { actions: [], entity_types: [] });
        setAuditSchemaReady(response.data.schema_ready !== false);
        setAuditPagination((current) => ({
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
          setAuditLoading(false);
        }
      }
    }

    loadAuditList();

    return () => {
      active = false;
    };
  }, [auditPagination.page, auditPagination.per_page, deferredAuditSearch, auditAction, auditEntityType]);

  useEffect(() => {
    setAuditPagination((current) => ({ ...current, page: 1 }));
  }, [deferredAuditSearch, auditAction, auditEntityType]);

  function updateForm(field, value) {
    setForm((current) => {
      if (field === 'provinceId') {
        return {
          ...current,
          provinceId: value,
          districtId: '',
        };
      }

      return {
        ...current,
        [field]: value,
      };
    });

    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function openCreateModal() {
    setMenuFacilityId(null);
    setErrors({});
    setForm(emptyForm());
    setLookups((current) => ({ ...current, formDistricts: [] }));
    setModalMode('create');
  }

  function openPhaseModal() {
    setMenuFacilityId(null);
    setPhaseErrors({});
    setPhaseForm(emptyPhaseForm());
    setModalMode('phase');
  }

  function openPhaseEditModal(phase) {
    setMenuFacilityId(null);
    setPhaseErrors({});
    setPhaseForm({
      phaseId: phase.id,
      code: phase.code ?? '',
      name: phase.name ?? '',
      description: phase.description ?? '',
      isActive: phase.is_active ? 'true' : 'false',
    });
    setModalMode('phase_edit');
  }

  function openTargetModal() {
    setMenuFacilityId(null);
    setTargetErrors({});
    setTargetForm(emptyTargetForm());
    setModalMode('target');
  }

  function openEditModal(item) {
    setMenuFacilityId(null);
    setErrors({});
    setForm({
      facilityId: item.id,
      provinceId: String(item.province?.id ?? ''),
      districtId: String(item.district?.id ?? ''),
      name: item.name ?? '',
      mflCode: item.mfl_code ?? '',
      facilityType: item.facility_type ?? '',
      isActive: item.is_active ? 'true' : 'false',
    });
    setModalMode('edit');
  }

  function closeModal() {
    setModalMode(null);
    setErrors({});
    setPhaseErrors({});
    setTargetErrors({});
    setSaving(false);
    setForm(emptyForm());
    setPhaseForm(emptyPhaseForm());
    setTargetForm(emptyTargetForm());
  }

  async function refreshAuditList() {
    const response = await fetchAuditLogs({
      page: auditPagination.page,
      perPage: auditPagination.per_page,
      search: deferredAuditSearch,
      action: auditAction,
      entityType: auditEntityType,
    });

    setAuditItems(response.data.items ?? []);
    setAuditFilters(response.data.filters ?? { actions: [], entity_types: [] });
    setAuditSchemaReady(response.data.schema_ready !== false);
    setAuditPagination((current) => ({
      ...current,
      ...response.data.pagination,
    }));
  }

  async function refreshList() {
    const [facilityResponse, systemResponse, auditResponse] = await Promise.all([
      fetchFacilities({
        page: pagination.page,
        perPage: pagination.per_page,
        search: deferredSearch,
        status,
        provinceId,
        districtId,
      }),
      fetchSystemLookups(),
      fetchAuditLogs({
        page: auditPagination.page,
        perPage: auditPagination.per_page,
        search: deferredAuditSearch,
        action: auditAction,
        entityType: auditEntityType,
      }),
    ]);

    setItems(facilityResponse.data.items ?? []);
    setPagination((current) => ({
      ...current,
      ...facilityResponse.data.pagination,
    }));
    setLookups((current) => ({
      ...current,
      deploymentPhases: systemResponse.data.deployment_phases ?? [],
      recentTargets: systemResponse.data.recent_targets ?? [],
    }));
    setAuditItems(auditResponse.data.items ?? []);
    setAuditFilters(auditResponse.data.filters ?? { actions: [], entity_types: [] });
    setAuditSchemaReady(auditResponse.data.schema_ready !== false);
    setAuditPagination((current) => ({
      ...current,
      ...auditResponse.data.pagination,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    const payload = {
      province_id: Number(form.provinceId),
      district_id: Number(form.districtId),
      name: form.name.trim(),
      mfl_code: form.mflCode.trim(),
      facility_type: form.facilityType.trim(),
      is_active: form.isActive === 'true',
    };

    try {
      const response = modalMode === 'edit'
        ? await updateFacility({
          facility_id: form.facilityId,
          ...payload,
        })
        : await createFacility(payload);

      await refreshList();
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

  function updatePhaseForm(field, value) {
    setPhaseForm((current) => ({
      ...current,
      [field]: value,
    }));

    setPhaseErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateTargetForm(field, value) {
    setTargetForm((current) => ({
      ...current,
      [field]: value,
    }));

    setTargetErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handlePhaseSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const payload = {
        code: phaseForm.code.trim(),
        name: phaseForm.name.trim(),
        description: phaseForm.description.trim(),
        is_active: phaseForm.isActive === 'true',
      };

      const response = modalMode === 'phase_edit'
        ? await updateDeploymentPhase({
          deployment_phase_id: phaseForm.phaseId,
          ...payload,
        })
        : await createDeploymentPhase(payload);

      await refreshList();
      setFeedback({
        tone: 'success',
        title: response.message,
      });
      closeModal();
    } catch (requestError) {
      setPhaseErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTargetSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const response = await createProvincialTarget({
        province_id: Number(targetForm.provinceId),
        deployment_phase_id: Number(targetForm.deploymentPhaseId),
        target: Number(targetForm.target),
        start_date: targetForm.startDate,
        end_date: targetForm.endDate,
      });

      await refreshList();
      setFeedback({
        tone: 'success',
        title: response.message,
      });
      closeModal();
    } catch (requestError) {
      setTargetErrors(requestError.errors || {});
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
  const visibleAuditPages = useMemo(() => {
    const totalPages = auditPagination.total_pages || 1;
    const current = auditPagination.page || 1;
    const pages = [];

    for (let page = Math.max(1, current - 1); page <= Math.min(totalPages, current + 1); page += 1) {
      pages.push(page);
    }

    return pages;
  }, [auditPagination.page, auditPagination.total_pages]);
  const auditShowingFrom = auditPagination.total === 0 ? 0 : (auditPagination.page - 1) * auditPagination.per_page + 1;
  const auditShowingTo = Math.min(auditPagination.page * auditPagination.per_page, auditPagination.total);
  const auditActorsInView = useMemo(() => {
    return new Set(auditItems.map((item) => item.actor?.id).filter(Boolean)).size;
  }, [auditItems]);
  const auditEntitiesInView = useMemo(() => {
    return new Set(auditItems.map((item) => item.entity_type).filter(Boolean)).size;
  }, [auditItems]);

  return (
    <>
      <section className="admin-trainers-board">
        <div className="admin-board-head admin-board-head-trainers">
          <div>
            <span className="admin-surface-kicker">System CRUD</span>
            <h2>System Information</h2>
            <p>Manage facilities, deployment phases, and provincial targets from one admin workspace.</p>
          </div>
          <div className="admin-board-actions">
            {onBack ? (
              <button type="button" className="admin-ghost-button" onClick={onBack}>
                Back
              </button>
            ) : null}
            <button type="button" className="admin-ghost-button" onClick={openPhaseModal}>
              Add Deployment Phase
            </button>
            <button type="button" className="admin-ghost-button" onClick={openTargetModal}>
              Add Provincial Target
            </button>
            <button type="button" className="admin-primary-button" onClick={openCreateModal}>
              Add Facility
            </button>
          </div>
        </div>

        {feedback ? <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} /> : null}

        <div className="admin-attendance-summary">
          <article className="admin-attendance-summary-card">
            <span>Total facilities</span>
            <strong>{pagination.total}</strong>
          </article>
          <article className="admin-attendance-summary-card">
            <span>Active in current view</span>
            <strong>{items.filter((item) => item.is_active).length}</strong>
          </article>
          <article className="admin-attendance-summary-card">
            <span>Inactive in current view</span>
            <strong>{items.filter((item) => !item.is_active).length}</strong>
          </article>
          <article className="admin-attendance-summary-card">
            <span>MFL codes captured</span>
            <strong>{items.filter((item) => item.mfl_code).length}</strong>
          </article>
        </div>

        <div className="admin-system-grid">
          <article className="admin-system-card">
            <div className="admin-system-card-head">
              <div>
                <span className="admin-surface-kicker">Deployment Setup</span>
                <h3>Deployment phases</h3>
              </div>
              <button type="button" className="admin-ghost-button" onClick={openPhaseModal}>
                Add phase
              </button>
            </div>

            <div className="admin-system-list">
              {lookups.deploymentPhases.length > 0 ? (
                lookups.deploymentPhases.map((phase) => (
                  <div key={phase.id} className="admin-system-list-item">
                    <div>
                      <strong>{phase.name}</strong>
                      <span>{phase.code}</span>
                    </div>
                    <div className="admin-system-list-actions">
                      <span className={`admin-status-pill ${phase.is_active ? 'is-active' : 'is-disabled'}`}>
                        {phase.is_active ? 'Active' : 'Inactive'}
                      </span>
                      <button
                        type="button"
                        className="admin-ghost-button-small"
                        onClick={() => openPhaseEditModal(phase)}
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="admin-system-empty">No deployment phases have been created yet.</p>
              )}
            </div>
          </article>

          <article className="admin-system-card">
            <div className="admin-system-card-head">
              <div>
                <span className="admin-surface-kicker">Deployment Planning</span>
                <h3>Recent provincial targets</h3>
              </div>
              <button type="button" className="admin-ghost-button" onClick={openTargetModal}>
                Add target
              </button>
            </div>

            <div className="admin-system-list">
              {lookups.recentTargets.length > 0 ? (
                lookups.recentTargets.map((item) => (
                  <div key={item.id} className="admin-system-list-item is-stacked">
                    <div>
                      <strong>{item.province?.name} - {item.deployment_phase?.name}</strong>
                      <span>
                        Target {item.target} | {item.start_date} to {item.end_date}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <p className="admin-system-empty">No provincial targets have been captured yet.</p>
              )}
            </div>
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
                {lookups.filterDistricts.map((district) => (
                  <option key={district.id} value={district.id}>
                    {district.label ?? district.name}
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
                placeholder="Search facility, MFL code, province"
              />
            </label>
          </div>
        </div>

        {loading ? (
          <div className="admin-trainers-loading">
            <PageLoader label="Loading facilities" compact />
          </div>
        ) : (
          <>
            <div className="admin-table-shell">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Facility</th>
                    <th>MFL Code</th>
                    <th>Province</th>
                    <th>District</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length > 0 ? (
                    items.map((item, index) => (
                      <tr key={item.id}>
                        <td>{showingFrom + index}</td>
                        <td>
                          <div className="admin-table-primary">{item.name}</div>
                          <div className="admin-table-secondary">Updated {item.updated_at}</div>
                        </td>
                        <td>{item.mfl_code || 'Not set'}</td>
                        <td>{item.province?.name || 'Not assigned'}</td>
                        <td>{item.district?.name || 'Not assigned'}</td>
                        <td>{item.facility_type || 'Not set'}</td>
                        <td>
                          <span className={`admin-status-pill ${item.is_active ? 'is-active' : 'is-disabled'}`}>
                            {item.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="admin-table-actions-cell">
                          <div className="admin-row-menu">
                            <button
                              type="button"
                              className="admin-row-menu-trigger"
                              onClick={() => setMenuFacilityId((current) => (current === item.id ? null : item.id))}
                              aria-label={`Open actions for ${item.name}`}
                            >
                              <EllipsisIcon />
                            </button>

                            {menuFacilityId === item.id ? (
                              <div className="admin-row-menu-dropdown">
                                <button type="button" onClick={() => openEditModal(item)}>
                                  Edit facility
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="8" className="admin-empty-row">
                        No facilities matched the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="admin-table-footer">
              <p>
                Showing {showingFrom} to {showingTo} of {pagination.total} facility records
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

        <div className="admin-system-audit-block">
          <div className="admin-board-head admin-board-head-trainers admin-system-audit-head">
            <div>
              <span className="admin-surface-kicker">Audit Trail</span>
              <h3>System activity log</h3>
              <p>Track authenticated changes across facilities, users, deployment operations, and communications.</p>
            </div>
          </div>

          <div className="admin-attendance-summary admin-system-audit-summary">
            <article className="admin-attendance-summary-card">
              <span>Total log entries</span>
              <strong>{auditPagination.total}</strong>
            </article>
            <article className="admin-attendance-summary-card">
              <span>Entries in current view</span>
              <strong>{auditItems.length}</strong>
            </article>
            <article className="admin-attendance-summary-card">
              <span>Actors in current view</span>
              <strong>{auditActorsInView}</strong>
            </article>
            <article className="admin-attendance-summary-card">
              <span>Functions in current view</span>
              <strong>{auditEntitiesInView}</strong>
            </article>
          </div>

          <div className="admin-trainers-toolbar admin-attendance-toolbar">
            <label className="admin-inline-filter">
              <span>Show</span>
              <select
                value={auditPagination.per_page}
                onChange={(event) =>
                  setAuditPagination((current) => ({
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
                <span>Action</span>
                <select value={auditAction} onChange={(event) => setAuditAction(event.target.value)}>
                  <option value="">All actions</option>
                  {auditFilters.actions.map((option) => (
                    <option key={option} value={option}>
                      {formatAuditLabel(option)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="admin-inline-filter">
                <span>Function</span>
                <select value={auditEntityType} onChange={(event) => setAuditEntityType(event.target.value)}>
                  <option value="">All functions</option>
                  {auditFilters.entity_types.map((option) => (
                    <option key={option} value={option}>
                      {formatAuditLabel(option)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="admin-search-field">
                <span>Search</span>
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(event) => setAuditSearch(event.target.value)}
                  placeholder="Search user, action, entity, IP"
                />
              </label>
            </div>
          </div>

          {auditLoading ? (
            <div className="admin-trainers-loading">
              <PageLoader label="Loading audit logs" compact />
            </div>
          ) : !auditSchemaReady ? (
            <div className="admin-trainers-loading">
              <Notice
                tone="warning"
                title="Audit log storage is not ready in this environment."
                details={['Ensure the audit_logs table exists before using the activity log.']}
              />
            </div>
          ) : (
            <>
              <div className="admin-table-shell">
                <table className="admin-data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Timestamp</th>
                      <th>User</th>
                      <th>Role</th>
                      <th>Action</th>
                      <th>Function</th>
                      <th>Record ID</th>
                      <th>IP Address</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditItems.length > 0 ? (
                      auditItems.map((item, index) => (
                        <tr key={item.id}>
                          <td>{auditShowingFrom + index}</td>
                          <td>
                            <div className="admin-table-primary">{formatAuditDateTime(item.created_at)}</div>
                            <div className="admin-table-secondary">Log #{item.id}</div>
                          </td>
                          <td>
                            <div className="admin-table-primary">{item.actor?.full_name || 'System'}</div>
                            <div className="admin-table-secondary">{item.actor?.username || item.actor?.email || 'Unknown actor'}</div>
                          </td>
                          <td>{item.actor?.role_name || 'N/A'}</td>
                          <td>
                            <span className="admin-audit-pill">{formatAuditLabel(item.action)}</span>
                          </td>
                          <td>{formatAuditLabel(item.entity_type)}</td>
                          <td>{item.entity_id ?? 'N/A'}</td>
                          <td>{item.ip_address || 'N/A'}</td>
                          <td>
                            <button
                              type="button"
                              className="admin-ghost-button admin-ghost-button-small"
                              onClick={() => setSelectedAuditItem(item)}
                            >
                              View details
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="9" className="admin-empty-row">
                          No audit log entries matched the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="admin-table-footer">
                <p>
                  Showing {auditShowingFrom} to {auditShowingTo} of {auditPagination.total} audit log records
                </p>

                <div className="admin-pagination">
                  <button
                    type="button"
                    className="admin-pagination-button"
                    disabled={auditPagination.page <= 1}
                    onClick={() =>
                      setAuditPagination((current) => ({
                        ...current,
                        page: Math.max(1, current.page - 1),
                      }))
                    }
                  >
                    Previous
                  </button>

                  {visibleAuditPages.map((page) => (
                    <button
                      key={page}
                      type="button"
                      className={`admin-pagination-button${page === auditPagination.page ? ' is-active' : ''}`}
                      onClick={() => setAuditPagination((current) => ({ ...current, page }))}
                    >
                      {page}
                    </button>
                  ))}

                  <button
                    type="button"
                    className="admin-pagination-button"
                    disabled={auditPagination.page >= auditPagination.total_pages}
                    onClick={() =>
                      setAuditPagination((current) => ({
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
        </div>
      </section>

      {modalMode === 'create' || modalMode === 'edit' ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Facility Registry</span>
                <h3>{modalMode === 'edit' ? 'Update facility' : 'Add facility'}</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close facility form">
                <CloseIcon />
              </button>
            </div>

            <form className="admin-edit-form" onSubmit={handleSubmit}>
              <div className="admin-edit-grid">
                <EditField label="Province *" error={errors.province_id}>
                  <select value={form.provinceId} onChange={(event) => updateForm('provinceId', event.target.value)}>
                    <option value="">Select province</option>
                    {lookups.provinces.map((province) => (
                      <option key={province.id} value={province.id}>
                        {province.label ?? province.name}
                      </option>
                    ))}
                  </select>
                </EditField>

                <EditField label="District *" error={errors.district_id}>
                  <select
                    value={form.districtId}
                    disabled={!form.provinceId}
                    onChange={(event) => updateForm('districtId', event.target.value)}
                  >
                    <option value="">Select district</option>
                    {lookups.formDistricts.map((district) => (
                      <option key={district.id} value={district.id}>
                        {district.label ?? district.name}
                      </option>
                    ))}
                  </select>
                </EditField>

                <EditField label="Facility name *" error={errors.name}>
                  <input type="text" value={form.name} onChange={(event) => updateForm('name', event.target.value)} />
                </EditField>

                <EditField label="MFL code" error={errors.mfl_code}>
                  <input
                    type="text"
                    value={form.mflCode}
                    onChange={(event) => updateForm('mflCode', event.target.value)}
                    placeholder="Enter MFL code"
                  />
                </EditField>

                <EditField label="Facility type" error={errors.facility_type}>
                  <input
                    type="text"
                    value={form.facilityType}
                    onChange={(event) => updateForm('facilityType', event.target.value)}
                    placeholder="Hospital, health centre, post"
                  />
                </EditField>

                <EditField label="Status" error={errors.is_active}>
                  <select value={form.isActive} onChange={(event) => updateForm('isActive', event.target.value)}>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </EditField>
              </div>

              {modalMode === 'edit' ? (
                <div className="admin-modal-section">
                  <div className="admin-modal-details-grid">
                    <DetailItem label="Facility ID" value={String(form.facilityId)} />
                    <DetailItem label="Mode" value="Update existing facility" />
                  </div>
                </div>
              ) : null}

              <div className="admin-modal-actions">
                <button type="button" className="admin-ghost-button" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={saving}>
                  {saving ? 'Saving...' : modalMode === 'edit' ? 'Save changes' : 'Create facility'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {modalMode === 'phase' || modalMode === 'phase_edit' ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Deployment Setup</span>
                <h3>{modalMode === 'phase_edit' ? 'Edit deployment phase' : 'Add deployment phase'}</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close deployment phase form">
                <CloseIcon />
              </button>
            </div>

            <form className="admin-edit-form" onSubmit={handlePhaseSubmit}>
              <div className="admin-edit-grid">
                <EditField label="Phase code *" error={phaseErrors.code}>
                  <input type="text" value={phaseForm.code} onChange={(event) => updatePhaseForm('code', event.target.value)} />
                </EditField>

                <EditField label="Phase name *" error={phaseErrors.name}>
                  <input type="text" value={phaseForm.name} onChange={(event) => updatePhaseForm('name', event.target.value)} />
                </EditField>

                <EditField label="Description" error={phaseErrors.description}>
                  <input type="text" value={phaseForm.description} onChange={(event) => updatePhaseForm('description', event.target.value)} />
                </EditField>

                <EditField label="Status" error={phaseErrors.is_active}>
                  <select value={phaseForm.isActive} onChange={(event) => updatePhaseForm('isActive', event.target.value)}>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </EditField>
              </div>

              <div className="admin-modal-actions">
                <button type="button" className="admin-ghost-button" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={saving}>
                  {saving ? 'Saving...' : modalMode === 'phase_edit' ? 'Save phase' : 'Create phase'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {modalMode === 'target' ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Deployment Planning</span>
                <h3>Add provincial target</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close provincial target form">
                <CloseIcon />
              </button>
            </div>

            <form className="admin-edit-form" onSubmit={handleTargetSubmit}>
              <div className="admin-edit-grid">
                <EditField label="Province *" error={targetErrors.province_id}>
                  <select value={targetForm.provinceId} onChange={(event) => updateTargetForm('provinceId', event.target.value)}>
                    <option value="">Select province</option>
                    {lookups.provinces.map((province) => (
                      <option key={province.id} value={province.id}>
                        {province.label ?? province.name}
                      </option>
                    ))}
                  </select>
                </EditField>

                <EditField label="Deployment phase *" error={targetErrors.deployment_phase_id}>
                  <select value={targetForm.deploymentPhaseId} onChange={(event) => updateTargetForm('deploymentPhaseId', event.target.value)}>
                    <option value="">Select phase</option>
                    {lookups.deploymentPhases.map((phase) => (
                      <option key={phase.id} value={phase.id}>
                        {phase.name}
                      </option>
                    ))}
                  </select>
                </EditField>

                <EditField label="Target *" error={targetErrors.target}>
                  <input type="number" min="0" value={targetForm.target} onChange={(event) => updateTargetForm('target', event.target.value)} />
                </EditField>

                <EditField label="Start date *" error={targetErrors.start_date}>
                  <input type="date" value={targetForm.startDate} onChange={(event) => updateTargetForm('startDate', event.target.value)} />
                </EditField>

                <EditField label="End date *" error={targetErrors.end_date}>
                  <input type="date" value={targetForm.endDate} onChange={(event) => updateTargetForm('endDate', event.target.value)} />
                </EditField>
              </div>

              <div className="admin-modal-actions">
                <button type="button" className="admin-ghost-button" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={saving}>
                  {saving ? 'Saving...' : 'Create target'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {selectedAuditItem ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={() => setSelectedAuditItem(null)}>
          <section
            className="admin-modal-card admin-modal-card-wide"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Audit Trail</span>
                <h3>Activity details</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedAuditItem(null)}
                aria-label="Close audit log details"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="admin-modal-details-grid">
              <DetailItem label="Timestamp" value={formatAuditDateTime(selectedAuditItem.created_at)} />
              <DetailItem label="Action" value={formatAuditLabel(selectedAuditItem.action)} />
              <DetailItem label="Function" value={formatAuditLabel(selectedAuditItem.entity_type)} />
              <DetailItem label="Record ID" value={selectedAuditItem.entity_id ? String(selectedAuditItem.entity_id) : 'N/A'} />
              <DetailItem label="Actor" value={selectedAuditItem.actor?.full_name || 'System'} />
              <DetailItem label="Role" value={selectedAuditItem.actor?.role_name || 'N/A'} />
              <DetailItem label="Username / Email" value={selectedAuditItem.actor?.username || selectedAuditItem.actor?.email || 'N/A'} />
              <DetailItem label="IP Address" value={selectedAuditItem.ip_address || 'N/A'} />
            </div>

            <div className="admin-modal-section admin-audit-detail-grid">
              <div className="admin-audit-detail-card">
                <span className="admin-surface-kicker">Previous Values</span>
                <pre className="admin-audit-json">{formatAuditJson(selectedAuditItem.old_values)}</pre>
              </div>
              <div className="admin-audit-detail-card">
                <span className="admin-surface-kicker">New Values</span>
                <pre className="admin-audit-json">{formatAuditJson(selectedAuditItem.new_values)}</pre>
              </div>
            </div>

            <div className="admin-modal-section">
              <span className="admin-surface-kicker">User Agent</span>
              <p className="admin-audit-user-agent">{selectedAuditItem.user_agent || 'Not captured'}</p>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

function EditField({ label, error, children }) {
  return (
    <label className="admin-edit-field">
      <span>{label}</span>
      {children}
      {error ? <small className="admin-form-error">{error}</small> : null}
    </label>
  );
}

function formatAuditLabel(value) {
  if (!value) {
    return '';
  }

  return String(value)
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatAuditDateTime(value) {
  if (!value) {
    return '';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatAuditJson(value) {
  if (!value) {
    return 'No values captured.';
  }

  return JSON.stringify(value, null, 2);
}
