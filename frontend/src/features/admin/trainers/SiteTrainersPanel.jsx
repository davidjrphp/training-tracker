import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import {
  fetchSiteTrainers,
  updateSiteTrainer,
  updateSiteTrainerStatus,
} from './api.js';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'disabled', label: 'Denied' },
  { value: 'suspended', label: 'Suspended' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50];

const EDIT_INITIAL_STATE = {
  trainerId: null,
  firstName: '',
  lastName: '',
  email: '',
  username: '',
  phone: '',
  organizationId: '',
  jobTitleId: '',
  provinceId: '',
  districtId: '',
  facilityId: '',
  supervisorUserId: '',
  trainerType: '',
  password: '',
  passwordConfirmation: '',
};

function validateEditForm(values, allowPasswordEdit = false) {
  const errors = {};

  if (!values.firstName.trim()) {
    errors.first_name = 'First name is required.';
  }

  if (!values.lastName.trim()) {
    errors.last_name = 'Last name is required.';
  }

  if (!values.email.trim()) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!values.username.trim()) {
    errors.username = 'Username is required.';
  }

  if (!values.phone.trim()) {
    errors.phone = 'Phone number is required.';
  }

  if (!values.organizationId) {
    errors.organization_id = 'Select an organization.';
  }

  if (!values.jobTitleId) {
    errors.job_title_id = 'Select a job title.';
  }

  if (!values.provinceId) {
    errors.province_id = 'Select a province.';
  }

  if (!values.districtId) {
    errors.district_id = 'Select a district.';
  }

  if (!values.facilityId) {
    errors.facility_id = 'Select a facility.';
  }

  if (!values.supervisorUserId) {
    errors.supervisor_user_id = 'Select a supervisor.';
  }

  if (!values.trainerType) {
    errors.trainer_type = 'Select a trainer type.';
  }

  if (allowPasswordEdit && (values.password !== '' || values.passwordConfirmation !== '')) {
    if (values.password.length < 8) {
      errors.password = 'Password must be at least 8 characters long.';
    } else if (!/[A-Z]/.test(values.password)) {
      errors.password = 'Password must include at least one uppercase letter.';
    } else if (!/[a-z]/.test(values.password)) {
      errors.password = 'Password must include at least one lowercase letter.';
    } else if (!/[0-9]/.test(values.password)) {
      errors.password = 'Password must include at least one number.';
    }

    if (!values.passwordConfirmation) {
      errors.password_confirmation = 'Please confirm the password.';
    } else if (values.password !== values.passwordConfirmation) {
      errors.password_confirmation = 'Password confirmation does not match.';
    }
  }

  return errors;
}

function formatStatus(status) {
  const labels = {
    pending: 'Pending Review',
    active: 'Access Granted',
    disabled: 'Access Denied',
    suspended: 'Suspended',
  };

  return labels[status] ?? status;
}

function buildEditState(trainer) {
  return {
    trainerId: trainer.id,
    firstName: trainer.first_name ?? '',
    lastName: trainer.last_name ?? '',
    email: trainer.email ?? '',
    username: trainer.username ?? '',
    phone: trainer.phone ?? '',
    organizationId: trainer.organization?.id ? String(trainer.organization.id) : '',
    jobTitleId: trainer.job_title?.id ? String(trainer.job_title.id) : '',
    provinceId: trainer.province?.id ? String(trainer.province.id) : '',
    districtId: trainer.district?.id ? String(trainer.district.id) : '',
    facilityId: trainer.facility?.id ? String(trainer.facility.id) : '',
    supervisorUserId: trainer.supervisor?.id ? String(trainer.supervisor.id) : '',
    trainerType: trainer.trainer_type ?? '',
    password: '',
    passwordConfirmation: '',
  };
}

function EllipsisIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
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

