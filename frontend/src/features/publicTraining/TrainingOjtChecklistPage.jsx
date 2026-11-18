import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Notice } from '../../shared/components/Notice.jsx';
import { PageLoader } from '../../shared/components/PageLoader.jsx';
import {
  publicTrainingOjt,
  savePublicTrainingOjtSection,
  submitPublicTrainingOjt,
} from './api.js';

const SECTION_ORDER = ['section_1', 'section_2', 'section_3', 'section_4'];

const SECTION_LABELS = {
  section_1: 'Section 1 – Instructions & Trainee Details',
  section_2: 'Section 2 – Module 1: Foundational Concepts',
  section_3: 'Section 3 – Module 2 & 3',
  section_4: 'Section 4 – Module 4 & Sign-off',
};

const MODULE_1_TOPICS = [
  'Explain SmartCare Pro and differentiate it from EMRs',
  'Explain the Zambia-specific application of SmartCare Pro',
  'Demonstrate the SmartCare Pro login workflow',
  'Understand the layout of the dashboard',
  'Use menu options to access different modules',
  'Manage personal user settings',
  'Understand user roles and permissions',
];

const MODULE_23_ROWS = [
  ['2 – Patient Management', 'Efficiently search for existing patient records'],
  ['2 – Patient Management', 'Accurately register a new patient'],
  ['2 – Patient Management', 'Apply best practices for data integrity'],
  ['2 – Patient Management', 'Record vital signs in a live setting'],
  ['2 – Patient Management', 'Document a clinical encounter using SOAP'],
  ['2 – Patient Management', 'Use the investigations and results module'],
  ['2 – Patient Management', 'Dispense medication using the pharmacy module'],
  ['3 – Specialized', 'Manage OPD patient flow'],
  ['3 – Specialized', 'Manage IPD patient flow'],
  ['3 – Specialized', 'Document HTC/VCT encounter'],
  ['3 – Specialized', 'Initiate and manage adult ART care'],
  ['3 – Specialized', 'Initiate and manage paediatric ART care'],
  ['3 – Specialized', 'Document ANC services'],
  ['3 – Specialized', 'Document PNC services'],
  ['3 – Specialized', 'Document under-five services'],
  ['3 – Specialized', 'Document family planning services'],
];

const MODULE_4_TOPICS = [
  'Use advanced role-based SmartCare features such as scheduling',
  'Generate a basic patient list or summary report',
  'Export a report for external analysis (Excel or CSV)',
];

function buildRows(definitions, sectionCode, savedRows = {}) {
  return definitions.reduce((collection, definition, index) => {
    const key = `${sectionCode}_${index}`;
    const saved = savedRows[key] || {};
    const topic = Array.isArray(definition) ? definition[1] : definition;
    const moduleLabel = Array.isArray(definition) ? definition[0] : '';

    collection[key] = {
      topic,
      module: moduleLabel,
      chron:
        saved.chron ??
        (sectionCode === 'section_2' ? 'Classroom' : 'Classroom/OJT'),
      rating: saved.rating ?? '',
      date: saved.date ?? '',
      initials: saved.initials ?? '',
      comments: saved.comments ?? '',
    };

    return collection;
  }, {});
}

function buildInitialSections(payload) {
  const registration = payload.registration;
  const savedSections = Object.fromEntries(
    (payload.sections || []).map((section) => [section.code, section.payload || {}])
  );
  const trainerName = payload.trainer?.name || '';

  return {
    section_1: {
      ojt_start_date: savedSections.section_1?.ojt_start_date || '',
      ojt_end_date: savedSections.section_1?.ojt_end_date || '',
      ojt_hours: savedSections.section_1?.ojt_hours || '',
      trainer_contact: savedSections.section_1?.trainer_contact || '',
      overall_comments: savedSections.section_1?.overall_comments || '',
      trainer_name: savedSections.section_1?.trainer_name || trainerName,
      nrc: registration.participant.nrc || '',
    },
    section_2: {
      rows: buildRows(MODULE_1_TOPICS, 'section_2', savedSections.section_2?.rows || {}),
    },
    section_3: {
      rows: buildRows(MODULE_23_ROWS, 'section_3', savedSections.section_3?.rows || {}),
    },
    section_4: {
      rows: buildRows(MODULE_4_TOPICS, 'section_4', savedSections.section_4?.rows || {}),
      trainee_signature: savedSections.section_4?.trainee_signature || '',
      trainer_signature: savedSections.section_4?.trainer_signature || trainerName,
      incharge_signature: savedSections.section_4?.incharge_signature || '',
    },
  };
}

