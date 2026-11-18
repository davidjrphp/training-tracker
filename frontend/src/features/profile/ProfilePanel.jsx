import { useEffect, useMemo, useState } from 'react';
import { districtLookups, facilityLookups, registrationLookups } from '../auth/api.js';
import { Notice } from '../../shared/components/Notice.jsx';
import { updateProfile } from './api.js';

const EDITABLE_ROLE_CODES = new Set(['admin', 'supervisor', 'itsm']);

function createInitialForm(currentUser = null) {
  return {
    firstName: currentUser?.first_name ?? '',
    lastName: currentUser?.last_name ?? '',
    username: currentUser?.username ?? '',
    email: currentUser?.email ?? '',
    phone: currentUser?.phone ?? '',
    organizationId: currentUser?.organization?.id ? String(currentUser.organization.id) : '',
    jobTitleId: currentUser?.job_title?.id ? String(currentUser.job_title.id) : '',
    provinceId: currentUser?.province?.id ? String(currentUser.province.id) : '',
    districtId: currentUser?.district?.id ? String(currentUser.district.id) : '',
    facilityId: currentUser?.facility?.id ? String(currentUser.facility.id) : '',
    password: '',
    passwordConfirmation: '',
  };
}

function getDisplayRoleName(currentUser) {
  if (!currentUser?.role?.name) {
    return 'User';
  }

  return currentUser.role.name === 'Administrator' ? 'Admin' : currentUser.role.name;
}

