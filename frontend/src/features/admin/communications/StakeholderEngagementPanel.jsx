import { useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { registrationLookups } from '../../auth/api.js';
import {
  buildStakeholderAttachmentUrl,
  createStakeholderEngagement,
  fetchStakeholderEngagementDetails,
  fetchStakeholderEngagements,
} from './api.js';

const FREQUENCY_OPTIONS = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'ad_hoc', label: 'Ad hoc' },
  { value: 'other', label: 'Other' },
];

const MEETING_TYPE_OPTIONS = [
  { value: 'demo', label: 'Demo' },
  { value: 'issue_resolution', label: 'Issue Resolution' },
  { value: 'update', label: 'Update' },
  { value: 'training_orientation', label: 'Training/Orientation' },
  { value: 'other', label: 'Other' },
];

const INVITATION_OPTIONS = [
  { value: 'invited_by_stakeholder', label: 'We were invited by the stakeholder' },
  { value: 'inviting_stakeholder', label: 'We invited the stakeholder.' },
];

const PROJECT_ENGAGEMENT_TYPE_OPTIONS = [
  { value: 'schiss', label: 'SCHISS' },
  { value: 'adhiss', label: 'ADHISS' },
];

const ALLOWED_ATTACHMENT_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv'];

function getTodayInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function createInitialForm(currentUser = null) {
  return {
    projectEngagementType: '',
    engagementDate: getTodayInputValue(),
    stakeholderName: '',
    stakeholderOrganizationId: '',
    stakeholderOrganizationOther: '',
    meetingTitle: '',
    technicalLane: currentUser?.technical_lane?.code || '',
    otherTechnicalLaneId: '',
    engagementFrequencies: [],
    engagementFrequencyOther: '',
    meetingType: '',
    meetingTypeOther: '',
    technicalLeadName: currentUser?.full_name || '',
    keyOutcomes: '',
    nextSteps: '',
    invitationDirection: '',
    attachments: [],
  };
}

