import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'suspended', label: 'Suspended' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50];

const EMPTY_FORM = {
  userId: null,
  firstName: '',
  lastName: '',
  organizationId: '',
  jobTitleId: '',
  technicalLaneId: '',
  provinceId: '',
  districtId: '',
  facilityId: '',
  phone: '',
  username: '',
  email: '',
  password: '',
  passwordConfirmation: '',
};

function validateForm(values, requirePassword = true, requireTechnicalLane = false, allowOptionalPassword = false) {
  const errors = {};

  if (!values.organizationId) {
    errors.organization_id = 'Select an organization.';
  }

  if (!values.jobTitleId) {
    errors.job_title_id = 'Select a job title.';
  }

  if (requireTechnicalLane && !values.technicalLaneId) {
    errors.technical_lane_id = 'Select a technical lane.';
  }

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

  if (!values.provinceId) {
    errors.province_id = 'Select a province.';
  }

  if (!values.districtId) {
    errors.district_id = 'Select a district.';
  }

  if (!values.facilityId) {
    errors.facility_id = 'Select a facility.';
  }

  const shouldValidatePassword =
    requirePassword || (allowOptionalPassword && (values.password !== '' || values.passwordConfirmation !== ''));

  if (shouldValidatePassword) {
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
    active: 'Active',
    disabled: 'Disabled',
    suspended: 'Suspended',
  };

  return labels[status] ?? status;
}