export function ProfilePanel({ currentUser = null, onBack = null, onUserUpdated = null }) {
  const canEdit = useMemo(
    () => EDITABLE_ROLE_CODES.has(currentUser?.role?.code ?? ''),
    [currentUser?.role?.code]
  );
  const [form, setForm] = useState(() => createInitialForm(currentUser));
  const [lookups, setLookups] = useState({
    organizations: [],
    jobTitles: [],
    provinces: [],
    districts: [],
    facilities: [],
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(createInitialForm(currentUser));
    setErrors({});
    setMessage(null);
    setError(null);
  }, [currentUser]);

  useEffect(() => {
    let active = true;

    async function loadLookups() {
      if (!canEdit) {
        return;
      }

      setLoadingLookups(true);

      try {
        const response = await registrationLookups();

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          organizations: response.data.organizations ?? [],
          jobTitles: response.data.job_titles ?? [],
          provinces: response.data.provinces ?? [],
        }));
      } catch (requestError) {
        if (!active) {
          return;
        }

        setError(requestError.message);
      } finally {
        if (active) {
          setLoadingLookups(false);
        }
      }
    }

    loadLookups();

    return () => {
      active = false;
    };
  }, [canEdit]);

  useEffect(() => {
    let active = true;

    async function loadDistricts() {
      if (!canEdit || !form.provinceId) {
        setLookups((current) => ({
          ...current,
          districts: [],
        }));
        return;
      }

      try {
        const response = await districtLookups(form.provinceId);

        if (!active) {
          return;
        }

        const districts = response.data.districts ?? [];

        setLookups((current) => ({
          ...current,
          districts,
        }));

        if (!districts.some((item) => String(item.id) === form.districtId)) {
          setForm((current) => ({
            ...current,
            districtId: '',
            facilityId: '',
          }));
        }
      } catch (requestError) {
        if (!active) {
          return;
        }

        setError(requestError.message);
      }
    }

    loadDistricts();

    return () => {
      active = false;
    };
  }, [canEdit, form.provinceId, form.districtId]);

  useEffect(() => {
    let active = true;

    async function loadFacilities() {
      if (!canEdit || !form.districtId) {
        setLookups((current) => ({
          ...current,
          facilities: [],
        }));
        return;
      }

      try {
        const response = await facilityLookups(form.districtId);

        if (!active) {
          return;
        }

        const facilities = response.data.facilities ?? [];

        setLookups((current) => ({
          ...current,
          facilities,
        }));

        if (!facilities.some((item) => String(item.id) === form.facilityId)) {
          setForm((current) => ({
            ...current,
            facilityId: '',
          }));
        }
      } catch (requestError) {
        if (!active) {
          return;
        }

        setError(requestError.message);
      }
    }

    loadFacilities();

    return () => {
      active = false;
    };
  }, [canEdit, form.districtId, form.facilityId]);

  function handleFieldChange(name, value) {
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'provinceId' ? { districtId: '', facilityId: '' } : {}),
      ...(name === 'districtId' ? { facilityId: '' } : {}),
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!canEdit) {
      return;
    }

    setSaving(true);
    setMessage(null);
    setError(null);
    setErrors({});

    try {
      const response = await updateProfile({
        first_name: form.firstName,
        last_name: form.lastName,
        username: form.username,
        email: form.email,
        phone: form.phone,
        organization_id: Number(form.organizationId),
        job_title_id: Number(form.jobTitleId),
        province_id: Number(form.provinceId),
        district_id: Number(form.districtId),
        facility_id: Number(form.facilityId),
        password: form.password,
        password_confirmation: form.passwordConfirmation,
      });

      setMessage(response.message);
      setForm(createInitialForm(response.data.user));
      onUserUpdated?.(response.data.user);
    } catch (requestError) {
      setError(requestError.message);
      setErrors(requestError.errors || {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="profile-panel-shell">
      <div className="admin-page-header">
        <div>
          <span className="admin-page-kicker">Account Settings</span>
          <h1>Profile</h1>
          <p>
            {canEdit
              ? 'Update your account details, reporting assignment, and password from one place.'
              : 'Your account profile is visible here, but trainers cannot edit profile details from this workspace.'}
          </p>
        </div>
        {onBack ? (
          <div className="admin-page-actions">
            <button type="button" className="admin-ghost-button" onClick={onBack}>
              Back
            </button>
          </div>
        ) : null}
      </div>

      {message ? <Notice tone="success" title={message} /> : null}
      {error ? <Notice tone="error" title={error} /> : null}
      {!canEdit ? (
        <Notice
          tone="info"
          title="Profile editing is disabled for trainers."
          details={[
            'Trainer accounts can review the assigned profile details here, but changes must be handled by an administrator or supervisor.',
          ]}
        />
      ) : null}

      <div className="profile-panel-layout">
        <article className="admin-board">
          <div className="admin-board-head">
            <div>
              <span className="admin-surface-kicker">Account Snapshot</span>
              <h2>{currentUser?.full_name ?? 'Current user'}</h2>
              <p>Review your role, account status, and assigned reporting location.</p>
            </div>
          </div>

          <dl className="profile-grid">
            <div>
              <dt>Role</dt>
              <dd>{getDisplayRoleName(currentUser)}</dd>
            </div>
            <div>
              <dt>Account status</dt>
              <dd>{currentUser?.account_status ?? 'Unknown'}</dd>
            </div>
            <div>
              <dt>Organization</dt>
              <dd>{currentUser?.organization?.name ?? 'Not assigned'}</dd>
            </div>
            <div>
              <dt>Job title</dt>
              <dd>{currentUser?.job_title?.name ?? 'Not assigned'}</dd>
            </div>
            <div>
              <dt>Province</dt>
              <dd>{currentUser?.province?.name ?? 'Not assigned'}</dd>
            </div>
            <div>
              <dt>District</dt>
              <dd>{currentUser?.district?.name ?? 'Not assigned'}</dd>
            </div>
            <div>
              <dt>Facility</dt>
              <dd>{currentUser?.facility?.name ?? 'Not assigned'}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{currentUser?.email ?? 'Not available'}</dd>
            </div>
          </dl>
        </article>

        <article className="admin-board">
          <div className="admin-board-head">
            <div>
              <span className="admin-surface-kicker">Profile Details</span>
              <h2>{canEdit ? 'Edit your profile' : 'Assigned details'}</h2>
              <p>
                {canEdit
                  ? 'Any updates here affect how your account appears across approvals, reporting, and audit trails.'
                  : 'The fields below reflect the current account assignment and are locked for this role.'}
              </p>
            </div>
          </div>

          <form className="admin-edit-form" onSubmit={handleSubmit}>
            <div className="admin-edit-grid">
              <label className="admin-edit-field">
                <span>First name</span>
                <input
                  value={form.firstName}
                  onChange={(event) => handleFieldChange('firstName', event.target.value)}
                  disabled={!canEdit}
                />
                {errors.first_name ? <small className="admin-form-error">{errors.first_name}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Last name</span>
                <input
                  value={form.lastName}
                  onChange={(event) => handleFieldChange('lastName', event.target.value)}
                  disabled={!canEdit}
                />
                {errors.last_name ? <small className="admin-form-error">{errors.last_name}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Username</span>
                <input
                  value={form.username}
                  onChange={(event) => handleFieldChange('username', event.target.value.toLowerCase())}
                  disabled={!canEdit}
                />
                {errors.username ? <small className="admin-form-error">{errors.username}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Email address</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => handleFieldChange('email', event.target.value.toLowerCase())}
                  disabled={!canEdit}
                />
                {errors.email ? <small className="admin-form-error">{errors.email}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Phone number</span>
                <input
                  value={form.phone}
                  onChange={(event) => handleFieldChange('phone', event.target.value)}
                  disabled={!canEdit}
                />
                {errors.phone ? <small className="admin-form-error">{errors.phone}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Organization</span>
                {canEdit ? (
                  <select
                    value={form.organizationId}
                    onChange={(event) => handleFieldChange('organizationId', event.target.value)}
                    disabled={loadingLookups}
                  >
                    <option value="">Select organization</option>
                    {lookups.organizations.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                ) : (
                  <input value={currentUser?.organization?.name ?? ''} disabled />
                )}
                {errors.organization_id ? <small className="admin-form-error">{errors.organization_id}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Job title</span>
                {canEdit ? (
                  <select
                    value={form.jobTitleId}
                    onChange={(event) => handleFieldChange('jobTitleId', event.target.value)}
                    disabled={loadingLookups}
                  >
                    <option value="">Select job title</option>
                    {lookups.jobTitles.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                ) : (
                  <input value={currentUser?.job_title?.name ?? ''} disabled />
                )}
                {errors.job_title_id ? <small className="admin-form-error">{errors.job_title_id}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>Province</span>
                {canEdit ? (
                  <select
                    value={form.provinceId}
                    onChange={(event) => handleFieldChange('provinceId', event.target.value)}
                    disabled={loadingLookups}
                  >
                    <option value="">Select province</option>
                    {lookups.provinces.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                ) : (
                  <input value={currentUser?.province?.name ?? ''} disabled />
                )}
                {errors.province_id ? <small className="admin-form-error">{errors.province_id}</small> : null}
              </label>

              <label className="admin-edit-field">
                <span>District</span>
                {canEdit ? (
                  <select
                    value={form.districtId}
                    onChange={(event) => handleFieldChange('districtId', event.target.value)}
                    disabled={!form.provinceId}
                  >
                    <option value="">Select district</option>
                    {lookups.districts.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                ) : (
                  <input value={currentUser?.district?.name ?? ''} disabled />
                )}
                {errors.district_id ? <small className="admin-form-error">{errors.district_id}</small> : null}
              </label>

              <label className="admin-edit-field is-full-width">
                <span>Facility</span>
                {canEdit ? (
                  <select
                    value={form.facilityId}
                    onChange={(event) => handleFieldChange('facilityId', event.target.value)}
                    disabled={!form.districtId}
                  >
                    <option value="">Select facility</option>
                    {lookups.facilities.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                ) : (
                  <input value={currentUser?.facility?.name ?? ''} disabled />
                )}
                {errors.facility_id ? <small className="admin-form-error">{errors.facility_id}</small> : null}
              </label>

              {canEdit ? (
                <>
                  <label className="admin-edit-field">
                    <span>New password</span>
                    <input
                      type="password"
                      value={form.password}
                      onChange={(event) => handleFieldChange('password', event.target.value)}
                      placeholder="Leave blank to keep the current password"
                    />
                    {errors.password ? <small className="admin-form-error">{errors.password}</small> : null}
                  </label>

                  <label className="admin-edit-field">
                    <span>Confirm password</span>
                    <input
                      type="password"
                      value={form.passwordConfirmation}
                      onChange={(event) => handleFieldChange('passwordConfirmation', event.target.value)}
                      placeholder="Repeat the new password"
                    />
                    {errors.password_confirmation ? <small className="admin-form-error">{errors.password_confirmation}</small> : null}
                  </label>
                </>
              ) : null}
            </div>

            {canEdit ? (
              <div className="profile-panel-actions">
                <button type="submit" className="admin-primary-button" disabled={saving || loadingLookups}>
                  {saving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            ) : null}
          </form>
        </article>
      </div>
    </div>
  );
}
