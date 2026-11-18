import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups } from '../auth/api.js';
import { publicTrainingLookups, publicTrainingRegister } from './api.js';

const initialForm = {
  registrationDate: new Date().toISOString().slice(0, 10),
  provinceId: '',
  districtId: '',
  facilityId: '',
  decision: 'facility',
  specificFacilityName: '',
  specialPlace: '',
  trainingType: '',
  staffType: '',
  firstName: '',
  lastName: '',
  nrc: '',
  sex: '',
  phone: '',
  email: '',
  organizationId: '',
  roleName: '',
  specificRoleName: '',
  ageRange: '',
  experienceBand: '',
  highestEducation: '',
  usedSmartcare: '',
  currentlyUsingSmartcare: '',
  smartcareOriented: '',
};

function normalizeNrc(value) {
  const digits = value.replace(/\D/g, '').slice(0, 9);

  if (digits.length <= 6) {
    return digits;
  }

  if (digits.length <= 8) {
    return `${digits.slice(0, 6)}/${digits.slice(6)}`;
  }

  return `${digits.slice(0, 6)}/${digits.slice(6, 8)}/${digits.slice(8)}`;
}

function validateRegistration(values) {
  const errors = {};

  if (!values.registrationDate) {
    errors.registration_date = 'Registration date is required.';
  }

  if (!values.trainingType) {
    errors.training_type = 'Select the type of training.';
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

  if (!values.staffType) {
    errors.staff_type = 'Select the type of staff.';
  }

  if (!values.firstName.trim()) {
    errors.first_name = 'First name is required.';
  }

  if (!values.lastName.trim()) {
    errors.last_name = 'Last name is required.';
  }

  if (!/^\d{6}\/\d{2}\/\d$/.test(values.nrc)) {
    errors.nrc = 'Use the NRC format 123456/34/1.';
  }

  if (!values.sex) {
    errors.sex = 'Select sex.';
  }

  if (values.phone.replace(/\D/g, '').length < 9) {
    errors.phone = 'Enter a valid cell number.';
  }

  if (!values.email.trim()) {
    errors.email = 'Email address is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!values.organizationId) {
    errors.organization_id = 'Select an organization.';
  }

  if (!values.roleName) {
    errors.role_name = 'Select your role.';
  }

  if (values.roleName === 'Other' && !values.specificRoleName.trim()) {
    errors.specific_role_name = 'Specify your role.';
  }

  if (!values.ageRange) {
    errors.age_range = 'Select an age range.';
  }

  if (!values.experienceBand) {
    errors.experience_band = 'Select years of experience.';
  }

  if (!values.highestEducation) {
    errors.highest_education = 'Select your highest education.';
  }

  if (!values.usedSmartcare) {
    errors.used_smartcare = 'Select whether you have used SmartCare before.';
  }

  if (values.usedSmartcare === 'yes' && !values.currentlyUsingSmartcare) {
    errors.currently_using_smartcare = 'Select whether you are currently using SmartCare.';
  }

  if (values.usedSmartcare === 'yes' && !values.smartcareOriented) {
    errors.smartcare_oriented = 'Select whether you have been oriented in SmartCare.';
  }

  if (values.decision === 'specific_facility' && !values.specificFacilityName.trim()) {
    errors.specific_facility_name = 'Enter your home facility name.';
  }

  return errors;
}

function PublicShell({ eyebrow, title, intro, children, compact = false }) {
  return (
    <main className={`public-training-shell${compact ? ' public-training-shell-compact' : ''}`}>
      <section className="public-training-card">
        <div className="public-training-hero">
          <div>
            <span className="public-training-eyebrow">{eyebrow}</span>
            <h1>{title}</h1>
            <p>{intro}</p>
          </div>
          <img src="/Zambia.png" alt="Zambia emblem" className="public-training-badge" />
        </div>
        {children}
      </section>
    </main>
  );
}

function SectionTitle({ eyebrow, title, description }) {
  return (
    <div className="public-training-section-title">
      <span>{eyebrow}</span>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
    </div>
  );
}

function Field({ label, error, children, full = false }) {
  return (
    <label className={`public-field${full ? ' public-field-full' : ''}`}>
      <span>{label}</span>
      {children}
      {error ? <small>{error}</small> : null}
    </label>
  );
}

function ChoiceGroup({ label, error, options, value, onChange, disabled = false }) {
  return (
    <div className="public-choice-group">
      <span className="public-choice-label">{label}</span>
      <div className="public-choice-grid">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`public-choice-card${value === option.value ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}
            onClick={() => {
              if (!disabled) {
                onChange(option.value);
              }
            }}
            disabled={disabled}
          >
            <strong>{option.label}</strong>
            {option.description ? <small>{option.description}</small> : null}
          </button>
        ))}
      </div>
      {error ? <small className="public-field-error">{error}</small> : null}
    </div>
  );
}

function SelectField({ value, onChange, options, placeholder, disabled = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const selectedOption = options.find((option) => String(option.value) === String(value));

  useEffect(() => {
    function handlePointerDown(event) {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`public-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`}
    >
      <button
        type="button"
        className="public-select-trigger"
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setOpen((current) => !current);
          }
        }}
      >
        <span className={selectedOption ? 'public-select-value' : 'public-select-placeholder'}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
      </button>

      {open ? (
        <div className="public-select-menu" role="listbox">
          {options.length > 0 ? (
            options.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`public-select-option${String(option.value) === String(value) ? ' is-selected' : ''}`}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            ))
          ) : (
            <div className="public-select-empty">No options available</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function TrainingRegistrationPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [loadingLookups, setLoadingLookups] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lookups, setLookups] = useState({
    organizations: [],
    provinces: [],
    districts: [],
    facilities: [],
    training_types: [],
    staff_types: {},
    roles: [],
    education_levels: [],
    age_ranges: [],
    experience_bands: [],
  });

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await publicTrainingLookups();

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
            details: ['Public training lookups could not be loaded.'],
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

  const staffTypeOptions = useMemo(
    () => lookups.staff_types?.[form.trainingType] || [],
    [lookups.staff_types, form.trainingType]
  );

  const trainingTypeSelectOptions = useMemo(
    () => lookups.training_types.map((item) => ({ value: item.value, label: item.label })),
    [lookups.training_types]
  );

  const provinceSelectOptions = useMemo(
    () => lookups.provinces.map((item) => ({ value: item.id, label: item.name })),
    [lookups.provinces]
  );

  const districtSelectOptions = useMemo(
    () => lookups.districts.map((item) => ({ value: item.id, label: item.label ?? item.name })),
    [lookups.districts]
  );

  const facilitySelectOptions = useMemo(
    () => lookups.facilities.map((item) => ({ value: item.id, label: item.label ?? item.name })),
    [lookups.facilities]
  );

  const organizationSelectOptions = useMemo(
    () => lookups.organizations.map((item) => ({ value: item.id, label: item.name })),
    [lookups.organizations]
  );

  const staffTypeSelectOptions = useMemo(
    () => staffTypeOptions.map((item) => ({ value: item, label: item })),
    [staffTypeOptions]
  );

  const roleSelectOptions = useMemo(
    () => lookups.roles.map((item) => ({ value: item, label: item })),
    [lookups.roles]
  );

  const ageRangeSelectOptions = useMemo(
    () => lookups.age_ranges.map((item) => ({ value: item, label: item })),
    [lookups.age_ranges]
  );

  const experienceBandSelectOptions = useMemo(
    () => lookups.experience_bands.map((item) => ({ value: item, label: item })),
    [lookups.experience_bands]
  );

  const educationSelectOptions = useMemo(
    () => lookups.education_levels.map((item) => ({ value: item, label: item })),
    [lookups.education_levels]
  );

  const sexSelectOptions = useMemo(
    () => [
      { value: 'male', label: 'Male' },
      { value: 'female', label: 'Female' },
    ],
    []
  );

  const smartcareFollowUpDisabled = form.usedSmartcare !== 'yes';

  function update(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const validationErrors = validateRegistration(form);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    setFeedback(null);

    try {
      const response = await publicTrainingRegister({
        registration_date: form.registrationDate,
        province_id: Number(form.provinceId),
        district_id: Number(form.districtId),
        facility_id: Number(form.facilityId),
        decision: form.decision,
        specific_facility_name: form.specificFacilityName.trim(),
        special_place: form.specialPlace.trim(),
        training_type: form.trainingType,
        staff_type: form.staffType,
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        nrc: form.nrc.trim(),
        sex: form.sex,
        phone: form.phone.trim(),
        email: form.email.trim(),
        organization_id: Number(form.organizationId),
        role_name: form.roleName,
        specific_role_name: form.roleName === 'Other' ? form.specificRoleName.trim() : '',
        age_range: form.ageRange,
        experience_band: form.experienceBand,
        highest_education: form.highestEducation,
        used_smartcare: form.usedSmartcare,
        currently_using_smartcare: form.usedSmartcare === 'yes' ? form.currentlyUsingSmartcare : null,
        smartcare_oriented: form.usedSmartcare === 'yes' ? form.smartcareOriented : null,
      });

      navigate(`/training/registration-success?ref=${encodeURIComponent(response.data.reference)}`);
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicShell
      eyebrow="Public Trainee Flow"
      title="SmartCare Pro Training Registration"
      intro="Dear SmartCare User Welcome aboard the SmartCare Pro training tracker! Your journey towards certification begins with registering for training and passing the post-test. Next, consistently use the system at your facility and successfully complete two competency assessments two months post-training. Best of luck on your certification path!"
    >
      {loadingLookups ? (
        <PageLoader label="Loading trainee registration form" />
      ) : (
        <>
          <div className="public-training-toolbar">
            <button type="button" className="public-ghost-button" onClick={() => navigate('/')}>
              Back To Sign In
            </button>
            <div className="public-progress-pill">Step 1 of 5</div>
          </div>

          <div className="public-callout">
            <InfoIcon />
            <p>
              The details you enter here become the basis for the trainee record,
              attendance tracking, and the training assessments that follow.
            </p>
          </div>

          {feedback ? (
            <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
          ) : null}

          <form className="public-training-form" onSubmit={handleSubmit}>
            <SectionTitle
              eyebrow="Training Session"
              title="Where is the training taking place?"
              description="Capture the active training location first so the rest of the workflow is tied to the correct attendance and reporting context."
            />

            <div className="public-grid">
              <Field label="Date of registration" error={errors.registration_date}>
                <input
                  type="date"
                  value={form.registrationDate}
                  onChange={(event) => update('registrationDate', event.target.value)}
                />
              </Field>

              <Field label="Training type" error={errors.training_type}>
                <SelectField
                  value={form.trainingType}
                  placeholder="Select training type"
                  options={trainingTypeSelectOptions}
                  onChange={(nextTrainingType) => {
                    setForm((current) => ({
                      ...current,
                      trainingType: nextTrainingType,
                      staffType: '',
                    }));
                  }}
                />
              </Field>

              <Field label="Province where training is taking place" error={errors.province_id}>
                <SelectField
                  value={form.provinceId}
                  placeholder="Select province"
                  options={provinceSelectOptions}
                  onChange={(value) => update('provinceId', String(value))}
                />
              </Field>

              <Field label="District where training is taking place" error={errors.district_id}>
                <SelectField
                  value={form.districtId}
                  placeholder={form.provinceId ? 'Select district' : 'Select province first'}
                  options={districtSelectOptions}
                  disabled={!form.provinceId}
                  onChange={(value) => update('districtId', String(value))}
                />
              </Field>

              <Field label="Facility where training is taking place" error={errors.facility_id}>
                <SelectField
                  value={form.facilityId}
                  placeholder={form.districtId ? 'Select facility' : 'Select district first'}
                  options={facilitySelectOptions}
                  disabled={!form.districtId}
                  onChange={(value) => update('facilityId', String(value))}
                />
              </Field>

              <Field label="Special training place" error={errors.special_place}>
                <input
                  type="text"
                  value={form.specialPlace}
                  onChange={(event) => update('specialPlace', event.target.value)}
                  placeholder="Optional venue detail"
                />
              </Field>
            </div>

            <ChoiceGroup
              label="Are you originally from the selected training facility?"
              error={errors.decision}
              value={form.decision}
              onChange={(value) => update('decision', value)}
              options={[
                {
                  value: 'facility',
                  label: 'Yes, this is my facility',
                  description: 'Use the training facility as your home facility.',
                },
                {
                  value: 'specific_facility',
                  label: 'No, I am from another facility',
                  description: 'Enter your home facility name manually.',
                },
              ]}
            />

            {form.decision === 'specific_facility' ? (
              <div className="public-grid">
                <Field
                  label="Specify your home facility"
                  error={errors.specific_facility_name}
                  full
                >
                  <input
                    type="text"
                    value={form.specificFacilityName}
                    onChange={(event) => update('specificFacilityName', event.target.value)}
                    placeholder="Enter your home facility name"
                  />
                </Field>
              </div>
            ) : null}

            <SectionTitle
              eyebrow="Trainee Profile"
              title="Who is attending this training?"
              description="These details are used to generate the trainee record and connect later assessments to the same participant."
            />

            <div className="public-grid">
              <Field label="First name" error={errors.first_name}>
                <input
                  type="text"
                  value={form.firstName}
                  onChange={(event) => update('firstName', event.target.value)}
                />
              </Field>

              <Field label="Last name" error={errors.last_name}>
                <input
                  type="text"
                  value={form.lastName}
                  onChange={(event) => update('lastName', event.target.value)}
                />
              </Field>

              <Field label="NRC" error={errors.nrc}>
                <input
                  type="text"
                  value={form.nrc}
                  onChange={(event) => update('nrc', normalizeNrc(event.target.value))}
                  placeholder="123456/34/1"
                  maxLength={11}
                />
              </Field>

              <Field label="Sex" error={errors.sex}>
                <SelectField
                  value={form.sex}
                  placeholder="Select sex"
                  options={sexSelectOptions}
                  onChange={(value) => update('sex', String(value))}
                />
              </Field>

              <Field label="Cell number" error={errors.phone}>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(event) => update('phone', event.target.value)}
                  placeholder="097xxxxxxx"
                />
              </Field>

              <Field label="Email address *" error={errors.email}>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => update('email', event.target.value)}
                  placeholder="name@example.com"
                />
              </Field>
            </div>

            <SectionTitle
              eyebrow="Professional Context"
              title="Capture organization and role details"
              description="This supports reporting by cadre, partner, and experience profile."
            />

            <div className="public-grid">
              <Field label="Implementing partner / organization" error={errors.organization_id}>
                <SelectField
                  value={form.organizationId}
                  placeholder="Select organization"
                  options={organizationSelectOptions}
                  onChange={(value) => update('organizationId', String(value))}
                />
              </Field>

              <Field label="Type of staff" error={errors.staff_type}>
                <SelectField
                  value={form.staffType}
                  placeholder={
                    form.trainingType
                      ? staffTypeSelectOptions.length > 0
                        ? 'Select staff type'
                        : 'No staff options available'
                      : 'Select training type first'
                  }
                  options={staffTypeSelectOptions}
                  disabled={!form.trainingType || staffTypeOptions.length === 0}
                  onChange={(value) => update('staffType', String(value))}
                />
              </Field>

              <Field label="Role closest to yours" error={errors.role_name}>
                <SelectField
                  value={form.roleName}
                  placeholder="Select role"
                  options={roleSelectOptions}
                  onChange={(value) => update('roleName', String(value))}
                />
              </Field>

              <Field label="Age range" error={errors.age_range}>
                <SelectField
                  value={form.ageRange}
                  placeholder="Select age range"
                  options={ageRangeSelectOptions}
                  onChange={(value) => update('ageRange', String(value))}
                />
              </Field>

              <Field label="Years in health" error={errors.experience_band}>
                <SelectField
                  value={form.experienceBand}
                  placeholder="Select experience band"
                  options={experienceBandSelectOptions}
                  onChange={(value) => update('experienceBand', String(value))}
                />
              </Field>

              <Field label="Highest education" error={errors.highest_education}>
                <SelectField
                  value={form.highestEducation}
                  placeholder="Select highest education"
                  options={educationSelectOptions}
                  onChange={(value) => update('highestEducation', String(value))}
                />
              </Field>

              {form.roleName === 'Other' ? (
                <Field label="Specify role" error={errors.specific_role_name} full>
                  <input
                    type="text"
                    value={form.specificRoleName}
                    onChange={(event) => update('specificRoleName', event.target.value)}
                  />
                </Field>
              ) : null}
            </div>

            <SectionTitle
              eyebrow="SmartCare Experience"
              title="Understand previous system exposure"
              description="These fields help distinguish first-time users from returning or currently active SmartCare users."
            />

            <div className="public-grid public-grid-single">
              <ChoiceGroup
                label="Have you ever used SmartCare?"
                error={errors.used_smartcare}
                value={form.usedSmartcare}
                onChange={(value) => {
                  setForm((current) => ({
                    ...current,
                    usedSmartcare: value,
                    currentlyUsingSmartcare: value === 'yes' ? current.currentlyUsingSmartcare : '',
                    smartcareOriented: value === 'yes' ? current.smartcareOriented : '',
                  }));
                }}
                options={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                ]}
              />

              <ChoiceGroup
                label="Are you currently using SmartCare?"
                error={errors.currently_using_smartcare}
                value={form.currentlyUsingSmartcare}
                onChange={(value) => update('currentlyUsingSmartcare', value)}
                disabled={smartcareFollowUpDisabled}
                options={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                ]}
              />

              <ChoiceGroup
                label="Have you been trained or oriented in SmartCare before?"
                error={errors.smartcare_oriented}
                value={form.smartcareOriented}
                onChange={(value) => update('smartcareOriented', value)}
                disabled={smartcareFollowUpDisabled}
                options={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                ]}
              />
            </div>

            <div className="public-form-actions">
              <button type="submit" className="public-primary-button" disabled={submitting}>
                {submitting ? 'Submitting registration...' : 'Complete Registration'}
              </button>
            </div>
          </form>
        </>
      )}
    </PublicShell>
  );
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 10.5v5M12 7.5h.01" />
    </svg>
  );
}