function buildFormFromUser(user) {
  return {
    userId: user.id,
    firstName: user.first_name ?? '',
    lastName: user.last_name ?? '',
    organizationId: user.organization?.id ? String(user.organization.id) : '',
    jobTitleId: user.job_title?.id ? String(user.job_title.id) : '',
    technicalLaneId: user.technical_lane?.id ? String(user.technical_lane.id) : '',
    provinceId: user.province?.id ? String(user.province.id) : '',
    districtId: user.district?.id ? String(user.district.id) : '',
    facilityId: user.facility?.id ? String(user.facility.id) : '',
    phone: user.phone ?? '',
    username: user.username ?? '',
    email: user.email ?? '',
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

export function ManagedUsersPanel({
  title,
  entityLabel,
  pluralLabel,
  fetchUsers,
  createUser,
  updateUser,
  deleteUser,
  onBack = null,
  includeTechnicalLane = false,
  currentUser = null,
}) {
  const [mode, setMode] = useState('list');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
  });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [selectedUser, setSelectedUser] = useState(null);
  const [modalMode, setModalMode] = useState(null);
  const [menuUserId, setMenuUserId] = useState(null);
  const [lookups, setLookups] = useState({
    job_titles: [],
    organizations: [],
    technical_lanes: [],
    provinces: [],
    districts: [],
    facilities: [],
  });
  const deferredSearch = useDeferredValue(search);
  const formActive = mode === 'create' || modalMode === 'edit';
  const canEditPassword = currentUser?.role?.code === 'admin';

  useEffect(() => {
    if (mode !== 'list') {
      return undefined;
    }

    let active = true;

    async function load() {
      setLoading(true);

      try {
        const response = await fetchUsers({
          page: pagination.page,
          perPage: pagination.per_page,
          search: deferredSearch,
          status,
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
  }, [fetchUsers, mode, pagination.page, pagination.per_page, deferredSearch, status]);

  useEffect(() => {
    setPagination((current) => ({ ...current, page: 1 }));
  }, [deferredSearch, status]);

  useEffect(() => {
    if (!formActive) {
      return undefined;
    }

    let active = true;

    async function loadDistricts() {
      if (!form.provinceId) {
        setLookups((current) => ({ ...current, districts: [], facilities: [] }));
        setForm((current) => ({ ...current, districtId: '', facilityId: '' }));
        return;
      }

      try {
        const response = await districtLookups(form.provinceId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          districts: response.data.districts,
          facilities: current.facilities,
        }));

        if (!response.data.districts.some((item) => String(item.id) === form.districtId)) {
          setForm((current) => ({ ...current, districtId: '', facilityId: '' }));
          setLookups((current) => ({ ...current, facilities: [] }));
        }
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
  }, [form.provinceId]);

  useEffect(() => {
    if (!formActive) {
      return undefined;
    }

    let active = true;

    async function loadFacilities() {
      if (!form.districtId) {
        setLookups((current) => ({ ...current, facilities: [] }));
        setForm((current) => ({ ...current, facilityId: '' }));
        return;
      }

      try {
        const response = await facilityLookups(form.districtId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          facilities: response.data.facilities,
        }));

        if (!response.data.facilities.some((item) => String(item.id) === form.facilityId)) {
          setForm((current) => ({ ...current, facilityId: '' }));
        }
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
  }, [form.districtId]);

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

  function update(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function loadBaseLookups() {
    const response = await registrationLookups();

    setLookups((current) => ({
      ...current,
      job_titles: response.data.job_titles,
      organizations: response.data.organizations,
      technical_lanes: response.data.technical_lanes || [],
      provinces: response.data.provinces,
    }));
  }

  async function openCreateForm() {
    setMode('create');
    setFeedback(null);
    setErrors({});
    setForm(EMPTY_FORM);
    setLoadingLookups(true);

    try {
      await loadBaseLookups();
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setLoadingLookups(false);
    }
  }

  function backToList() {
    setMode('list');
    setModalMode(null);
    setSelectedUser(null);
    setMenuUserId(null);
    setErrors({});
    setForm(EMPTY_FORM);
    setLookups((current) => ({
      ...current,
      districts: [],
      facilities: [],
    }));
  }

  async function openEditModal(user) {
    setMenuUserId(null);
    setSelectedUser(user);
    setForm(buildFormFromUser(user));
    setErrors({});
    setModalMode('edit');
    setLoadingLookups(true);

    try {
      await loadBaseLookups();
      const districtResponse = user.province?.id
        ? await districtLookups(user.province.id)
        : { data: { districts: [] } };
      const facilityResponse = user.district?.id
        ? await facilityLookups(user.district.id)
        : { data: { facilities: [] } };

      setLookups((current) => ({
        ...current,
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

  function openViewModal(user) {
    setMenuUserId(null);
    setSelectedUser(user);
    setModalMode('view');
  }

  function closeModal() {
    setModalMode(null);
    setSelectedUser(null);
    setErrors({});
    setForm(EMPTY_FORM);
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    const nextErrors = validateForm(form, true, includeTechnicalLane);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setErrors({});
    setFeedback(null);

    try {
      const response = await createUser({
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        organization_id: Number(form.organizationId),
        job_title_id: Number(form.jobTitleId),
        technical_lane_id: includeTechnicalLane ? Number(form.technicalLaneId) : 0,
        province_id: Number(form.provinceId),
        district_id: Number(form.districtId),
        facility_id: Number(form.facilityId),
        phone: form.phone.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        password_confirmation: form.passwordConfirmation,
      });

      setFeedback({
        tone: 'success',
        title: response.message,
      });
      backToList();
      setPagination((current) => ({ ...current, page: 1 }));
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleEditSubmit(event) {
    event.preventDefault();
    const nextErrors = validateForm(form, false, includeTechnicalLane, canEditPassword);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setErrors({});

    try {
      const payload = {
        user_id: form.userId,
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        organization_id: Number(form.organizationId),
        job_title_id: Number(form.jobTitleId),
        technical_lane_id: includeTechnicalLane ? Number(form.technicalLaneId) : 0,
        province_id: Number(form.provinceId),
        district_id: Number(form.districtId),
        facility_id: Number(form.facilityId),
        phone: form.phone.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
      };

      if (canEditPassword && form.password !== '') {
        payload.password = form.password;
        payload.password_confirmation = form.passwordConfirmation;
      }

      const response = await updateUser(payload);

      setFeedback({
        tone: 'success',
        title: response.message,
      });
      setItems((current) =>
        current.map((item) => (item.id === response.data.user.id ? response.data.user : item))
      );
      closeModal();
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(user) {
    setMenuUserId(null);

    if (!window.confirm(`Delete ${user.full_name}? This action will remove the record from the list.`)) {
      return;
    }

    try {
      const response = await deleteUser({ user_id: user.id });

      setFeedback({
        tone: 'success',
        title: response.message,
      });
      setItems((current) => current.filter((item) => item.id !== user.id));
      setPagination((current) => ({
        ...current,
        total: Math.max(0, current.total - 1),
      }));
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    }
  }

  const showingFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1;
  const showingTo = Math.min(pagination.page * pagination.per_page, pagination.total);

  if (mode === 'create') {
    return (
      <section className="admin-board">
        <div className="admin-board-head admin-board-head-trainers">
          <div>
            <span className="admin-surface-kicker">User Management</span>
            <h2>Add New {entityLabel}</h2>
          </div>
          <button type="button" className="admin-ghost-button" onClick={backToList}>
            Back to list
          </button>
        </div>

        {feedback ? <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} /> : null}

        {loadingLookups ? (
          <div className="admin-trainers-loading">
            <PageLoader label={`Loading ${entityLabel.toLowerCase()} form`} compact />
          </div>
        ) : (
          <form className="admin-edit-form" onSubmit={handleCreateSubmit}>
            <EditFormFields
              form={form}
              errors={errors}
              lookups={lookups}
              update={update}
              includeTechnicalLane={includeTechnicalLane}
              canEditPassword={false}
            />

            <div className="admin-modal-actions">
              <button type="button" className="admin-ghost-button" onClick={backToList}>
                Cancel
              </button>
              <button type="submit" className="admin-primary-button" disabled={saving}>
                {saving ? 'Creating...' : `Create ${entityLabel}`}
              </button>
            </div>
          </form>
        )}
      </section>
    );
  }

  return (
    <>
      <section className="admin-trainers-board">
        <div className="admin-board-head admin-board-head-trainers">
          <div>
            <span className="admin-surface-kicker">User Management</span>
            <h2>{title}</h2>
          </div>
          <div className="admin-board-actions">
            {onBack ? (
              <button type="button" className="admin-ghost-button" onClick={onBack}>
                Back
              </button>
            ) : null}
            <button type="button" className="admin-primary-button" onClick={openCreateForm}>
              Add New
            </button>
          </div>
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
                placeholder={`Search ${pluralLabel.toLowerCase()}`}
              />
            </label>
          </div>
        </div>

        {loading ? (
          <div className="admin-trainers-loading">
            <PageLoader label={`Loading ${pluralLabel.toLowerCase()}`} compact />
          </div>
        ) : (
          <>
            <div className="admin-table-shell">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Full Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Province</th>
                    <th>District</th>
                    <th>Facility</th>
                    <th>Auth Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length > 0 ? (
                    items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.id}</td>
                        <td>
                          <div className="admin-table-primary">{item.full_name}</div>
                          <div className="admin-table-secondary">
                            {item.job_title?.name || item.username}
                          </div>
                        </td>
                        <td>{item.phone || 'Not provided'}</td>
                        <td>{item.email}</td>
                        <td>{item.province?.name || 'Not assigned'}</td>
                        <td>{item.district?.name || 'Not assigned'}</td>
                        <td>{item.facility?.name || 'Not assigned'}</td>
                        <td>
                          <span className={`admin-status-pill is-${item.account_status}`}>
                            {formatStatus(item.account_status)}
                          </span>
                        </td>
                        <td className="admin-table-actions-cell">
                          <div className="admin-row-menu">
                            <button
                              type="button"
                              className="admin-row-menu-trigger"
                              onClick={() => setMenuUserId((current) => (current === item.id ? null : item.id))}
                              aria-label={`Open actions for ${item.full_name}`}
                            >
                              <EllipsisIcon />
                            </button>

                            {menuUserId === item.id ? (
                              <div className="admin-row-menu-dropdown">
                                <button type="button" onClick={() => openViewModal(item)}>
                                  View
                                </button>
                                <button type="button" onClick={() => openEditModal(item)}>
                                  Edit
                                </button>
                                <button type="button" className="is-danger" onClick={() => handleDelete(item)}>
                                  Delete
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="9" className="admin-empty-row">
                        No {pluralLabel.toLowerCase()} matched the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="admin-table-footer">
              <p>
                Showing {showingFrom} to {showingTo} of {pagination.total} {pluralLabel.toLowerCase()}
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

      {modalMode === 'view' && selectedUser ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section className="admin-modal-card" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">User Profile</span>
                <h3>{selectedUser.full_name}</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close details">
                <CloseIcon />
              </button>
            </div>

            <div className="admin-modal-details-grid">
              <DetailItem label="Email" value={selectedUser.email} />
              <DetailItem label="Username" value={selectedUser.username} />
              <DetailItem label="Phone" value={selectedUser.phone || 'Not provided'} />
              <DetailItem label="Organization" value={selectedUser.organization?.name || 'Not assigned'} />
              <DetailItem label="Job Title" value={selectedUser.job_title?.name || 'Not assigned'} />
              {includeTechnicalLane ? (
                <DetailItem label="Technical Lane" value={selectedUser.technical_lane?.name || 'Not assigned'} />
              ) : null}
              <DetailItem label="Province" value={selectedUser.province?.name || 'Not assigned'} />
              <DetailItem label="District" value={selectedUser.district?.name || 'Not assigned'} />
              <DetailItem label="Facility" value={selectedUser.facility?.name || 'Not assigned'} />
              <DetailItem label="Status" value={formatStatus(selectedUser.account_status)} />
              <DetailItem label="Created" value={selectedUser.created_at || 'Not available'} />
            </div>
          </section>
        </div>
      ) : null}

      {modalMode === 'edit' ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeModal}>
          <section className="admin-modal-card admin-modal-card-wide" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">User Management</span>
                <h3>Edit {entityLabel}</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeModal} aria-label="Close edit form">
                <CloseIcon />
              </button>
            </div>

            {loadingLookups ? (
              <div className="admin-trainers-loading">
                <PageLoader label={`Loading ${entityLabel.toLowerCase()} details`} compact />
              </div>
            ) : (
              <form className="admin-edit-form" onSubmit={handleEditSubmit}>
                <EditFormFields
                  form={form}
                  errors={errors}
                  lookups={lookups}
                  update={update}
                  includeTechnicalLane={includeTechnicalLane}
                  canEditPassword={canEditPassword}
                />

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

function EditFormFields({ form, errors, lookups, update, includeTechnicalLane = false, canEditPassword = false }) {
  const isCreate = form.userId === null;
  const showPasswordFields = isCreate || canEditPassword;

  return (
    <div className="admin-edit-grid">
      <EditField label="Organization *" error={errors.organization_id}>
        <select value={form.organizationId} onChange={(event) => update('organizationId', event.target.value)}>
          <option value="">Select organization</option>
          {lookups.organizations.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </EditField>

      <EditField label="Job Title *" error={errors.job_title_id}>
        <select value={form.jobTitleId} onChange={(event) => update('jobTitleId', event.target.value)}>
          <option value="">Select job title</option>
          {lookups.job_titles.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </EditField>

      {includeTechnicalLane ? (
        <EditField label="Technical Lane Involved *" error={errors.technical_lane_id}>
          <select value={form.technicalLaneId} onChange={(event) => update('technicalLaneId', event.target.value)}>
            <option value="">Select technical lane</option>
            {lookups.technical_lanes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </EditField>
      ) : null}

      <EditField label="First Name *" error={errors.first_name}>
        <input type="text" value={form.firstName} onChange={(event) => update('firstName', event.target.value)} />
      </EditField>

      <EditField label="Last Name *" error={errors.last_name}>
        <input type="text" value={form.lastName} onChange={(event) => update('lastName', event.target.value)} />
      </EditField>

      <EditField label="Email *" error={errors.email}>
        <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} />
      </EditField>

      <EditField label="Username *" error={errors.username}>
        <input type="text" value={form.username} onChange={(event) => update('username', event.target.value)} />
      </EditField>

      <EditField label="Phone *" error={errors.phone}>
        <input type="text" value={form.phone} onChange={(event) => update('phone', event.target.value)} />
      </EditField>

      <EditField label="Province *" error={errors.province_id}>
        <select
          value={form.provinceId}
          onChange={(event) => {
            update('provinceId', event.target.value);
            update('districtId', '');
            update('facilityId', '');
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

      <EditField label="District *" error={errors.district_id}>
        <select
          value={form.districtId}
          disabled={!form.provinceId}
          onChange={(event) => {
            update('districtId', event.target.value);
            update('facilityId', '');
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

      <EditField label="Facility *" error={errors.facility_id}>
        <select
          value={form.facilityId}
          disabled={!form.districtId}
          onChange={(event) => update('facilityId', event.target.value)}
        >
          <option value="">Select facility</option>
          {lookups.facilities.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </EditField>

      {showPasswordFields ? (
        <>
          <EditField label={isCreate ? 'Password *' : 'New Password'} error={errors.password}>
            <input
              type="password"
              value={form.password}
              autoComplete="new-password"
              placeholder={isCreate ? '' : 'Leave blank to keep current password'}
              onChange={(event) => update('password', event.target.value)}
            />
          </EditField>

          <EditField label={isCreate ? 'Confirm Password *' : 'Confirm New Password'} error={errors.password_confirmation}>
            <input
              type="password"
              value={form.passwordConfirmation}
              autoComplete="new-password"
              placeholder={isCreate ? '' : 'Repeat only if changing password'}
              onChange={(event) => update('passwordConfirmation', event.target.value)}
            />
          </EditField>
        </>
      ) : null}
    </div>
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
