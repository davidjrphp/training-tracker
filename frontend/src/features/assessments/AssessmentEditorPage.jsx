import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, useApi } from '../../shared/lib/hooks.js';
import { QUESTION_TYPE_LABELS, TEMPLATE_KIND_LABELS } from '../../shared/lib/format.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Icon,
  Loading,
  Modal,
  Notice,
  SelectInput,
  Switch,
  TextArea,
  TextInput,
  useToast,
} from '../../shared/ui/index.jsx';
import { useSession } from '../workspace/session.jsx';
import { TemplateDialog } from './AssessmentLibraryPage.jsx';

const EMPTY_QUESTION = {
  question_text: '',
  question_type: 'single_choice',
  section_label: '',
  is_required: true,
  max_score: 1,
  options: [
    { label: '', is_correct: true },
    { label: '', is_correct: false },
    { label: '', is_correct: false },
    { label: '', is_correct: false },
  ],
  accepted_answers: [''],
  correct_boolean: true,
};

function QuestionPreview({ question, isTest }) {
  if (question.question_type === 'short_answer') {
    return (
      <div className="q-options">
        <span className="q-option correct">
          <Icon name="check" /> Accepted: {(question.accepted_answers ?? []).join(' · ') || '—'}
        </span>
      </div>
    );
  }

  if (['likert', 'stars'].includes(question.question_type)) {
    return <div className="q-options small muted">{question.question_type === 'likert' ? 'Strongly disagree → Strongly agree (1–5)' : '1 to 5 stars'}</div>;
  }

  if (question.question_type === 'text') {
    return <div className="q-options small muted">Free-text answer</div>;
  }

  return (
    <div className="q-options">
      {question.options.map((option) => (
        <span key={option.id} className={`q-option ${isTest && option.is_correct ? 'correct' : ''}`}>
          <Icon name={isTest && option.is_correct ? 'checkCircle' : 'chevronRight'} />
          {option.label}
        </span>
      ))}
    </div>
  );
}

