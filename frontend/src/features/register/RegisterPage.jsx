import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, storage, useApi } from '../../shared/lib/hooks.js';
import { formatDate, formatDateRange } from '../../shared/lib/format.js';
import { Badge, Button, Card, EmptyState, Icon, Loading, Notice, SelectInput, TextInput } from '../../shared/ui/index.jsx';
import { PortalShell } from '../portal/PortalLayout.jsx';

const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const EMPTY = {
  province_id: '',
  district_id: '',
  school_id: '',
  cohort_id: '',
  first_name: '',
  last_name: '',
  sex: '',
  nrc: '',
  employee_number: '',
  phone: '',
  email: '',
  job_title: 'School Health Focal Point Teacher',
  highest_education: '',
  experience_band: '',
  previous_shn_training: '',
  school_has_health_club: '',
  school_feeding_programme: '',
  grades_taught: '',
  consent: false,
};

const STEPS = ['Your school', 'Choose training', 'Your details'];

function Stepper({ step }) {
  return (
    <ol className="wizard-steps" aria-label="Registration steps">
      {STEPS.map((label, index) => (
        <li key={label} className={index < step ? 'done' : index === step ? 'current' : ''} aria-current={index === step ? 'step' : undefined}>
          <span>{index < step ? <Icon name="check" size={14} /> : index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/**
 * Public learner self-registration: location -> matching open cohort -> personal details.
 * The registration stays pending until a facilitator confirms it and issues the Learner ID.
 */
export function RegisterPage() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const lookups = useApi(() => api.get('/public/registration/lookups'), []);
  const schools = useApi(
    () => (form.district_id ? api.get('/public/registration/schools', { district_id: form.district_id }) : Promise.resolve({ data: { schools: [] } })),
    [form.district_id]
  );
  const cohorts = useApi(
    () =>
      step >= 1 && form.province_id
        ? api.get('/public/registration/cohorts', { province_id: form.province_id, district_id: form.district_id })
        : Promise.resolve({ data: { cohorts: [] } }),
    [step >= 1, form.province_id, form.district_id]
  );

  useEffect(() => {
    document.title = 'Register for a training · Healthy Learners';
  }, []);

  // Pre-select the recommended (closest, soonest) cohort.
  useEffect(() => {
    const list = cohorts.data?.cohorts ?? [];

    if (step === 1 && list.length > 0 && !list.some((c) => String(c.id) === String(form.cohort_id))) {
      setForm((current) => ({ ...current, cohort_id: String(list[0].id) }));
    }
  }, [cohorts.data, step, form.cohort_id]);

  const geography = lookups.data?.geography ?? [];
  const districts = useMemo(() => geography.find((p) => String(p.id) === String(form.province_id))?.districts ?? [], [geography, form.province_id]);
  const selectedCohort = (cohorts.data?.cohorts ?? []).find((c) => String(c.id) === String(form.cohort_id));

  const set = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((current) => ({
      ...current,
      [key]: value,
      ...(key === 'province_id' ? { district_id: '', school_id: '', cohort_id: '' } : {}),
      ...(key === 'district_id' ? { school_id: '', cohort_id: '' } : {}),
    }));
  };

  function next() {
    const stepErrors = {};

    if (step === 0) {
      if (!form.province_id) stepErrors.province_id = 'Select your province.';
      if (!form.district_id) stepErrors.district_id = 'Select your district.';
      if (!form.school_id) stepErrors.school_id = 'Select your school.';
    }

    if (step === 1 && !form.cohort_id) {
      stepErrors.cohort_id = 'Choose a training.';
    }

    setErrors(stepErrors);

    if (Object.keys(stepErrors).length === 0) {
      setStep((s) => s + 1);
      setMessage(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);

    try {
      const response = await api.post('/public/registration', {
        ...form,
        registration_details: {
          previous_shn_training: form.previous_shn_training,
          school_has_health_club: form.school_has_health_club,
          school_feeding_programme: form.school_feeding_programme,
          grades_taught: form.grades_taught,
        },
      });
      storage.set('hl-registration', { reference: response.data.reference, nrc: form.nrc.trim().toUpperCase() });
      setDone(response.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      const errs = fieldErrors(error);
      setErrors(errs);
      setMessage(error.message + (errs.reference ? ` Your reference number is ${errs.reference}.` : ''));

      if (errs.school_id || errs.province_id) {
        setStep(0);
      } else if (errs.cohort_id) {
        setStep(1);
      }
    } finally {
      setBusy(false);
    }
  }

  if (lookups.loading) {
    return (
      <PortalShell>
        <Loading label="Loading the registration form…" />
      </PortalShell>
    );
  }

  if (done) {
    return (
      <PortalShell>
        <Card>
          <div className="stack center" style={{ justifyItems: 'center' }}>
            <span className="empty-icon" style={{ background: 'var(--green-100)', color: 'var(--green-700)' }}>
              <Icon name="checkCircle" />
            </span>
            <h1>Registration received</h1>
            <p className="muted" style={{ maxWidth: 460 }}>
              Thank you, {form.first_name}. Your facilitator will check your details and confirm your place. Once confirmed, they will give you your
              <strong> Learner ID</strong>, which you will use with your NRC to sign in, download the pre-reading and take the short pre-reading quiz.
            </p>
            <div className="reference-box">
              <span className="kicker">Your reference number</span>
              <strong className="mono">{done.reference}</strong>
              <span className="small muted">Write it down. You need it with your NRC to check your registration.</span>
            </div>
            <div className="card card-pad stack-sm" style={{ width: '100%', boxShadow: 'none', textAlign: 'left' }}>
              <strong>{done.cohort.title}</strong>
              <span className="small muted">
                {done.cohort.cohort_code} · {formatDateRange(done.cohort.start_date, done.cohort.end_date)}
                {done.cohort.venue_name ? ` · ${done.cohort.venue_name}` : ''}
              </span>
            </div>
            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              <Link className="btn btn-primary" to="/register/status">
                Check my registration
              </Link>
              <Link className="btn" to="/learn">
                Learner sign-in
              </Link>
            </div>
          </div>
        </Card>
      </PortalShell>
    );
  }

  return (
    <PortalShell>
      <section className="portal-hero">
        <h1>Register for a training</h1>
        <p>Tell us where you teach, choose the training near you and fill in your details. A facilitator will confirm your place.</p>
      </section>

      <Stepper step={step} />
      {message ? <Notice tone="danger">{message}</Notice> : null}

      {step === 0 ? (
        <Card title="Where do you teach?" subtitle="We use this to find the trainings closest to your school.">
          <div className="stack">
            <SelectInput
              label="Province"
              required
              value={form.province_id}
              onChange={set('province_id')}
              error={errors.province_id}
              placeholder="Select province"
              options={geography.map((p) => ({ value: String(p.id), label: p.name }))}
            />
            <SelectInput
              label="District"
              required
              value={form.district_id}
              onChange={set('district_id')}
              error={errors.district_id}
              disabled={!form.province_id}
              placeholder="Select district"
              options={districts.map((d) => ({ value: String(d.id), label: d.name }))}
            />
            <SelectInput
              label="School"
              required
              value={form.school_id}
              onChange={set('school_id')}
              error={errors.school_id}
              disabled={!form.district_id}
              placeholder={schools.loading ? 'Loading…' : (schools.data?.schools ?? []).length === 0 && form.district_id ? 'No schools listed for this district yet' : 'Select your school'}
              options={(schools.data?.schools ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
              hint="If your school is missing, contact your District Education Board Secretary's office or Healthy Learners."
            />
            <Button variant="accent" size="lg" block iconRight="arrowRight" onClick={next}>
              Find trainings near me
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card title="Choose your training" subtitle="Open trainings in your district are shown first, then the rest of your province.">
          {cohorts.loading ? (
            <Loading label="Finding open trainings…" />
          ) : (cohorts.data?.cohorts ?? []).length === 0 ? (
            <div className="stack">
              <EmptyState icon="calendar" title="No trainings are open for registration in your province right now" action={<Button onClick={() => setStep(0)}>Change location</Button>}>
                Registration opens when Healthy Learners publishes a training in your province, and stays open until the end of Day 1.
              </EmptyState>
              {(cohorts.data?.unavailable ?? []).length > 0 ? (
                <div className="stack-sm">
                  <span className="field-label">Trainings in your province that are closed for registration</span>
                  {cohorts.data.unavailable.map((item) => (
                    <div key={item.cohort_code} className="rule" style={{ alignItems: 'center' }}>
                      <span className="rule-icon">
                        <Icon name="lock" />
                      </span>
                      <div className="grow">
                        <strong>{item.title}</strong>
                        <span>
                          {formatDateRange(item.start_date, item.end_date)}
                          {item.district_name ? ` · ${item.district_name}` : ''} ·{' '}
                          {item.reason === 'ended'
                            ? 'this training has ended'
                            : item.reason === 'in_session'
                              ? `in session since ${formatDate(item.start_date)}, so registration has closed`
                              : 'self-registration is not available for this training'}
                        </span>
                      </div>
                    </div>
                  ))}
                  <span className="field-hint">If you should be attending one of these, contact your facilitator or Healthy Learners so they can enrol you directly.</span>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="stack-sm" role="radiogroup" aria-label="Open trainings">
              {errors.cohort_id ? <span className="field-error">{errors.cohort_id}</span> : null}
              {cohorts.data.cohorts.map((cohort) => (
                <label key={cohort.id} className={`choice cohort-choice ${String(form.cohort_id) === String(cohort.id) ? 'selected' : ''}`}>
                  <input type="radio" name="cohort" checked={String(form.cohort_id) === String(cohort.id)} onChange={() => setForm((c) => ({ ...c, cohort_id: String(cohort.id) }))} />
                  <span className="stack-sm grow" style={{ gap: 4 }}>
                    <span className="row-wrap" style={{ gap: 6 }}>
                      <strong>{cohort.title}</strong>
                      {cohort.recommended ? <Badge tone="green">Recommended</Badge> : null}
                      <Badge tone={cohort.match_level === 'district' ? 'sky' : 'grey'}>{cohort.match_level === 'district' ? 'In your district' : 'In your province'}</Badge>
                    </span>
                    <span className="small muted">
                      {formatDateRange(cohort.start_date, cohort.end_date)} · {cohort.day_count} day{cohort.day_count === 1 ? '' : 's'} from {cohort.daily_start_time}
                    </span>
                    <span className="small muted">
                      {[cohort.venue_name, cohort.district_name, cohort.province_name].filter(Boolean).join(', ')}
                    </span>
                    <span className="tiny muted">Registration closes at the end of {formatDate(cohort.registration_closes)} (Day 1)</span>
                  </span>
                </label>
              ))}
              <div className="row-between" style={{ marginTop: 8 }}>
                <Button variant="ghost" icon="arrowLeft" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button variant="accent" iconRight="arrowRight" onClick={next}>
                  Continue
                </Button>
              </div>
            </div>
          )}
        </Card>
      ) : null}

      {step === 2 ? (
        <form onSubmit={submit} noValidate className="stack">
          {selectedCohort ? (
            <Notice tone="info" title={selectedCohort.title}>
              {formatDateRange(selectedCohort.start_date, selectedCohort.end_date)}
              {selectedCohort.venue_name ? ` · ${selectedCohort.venue_name}` : ''}{' '}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(1)}>
                Change
              </button>
            </Notice>
          ) : null}

          <Card title="Your details">
            <div className="grid-2">
              <TextInput label="First name" required autoComplete="given-name" value={form.first_name} onChange={set('first_name')} error={errors.first_name} />
              <TextInput label="Last name" required autoComplete="family-name" value={form.last_name} onChange={set('last_name')} error={errors.last_name} />
              <SelectInput
                label="Sex"
                required
                value={form.sex}
                onChange={set('sex')}
                error={errors.sex}
                placeholder="Select"
                options={[
                  { value: 'female', label: 'Female' },
                  { value: 'male', label: 'Male' },
                ]}
              />
              <TextInput label="NRC number" required placeholder="123456/78/1" value={form.nrc} onChange={set('nrc')} error={errors.nrc} hint="You will sign in with this and your Learner ID." />
              <TextInput label="Mobile number" required type="tel" autoComplete="tel" placeholder="0977 123 456" value={form.phone} onChange={set('phone')} error={errors.phone} hint="Your facilitator may use it to send your Learner ID." />
              <TextInput label="Email" type="email" autoComplete="email" placeholder="Optional" value={form.email} onChange={set('email')} error={errors.email} />
              <TextInput label="TS / employee number" placeholder="Optional" value={form.employee_number} onChange={set('employee_number')} />
              <SelectInput
                label="Job title"
                required
                value={form.job_title}
                onChange={set('job_title')}
                error={errors.job_title}
                options={(lookups.data?.job_titles ?? []).map((t) => ({ value: t, label: t }))}
              />
              <SelectInput label="Highest qualification" value={form.highest_education} onChange={set('highest_education')} placeholder="Select" options={(lookups.data?.qualifications ?? []).map((t) => ({ value: t, label: t }))} />
              <SelectInput label="Teaching experience" value={form.experience_band} onChange={set('experience_band')} placeholder="Select" options={(lookups.data?.experience_bands ?? []).map((t) => ({ value: t, label: t }))} />
            </div>
          </Card>

          <Card title="Your school's health activities">
            <div className="grid-2">
              <SelectInput label="Attended SHN training before?" value={form.previous_shn_training} onChange={set('previous_shn_training')} placeholder="Select" options={YES_NO} />
              <SelectInput label="School has a health club?" value={form.school_has_health_club} onChange={set('school_has_health_club')} placeholder="Select" options={YES_NO} />
              <SelectInput label="School runs a feeding programme?" value={form.school_feeding_programme} onChange={set('school_feeding_programme')} placeholder="Select" options={YES_NO} />
              <TextInput label="Grades you teach" placeholder="e.g. Grades 5-7" value={form.grades_taught} onChange={set('grades_taught')} />
            </div>
          </Card>

          <Card>
            <label className="check">
              <input type="checkbox" checked={form.consent} onChange={set('consent')} />
              <span>
                I confirm these details are correct. I agree that Healthy Learners may store them to manage this training, record my attendance and
                assessments, and issue my certificate. My evaluation feedback will be anonymous.
              </span>
            </label>
            {errors.consent ? <span className="field-error">{errors.consent}</span> : null}
          </Card>

          <div className="row-between">
            <Button variant="ghost" icon="arrowLeft" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button type="submit" variant="accent" size="lg" icon="send" loading={busy}>
              Submit registration
            </Button>
          </div>
        </form>
      ) : null}

      <p className="center small muted">
        Already registered? <Link to="/register/status">Check your registration</Link> · Have a Learner ID? <Link to="/learn">Sign in</Link>
      </p>
    </PortalShell>
  );
}

/** Public status check with reference number + NRC. */
export function RegistrationStatusPage() {
  const saved = storage.get('hl-registration', {});
  const [form, setForm] = useState({ reference: saved.reference ?? '', nrc: saved.nrc ?? '' });
  const [state, setState] = useState({ loading: false, result: null, error: null });

  useEffect(() => {
    document.title = 'Check my registration · Healthy Learners';
  }, []);

  async function check(event) {
    event?.preventDefault();
    setState({ loading: true, result: null, error: null });

    try {
      const response = await api.get('/public/registration/status', { reference: form.reference.trim(), nrc: form.nrc.trim() });
      setState({ loading: false, result: response.data, error: null });
    } catch (error) {
      setState({ loading: false, result: null, error });
    }
  }

  const result = state.result;
  const meta = {
    pending: { tone: 'warning', icon: 'clock', title: 'Waiting for confirmation', text: 'Your facilitator has not confirmed your registration yet. Please check again later.' },
    confirmed: { tone: 'success', icon: 'checkCircle', title: 'Confirmed', text: 'Your place is confirmed. Your facilitator will give you your Learner ID. Use it with your NRC to sign in and start the pre-reading.' },
    rejected: { tone: 'danger', icon: 'xCircle', title: 'Not confirmed', text: 'Your registration was not confirmed.' },
    cancelled: { tone: 'danger', icon: 'xCircle', title: 'Cancelled', text: 'This registration was cancelled.' },
  }[result?.status];

  return (
    <PortalShell>
      <section className="portal-hero">
        <h1>Check my registration</h1>
        <p>Enter the reference number you received when you registered, and your NRC.</p>
      </section>
      <Card>
        <form className="stack" onSubmit={check}>
          <TextInput label="Reference number" placeholder="HL-REG-XXXXXX" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          <TextInput label="NRC number" placeholder="123456/78/1" value={form.nrc} onChange={(e) => setForm({ ...form, nrc: e.target.value })} />
          <Button type="submit" variant="primary" loading={state.loading} disabled={!form.reference || !form.nrc}>
            Check status
          </Button>
        </form>
      </Card>
      {state.error ? <Notice tone="danger">{state.error.message}</Notice> : null}
      {result && meta ? (
        <Card>
          <div className="stack">
            <Notice tone={meta.tone} title={meta.title}>
              {meta.text}
              {result.note ? (
                <>
                  <br />
                  <strong>Reason:</strong> {result.note}
                </>
              ) : null}
            </Notice>
            <dl className="kv">
              <dt>Training</dt>
              <dd>{result.cohort.title}</dd>
              <dt>Dates</dt>
              <dd>{formatDateRange(result.cohort.start_date, result.cohort.end_date)}</dd>
              <dt>Venue</dt>
              <dd>{result.cohort.venue_name ?? '—'}</dd>
              <dt>Registered on</dt>
              <dd>{formatDate(result.submitted_at)}</dd>
            </dl>
            {result.status === 'confirmed' ? (
              <Link className="btn btn-accent btn-block" to="/learn">
                Sign in with my Learner ID
              </Link>
            ) : null}
          </div>
        </Card>
      ) : null}
      <p className="center small muted">
        <Link to="/register">Register for a training</Link>
      </p>
    </PortalShell>
  );
}
