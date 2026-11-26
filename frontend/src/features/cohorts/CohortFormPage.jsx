import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, useApi } from '../../shared/lib/hooks.js';
import { formatShortDate, formatWeekday } from '../../shared/lib/format.js';
import {
  Button,
  Card,
  ErrorState,
  Icon,
  Loading,
  Notice,
  PageHeader,
  SelectInput,
  Switch,
  TextArea,
  TextInput,
  useToast,
} from '../../shared/ui/index.jsx';
import { districtsOf, useSession } from '../workspace/session.jsx';

const DEFAULTS = {
  program_id: '',
  title: '',
  description: '',
  province_id: '',
  district_id: '',
  school_id: '',
  venue_name: '',
  start_date: '',
  end_date: '',
  skip_weekends: false,
  daily_start_time: '08:00',
  contact_hours: '',
  trainer_ids: [],
  lead_trainer_id: '',
  pre_test_template_id: '',
  post_test_template_id: '',
  trainer_eval_template_id: '',
  training_eval_template_id: '',
  prereading_quiz_template_id: '',
  self_registration_open: true,
  min_attendance_pct: 80,
  pass_mark_pct: 75,
  max_post_attempts: 2,
  test_time_limit_minutes: 30,
  lock_pretest_on_day1: true,
  require_prereading: true,
  require_evaluations: true,
  self_checkin_enabled: true,
};