export function SiteTrainersPanel({
  onBack = null,
  reportMode = false,
  title = 'Site Trainers',
  kicker = 'User Management',
  currentUser = null,
}) {
  const [trainers, setTrainers] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [menuTrainerId, setMenuTrainerId] = useState(null);
  const [modalMode, setModalMode] = useState(null);
  const [selectedTrainer, setSelectedTrainer] = useState(null);
  const [editForm, setEditForm] = useState(EDIT_INITIAL_STATE);
  const [editErrors, setEditErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [lookups, setLookups] = useState({
    job_titles: [],
    organizations: [],
    provinces: [],
    supervisors: [],
    trainer_types: [],
    districts: [],
    facilities: [],
  });
  const deferredSearch = useDeferredValue(search);
  const canEditPassword = currentUser?.role?.code === 'admin';

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);

      try {
        const response = await fetchSiteTrainers({
          page: pagination.page,
          perPage: pagination.per_page,
          search: deferredSearch,
          status,
        });

        if (!active) {
          return;
        }

        setTrainers(response.data.items);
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
  }, [pagination.page, pagination.per_page, deferredSearch, status]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, status]);

  useEffect(() => {
    if (modalMode !== 'edit' || !editForm.provinceId) {
      return undefined;
    }

    let active = true;

    async function loadDistricts() {
      const response = await districtLookups(editForm.provinceId);

      if (!active) {
        return;
      }

      setLookups((current) => ({
        ...current,
        districts: response.data.districts,
      }));
    }

    loadDistricts().catch((requestError) => {
      if (active) {
        setFeedback({
          tone: 'error',
          title: requestError.message,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [editForm.provinceId, modalMode]);

  useEffect(() => {
    if (modalMode !== 'edit' || !editForm.districtId) {
      return undefined;
    }

    let active = true;

    async function loadFacilities() {
      const response = await facilityLookups(editForm.districtId);

      if (!active) {
        return;
      }

      setLookups((current) => ({
        ...current,
        facilities: response.data.facilities,
      }));
    }

    loadFacilities().catch((requestError) => {
      if (active) {
        setFeedback({
          tone: 'error',
          title: requestError.message,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [editForm.districtId, modalMode]);

  const visiblePages = useMemo(() => {
    const totalPages = pagination.total_pages || 1;
    const currentPage = pagination.page || 1;
    const start = Math.max(1, currentPage - 2);
    const end = Math.min(totalPages, start + 4);
    const pages = [];

    for (let page = start; page <= end; page += 1) {
      pages.push(page);
    }

    return pages;
  }, [pagination.page, pagination.total_pages]);

  function updateEditField(field, value) {
    setEditForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleStatusAction(trainer, action) {
    setMenuTrainerId(null);
    setFeedback(null);

    try {
      const response = await updateSiteTrainerStatus({
        trainer_id: trainer.id,
        action,
      });

      setFeedback({
        tone: 'success',
        title: response.message,
      });

      setTrainers((current) =>
        current.map((item) => (item.id === trainer.id ? response.data.trainer : item))
      );
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    }
  }

  async function openEditModal(trainer) {
    setMenuTrainerId(null);
    setSelectedTrainer(trainer);
    setEditForm(buildEditState(trainer));
    setEditErrors({});
    setModalMode('edit');
    setLoadingLookups(true);

    try {
      const response = await registrationLookups();
      const districtResponse = trainer.province?.id
        ? await districtLookups(trainer.province.id)
        : { data: { districts: [] } };
      const facilityResponse = trainer.district?.id
        ? await facilityLookups(trainer.district.id)
        : { data: { facilities: [] } };

      setLookups((current) => ({
        ...current,
        ...response.data,
        districts: districtResponse.data.districts,
        facilities: facilityResponse.data.facilities,
      }));
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setLoadingLookups(false);
    }
  }

  function openViewModal(trainer) {
    setMenuTrainerId(null);
    setSelectedTrainer(trainer);
    setModalMode('view');
  }

  function closeModal() {
    setModalMode(null);
    setSelectedTrainer(null);
    setEditForm(EDIT_INITIAL_STATE);
    setEditErrors({});
  }

  async function handleSaveTrainer(event) {
    event.preventDefault();
    const nextErrors = validateEditForm(editForm, canEditPassword);

    if (Object.keys(nextErrors).length > 0) {
      setEditErrors(nextErrors);
      return;
    }

    setSaving(true);
    setEditErrors({});

    try {
      const payload = {
        trainer_id: editForm.trainerId,
        first_name: editForm.firstName.trim(),
        last_name: editForm.lastName.trim(),
        email: editForm.email.trim(),
        username: editForm.username.trim(),
        phone: editForm.phone.trim(),
        organization_id: Number(editForm.organizationId),
        job_title_id: Number(editForm.jobTitleId),
        province_id: Number(editForm.provinceId),
        district_id: Number(editForm.districtId),
        facility_id: Number(editForm.facilityId),
        supervisor_user_id: Number(editForm.supervisorUserId),
        trainer_type: editForm.trainerType,
      };

      if (canEditPassword && editForm.password !== '') {
        payload.password = editForm.password;
        payload.password_confirmation = editForm.passwordConfirmation;
      }

      const response = await updateSiteTrainer(payload);

      setFeedback({
        tone: 'success',
        title: response.message,
      });
      setTrainers((current) =>
        current.map((item) => (item.id === response.data.trainer.id ? response.data.trainer : item))
      );
      closeModal();
    } catch (requestError) {
      setEditErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSaving(false);
    }
  }

  const showingFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1;
  const showingTo = Math.min(pagination.page * pagination.per_page, pagination.total);

  return (
    <>
      <section className="admin-trainers-board">
        <div className="admin-board-head admin-board-head-trainers">
        <div>
            <span className="admin-surface-kicker">{kicker}</span>
            <h2>{title}</h2>
        </div>
          {onBack ? (
            <button type="button" className="admin-ghost-button" onClick={onBack}>
              Back
            </button>
          ) : null}
        </div>

        {feedback ? <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} /> : null}

        <div className="admin-trainers-toolbar">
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

            <label className="admin-search-field">
              <span>Search</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search trainers"
              />
            </label>
          </div>
        </div>

        {loading ? (
          <div className="admin-trainers-loading">
            <PageLoader label="Loading site trainers" compact />
          </div>
        ) : (
          <>
            <div className="admin-table-shell">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Full Name</th>
                    {reportMode ? <th>Email</th> : null}
                    <th>Phone</th>
                    <th>Province</th>
                    <th>District</th>
                    <th>Facility</th>
                    <th>Supervisor</th>
                    {reportMode ? <th>Trainer Type</th> : null}
                    <th>Auth Status</th>
                    {!reportMode ? <th>Action</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {trainers.length > 0 ? (
                    trainers.map((trainer) => (
                      <tr key={trainer.id}>
                        <td>{trainer.id}</td>
                        <td>
                          <div className="admin-table-primary">{trainer.full_name}</div>
                          <div className="admin-table-secondary">{trainer.username}</div>
                        </td>
                        {reportMode ? (
                          <td>{trainer.email || 'Not provided'}</td>
                        ) : null}
                        <td>{trainer.phone || 'Not provided'}</td>
                        <td>{trainer.province?.name || 'Not assigned'}</td>
                        <td>{trainer.district?.name || 'Not assigned'}</td>
                        <td>{trainer.facility?.name || 'Not assigned'}</td>
                        <td>{trainer.supervisor?.name || 'Not assigned'}</td>
                        {reportMode ? (
                          <td>{trainer.trainer_type || 'Not assigned'}</td>
                        ) : null}
                        <td>
                          <span className={`admin-status-pill is-${trainer.account_status}`}>
                            {formatStatus(trainer.account_status)}
                          </span>
                        </td>
                        {!reportMode ? (
                          <td className="admin-table-actions-cell">
                            <div className="admin-row-menu">
                              <button
                                type="button"
                                className="admin-row-menu-trigger"
                                onClick={() =>
                                  setMenuTrainerId((current) => (current === trainer.id ? null : trainer.id))
                                }
                                aria-label={`Open actions for ${trainer.full_name}`}
                              >
                                <EllipsisIcon />
                              </button>

                              {menuTrainerId === trainer.id ? (
                                <div className="admin-row-menu-dropdown">
                                  <button type="button" onClick={() => openViewModal(trainer)}>
                                    View details
                                  </button>
                                  <button type="button" onClick={() => openEditModal(trainer)}>
                                    Edit
                                  </button>
                                  <button type="button" onClick={() => handleStatusAction(trainer, 'grant')}>
                                    Grant
                                  </button>
                                  <button type="button" className="is-danger" onClick={() => handleStatusAction(trainer, 'deny')}>
                                    Deny
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={reportMode ? 10 : 9} className="admin-empty-row">
                        No site trainers matched the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="admin-table-footer">
              <p>
                Showing {showingFrom} to {showingTo} of {pagination.total} trainers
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

      {modalMode === 'view' && selectedTrainer ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section className="admin-modal-card" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Trainer Profile</span>
                <h3>{selectedTrainer.full_name}</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close details">
                <CloseIcon />
              </button>
            </div>

            <div className="admin-modal-details-grid">
              <DetailItem label="Email" value={selectedTrainer.email} />
              <DetailItem label="Username" value={selectedTrainer.username} />
              <DetailItem label="Phone" value={selectedTrainer.phone || 'Not provided'} />
              <DetailItem label="Trainer Type" value={selectedTrainer.trainer_type || 'Not captured'} />
              <DetailItem label="Organization" value={selectedTrainer.organization?.name || 'Not assigned'} />
              <DetailItem label="Job Title" value={selectedTrainer.job_title?.name || 'Not assigned'} />
              <DetailItem label="Province" value={selectedTrainer.province?.name || 'Not assigned'} />
              <DetailItem label="District" value={selectedTrainer.district?.name || 'Not assigned'} />
              <DetailItem label="Facility" value={selectedTrainer.facility?.name || 'Not assigned'} />
              <DetailItem label="Supervisor" value={selectedTrainer.supervisor?.name || 'Not assigned'} />
              <DetailItem label="Status" value={formatStatus(selectedTrainer.account_status)} />
              <DetailItem label="Created" value={selectedTrainer.created_at || 'Not available'} />
            </div>
          </section>
        </div>
      ) : null}

      {modalMode === 'edit' ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section className="admin-modal-card admin-modal-card-wide" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Trainer Management</span>
                <h3>Edit Site Trainer</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close edit form">
                <CloseIcon />
              </button>
            </div>

            {loadingLookups ? (
              <PageLoader label="Loading trainer details" compact />
            ) : (
              <form className="admin-edit-form" onSubmit={handleSaveTrainer}>
                <div className="admin-edit-grid">
                  <EditField label="Organization *" error={editErrors.organization_id}>
                    <select value={editForm.organizationId} onChange={(event) => updateEditField('organizationId', event.target.value)}>
                      <option value="">Select organization</option>
                      {lookups.organizations.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  <EditField label="Job Title *" error={editErrors.job_title_id}>
                    <select value={editForm.jobTitleId} onChange={(event) => updateEditField('jobTitleId', event.target.value)}>
                      <option value="">Select job title</option>
                      {lookups.job_titles.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  <EditField label="First Name *" error={editErrors.first_name}>
                    <input type="text" value={editForm.firstName} onChange={(event) => updateEditField('firstName', event.target.value)} />
                  </EditField>

                  <EditField label="Last Name *" error={editErrors.last_name}>
                    <input type="text" value={editForm.lastName} onChange={(event) => updateEditField('lastName', event.target.value)} />
                  </EditField>

                  <EditField label="Email *" error={editErrors.email}>
                    <input type="email" value={editForm.email} onChange={(event) => updateEditField('email', event.target.value)} />
                  </EditField>

                  <EditField label="Username *" error={editErrors.username}>
                    <input type="text" value={editForm.username} onChange={(event) => updateEditField('username', event.target.value)} />
                  </EditField>

                  <EditField label="Phone *" error={editErrors.phone}>
                    <input type="text" value={editForm.phone} onChange={(event) => updateEditField('phone', event.target.value)} />
                  </EditField>

                  <EditField label="Supervisor *" error={editErrors.supervisor_user_id}>
                    <select value={editForm.supervisorUserId} onChange={(event) => updateEditField('supervisorUserId', event.target.value)}>
                      <option value="">Select supervisor</option>
                      {lookups.supervisors.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  <EditField label="Province *" error={editErrors.province_id}>
                    <select
                      value={editForm.provinceId}
                      onChange={(event) => {
                        updateEditField('provinceId', event.target.value);
                        updateEditField('districtId', '');
                        updateEditField('facilityId', '');
                        setLookups((current) => ({ ...current, districts: [], facilities: [] }));
                      }}
                    >
                      <option value="">Select province</option>
                      {lookups.provinces.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  <EditField label="District *" error={editErrors.district_id}>
                    <select
                      value={editForm.districtId}
                      disabled={!editForm.provinceId}
                      onChange={(event) => {
                        updateEditField('districtId', event.target.value);
                        updateEditField('facilityId', '');
                        setLookups((current) => ({ ...current, facilities: [] }));
                      }}
                    >
                      <option value="">Select district</option>
                      {lookups.districts.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  <EditField label="Facility *" error={editErrors.facility_id}>
                    <select
                      value={editForm.facilityId}
                      disabled={!editForm.districtId}
                      onChange={(event) => updateEditField('facilityId', event.target.value)}
                    >
                      <option value="">Select facility</option>
                      {lookups.facilities.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  <EditField label="Trainer Type *" error={editErrors.trainer_type}>
                    <select value={editForm.trainerType} onChange={(event) => updateEditField('trainerType', event.target.value)}>
                      <option value="">Select trainer type</option>
                      {lookups.trainer_types.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </EditField>

                  {canEditPassword ? (
                    <>
                      <EditField label="New Password" error={editErrors.password}>
                        <input
                          type="password"
                          value={editForm.password}
                          autoComplete="new-password"
                          placeholder="Leave blank to keep current password"
                          onChange={(event) => updateEditField('password', event.target.value)}
                        />
                      </EditField>

                      <EditField label="Confirm New Password" error={editErrors.password_confirmation}>
                        <input
                          type="password"
                          value={editForm.passwordConfirmation}
                          autoComplete="new-password"
                          placeholder="Repeat only if changing password"
                          onChange={(event) => updateEditField('passwordConfirmation', event.target.value)}
                        />
                      </EditField>
                    </>
                  ) : null}
                </div>

                <div className="admin-modal-actions">
                  <button type="button" className="admin-ghost-button" onClick={closeModal}>
                    Cancel
                  </button>
                  <button type="submit" className="admin-primary-button" disabled={saving}>
                    {saving ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}

function DetailItem({ label, value }) {
  return (
    <div className="admin-detail-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function EditField({ children, error, label }) {
  return (
    <label className="admin-edit-field">
      <span>{label}</span>
      {children}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}
