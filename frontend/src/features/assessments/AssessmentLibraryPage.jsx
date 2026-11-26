import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, useApi } from '../../shared/lib/hooks.js';
import { TEMPLATE_KIND_LABELS, formatDate } from '../../shared/lib/format.js';
import { Badge, Button, Card, EmptyState, ErrorState, Icon, Loading, Modal, PageHeader, SelectInput, Switch, TextArea, TextInput, useToast } from '../../shared/ui/index.jsx';
import { useSession } from '../workspace/session.jsx';

const KIND_META = {
  knowledge_test: { icon: 'clipboard', tone: 'navy', text: 'Auto-graded pre/post tests used to compute knowledge gain.' },
  prereading_quiz: { icon: 'book', tone: 'sky', text: 'Short auto-graded quiz (about 5 questions) learners take after downloading the pre-reading. Completing it confirms their reading.' },
  trainer_evaluation: { icon: 'learner', tone: 'sky', text: 'Learners rate each facilitator individually (anonymous).' },
  training_evaluation: { icon: 'star', tone: 'amber', text: 'Learners rate the curriculum, materials and logistics (anonymous).' },
};

export function AssessmentLibraryPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { reloadLookups } = useSession();
  const { data, loading, error, reload } = useApi(() => api.get('/assessments'), []);
  const [newTemplate, setNewTemplate] = useState(null);
  const [program, setProgram] = useState(null);

  useEffect(() => {
    document.title = 'Programmes & tests · Healthy Learners';
  }, []);

  async function duplicate(template) {
    try {
      const response = await api.post('/assessments/duplicate', { id: template.id });
      toast.success(response.message);
      reloadLookups();
      navigate(`/app/assessments/${response.data.id}`);
    } catch (duplicateError) {
      toast.error(duplicateError.message);
    }
  }

  if (loading && !data) {
    return <Loading label="Loading the assessment library…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  return (
    <>
      <PageHeader
        title="Programmes & assessments"
        description="Training curricula and the reusable tests and evaluation forms that cohorts are built from."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setNewTemplate({ kind: 'knowledge_test' })}>
            New template
          </Button>
        }
      />

      <Card
        title="Training programmes"
        subtitle="A programme is the curriculum; cohorts are its scheduled deliveries."
        padded={false}
        actions={
          <Button size="sm" icon="plus" onClick={() => setProgram({})}>
            Add programme
          </Button>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Programme</th>
                <th>Category</th>
                <th className="num">Default days</th>
                <th className="num">Contact hours</th>
                <th className="num">Cohorts</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.programs.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="cell-title">{row.name}</div>
                    <div className="cell-sub">{row.description}</div>
                  </td>
                  <td>{row.category ?? '—'}</td>
                  <td className="num">{row.default_days ?? '—'}</td>
                  <td className="num">{row.default_contact_hours ?? '—'}</td>
                  <td className="num">{row.cohort_count}</td>
                  <td className="right">
                    {Number(row.is_active) ? null : <Badge>Inactive</Badge>}
                    <Button size="sm" variant="ghost" icon="edit" aria-label="Edit programme" onClick={() => setProgram(row)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {Object.keys(KIND_META).map((kind) => {
        const templates = data.templates.filter((t) => t.kind === kind);
        const meta = KIND_META[kind];

        return (
          <Card
            key={kind}
            title={
              <span className="row">
                <Icon name={meta.icon} size={18} />
                {TEMPLATE_KIND_LABELS[kind]}s
              </span>
            }
            subtitle={meta.text}
            padded={false}
            actions={
              <Button size="sm" icon="plus" onClick={() => setNewTemplate({ kind })}>
                New
              </Button>
            }
          >
            {templates.length === 0 ? (
              <EmptyState icon={meta.icon} title="No templates yet" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Template</th>
                      <th className="num">Questions</th>
                      <th className="num">Used by cohorts</th>
                      <th className="num">Submissions</th>
                      <th>Updated</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {templates.map((template) => (
                      <tr key={template.id} className="clickable" onClick={() => navigate(`/app/assessments/${template.id}`)}>
                        <td>
                          <div className="row-wrap">
                            <span className="cell-title">{template.name}</span>
                            {Number(template.is_active) ? null : <Badge>Archived</Badge>}
                            {Number(template.randomize_questions) ? <Badge tone="sky">Shuffled</Badge> : null}
                          </div>
                          <div className="cell-sub">{template.program_name ?? 'Any programme'}</div>
                        </td>
                        <td className="num">{template.question_count}</td>
                        <td className="num">{template.cohort_count}</td>
                        <td className="num">{template.attempt_count}</td>
                        <td className="nowrap small muted">{formatDate(template.updated_at)}</td>
                        <td className="right" onClick={(event) => event.stopPropagation()}>
                          <Button size="sm" variant="ghost" icon="copy" title="Duplicate" aria-label={`Duplicate ${template.name}`} onClick={() => duplicate(template)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        );
      })}

      <TemplateDialog
        open={Boolean(newTemplate)}
        initial={newTemplate}
        programs={data.programs}
        onClose={() => setNewTemplate(null)}
        onSaved={(id) => {
          reloadLookups();
          navigate(`/app/assessments/${id}`);
        }}
      />
      <ProgramDialog
        open={Boolean(program)}
        program={program}
        onClose={() => setProgram(null)}
        onSaved={() => {
          setProgram(null);
          reload({ silent: true });
          reloadLookups();
        }}
      />
    </>
  );
}

export function TemplateDialog({ open, initial, programs, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setErrors({});
      setForm({
        name: initial?.name ?? '',
        kind: initial?.kind ?? 'knowledge_test',
        description: initial?.description ?? '',
        instructions: initial?.instructions ?? '',
        program_id: initial?.program_id ? String(initial.program_id) : '',
        randomize_questions: Boolean(initial?.randomize_questions),
        is_active: initial?.is_active ?? true,
      });
    }
  }, [open, initial]);

  async function save() {
    setBusy(true);

    try {
      const response = await api.post('/assessments/save', { ...form, id: initial?.id });
      toast.success(response.message);
      onSaved(response.data.id);
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(false);
    }
  }

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event?.target ? event.target.value : event }));

  return (
    <Modal
      open={open}
      title={initial?.id ? 'Template settings' : 'New template'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            {initial?.id ? 'Save settings' : 'Create & add questions'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <TextInput label="Name" required value={form.name ?? ''} onChange={set('name')} error={errors.name} placeholder="e.g. WASH Refresher - Post-Test" />
        <SelectInput
          label="Type"
          value={form.kind ?? ''}
          onChange={set('kind')}
          disabled={Boolean(initial?.id)}
          options={Object.entries(TEMPLATE_KIND_LABELS).map(([value, label]) => ({ value, label }))}
          hint={initial?.id ? 'The type cannot change once created.' : undefined}
        />
        <SelectInput
          label="Programme"
          value={form.program_id ?? ''}
          onChange={set('program_id')}
          placeholder="Any programme"
          options={(programs ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
        />
        <TextArea label="Instructions shown to learners" rows={3} value={form.instructions ?? ''} onChange={set('instructions')} />
        <TextArea label="Internal description" rows={2} value={form.description ?? ''} onChange={set('description')} />
        {form.kind === 'knowledge_test' ? (
          <Switch label="Randomise question order" description="Each learner sees the questions in a different (stable) order." checked={form.randomize_questions} onChange={set('randomize_questions')} />
        ) : null}
        {initial?.id ? <Switch label="Active" description="Archived templates cannot be selected for new cohorts." checked={form.is_active} onChange={set('is_active')} /> : null}
      </div>
    </Modal>
  );
}

function ProgramDialog({ open, program, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setErrors({});
      setForm({
        name: program?.name ?? '',
        category: program?.category ?? 'School Health & Nutrition',
        description: program?.description ?? '',
        default_days: program?.default_days ?? '',
        default_contact_hours: program?.default_contact_hours ?? '',
        is_active: program?.is_active === undefined ? true : Boolean(Number(program.is_active)),
      });
    }
  }, [open, program]);

  async function save() {
    setBusy(true);

    try {
      const response = await api.post('/programs/save', { ...form, id: program?.id });
      toast.success(response.message);
      onSaved();
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(false);
    }
  }

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event?.target ? event.target.value : event }));

  return (
    <Modal
      open={open}
      title={program?.id ? 'Edit programme' : 'New programme'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Save programme
          </Button>
        </>
      }
    >
      <div className="stack">
        <TextInput label="Programme name" required value={form.name ?? ''} onChange={set('name')} error={errors.name} />
        <TextInput label="Category" value={form.category ?? ''} onChange={set('category')} />
        <TextArea label="Description" rows={3} value={form.description ?? ''} onChange={set('description')} />
        <div className="grid-2">
          <TextInput label="Default number of days" type="number" min="1" value={form.default_days ?? ''} onChange={set('default_days')} />
          <TextInput label="Default contact hours" type="number" min="0" step="0.5" value={form.default_contact_hours ?? ''} onChange={set('default_contact_hours')} />
        </div>
        <Switch label="Active" checked={form.is_active} onChange={set('is_active')} />
      </div>
    </Modal>
  );
}