function sessionDates(start, end, skipWeekends) {
  if (!start) {
    return [];
  }

  const last = end && end >= start ? end : start;
  const dates = [];
  const cursor = new Date(`${start}T00:00:00`);
  const stop = new Date(`${last}T00:00:00`);

  while (cursor <= stop && dates.length < 61) {
    const day = cursor.getDay();

    if (!skipWeekends || (day !== 0 && day !== 6)) {
      dates.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`);
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

export function CohortFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { lookups } = useSession();
  const [form, setForm] = useState(DEFAULTS);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const existing = useApi(() => (editing ? api.get('/cohorts/show', { id }) : Promise.resolve({ data: null })), [id]);
  const schools = useApi(
    () => (form.district_id ? api.get('/lookups/schools', { district_id: form.district_id }) : Promise.resolve({ data: { schools: [] } })),
    [form.district_id]
  );

  useEffect(() => {
    document.title = `${editing ? 'Edit' : 'New'} cohort · Healthy Learners`;
  }, [editing]);

  // Populate the form when editing.
  useEffect(() => {
    const data = existing.data;

    if (!editing || !data?.cohort) {
      return;
    }

    const c = data.cohort;
    const calendarSpan = sessionDates(c.start_date, c.end_date, false).length;

    setForm({
      program_id: String(c.program.id),
      title: c.title,
      description: c.description ?? '',
      province_id: c.province_id ? String(c.province_id) : '',
      district_id: c.district_id ? String(c.district_id) : '',
      school_id: c.school_id ? String(c.school_id) : '',
      venue_name: c.venue_name ?? '',
      start_date: c.start_date,
      end_date: c.end_date ?? c.start_date,
      skip_weekends: data.days.length < calendarSpan,
      daily_start_time: c.daily_start_time ?? '08:00',
      contact_hours: c.contact_hours ?? '',
      trainer_ids: data.trainers.map((t) => t.id),
      lead_trainer_id: String(data.trainers.find((t) => t.is_lead)?.id ?? ''),
      pre_test_template_id: c.templates.pre_test?.id ? String(c.templates.pre_test.id) : '',
      post_test_template_id: c.templates.post_test?.id ? String(c.templates.post_test.id) : '',
      trainer_eval_template_id: c.templates.trainer_eval?.id ? String(c.templates.trainer_eval.id) : '',
      training_eval_template_id: c.templates.training_eval?.id ? String(c.templates.training_eval.id) : '',
      prereading_quiz_template_id: c.templates.prereading_quiz?.id ? String(c.templates.prereading_quiz.id) : '',
      self_registration_open: c.rules.self_registration_open,
      min_attendance_pct: c.rules.min_attendance_pct,
      pass_mark_pct: c.rules.pass_mark_pct,
      max_post_attempts: c.rules.max_post_attempts,
      test_time_limit_minutes: c.rules.test_time_limit_minutes ?? '',
      lock_pretest_on_day1: c.rules.lock_pretest_on_day1,
      require_prereading: c.rules.require_prereading,
      require_evaluations: c.rules.require_evaluations,
      self_checkin_enabled: c.rules.self_checkin_enabled,
    });
  }, [editing, existing.data]);

  const templatesByKind = useMemo(() => {
    const groups = { knowledge_test: [], prereading_quiz: [], trainer_evaluation: [], training_evaluation: [] };
    (lookups?.templates ?? []).forEach((template) => groups[template.kind]?.push({ value: String(template.id), label: `${template.name} (${template.question_count} questions)` }));

    return groups;
  }, [lookups]);

  // Sensible defaults for a new cohort once lookups arrive.
  useEffect(() => {
    if (editing || !lookups || form.program_id) {
      return;
    }

    const program = lookups.programs.find((p) => p.code === 'shn_focal_point') ?? lookups.programs[0];
    const pick = (kind, code) => String(lookups.templates.find((t) => t.code === code)?.id ?? lookups.templates.find((t) => t.kind === kind)?.id ?? '');

    setForm((current) => ({
      ...current,
      program_id: program ? String(program.id) : '',
      contact_hours: program?.default_contact_hours ?? '',
      pre_test_template_id: pick('knowledge_test', 'shn_pre_test'),
      post_test_template_id: pick('knowledge_test', 'shn_post_test'),
      trainer_eval_template_id: pick('trainer_evaluation', 'hl_trainer_evaluation'),
      training_eval_template_id: pick('training_evaluation', 'hl_training_evaluation'),
      prereading_quiz_template_id: pick('prereading_quiz', 'shn_prereading_quiz'),
    }));
  }, [editing, lookups, form.program_id]);

  const dates = useMemo(() => sessionDates(form.start_date, form.end_date, form.skip_weekends), [form.start_date, form.end_date, form.skip_weekends]);

  const set = (key) => (event) => {
    const value = event?.target ? (event.target.type === 'checkbox' ? event.target.checked : event.target.value) : event;
    setForm((current) => {
      const next = { ...current, [key]: value };

      if (key === 'province_id') {
        next.district_id = '';
        next.school_id = '';
      }

      if (key === 'district_id') {
        next.school_id = '';
      }

      if (key === 'start_date' && (!current.end_date || current.end_date < value)) {
        const program = lookups?.programs.find((p) => String(p.id) === String(current.program_id));
        const days = Number(program?.default_days) || 1;
        const end = new Date(`${value}T00:00:00`);
        end.setDate(end.getDate() + days - 1);
        next.end_date = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
      }

      if (key === 'program_id') {
        const program = lookups?.programs.find((p) => String(p.id) === String(value));

        if (program?.default_contact_hours) {
          next.contact_hours = program.default_contact_hours;
        }
      }

      return next;
    });
  };

  function toggleTrainer(trainerId) {
    setForm((current) => {
      const selected = current.trainer_ids.includes(trainerId)
        ? current.trainer_ids.filter((value) => value !== trainerId)
        : [...current.trainer_ids, trainerId];
      const lead = selected.includes(Number(current.lead_trainer_id)) ? current.lead_trainer_id : String(selected[0] ?? '');

      return { ...current, trainer_ids: selected, lead_trainer_id: lead };
    });
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFormError(null);

    try {
      const response = await api.post('/cohorts/save', {
        ...form,
        id: editing ? Number(id) : undefined,
        session_dates: dates,
        trainer_ids: form.trainer_ids,
      });
      toast.success(response.message);
      navigate(`/app/cohorts/${response.data.id}`);
    } catch (error) {
      setErrors(fieldErrors(error));
      setFormError(error.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  if (existing.loading || !lookups) {
    return <Loading label="Preparing the cohort form…" />;
  }

  if (existing.error) {
    return <ErrorState error={existing.error} onRetry={existing.reload} />;
  }

  const trainers = lookups.trainers ?? [];

  return (
    <form onSubmit={submit} noValidate className="stack-lg">
      <PageHeader
        breadcrumb={
          <>
            <Link to="/app/cohorts">Cohorts</Link>
            <Icon name="chevronRight" />
            <span>{editing ? existing.data?.cohort?.cohort_code : 'New cohort'}</span>
          </>
        }
        title={editing ? 'Edit cohort' : 'Schedule a new cohort'}
        description="New cohorts start as drafts. Publish when the schedule, facilitators and pre-reading are ready. Learners only see published cohorts."
      />

      {formError ? (
        <Notice tone="danger" title="The cohort could not be saved">
          {formError}
        </Notice>
      ) : null}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <Card title="1. Programme & details">
            <div className="stack">
              <SelectInput
                label="Training programme"
                required
                value={form.program_id}
                onChange={set('program_id')}
                error={errors.program_id}
                placeholder="Select a programme"
                options={lookups.programs.map((p) => ({ value: String(p.id), label: p.name }))}
              />
              <TextInput
                label="Cohort title"
                required
                placeholder="e.g. SHN Focal Point Teacher Training - Luapula Cohort 1"
                value={form.title}
                onChange={set('title')}
                error={errors.title}
              />
              <TextArea label="Description" hint="Optional. Shown to learners in the portal." value={form.description} onChange={set('description')} rows={3} />
            </div>
          </Card>

          <Card title="2. Location">
            <div className="grid-2">
              <SelectInput
                label="Province"
                required
                value={form.province_id}
                onChange={set('province_id')}
                error={errors.province_id}
                placeholder="Select province"
                options={lookups.geography.map((p) => ({ value: String(p.id), label: p.name }))}
              />
              <SelectInput
                label="District"
                value={form.district_id}
                onChange={set('district_id')}
                disabled={!form.province_id}
                placeholder="Select district"
                options={districtsOf(lookups, form.province_id).map((d) => ({ value: String(d.id), label: d.name }))}
              />
              <SelectInput
                label="Host school (optional)"
                value={form.school_id}
                onChange={set('school_id')}
                disabled={!form.district_id}
                placeholder={schools.loading ? 'Loading…' : 'No host school'}
                options={(schools.data?.schools ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
              />
              <TextInput label="Venue" placeholder="e.g. Mansa Teachers' Resource Centre" value={form.venue_name} onChange={set('venue_name')} />
            </div>
          </Card>

          <Card title="3. Facilitators" subtitle="Learners evaluate each facilitator individually.">
            {errors.trainer_ids ? (
              <div style={{ marginBottom: 12 }}>
                <Notice tone="danger">{errors.trainer_ids}</Notice>
              </div>
            ) : null}
            {trainers.length === 0 ? (
              <Notice tone="warning">No active trainer accounts exist yet. A System Administrator can add them under Users &amp; roles.</Notice>
            ) : (
              <div className="stack-sm">
                {trainers.map((trainer) => {
                  const selected = form.trainer_ids.includes(trainer.id);

                  return (
                    <div key={trainer.id} className="switch" style={{ cursor: 'default' }}>
                      <label className="check grow" style={{ alignItems: 'center' }}>
                        <input type="checkbox" checked={selected} onChange={() => toggleTrainer(trainer.id)} />
                        <span>
                          <strong style={{ color: 'var(--text)' }}>{trainer.name}</strong>
                          <br />
                          <span className="small muted">{trainer.email}</span>
                        </span>
                      </label>
                      {selected ? (
                        <label className="check small" style={{ alignItems: 'center' }}>
                          <input
                            type="radio"
                            name="lead"
                            checked={String(form.lead_trainer_id) === String(trainer.id)}
                            onChange={() => setForm((c) => ({ ...c, lead_trainer_id: String(trainer.id) }))}
                          />
                          Lead
                        </label>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="4. Schedule" subtitle="A daily attendance register is generated for every training day.">
            <div className="stack">
              <div className="grid-2">
                <TextInput label="First day" type="date" required value={form.start_date} onChange={set('start_date')} error={errors.start_date || errors.session_dates} />
                <TextInput label="Last day" type="date" required value={form.end_date} min={form.start_date} onChange={set('end_date')} error={errors.end_date} />
                <TextInput label="Daily start time" type="time" value={form.daily_start_time} onChange={set('daily_start_time')} error={errors.daily_start_time} hint="Pre-test locks at this time on Day 1." />
                <TextInput label="Total contact hours" type="number" min="0" step="0.5" value={form.contact_hours} onChange={set('contact_hours')} hint="Printed on the certificate." />
              </div>
              <Switch label="Skip weekends" description="Saturdays and Sundays are not training days." checked={form.skip_weekends} onChange={set('skip_weekends')} />
              {dates.length > 0 ? (
                <div className="stack-sm">
                  <span className="field-label">
                    {dates.length} training day{dates.length === 1 ? '' : 's'}
                  </span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {dates.map((date, index) => (
                      <span key={date} className="chip">
                        <strong>Day {index + 1}</strong> {formatWeekday(date)} {formatShortDate(date)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          <Card title="5. Assessments & evaluations">
            <div className="grid-2">
              <SelectInput label="Pre-test" value={form.pre_test_template_id} onChange={set('pre_test_template_id')} error={errors.pre_test_template_id} placeholder="No pre-test" options={templatesByKind.knowledge_test} />
              <SelectInput label="Post-test" value={form.post_test_template_id} onChange={set('post_test_template_id')} error={errors.post_test_template_id} placeholder="No post-test" options={templatesByKind.knowledge_test} />
              <SelectInput label="Trainer evaluation" value={form.trainer_eval_template_id} onChange={set('trainer_eval_template_id')} placeholder="None" options={templatesByKind.trainer_evaluation} />
              <SelectInput label="Training evaluation" value={form.training_eval_template_id} onChange={set('training_eval_template_id')} placeholder="None" options={templatesByKind.training_evaluation} />
              <SelectInput className="span-2" label="Pre-reading quiz" value={form.prereading_quiz_template_id} onChange={set('prereading_quiz_template_id')} error={errors.prereading_quiz_template_id} placeholder="No quiz (learners tick a confirmation instead)" options={templatesByKind.prereading_quiz} hint="A short quiz learners take after downloading the pre-reading. Completing it confirms their reading; scores are visible to staff." />
            </div>
            <p className="small muted" style={{ marginTop: 12 }}>
              Knowledge gain = post-test % − pre-test %. Use the same test for both to measure gain on identical items, or parallel forms to reduce recall.
            </p>
          </Card>

          <Card title="6. Completion rules" subtitle="The certificate unlocks only when every switched-on rule is met.">
            <div className="stack">
              <div className="grid-2">
                <TextInput label="Minimum attendance (%)" type="number" min="0" max="100" value={form.min_attendance_pct} onChange={set('min_attendance_pct')} error={errors.min_attendance_pct} hint="Also gates the post-test." />
                <TextInput label="Post-test pass mark (%)" type="number" min="1" max="100" value={form.pass_mark_pct} onChange={set('pass_mark_pct')} error={errors.pass_mark_pct} />
                <TextInput label="Post-test attempts allowed" type="number" min="1" max="10" value={form.max_post_attempts} onChange={set('max_post_attempts')} error={errors.max_post_attempts} />
                <TextInput label="Test time limit (minutes)" type="number" min="0" placeholder="No limit" value={form.test_time_limit_minutes} onChange={set('test_time_limit_minutes')} error={errors.test_time_limit_minutes} />
              </div>
              <Switch label="Require pre-reading acknowledgement" description="Learners must open each mandatory item and confirm they reviewed it." checked={form.require_prereading} onChange={set('require_prereading')} />
              <Switch label="Lock pre-test when Day 1 begins" description="Keeps the baseline clean - the pre-test closes once instruction starts." checked={form.lock_pretest_on_day1} onChange={set('lock_pretest_on_day1')} />
              <Switch label="Require both evaluations" description="Trainer and training evaluations unlock after the post-test is passed." checked={form.require_evaluations} onChange={set('require_evaluations')} />
              <Switch label="Open for self-registration" description="Once published, teachers in this province can register themselves; facilitators confirm each one." checked={form.self_registration_open} onChange={set('self_registration_open')} />
              <Switch label="Allow learner self check-in" description="Facilitators display a daily PIN / QR code; check-ins await verification." checked={form.self_checkin_enabled} onChange={set('self_checkin_enabled')} />
            </div>
          </Card>
        </div>
      </div>

      <div className="card card-pad row-between" style={{ position: 'sticky', bottom: 12, zIndex: 5 }}>
        <span className="small muted">
          {dates.length} day{dates.length === 1 ? '' : 's'} · {form.trainer_ids.length} facilitator{form.trainer_ids.length === 1 ? '' : 's'}
        </span>
        <div className="row">
          <Button variant="ghost" onClick={() => navigate(editing ? `/app/cohorts/${id}` : '/app/cohorts')}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon="check" loading={saving}>
            {editing ? 'Save changes' : 'Create cohort'}
          </Button>
        </div>
      </div>
    </form>
  );
}
