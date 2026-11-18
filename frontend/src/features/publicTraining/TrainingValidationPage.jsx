import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups } from '../auth/api.js';
import { publicTrainingLookups, submitPublicTrainingValidation } from './api.js';

const initialForm = {
  visitDate: new Date().toISOString().slice(0, 10),
  lastTrainingDate: new Date().toISOString().slice(0, 10),
  provinceId: '',
  districtId: '',
  facilityId: '',
  inchargeName: '',
  inchargeContact: '',
  inchargeEmail: '',
  totalStaff: '',
  trainedStaff: '',
  biometricsTraining: '',
  classroomTraining: '',
  ojtTraining: '',
};

function PublicShell({ eyebrow, title, intro, children }) {
  return (
    <main className="public-training-shell">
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

function ChoiceGroup({ label, error, options, value, onChange }) {
  return (
    <div className="public-choice-group">
      <span className="public-choice-label">{label}</span>
      <div className="public-choice-grid">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`public-choice-card${value === option.value ? ' is-selected' : ''}`}
            onClick={() => onChange(option.value)}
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

function ValidationCallout() {
  return (
    <div className="public-callout">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 8v5m0 4h.01M10.29 3.86l-7 12.14A2 2 0 0 0 5 19h14a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      </svg>
      <p>
        This form is completed by the facility In-Charge after training delivery.
        Submit only after confirming the facility, staffing counts, and the
        training activities that were actually conducted.
      </p>
    </div>
  );
}

function validateForm(values) {
  const errors = {};

  if (!values.visitDate) {
    errors.visit_date = 'Select the activity date.';
  }

  if (!values.lastTrainingDate) {
    errors.last_training_date = 'Select the last training date.';
  }

  if (values.visitDate && values.lastTrainingDate && values.lastTrainingDate > values.visitDate) {
    errors.last_training_date = 'The last training date cannot be later than the activity date.';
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

  if (values.inchargeName.trim().length < 5) {
    errors.incharge_name = 'Enter the full name of the facility In-Charge.';
  }

  if (values.inchargeContact.replace(/\D/g, '').length < 9) {
    errors.incharge_contact = 'Enter a valid contact number.';
  }

  if (values.inchargeEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.inchargeEmail)) {
    errors.incharge_email = 'Enter a valid email address.';
  }

  if (values.totalStaff === '' || Number(values.totalStaff) < 0) {
    errors.total_staff = 'Enter the total number of staff.';
  }

  if (values.trainedStaff === '' || Number(values.trainedStaff) < 0) {
    errors.trained_staff = 'Enter the total number of trained staff.';
  }

  if (
    values.totalStaff !== '' &&
    values.trainedStaff !== '' &&
    Number(values.trainedStaff) > Number(values.totalStaff)
  ) {
    errors.trained_staff = 'Trained staff cannot be greater than total staff.';
  }

  if (!values.biometricsTraining) {
    errors.biometrics_training = 'Select Yes or No.';
  }

  if (!values.classroomTraining) {
    errors.classroom_training = 'Select Yes or No.';
  }

  if (!values.ojtTraining) {
    errors.ojt_training = 'Select Yes or No.';
  }

  if (
    values.biometricsTraining === 'no' &&
    values.classroomTraining === 'no' &&
    values.ojtTraining === 'no'
  ) {
    errors.classroom_training = 'At least one completed training activity should be marked Yes.';
  }

  return errors;
}

export function TrainingValidationPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [errors, setErrors] = useState({});

  const yesNoOptions = useMemo(
    () => [
      { value: 'yes', label: 'Yes', description: 'This activity was conducted.' },
      { value: 'no', label: 'No', description: 'This activity was not conducted.' },
    ],
    []
  );

  const selectedFacilityName = useMemo(
    () => lookups.facilities.find((facility) => String(facility.id) === String(form.facilityId))?.label
      ?? lookups.facilities.find((facility) => String(facility.id) === String(form.facilityId))?.name
      ?? '____________________',
    [form.facilityId, lookups.facilities]
  );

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
          provinces: response.data.provinces ?? [],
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
          districts: response.data.districts ?? [],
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
          facilities: response.data.facilities ?? [],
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
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field] && !current[field.replace(/[A-Z]/g, (match) => `_${match.toLowerCase()}`)]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      delete next[field.replace(/[A-Z]/g, (match) => `_${match.toLowerCase()}`)];
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFeedback(null);

    const validationErrors = validateForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);

    try {
      const response = await submitPublicTrainingValidation({
        province_id: Number(form.provinceId),
        district_id: Number(form.districtId),
        facility_id: Number(form.facilityId),
        visit_date: form.visitDate,
        last_training_date: form.lastTrainingDate,
        incharge_name: form.inchargeName.trim(),
        incharge_contact: form.inchargeContact.trim(),
        incharge_email: form.inchargeEmail.trim(),
        total_staff: Number(form.totalStaff),
        trained_staff: Number(form.trainedStaff),
        biometrics_training: form.biometricsTraining,
        classroom_training: form.classroomTraining,
        ojt_training: form.ojtTraining,
      });

      navigate(`/training/validation-complete?ref=${encodeURIComponent(response.data.reference)}`);
    } catch (requestError) {
      if (requestError.errors) {
        setErrors(requestError.errors);
      }

      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="public-training-shell public-training-shell-compact">
        <section className="public-training-card">
          <PageLoader label="Loading training validation form" />
        </section>
      </main>
    );
  }

  return (
    <PublicShell
      eyebrow="Facility Validation"
      title="CarePro training validation form"
      intro="Complete this public validation form at the end of the activity to confirm the training that was delivered at the facility and the staffing coverage achieved."
    >
      {feedback ? <Notice tone={feedback.tone} title={feedback.title} /> : null}

      <ValidationCallout />

      <form className="public-training-form" onSubmit={handleSubmit}>
        <SectionTitle
          eyebrow="Activity Details"
          title="Where and when was the validation done?"
          description="Capture the facility and dates correctly. This will anchor downstream reporting and completion tracking."
        />

        <div className="public-form-grid">
          <Field label="Date of activity" error={errors.visit_date}>
            <input
              type="date"
              value={form.visitDate}
              onChange={(event) => update('visitDate', event.target.value)}
            />
          </Field>

          <Field label="Date of last training session" error={errors.last_training_date}>
            <input
              type="date"
              value={form.lastTrainingDate}
              onChange={(event) => update('lastTrainingDate', event.target.value)}
            />
          </Field>

          <Field label="Province" error={errors.province_id}>
            <select
              value={form.provinceId}
              onChange={(event) => update('provinceId', event.target.value)}
            >
              <option value="">Select province</option>
              {lookups.provinces.map((province) => (
                <option key={province.id} value={province.id}>
                  {province.label ?? province.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="District" error={errors.district_id}>
            <select
              value={form.districtId}
              disabled={!form.provinceId}
              onChange={(event) => update('districtId', event.target.value)}
            >
              <option value="">Select district</option>
              {lookups.districts.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.label ?? district.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Facility" error={errors.facility_id} full>
            <select
              value={form.facilityId}
              disabled={!form.districtId}
              onChange={(event) => update('facilityId', event.target.value)}
            >
              <option value="">Select facility</option>
              {lookups.facilities.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.label ?? facility.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <SectionTitle
          eyebrow="Facility In-Charge"
          title="Who is confirming this training?"
          description="These details identify the facility authority validating that the training was conducted."
        />

        <div className="public-form-grid">
          <Field label="Facility In-Charge name" error={errors.incharge_name}>
            <input
              type="text"
              value={form.inchargeName}
              onChange={(event) => update('inchargeName', event.target.value)}
              placeholder="Enter full name"
            />
          </Field>

          <Field label="Contact number" error={errors.incharge_contact}>
            <input
              type="tel"
              value={form.inchargeContact}
              onChange={(event) => update('inchargeContact', event.target.value)}
              placeholder="e.g. 0973123456"
            />
          </Field>

          <Field label="Email address" error={errors.incharge_email} full>
            <input
              type="email"
              value={form.inchargeEmail}
              onChange={(event) => update('inchargeEmail', event.target.value)}
              placeholder="Optional email address"
            />
          </Field>
        </div>

        <SectionTitle
          eyebrow="Staffing Snapshot"
          title="What is the staffing coverage at the facility?"
          description="These numbers help compare the staff present at the facility against the staff already trained in SmartCare Pro."
        />

        <div className="public-form-grid">
          <Field label="Total number of staff at the facility" error={errors.total_staff}>
            <input
              type="number"
              min="0"
              value={form.totalStaff}
              onChange={(event) => update('totalStaff', event.target.value)}
            />
          </Field>

          <Field label="Total number of staff trained in SmartCare Pro" error={errors.trained_staff}>
            <input
              type="number"
              min="0"
              max={form.totalStaff || undefined}
              value={form.trainedStaff}
              onChange={(event) => update('trainedStaff', event.target.value)}
            />
          </Field>
        </div>

        <SectionTitle
          eyebrow="Training Confirmation"
          title="Which training activities were conducted?"
          description="Confirm each completed activity. At least one activity should be marked as conducted."
        />

        <div className="public-stack">
          <ChoiceGroup
            label="Biometrics training conducted"
            error={errors.biometrics_training}
            options={yesNoOptions}
            value={form.biometricsTraining}
            onChange={(value) => update('biometricsTraining', value)}
          />

          <ChoiceGroup
            label="Classroom training conducted"
            error={errors.classroom_training}
            options={yesNoOptions}
            value={form.classroomTraining}
            onChange={(value) => update('classroomTraining', value)}
          />

          <ChoiceGroup
            label="On-the-job training conducted"
            error={errors.ojt_training}
            options={yesNoOptions}
            value={form.ojtTraining}
            onChange={(value) => update('ojtTraining', value)}
          />
        </div>

        <SectionTitle
          eyebrow="Confirmation"
          title="Review the facility confirmation"
          description="This statement is generated from your current entries and will be stored with the submitted validation visit."
        />

        <div className="public-validation-confirmation">
          <p>
            I, <strong>{form.inchargeName.trim() || '____________________'}</strong>, the
            In-Charge of <strong>{selectedFacilityName}</strong>, hereby confirm that the
            CarePro training activities indicated above were conducted at this
            facility.
          </p>
        </div>

        <div className="public-form-actions">
          <button
            type="button"
            className="public-secondary-button"
            onClick={() => navigate('/training/register')}
          >
            Open trainee forms
          </button>
          <button type="submit" className="public-primary-button" disabled={submitting}>
            {submitting ? 'Submitting validation...' : 'Submit validation form'}
          </button>
        </div>
      </form>
    </PublicShell>
  );
}
