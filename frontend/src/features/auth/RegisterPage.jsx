import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import {
  districtLookups,
  facilityLookups,
  register,
  registrationLookups,
} from './api.js';
import { validateRegistration } from './validators.js';

const initialForm = {
  firstName: '',
  lastName: '',
  jobTitleId: '',
  organizationId: '',
  provinceId: '',
  districtId: '',
  facilityId: '',
  supervisorUserId: '',
  trainerType: '',
  phone: '',
  username: '',
  email: '',
  password: '',
  passwordConfirmation: '',
};

export function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingLookups, setLoadingLookups] = useState(true);
  const [lookups, setLookups] = useState({
    job_titles: [],
    organizations: [],
    provinces: [],
    supervisors: [],
    trainer_types: [],
    districts: [],
    facilities: [],
  });

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await registrationLookups();

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          ...response.data,
        }));
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
            details: ['Registration lookup data could not be loaded.'],
          });
        }
      } finally {
        if (active) {
          setLoadingLookups(false);
        }
      }
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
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
          facilities: [],
        }));
        setForm((current) => ({ ...current, districtId: '', facilityId: '' }));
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
        setForm((current) => ({ ...current, facilityId: '' }));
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

  function update(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateRegistration(form);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setLoading(true);
    setErrors({});
    setFeedback(null);

    try {
      const response = await register({
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        job_title_id: Number(form.jobTitleId),
        organization_id: Number(form.organizationId),
        province_id: Number(form.provinceId),
        district_id: Number(form.districtId),
        facility_id: Number(form.facilityId),
        supervisor_user_id: Number(form.supervisorUserId),
        trainer_type: form.trainerType,
        phone: form.phone.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        password_confirmation: form.passwordConfirmation,
      });

      setFeedback({
        tone: 'success',
        title: response.message,
        details: ['Return to the login page after an administrator approves the account.'],
      });
      setForm(initialForm);
      setLookups((current) => ({
        ...current,
        districts: [],
        facilities: [],
      }));
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="register-page-shell">
      <section className="register-page-card">
        <div className="register-page-header">
          <div>
            <h1>Create account</h1>
            <p>
              Submit your training administration details, then sign in once an
              administrator approves your account.
            </p>
          </div>
          <button type="button" className="register-back-link" onClick={() => navigate('/')}>
            Sign in
          </button>
        </div>

        <div className="register-callout">
          <InfoIcon />
          <p>
            Select your affiliated organization, supervisor, and location details
            carefully. Your registration will be reviewed before access is granted.
          </p>
        </div>

        {feedback ? (
          <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
        ) : null}

        {loadingLookups ? (
          <PageLoader label="Loading registration form" />
        ) : (
          <form className="register-form" onSubmit={handleSubmit}>
            <div className="register-grid">
              <FormField label="Organization *" error={errors.organization_id}>
                <select value={form.organizationId} onChange={(event) => update('organizationId', event.target.value)}>
                  <option value="">Select organization</option>
                  {lookups.organizations.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Job Title / Designation *" error={errors.job_title_id}>
                <select value={form.jobTitleId} onChange={(event) => update('jobTitleId', event.target.value)}>
                  <option value="">Select job title</option>
                  {lookups.job_titles.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="First name *" error={errors.first_name}>
                <input
                  type="text"
                  placeholder="First name"
                  value={form.firstName}
                  onChange={(event) => update('firstName', event.target.value)}
                />
              </FormField>

              <FormField label="Last name *" error={errors.last_name}>
                <input
                  type="text"
                  placeholder="Last name"
                  value={form.lastName}
                  onChange={(event) => update('lastName', event.target.value)}
                />
              </FormField>

              <FormField label="Email *" error={errors.email}>
                <input
                  type="email"
                  placeholder="Email address"
                  value={form.email}
                  onChange={(event) => update('email', event.target.value)}
                />
              </FormField>

              <FormField label="Username *" error={errors.username}>
                <input
                  type="text"
                  placeholder="Username"
                  value={form.username}
                  onChange={(event) => update('username', event.target.value)}
                />
              </FormField>

              <FormField label="Phone *" error={errors.phone}>
                <input
                  type="text"
                  placeholder="Phone number"
                  value={form.phone}
                  onChange={(event) => update('phone', event.target.value)}
                />
              </FormField>

              <FormField label="Select Supervisor *" error={errors.supervisor_user_id}>
                <select value={form.supervisorUserId} onChange={(event) => update('supervisorUserId', event.target.value)}>
                  <option value="">Select supervisor</option>
                  {lookups.supervisors.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </FormField>
            </div>

            <div className="register-callout register-callout-secondary">
              <InfoIcon />
              <p>
                Provide your assignment area so the system can route approvals and
                reporting access correctly.
              </p>
            </div>

            <div className="register-grid register-grid-bottom">
              <FormField label="Province *" error={errors.province_id}>
                <select value={form.provinceId} onChange={(event) => update('provinceId', event.target.value)}>
                  <option value="">Select province</option>
                  {lookups.provinces.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="District *" error={errors.district_id}>
                <select value={form.districtId} onChange={(event) => update('districtId', event.target.value)} disabled={!form.provinceId}>
                  <option value="">Select district</option>
                  {lookups.districts.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Facility *" error={errors.facility_id}>
                <select value={form.facilityId} onChange={(event) => update('facilityId', event.target.value)} disabled={!form.districtId}>
                  <option value="">Select facility</option>
                  {lookups.facilities.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Trainer Type *" error={errors.trainer_type}>
                <div className="trainer-type-list trainer-type-list-inline">
                  {lookups.trainer_types.map((type) => (
                    <label key={type.value} className="trainer-type-option trainer-type-option-pill">
                      <input
                        type="radio"
                        name="trainer_type"
                        value={type.value}
                        checked={form.trainerType === type.value}
                        onChange={(event) => update('trainerType', event.target.value)}
                      />
                      <span>{type.label}</span>
                    </label>
                  ))}
                </div>
              </FormField>

              <FormField label="Password *" error={errors.password}>
                <input
                  type="password"
                  placeholder="Password"
                  value={form.password}
                  onChange={(event) => update('password', event.target.value)}
                />
              </FormField>

              <FormField label="Confirm password *" error={errors.password_confirmation}>
                <input
                  type="password"
                  placeholder="Confirm password"
                  value={form.passwordConfirmation}
                  onChange={(event) => update('passwordConfirmation', event.target.value)}
                />
              </FormField>
            </div>

            <div className="register-actions">
              <button type="submit" className="primary-button register-submit" disabled={loading}>
                {loading ? 'Submitting...' : 'Submit Registration'}
              </button>
            </div>

            <p className="register-signin-row">
              Already have an account?{' '}
              <button type="button" className="register-inline-link" onClick={() => navigate('/')}>
                Sign in
              </button>
            </p>
          </form>
        )}
      </section>
    </main>
  );
}

function FormField({ children, error, fullWidth = false, label }) {
  return (
    <label className={`register-field${fullWidth ? ' register-field-full' : ''}`}>
      <span>{label}</span>
      {children}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10v5" />
      <path d="M12 7h.01" />
    </svg>
  );
}