function getNextSection(sectionCode) {
  const index = SECTION_ORDER.indexOf(sectionCode);
  return index >= 0 && index < SECTION_ORDER.length - 1 ? SECTION_ORDER[index + 1] : null;
}

function sectionCompletionCount(payload) {
  return (payload?.attempt?.completed_sections || []).length;
}

export function TrainingOjtChecklistPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const reference = searchParams.get('ref') || '';
  const [loading, setLoading] = useState(true);
  const [savingSection, setSavingSection] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [payload, setPayload] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(null);
  const [activeSection, setActiveSection] = useState('section_1');

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await publicTrainingOjt(reference);

        if (!active) {
          return;
        }

        setPayload(response.data);
        setForm(buildInitialSections(response.data));
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
            details: Object.values(requestError.errors || {}),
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
  }, [reference]);

  const registration = payload?.registration;
  const progressCount = sectionCompletionCount(payload);
  const progressPercent = Math.round((progressCount / 4) * 100);

  const traineeContext = useMemo(() => {
    if (!registration) {
      return [];
    }

    return [
      { label: 'Trainee name', value: registration.participant.full_name || 'Not provided' },
      { label: 'Facility name', value: registration.training.facility.name || 'Not provided' },
      {
        label: 'Trainee cadre',
        value:
          registration.participant.specific_role_name ||
          registration.participant.role_name ||
          registration.participant.staff_type ||
          'Not provided',
      },
      { label: 'NRC', value: registration.participant.nrc || 'Not provided' },
      { label: 'Trainer name', value: payload?.trainer?.name || 'Not signed in' },
      { label: 'Checklist reference', value: payload?.attempt?.reference || 'Pending' },
    ];
  }, [payload, registration]);

  function updateSectionField(sectionCode, field, value) {
    setForm((current) => ({
      ...current,
      [sectionCode]: {
        ...current[sectionCode],
        [field]: value,
      },
    }));
  }

  function updateRowField(sectionCode, rowKey, field, value) {
    setForm((current) => {
      const nextRows = {
        ...current[sectionCode].rows,
        [rowKey]: {
          ...current[sectionCode].rows[rowKey],
          [field]: value,
        },
      };

      const rowKeys = Object.keys(nextRows);
      const firstRowKey = rowKeys[0];

      if (field === 'date' && rowKey === firstRowKey && value) {
        rowKeys.forEach((key) => {
          if (!nextRows[key].date) {
            nextRows[key] = {
              ...nextRows[key],
              date: value,
            };
          }
        });
      }

      return {
        ...current,
        [sectionCode]: {
          ...current[sectionCode],
          rows: nextRows,
        },
      };
    });
  }

  async function saveSection(sectionCode, goNext = false) {
    setFeedback(null);
    setSavingSection(sectionCode);

    try {
      const response = await savePublicTrainingOjtSection({
        reference,
        section_code: sectionCode,
        payload: form[sectionCode],
      });

      setPayload(response.data);
      setFeedback({
        tone: 'success',
        title: `${SECTION_LABELS[sectionCode]} saved successfully.`,
      });

      if (goNext) {
        const nextSection = getNextSection(sectionCode);
        if (nextSection) {
          setActiveSection(nextSection);
        }
      }
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSavingSection('');
    }
  }

  async function handleSubmitAll() {
    setFeedback(null);
    setSubmitting(true);

    try {
      await savePublicTrainingOjtSection({
        reference,
        section_code: 'section_4',
        payload: form.section_4,
      });

      await submitPublicTrainingOjt({ reference });
      navigate(`/training/ojt-complete?ref=${encodeURIComponent(reference)}`);
    } catch (requestError) {
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: Object.values(requestError.errors || {}),
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="public-training-shell public-training-shell-compact">
        <section className="public-training-card">
          <PageLoader label="Loading OJT checklist" />
        </section>
      </main>
    );
  }

  if (!payload || !form) {
    return (
      <main className="public-training-shell public-training-shell-compact">
        <section className="public-training-card">
          <Notice tone={feedback?.tone || 'error'} title={feedback?.title || 'Unable to load OJT checklist.'} details={feedback?.details || []} />
        </section>
      </main>
    );
  }

  return (
    <main className="public-training-shell">
      <section className="public-training-card">
        <div className="public-training-toolbar">
          <button
            type="button"
            className="public-ghost-button"
            onClick={() => navigate(`/training/registration-success?ref=${encodeURIComponent(reference)}`)}
          >
            Back To Summary
          </button>
          <div className="public-progress-pill">OJT Checklist</div>
        </div>

        <div className="public-training-hero public-training-hero-tight">
          <div>
            <span className="public-training-eyebrow">Legacy OJT Workflow</span>
            <h1>SmartCare Pro OJT checklist</h1>
            <p>
              Complete the on-the-job training checklist section by section. Each section is saved as a
              draft and the checklist can only be submitted after all four sections are captured.
            </p>
            <div className="public-inline-meta">
              {registration.participant.full_name} • {registration.training.facility.name}
            </div>
          </div>
        </div>

        {feedback ? (
          <Notice tone={feedback.tone} title={feedback.title} details={feedback.details || []} />
        ) : null}

        <div className="public-callout">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 8v5m0 4h.01M10.29 3.86l-7 12.14A2 2 0 0 0 5 19h14a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          </svg>
          <p>
            Save each section after capturing the observed OJT activities. Ratings follow the legacy
            scale: 4 = Competent, 3 = Assisted, 2 = Needs Practice, 1 = Not Yet Trained.
          </p>
        </div>

        <section className="public-ojt-progress">
          <div className="public-ojt-progress-copy">
            <span className="public-training-eyebrow">Checklist Progress</span>
            <h2>{progressCount} of 4 sections saved</h2>
            <p>Draft progress is persisted as you work through the checklist.</p>
          </div>
          <div className="public-ojt-progress-bar">
            <div style={{ width: `${progressPercent}%` }} />
          </div>
        </section>

        <section className="public-ojt-context-grid">
          {traineeContext.map((item) => (
            <article key={item.label} className="public-summary-card">
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </article>
          ))}
        </section>

        <section className="public-ojt-section-strip">
          {SECTION_ORDER.map((sectionCode, index) => {
            const completed = payload.attempt.completed_sections.includes(sectionCode);
            const active = activeSection === sectionCode;

            return (
              <button
                key={sectionCode}
                type="button"
                className={`public-ojt-section-chip${active ? ' is-active' : ''}${completed ? ' is-complete' : ''}`}
                onClick={() => setActiveSection(sectionCode)}
              >
                <span>Step {index + 1}</span>
                <strong>{SECTION_LABELS[sectionCode]}</strong>
                <small>{completed ? 'Saved' : 'Pending'}</small>
              </button>
            );
          })}
        </section>

        {activeSection === 'section_1' ? (
          <section className="public-question-card public-ojt-card">
            <div className="public-question-header">
              <span>Section 1</span>
              <h2>{SECTION_LABELS.section_1}</h2>
            </div>

            <div className="public-validation-confirmation">
              <p>
                Complete the trainee and trainer details before starting OJT. This section anchors the
                rest of the checklist and mirrors the legacy form structure.
              </p>
            </div>

            <div className="public-form-grid" style={{ marginTop: '18px' }}>
              {traineeContext.slice(0, 3).map((item) => (
                <label key={item.label} className="public-field">
                  <span>{item.label}</span>
                  <input type="text" value={item.value} readOnly />
                </label>
              ))}
              <label className="public-field">
                <span>OJT start date</span>
                <input
                  type="date"
                  value={form.section_1.ojt_start_date}
                  onChange={(event) => updateSectionField('section_1', 'ojt_start_date', event.target.value)}
                />
              </label>
              <label className="public-field">
                <span>OJT end date</span>
                <input
                  type="date"
                  value={form.section_1.ojt_end_date}
                  onChange={(event) => updateSectionField('section_1', 'ojt_end_date', event.target.value)}
                />
              </label>
              <label className="public-field">
                <span>Total OJT hours (estimated)</span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.section_1.ojt_hours}
                  onChange={(event) => updateSectionField('section_1', 'ojt_hours', event.target.value)}
                />
              </label>
              <label className="public-field">
                <span>Trainer name</span>
                <input type="text" value={form.section_1.trainer_name} readOnly />
              </label>
              <label className="public-field public-field-full">
                <span>Trainer phone or email</span>
                <input
                  type="text"
                  value={form.section_1.trainer_contact}
                  placeholder="+260..., name@example.org"
                  onChange={(event) => updateSectionField('section_1', 'trainer_contact', event.target.value)}
                />
              </label>
              <label className="public-field public-field-full">
                <span>Overall trainer comments and recommendations</span>
                <textarea
                  rows={4}
                  value={form.section_1.overall_comments}
                  placeholder="Key observations, areas of focus, challenges, and recommendations"
                  onChange={(event) => updateSectionField('section_1', 'overall_comments', event.target.value)}
                />
              </label>
            </div>

            <div className="public-form-actions public-form-actions-inline">
              <button
                type="button"
                className="public-secondary-button"
                disabled={savingSection === 'section_1'}
                onClick={() => saveSection('section_1', false)}
              >
                {savingSection === 'section_1' ? 'Saving...' : 'Save This Section'}
              </button>
              <button
                type="button"
                className="public-primary-button"
                disabled={savingSection === 'section_1'}
                onClick={() => saveSection('section_1', true)}
              >
                {savingSection === 'section_1' ? 'Saving...' : 'Save & Continue'}
              </button>
            </div>
          </section>
        ) : null}

        {activeSection === 'section_2' ? (
          <OjtTableSection
            eyebrow="Section 2"
            title={SECTION_LABELS.section_2}
            subtitle="Capture foundational SmartCare concepts and the observed competence rating for each topic."
            rows={form.section_2.rows}
            showModule={false}
            onChange={(rowKey, field, value) => updateRowField('section_2', rowKey, field, value)}
            onSave={() => saveSection('section_2', false)}
            onSaveAndContinue={() => saveSection('section_2', true)}
            saving={savingSection === 'section_2'}
          />
        ) : null}

        {activeSection === 'section_3' ? (
          <OjtTableSection
            eyebrow="Section 3"
            title={SECTION_LABELS.section_3}
            subtitle="Continue with patient-management and specialized SmartCare workflow observations."
            rows={form.section_3.rows}
            showModule
            onChange={(rowKey, field, value) => updateRowField('section_3', rowKey, field, value)}
            onSave={() => saveSection('section_3', false)}
            onSaveAndContinue={() => saveSection('section_3', true)}
            saving={savingSection === 'section_3'}
          />
        ) : null}

        {activeSection === 'section_4' ? (
          <section className="public-question-card public-ojt-card">
            <div className="public-question-header">
              <span>Section 4</span>
              <h2>{SECTION_LABELS.section_4}</h2>
            </div>

            <p className="public-ojt-copy">
              Complete the final advanced-features observation and then capture the checklist sign-off.
            </p>

            <OjtTable
              rows={form.section_4.rows}
              showModule={false}
              onChange={(rowKey, field, value) => updateRowField('section_4', rowKey, field, value)}
            />

            <div className="public-form-grid" style={{ marginTop: '18px' }}>
              <label className="public-field">
                <span>Trainee name and signature</span>
                <input
                  type="text"
                  value={form.section_4.trainee_signature}
                  placeholder="Enter full name"
                  onChange={(event) => updateSectionField('section_4', 'trainee_signature', event.target.value)}
                />
              </label>
              <label className="public-field">
                <span>Trainer name and signature</span>
                <input
                  type="text"
                  value={form.section_4.trainer_signature}
                  readOnly
                />
              </label>
              <label className="public-field public-field-full">
                <span>Facility In-Charge name and signature</span>
                <input
                  type="text"
                  value={form.section_4.incharge_signature}
                  placeholder="Enter full name"
                  onChange={(event) => updateSectionField('section_4', 'incharge_signature', event.target.value)}
                />
              </label>
            </div>

            <div className="public-form-actions public-form-actions-inline">
              <button
                type="button"
                className="public-secondary-button"
                disabled={savingSection === 'section_4' || submitting}
                onClick={() => saveSection('section_4', false)}
              >
                {savingSection === 'section_4' ? 'Saving...' : 'Save This Section'}
              </button>
              <button
                type="button"
                className="public-primary-button"
                disabled={submitting}
                onClick={handleSubmitAll}
              >
                {submitting ? 'Submitting...' : 'Submit Entire Checklist'}
              </button>
            </div>
          </section>
        ) : null}
      </section>
    </main>
  );
}