function formatDate(value) {
  if (!value) {
    return 'Not available';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

function formatDateTime(value) {
  if (!value) {
    return 'Not available';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function formatFileSize(bytes) {
  const size = Number(bytes ?? 0);
  if (size < 1024) {
    return `${size} B`;
  }

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function flattenErrorDetails(errors = {}) {
  return Object.entries(errors).flatMap(([field, value]) => {
    if (Array.isArray(value)) {
      return value.map((item) => `${field}: ${String(item)}`);
    }

    if (value && typeof value === 'object') {
      return Object.values(value).map((item) => `${field}: ${String(item)}`);
    }

    return value ? [`${field}: ${String(value)}`] : [];
  });
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function Field({ label, error, children, helper = null, fullWidth = false }) {
  return (
    <label className={`admin-edit-field${fullWidth ? ' is-full-width' : ''}`}>
      <span>{label}</span>
      {children}
      {helper ? <small className="admin-form-helper">{helper}</small> : null}
      {error ? <small className="admin-form-error">{error}</small> : null}
    </label>
  );
}

export function StakeholderEngagementPanel({ currentUser = null, onBack = null }) {
  const [form, setForm] = useState(() => createInitialForm(currentUser));
  const [lookups, setLookups] = useState({
    organizations: [],
    technicalLanes: [],
  });
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recentItems, setRecentItems] = useState([]);
  const [lastSubmitted, setLastSubmitted] = useState(null);
  const [selectedEngagement, setSelectedEngagement] = useState(null);
  const [attachmentModalOpen, setAttachmentModalOpen] = useState(false);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [attachmentFeedback, setAttachmentFeedback] = useState(null);

  useEffect(() => {
    setForm(createInitialForm(currentUser));
  }, [currentUser]);

  useEffect(() => {
    let active = true;

    async function loadRecentItems() {
      setLoading(true);

      try {
        const [engagementResponse, lookupResponse] = await Promise.all([
          fetchStakeholderEngagements(),
          registrationLookups(),
        ]);

        if (!active) {
          return;
        }

        setRecentItems(engagementResponse.data.items ?? []);
        setLookups({
          organizations: engagementResponse.data.lookups?.organizations ?? lookupResponse.data.organizations ?? [],
          technicalLanes: engagementResponse.data.lookups?.technical_lanes ?? lookupResponse.data.technical_lanes ?? [],
        });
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

    loadRecentItems();

    return () => {
      active = false;
    };
  }, []);

  const submissionCount = recentItems.length;
  const latestEngagement = recentItems[0] ?? null;
  const selectedFrequencyOther = form.engagementFrequencies.includes('other');
  const selectedMeetingOther = form.meetingType === 'other';
  const resolvedTechnicalLaneLabel = useMemo(
    () => lookups.technicalLanes.find((item) => item.code === form.technicalLane || String(item.id) === form.technicalLane)?.label
      || currentUser?.technical_lane?.name
      || '',
    [lookups.technicalLanes, form.technicalLane, currentUser?.technical_lane?.name]
  );

  const frequencySummary = useMemo(() => (
    form.engagementFrequencies
      .map((value) => FREQUENCY_OPTIONS.find((option) => option.value === value)?.label ?? value)
      .join(', ')
  ), [form.engagementFrequencies]);

  function closeAttachmentModal() {
    setAttachmentModalOpen(false);
    setSelectedEngagement(null);
    setAttachmentFeedback(null);
  }

  async function openAttachmentModal(item) {
    setAttachmentModalOpen(true);
    setLoadingAttachments(true);
    setAttachmentFeedback(null);

    try {
      const response = await fetchStakeholderEngagementDetails(item.id);
      setSelectedEngagement(response.data.engagement ?? null);
    } catch (requestError) {
      setAttachmentFeedback({
        tone: 'error',
        title: requestError.message,
        details: flattenErrorDetails(requestError.errors || {}),
      });
      setSelectedEngagement(null);
    } finally {
      setLoadingAttachments(false);
    }
  }

  function handleAttachmentPreview(attachmentId) {
    const url = buildStakeholderAttachmentUrl(attachmentId, 'inline');
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function handleAttachmentDownload(attachmentId) {
    const url = buildStakeholderAttachmentUrl(attachmentId, 'attachment');
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noreferrer';
    document.body.append(link);
    link.click();
    link.remove();
  }

  function updateField(key, value) {
    setForm((current) => ({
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

  function toggleFrequency(value) {
    setForm((current) => {
      const exists = current.engagementFrequencies.includes(value);
      const engagementFrequencies = exists
        ? current.engagementFrequencies.filter((item) => item !== value)
        : [...current.engagementFrequencies, value];

      return {
        ...current,
        engagementFrequencies,
        engagementFrequencyOther: value === 'other' && exists ? '' : current.engagementFrequencyOther,
      };
    });

    setErrors((current) => {
      if (!current.engagement_frequencies && !current.engagement_frequency_other) {
        return current;
      }

      const next = { ...current };
      delete next.engagement_frequencies;
      delete next.engagement_frequency_other;
      return next;
    });
  }

  function handleAttachmentChange(event) {
    const files = Array.from(event.target.files || []);
    updateField('attachments', files);
    event.target.value = '';
  }

  function removeAttachment(indexToRemove) {
    setForm((current) => ({
      ...current,
      attachments: current.attachments.filter((_, index) => index !== indexToRemove),
    }));
  }

  function validateForm() {
    const nextErrors = {};

    if (!form.projectEngagementType) {
      nextErrors.project_engagement_type = 'Select the type of project/engagement.';
    }

    if (!form.engagementDate) {
      nextErrors.engagement_date = 'Select the engagement date.';
    }

    if (!form.stakeholderOrganizationId) {
      nextErrors.stakeholder_organization_id = 'Select the stakeholder organization.';
    } else if (form.stakeholderOrganizationId === '__other__' && !form.stakeholderOrganizationOther.trim()) {
      nextErrors.stakeholder_organization_id = 'Enter the organization name.';
    }

    if (!form.meetingTitle.trim()) {
      nextErrors.meeting_title = 'Enter the meeting title or subject.';
    }

    if (!form.technicalLane) {
      nextErrors.technical_lane = 'Assign a technical lane to the technical lead account first.';
    }

    if (!form.engagementFrequencies.length) {
      nextErrors.engagement_frequencies = 'Select at least one engagement frequency.';
    }

    if (form.engagementFrequencies.includes('other') && !form.engagementFrequencyOther.trim()) {
      nextErrors.engagement_frequency_other = 'Describe the other engagement frequency.';
    }

    if (!form.meetingType) {
      nextErrors.meeting_type = 'Select the type of meeting.';
    }

    if (form.meetingType === 'other' && !form.meetingTypeOther.trim()) {
      nextErrors.meeting_type_other = 'Describe the other meeting type.';
    }

    if (!form.technicalLeadName.trim()) {
      nextErrors.technical_lead_name = 'You must be signed in as a technical lead.';
    }

    if (!form.keyOutcomes.trim()) {
      nextErrors.key_outcomes = 'Summarize the key outcomes.';
    }

    if (!form.nextSteps.trim()) {
      nextErrors.next_steps = 'Enter the next steps.';
    }

    if (!form.invitationDirection) {
      nextErrors.invitation_direction = 'Select who initiated the engagement.';
    }

    if (form.attachments.length > 5) {
      nextErrors.attachments = 'Upload no more than 5 attachments.';
    }

    const oversizedFile = form.attachments.find((file) => file.size > 10 * 1024 * 1024);
    if (oversizedFile) {
      nextErrors.attachments = 'Each attachment must be 10 MB or smaller.';
    }

    const invalidAttachment = form.attachments.find((file) => {
      const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
      return !ALLOWED_ATTACHMENT_EXTENSIONS.includes(extension);
    });

    if (invalidAttachment) {
      nextErrors.attachments = 'Attachments must be PDF, Word, Excel, or CSV files.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFeedback(null);

    if (!validateForm()) {
      return;
    }

    const payload = new FormData();
    payload.append('project_engagement_type', form.projectEngagementType);
    payload.append('engagement_date', form.engagementDate);
    payload.append('stakeholder_name', form.stakeholderName.trim());
    if (form.stakeholderOrganizationId === '__other__') {
      payload.append('stakeholder_organization_other', form.stakeholderOrganizationOther.trim());
    } else {
      payload.append('stakeholder_organization_id', String(form.stakeholderOrganizationId));
    }
    payload.append('meeting_title', form.meetingTitle.trim());
    form.engagementFrequencies.forEach((frequency) => {
      payload.append('engagement_frequencies[]', frequency);
    });
    payload.append('engagement_frequency_other', form.engagementFrequencyOther.trim());
    payload.append('meeting_type', form.meetingType);
    payload.append('meeting_type_other', form.meetingTypeOther.trim());
    payload.append('key_outcomes', form.keyOutcomes.trim());
    payload.append('next_steps', form.nextSteps.trim());
    payload.append('invitation_direction', form.invitationDirection);
    if (form.otherTechnicalLaneId) {
      payload.append('other_technical_lane_id', String(form.otherTechnicalLaneId));
    }
    form.attachments.forEach((file) => {
      payload.append('attachments[]', file);
    });

    setSaving(true);

    try {
      const response = await createStakeholderEngagement(payload);
      const engagement = response.data.engagement;

      setRecentItems((current) => [engagement, ...current].slice(0, 10));
      setLastSubmitted(engagement);
      setForm(createInitialForm(currentUser));
      setErrors({});
      setFeedback({
        tone: 'success',
        title: response.message,
        details: engagement?.reference_code ? [`Reference: ${engagement.reference_code}`] : [],
      });
    } catch (requestError) {
      setErrors(requestError.errors || {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
        details: flattenErrorDetails(requestError.errors || {}),
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section className="admin-trainers-board">
        <div className="admin-trainers-loading">
          <PageLoader label="Loading stakeholder engagement tool" compact />
        </div>
      </section>
    );
  }

  return (
    <section className="admin-trainers-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
          <span className="admin-surface-kicker">Communications</span>
          <h2>Stakeholder Engagement Tool</h2><br />
          <p style={{ textAlign: 'center', maxWidth: '560px', margin: '0 auto' }}><i><b>This tracker must be completed after every engagement by the lead of that engagement from within the organization. For example, if HI is invited to a meeting, the tool should be completed by the HI Lead. If HI initiates a meeting, the HI Lead must also complete the tool.</b></i></p>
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
          <span>Recent submissions</span>
          <strong>{submissionCount}</strong>
        </article>
        <article className="admin-attendance-summary-card">
          <span>Latest engagement date</span>
          <strong>{latestEngagement ? formatDate(latestEngagement.engagement_date) : 'None yet'}</strong>
        </article>
        <article className="admin-attendance-summary-card">
          <span>Last reference</span>
          <strong>{lastSubmitted?.reference_code || latestEngagement?.reference_code || 'Not yet assigned'}</strong>
        </article>
        <article className="admin-attendance-summary-card">
          <span>Current frequency selection</span>
          <strong>{frequencySummary || 'Not set'}</strong>
        </article>
      </div>

      <div className="admin-communications-layout">
        <article className="admin-system-card admin-communications-form-card">
          <div className="admin-system-card-head">
            <div>
              <span className="admin-surface-kicker">Engagement Record</span>
              <h3>Submit stakeholder engagement</h3>
            </div>
          </div>

          <form className="admin-edit-form" onSubmit={handleSubmit}>
            <div className="admin-edit-grid">
              <Field label="Type of Project/Engagement *" error={errors.project_engagement_type} fullWidth>
                <div className="admin-radio-choice-grid">
                  {PROJECT_ENGAGEMENT_TYPE_OPTIONS.map((option) => (
                    <label key={option.value} className="admin-radio-choice">
                      <input
                        type="radio"
                        name="project_engagement_type"
                        checked={form.projectEngagementType === option.value}
                        onChange={() => updateField('projectEngagementType', option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </Field>

              <Field label="Engagement date *" error={errors.engagement_date}>
                <input
                  type="date"
                  value={form.engagementDate}
                  onChange={(event) => updateField('engagementDate', event.target.value)}
                />
              </Field>

              <Field label="Name of Technical Lead *" error={errors.technical_lead_name}>
                <input
                  type="text"
                  value={form.technicalLeadName}
                  placeholder="Enter technical lead name"
                  disabled
                />
              </Field>

              <Field label="Contact person" error={errors.stakeholder_name} helper="Optional">
                <input
                  type="text"
                  value={form.stakeholderName}
                  onChange={(event) => updateField('stakeholderName', event.target.value)}
                  placeholder="Optional contact person"
                />
              </Field>

              <Field
                label="Stakeholder organization *"
                error={errors.stakeholder_organization_id}
                helper={form.stakeholderOrganizationId === '__other__' ? 'Type the organization name manually.' : null}
              >
                {form.stakeholderOrganizationId === '__other__' ? (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      value={form.stakeholderOrganizationOther}
                      onChange={(event) => {
                        updateField('stakeholderOrganizationOther', event.target.value);
                      }}
                      placeholder="Enter organization name"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="admin-ghost-button-small"
                      onClick={() => {
                        setForm((current) => ({
                          ...current,
                          stakeholderOrganizationId: '',
                          stakeholderOrganizationOther: '',
                        }));
                        setErrors((current) => {
                          const next = { ...current };
                          delete next.stakeholder_organization_id;
                          return next;
                        });
                      }}
                    >
                      Back to list
                    </button>
                  </div>
                ) : (
                  <select
                    value={form.stakeholderOrganizationId}
                    onChange={(event) => {
                      const value = event.target.value;
                      setForm((current) => ({
                        ...current,
                        stakeholderOrganizationId: value,
                        stakeholderOrganizationOther: '',
                      }));
                      setErrors((current) => {
                        const next = { ...current };
                        delete next.stakeholder_organization_id;
                        return next;
                      });
                    }}
                  >
                    <option value="">Choose organization</option>
                    {lookups.organizations.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                    <option value="__other__">Other (Type Manually)</option>
                  </select>
                )}
              </Field>

              <Field label="Meeting title / subject *" error={errors.meeting_title}>
                <input
                  type="text"
                  value={form.meetingTitle}
                  onChange={(event) => updateField('meetingTitle', event.target.value)}
                  placeholder="Example: Provincial rollout planning"
                />
              </Field>

              <Field
                label="Technical Lane Involved *"
                error={errors.technical_lane}
                helper={
                  resolvedTechnicalLaneLabel
                    ? 'The technical lane is populated automatically from the selected technical lead account.'
                    : 'Assign a technical lane to this technical lead account first.'
                }
              >
                <input
                  type="text"
                  value={resolvedTechnicalLaneLabel || ''}
                  placeholder="Assigned from the technical lead profile"
                  disabled
                />
              </Field>

              <Field label="Other Technical Lanes" error={errors.other_technical_lane_id} helper="Optional — select another technical lane involved in this engagement.">
                <select
                  value={form.otherTechnicalLaneId}
                  onChange={(event) => updateField('otherTechnicalLaneId', event.target.value)}
                >
                  <option value="">None</option>
                  {lookups.technicalLanes
                    .filter((lane) => lane.code !== form.technicalLane && String(lane.id) !== form.technicalLane)
                    .map((lane) => (
                      <option key={lane.id} value={lane.id}>
                        {lane.label || lane.name}
                      </option>
                    ))}
                </select>
              </Field>

              <Field
                label="Engagement frequency *"
                error={errors.engagement_frequencies}
                helper="Select all frequencies that apply to this stakeholder relationship."
                fullWidth
              >
                <div className="admin-check-choice-grid">
                  {FREQUENCY_OPTIONS.map((option) => (
                    <label key={option.value} className="admin-check-choice">
                      <input
                        type="checkbox"
                        checked={form.engagementFrequencies.includes(option.value)}
                        onChange={() => toggleFrequency(option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </Field>

              {selectedFrequencyOther ? (
                <Field label="Other frequency detail *" error={errors.engagement_frequency_other} fullWidth>
                  <input
                    type="text"
                    value={form.engagementFrequencyOther}
                    onChange={(event) => updateField('engagementFrequencyOther', event.target.value)}
                    placeholder="Describe the other engagement frequency"
                  />
                </Field>
              ) : null}

              <Field label="Type of Meeting *" error={errors.meeting_type} fullWidth>
                <div className="admin-radio-choice-grid">
                  {MEETING_TYPE_OPTIONS.map((option) => (
                    <label key={option.value} className="admin-radio-choice">
                      <input
                        type="radio"
                        name="meeting_type"
                        checked={form.meetingType === option.value}
                        onChange={() => updateField('meetingType', option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </Field>

              {selectedMeetingOther ? (
                <Field label="Other meeting type *" error={errors.meeting_type_other} fullWidth>
                  <input
                    type="text"
                    value={form.meetingTypeOther}
                    onChange={(event) => updateField('meetingTypeOther', event.target.value)}
                    placeholder="Describe the meeting type"
                  />
                </Field>
              ) : null}

              <Field label="Key Outcomes *" error={errors.key_outcomes} fullWidth>
                <textarea
                  rows="5"
                  value={form.keyOutcomes}
                  onChange={(event) => updateField('keyOutcomes', event.target.value)}
                  placeholder="Summarize key outcomes, decisions made, and any concerns raised."
                />
              </Field>

              <Field label="Next Steps *" error={errors.next_steps} fullWidth>
                <textarea
                  rows="4"
                  value={form.nextSteps}
                  onChange={(event) => updateField('nextSteps', event.target.value)}
                  placeholder="Capture agreed follow-up actions and owners."
                />
              </Field>

              <Field label="Invited or Inviting? *" error={errors.invitation_direction} fullWidth>
                <div className="admin-radio-choice-grid">
                  {INVITATION_OPTIONS.map((option) => (
                    <label key={option.value} className="admin-radio-choice">
                      <input
                        type="radio"
                        name="invitation_direction"
                        checked={form.invitationDirection === option.value}
                        onChange={() => updateField('invitationDirection', option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </Field>

              <Field
                label="Attachments (Minutes / Attendance)"
                error={errors.attachments}
                helper="Upload up to 5 supported files: PDF, Word, Excel, or CSV. Max 10 MB per file."
                fullWidth
              >
                <div className="admin-attachment-upload">
                  <label className="admin-ghost-button admin-file-input-trigger">
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv"
                      onChange={handleAttachmentChange}
                    />
                    Add file
                  </label>

                  {form.attachments.length > 0 ? (
                    <div className="admin-file-chip-list">
                      {form.attachments.map((file, index) => (
                        <div key={`${file.name}-${index}`} className="admin-file-chip">
                          <div>
                            <strong>{file.name}</strong>
                            <span>{formatFileSize(file.size)}</span>
                          </div>
                          <button type="button" onClick={() => removeAttachment(index)}>
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </Field>
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-ghost-button"
                onClick={() => {
                  setForm(createInitialForm(currentUser));
                  setErrors({});
                  setFeedback(null);
                }}
                disabled={saving}
              >
                Clear form
              </button>
              <button type="submit" className="admin-primary-button" disabled={saving}>
                {saving ? 'Submitting...' : 'Submit engagement'}
              </button>
            </div>
          </form>
        </article>

        <article className="admin-system-card admin-communications-history-card">
          <div className="admin-system-card-head">
            <div>
              <span className="admin-surface-kicker">Recent Activity</span>
              <h3>Recent submissions</h3>
            </div>
          </div>

          <div className="admin-system-list">
            {recentItems.length > 0 ? (
              recentItems.map((item) => (
                <div key={item.id} className="admin-system-list-item is-stacked admin-communications-history-item">
                  <div>
                    <strong>{item.stakeholder_name || 'No contact person'} · {item.technical_lane_label}</strong>
                    <span>{item.stakeholder_organization}</span>
                    <span>{item.meeting_title}</span>
                  </div>
                  <div className="admin-communications-history-meta">
                    <span>{formatDate(item.engagement_date)}</span>
                    <span>{item.reference_code}</span>
                    <span>{item.attachment_count} attachment(s)</span>
                    <span>{item.created_by_name || item.technical_lead_name}</span>
                    <button
                      type="button"
                      className="admin-ghost-button-small"
                      onClick={() => openAttachmentModal(item)}
                    >
                      {item.attachment_count > 0 ? 'View files' : 'View details'}
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="admin-system-empty">No stakeholder engagement submissions have been captured yet.</p>
            )}
          </div>

          {lastSubmitted ? (
            <div className="admin-modal-section">
              <div className="admin-modal-details-grid">
                <div className="admin-detail-item">
                  <span>Last Reference</span>
                  <strong>{lastSubmitted.reference_code}</strong>
                </div>
                <div className="admin-detail-item">
                  <span>Submitted At</span>
                  <strong>{formatDateTime(lastSubmitted.created_at)}</strong>
                </div>
              </div>
            </div>
          ) : null}
        </article>
      </div>

      {attachmentModalOpen ? (
        <div className="admin-modal-backdrop" role="presentation" onClick={closeAttachmentModal}>
          <section
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <span className="admin-surface-kicker">Stakeholder Engagement</span>
                <h3>Submitted documents</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={closeAttachmentModal} aria-label="Close attachments">
                <CloseIcon />
              </button>
            </div>

            {attachmentFeedback ? <Notice tone={attachmentFeedback.tone} title={attachmentFeedback.title} details={attachmentFeedback.details || []} /> : null}

            {loadingAttachments ? (
              <div className="admin-trainers-loading">
                <PageLoader label="Loading submitted attachments" compact />
              </div>
            ) : selectedEngagement ? (
              <>
                <div className="admin-modal-details-grid">
                  <div className="admin-detail-item">
                    <span>Reference</span>
                    <strong>{selectedEngagement.reference_code}</strong>
                  </div>
                  <div className="admin-detail-item">
                    <span>Technical Lead</span>
                    <strong>{selectedEngagement.technical_lead_name}</strong>
                  </div>
                  <div className="admin-detail-item">
                    <span>Technical Lane</span>
                    <strong>{selectedEngagement.technical_lane_label}</strong>
                  </div>
                  <div className="admin-detail-item">
                    <span>Stakeholder Organization</span>
                    <strong>{selectedEngagement.stakeholder_organization}</strong>
                  </div>
                </div>

                <div className="admin-modal-section">
                  {selectedEngagement.attachments?.length > 0 ? (
                    <div className="admin-communications-attachment-list">
                      {selectedEngagement.attachments.map((attachment) => (
                        <div key={attachment.id} className="admin-communications-attachment-item">
                          <div>
                            <strong>{attachment.original_name}</strong>
                            <span>
                              {attachment.mime_type || 'Unknown type'} · {formatFileSize(attachment.file_size)} · {formatDateTime(attachment.created_at)}
                            </span>
                          </div>
                          <div className="admin-communications-attachment-actions">
                            {attachment.is_previewable ? (
                              <button
                                type="button"
                                className="admin-ghost-button-small"
                                onClick={() => handleAttachmentPreview(attachment.id)}
                              >
                                Preview
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="admin-primary-button admin-primary-button-small"
                              onClick={() => handleAttachmentDownload(attachment.id)}
                            >
                              Download
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="admin-system-empty">No attachments were submitted for this engagement.</p>
                  )}
                </div>
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}