export function AssessmentEditorPage() {
  const { id } = useParams();
  const toast = useToast();
  const { reloadLookups, lookups } = useSession();
  const { data, loading, error, reload, setData } = useApi(() => api.get('/assessments/show', { id }), [id]);
  const [editing, setEditing] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data?.template) {
      document.title = `${data.template.name} · Healthy Learners`;
    }
  }, [data]);

  if (loading && !data) {
    return <Loading label="Loading template…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  const { template, questions, allowed_types: allowedTypes } = data;
  const isTest = template.kind === 'knowledge_test';
  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.max_score) || 0), 0);

  async function move(index, direction) {
    const order = questions.map((q) => q.id);
    const target = index + direction;

    if (target < 0 || target >= order.length) {
      return;
    }

    [order[index], order[target]] = [order[target], order[index]];

    try {
      const response = await api.post('/assessments/questions/reorder', { template_id: template.id, question_ids: order });
      setData((current) => ({ ...current, questions: response.data.questions }));
    } catch (moveError) {
      toast.error(moveError.message);
    }
  }

  async function remove() {
    setBusy(true);

    try {
      const response = await api.post('/assessments/questions/delete', { template_id: template.id, id: deleting.id });
      toast.success(response.message);
      setData((current) => ({ ...current, questions: response.data.questions }));
      setDeleting(null);
      reloadLookups();
    } catch (removeError) {
      toast.error(removeError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/app/assessments">Programmes &amp; tests</Link>
        <Icon name="chevronRight" />
        <span>{template.name}</span>
      </nav>

      <div className="page-header">
        <div>
          <div className="row-wrap" style={{ marginBottom: 6 }}>
            <Badge tone="navy">{TEMPLATE_KIND_LABELS[template.kind]}</Badge>
            {template.randomize_questions ? <Badge tone="sky">Random order</Badge> : null}
            {!template.is_active ? <Badge>Archived</Badge> : null}
          </div>
          <h1>{template.name}</h1>
          <p>
            {questions.length} question{questions.length === 1 ? '' : 's'}
            {isTest ? ` · ${totalMarks} marks · auto-graded` : ' · anonymous responses'}
            {template.program_name ? ` · ${template.program_name}` : ''}
          </p>
        </div>
        <div className="page-actions">
          <Button icon="settings" onClick={() => setSettingsOpen(true)}>
            Settings
          </Button>
          <Button variant="primary" icon="plus" onClick={() => setEditing({ ...EMPTY_QUESTION, question_type: allowedTypes[0] })}>
            Add question
          </Button>
        </div>
      </div>

      {template.attempt_count > 0 ? (
        <Notice tone="warning" title={`${template.attempt_count} submissions already use this template`}>
          Edits apply to future submissions only; past scores are not re-graded. Deleting an answered question retires it instead. Duplicate the template for a substantially new version.
        </Notice>
      ) : null}
      {template.instructions ? <Notice tone="info">{template.instructions}</Notice> : null}

      {questions.length === 0 ? (
        <Card>
          <EmptyState icon="clipboard" title="No questions yet" action={<Button variant="primary" icon="plus" onClick={() => setEditing({ ...EMPTY_QUESTION, question_type: allowedTypes[0] })}>Add the first question</Button>}>
            {isTest ? 'Supports multiple choice, multiple select, true/false and auto-graded short answers.' : 'Supports Likert scales, star ratings, choice questions and open feedback.'}
          </EmptyState>
        </Card>
      ) : (
        <div className="stack-sm">
          {questions.map((question, index) => (
            <div key={question.id} className="q-card">
              <div className="q-card-head">
                <span className="q-num">{index + 1}</span>
                <div className="grow stack-sm" style={{ gap: 4 }}>
                  <div className="row-wrap small">
                    {question.section_label ? <Badge tone="sky" dot={false}>{question.section_label}</Badge> : null}
                    <span className="muted">{QUESTION_TYPE_LABELS[question.question_type]}</span>
                    {isTest ? <span className="muted">· {question.max_score} mark{question.max_score === 1 ? '' : 's'}</span> : null}
                    {!question.is_required ? <span className="muted">· optional</span> : null}
                  </div>
                  <strong>{question.question_text}</strong>
                </div>
                <div className="row" style={{ gap: 2 }}>
                  <Button size="sm" variant="ghost" icon="arrowUp" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} />
                  <Button size="sm" variant="ghost" icon="arrowDown" aria-label="Move down" disabled={index === questions.length - 1} onClick={() => move(index, 1)} />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="edit"
                    aria-label="Edit question"
                    onClick={() =>
                      setEditing({
                        ...question,
                        options: question.options.map((o) => ({ label: o.label, is_correct: o.is_correct })),
                        accepted_answers: question.accepted_answers?.length ? question.accepted_answers : [''],
                        correct_boolean: question.options.find((o) => o.value === 'true')?.is_correct ?? true,
                      })
                    }
                  />
                  <Button size="sm" variant="ghost" icon="trash" aria-label="Delete question" onClick={() => setDeleting(question)} />
                </div>
              </div>
              <QuestionPreview question={question} isTest={isTest} />
            </div>
          ))}
        </div>
      )}

      <QuestionDialog
        open={Boolean(editing)}
        initial={editing}
        template={template}
        allowedTypes={allowedTypes}
        onClose={() => setEditing(null)}
        onSaved={(nextQuestions) => {
          setData((current) => ({ ...current, questions: nextQuestions }));
          setEditing(null);
          reloadLookups();
        }}
      />
      <TemplateDialog
        open={settingsOpen}
        initial={template}
        programs={lookups?.programs ?? []}
        onClose={() => setSettingsOpen(false)}
        onSaved={() => {
          setSettingsOpen(false);
          reload({ silent: true });
          reloadLookups();
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this question?"
        message="If learners have already answered it, it is retired instead so past results stay intact."
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
    </>
  );
}

function QuestionDialog({ open, initial, template, allowedTypes, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY_QUESTION);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const isTest = template.kind === 'knowledge_test';

  useEffect(() => {
    if (open && initial) {
      setForm({ ...EMPTY_QUESTION, ...initial });
      setErrors({});
    }
  }, [open, initial]);

  const type = form.question_type;
  const isChoice = type === 'single_choice' || type === 'multi_choice';

  function setOption(index, patch) {
    setForm((current) => {
      const options = current.options.map((option, i) => {
        if (i === index) {
          return { ...option, ...patch };
        }

        // Single choice: only one correct answer.
        return patch.is_correct && current.question_type === 'single_choice' ? { ...option, is_correct: false } : option;
      });

      return { ...current, options };
    });
  }

  async function save() {
    setBusy(true);
    setErrors({});

    try {
      const response = await api.post('/assessments/questions/save', {
        template_id: template.id,
        id: form.id,
        question_text: form.question_text,
        question_type: form.question_type,
        section_label: form.section_label,
        is_required: form.is_required,
        max_score: form.max_score,
        options: isChoice ? form.options.filter((o) => o.label.trim() !== '') : undefined,
        accepted_answers: type === 'short_answer' ? form.accepted_answers.filter((a) => a.trim() !== '') : undefined,
        correct_boolean: form.correct_boolean,
      });
      toast.success(response.message);
      onSaved(response.data.questions);
    } catch (error) {
      setErrors(fieldErrors(error));
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      size="lg"
      title={form.id ? 'Edit question' : 'Add question'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Save question
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="grid-2">
          <SelectInput
            label="Question type"
            value={type}
            onChange={(e) => setForm({ ...form, question_type: e.target.value })}
            options={allowedTypes.map((value) => ({ value, label: QUESTION_TYPE_LABELS[value] }))}
          />
          <TextInput
            label={isTest ? 'Topic / module' : 'Section'}
            placeholder={isTest ? 'e.g. First aid' : 'e.g. Communication'}
            value={form.section_label ?? ''}
            onChange={(e) => setForm({ ...form, section_label: e.target.value })}
          />
        </div>
        <TextArea label="Question" required rows={3} value={form.question_text} onChange={(e) => setForm({ ...form, question_text: e.target.value })} error={errors.question_text} />

        {isChoice ? (
          <Field label={isTest ? (type === 'single_choice' ? 'Options - tick the one correct answer' : 'Options - tick every correct answer') : 'Options'} error={errors.options}>
            <div className="stack-sm">
              {form.options.map((option, index) => (
                // eslint-disable-next-line react/no-array-index-key
                <div className="option-editor" key={index}>
                  {isTest ? (
                    <input
                      type={type === 'single_choice' ? 'radio' : 'checkbox'}
                      name="correct"
                      aria-label={`Option ${index + 1} is correct`}
                      checked={option.is_correct}
                      onChange={(e) => setOption(index, { is_correct: e.target.checked })}
                      style={{ width: 18, height: 18, accentColor: 'var(--green-600)' }}
                    />
                  ) : (
                    <span className="muted small" style={{ width: 18 }}>
                      {String.fromCharCode(65 + index)}
                    </span>
                  )}
                  <input className="input" placeholder={`Option ${String.fromCharCode(65 + index)}`} value={option.label} onChange={(e) => setOption(index, { label: e.target.value })} />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="x"
                    aria-label="Remove option"
                    disabled={form.options.length <= 2}
                    onClick={() => setForm({ ...form, options: form.options.filter((_, i) => i !== index) })}
                  />
                </div>
              ))}
              {form.options.length < 10 ? (
                <Button size="sm" variant="soft" icon="plus" onClick={() => setForm({ ...form, options: [...form.options, { label: '', is_correct: false }] })}>
                  Add option
                </Button>
              ) : null}
            </div>
          </Field>
        ) : null}

        {type === 'boolean' ? (
          <SelectInput
            label="Correct answer"
            value={form.correct_boolean ? 'true' : 'false'}
            onChange={(e) => setForm({ ...form, correct_boolean: e.target.value === 'true' })}
            options={[
              { value: 'true', label: 'True' },
              { value: 'false', label: 'False' },
            ]}
          />
        ) : null}

        {type === 'short_answer' ? (
          <Field label="Accepted answers" hint="Matching ignores capitals, punctuation and extra spaces; '&' equals 'and'." error={errors.accepted_answers}>
            <div className="stack-sm">
              {form.accepted_answers.map((answer, index) => (
                // eslint-disable-next-line react/no-array-index-key
                <div className="option-editor" key={index} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                  <input
                    className="input"
                    placeholder="An accepted answer"
                    value={answer}
                    onChange={(e) => setForm({ ...form, accepted_answers: form.accepted_answers.map((a, i) => (i === index ? e.target.value : a)) })}
                  />
                  <Button size="sm" variant="ghost" icon="x" aria-label="Remove" disabled={form.accepted_answers.length <= 1} onClick={() => setForm({ ...form, accepted_answers: form.accepted_answers.filter((_, i) => i !== index) })} />
                </div>
              ))}
              <Button size="sm" variant="soft" icon="plus" onClick={() => setForm({ ...form, accepted_answers: [...form.accepted_answers, ''] })}>
                Add accepted spelling
              </Button>
            </div>
          </Field>
        ) : null}

        {['likert', 'stars'].includes(type) ? <Notice tone="info">The 1–5 scale is added automatically.</Notice> : null}

        <div className="grid-2">
          {isTest ? <TextInput label="Marks" type="number" min="0.5" step="0.5" value={form.max_score ?? 1} onChange={(e) => setForm({ ...form, max_score: e.target.value })} /> : <span />}
          <Switch label="Required" checked={form.is_required} onChange={(value) => setForm({ ...form, is_required: value })} />
        </div>
      </div>
    </Modal>
  );
}