function OjtTableSection({
  eyebrow,
  title,
  subtitle,
  rows,
  showModule,
  onChange,
  onSave,
  onSaveAndContinue,
  saving,
}) {
  return (
    <section className="public-question-card public-ojt-card">
      <div className="public-question-header">
        <span>{eyebrow}</span>
        <h2>{title}</h2>
      </div>

      <p className="public-ojt-copy">{subtitle}</p>

      <OjtTable rows={rows} showModule={showModule} onChange={onChange} />

      <div className="public-form-actions public-form-actions-inline">
        <button type="button" className="public-secondary-button" disabled={saving} onClick={onSave}>
          {saving ? 'Saving...' : 'Save This Section'}
        </button>
        <button type="button" className="public-primary-button" disabled={saving} onClick={onSaveAndContinue}>
          {saving ? 'Saving...' : 'Save & Continue'}
        </button>
      </div>
    </section>
  );
}

function OjtTable({ rows, showModule, onChange }) {
  return (
    <div className="public-ojt-table-wrap">
      <table className="public-ojt-table">
        <thead>
          <tr>
            <th>OJT topic or skill</th>
            {showModule ? <th>Module</th> : null}
            <th>Chronological session</th>
            <th>Rating (1-4)</th>
            <th>Date assessed</th>
            <th>Trainer initials</th>
            <th>Trainer comments</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(rows).map(([rowKey, row]) => (
            <tr key={rowKey}>
              <td>
                <input type="text" value={row.topic} readOnly />
              </td>
              {showModule ? (
                <td>
                  <input type="text" value={row.module} readOnly />
                </td>
              ) : null}
              <td>
                <input
                  type="text"
                  value={row.chron}
                  onChange={(event) => onChange(rowKey, 'chron', event.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  min="1"
                  max="4"
                  value={row.rating}
                  onChange={(event) => onChange(rowKey, 'rating', event.target.value)}
                />
              </td>
              <td>
                <input
                  type="date"
                  value={row.date}
                  onChange={(event) => onChange(rowKey, 'date', event.target.value)}
                />
              </td>
              <td>
                <input
                  type="text"
                  maxLength="6"
                  value={row.initials}
                  onChange={(event) => onChange(rowKey, 'initials', event.target.value)}
                />
              </td>
              <td>
                <input
                  type="text"
                  value={row.comments}
                  onChange={(event) => onChange(rowKey, 'comments', event.target.value)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
