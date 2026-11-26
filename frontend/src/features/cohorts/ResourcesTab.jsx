import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, useApi } from '../../shared/lib/hooks.js';
import { formatDate, formatDateTime, formatPercent } from '../../shared/lib/format.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  KpiCard,
  Loading,
  Modal,
  Notice,
  ProgressBar,
  Segmented,
  SelectInput,
  Switch,
  TextInput,
  useToast,
} from '../../shared/ui/index.jsx';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const TYPES = [
  { value: 'pdf', label: 'PDF document', icon: 'file' },
  { value: 'document', label: 'Document (Word, PowerPoint, Excel)', icon: 'file' },
  { value: 'video', label: 'Video / audio', icon: 'video' },
  { value: 'folder', label: 'Folder link (Google Drive / OneDrive)', icon: 'folder' },
  { value: 'link', label: 'Web page link', icon: 'link' },
];

const EMPTY = { title: '', url: '', resource_type: 'pdf', is_mandatory: true, mode: 'file' };

function fileSize(bytes) {
  if (!bytes) {
    return '';
  }

  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ResourcesTab({ cohort, resources, onChanged }) {
  const toast = useToast();
  const fileInput = useRef(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const progress = useApi(() => api.get('/cohorts/prereading', { id: cohort.id }), [cohort.id, resources.length]);

  const deadline = cohort.prereading_deadline;
  const today = new Date().toISOString().slice(0, 10);
  const daysLeft = Math.round((new Date(`${deadline}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000);
  const hasMandatory = resources.some((r) => r.is_mandatory);

  function open(resource) {
    setForm(
      resource
        ? { title: resource.title, url: resource.url ?? '', resource_type: resource.resource_type, is_mandatory: resource.is_mandatory, mode: resource.has_file ? 'file' : 'link' }
        : EMPTY
    );
    setFile(null);
    setErrors({});
    setEditing(resource ?? {});
  }

  async function save() {
    setBusy(true);
    setErrors({});

    try {
      const body = new FormData();
      body.append('cohort_id', String(cohort.id));

      if (editing?.id) {
        body.append('id', String(editing.id));
      }

      body.append('title', form.title);
      body.append('resource_type', form.resource_type);
      body.append('is_mandatory', form.is_mandatory ? '1' : '0');

      if (form.mode === 'file' && file) {
        body.append('file', file);
      }

      if (form.mode === 'link') {
        body.append('url', form.url);
      }

      const response = await api.post('/cohorts/resources/save', body);
      toast.success(response.message);
      setEditing(null);
      onChanged();
      progress.reload({ silent: true });
    } catch (error) {
      setErrors(fieldErrors(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);

    try {
      await api.post('/cohorts/resources/delete', { cohort_id: cohort.id, id: deleting.id });
      toast.success('Resource removed.');
      setDeleting(null);
      onChanged();
      progress.reload({ silent: true });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const summary = progress.data?.summary;
  const learners = progress.data?.learners ?? [];
  const mandatory = resources.filter((r) => r.is_mandatory);

  return (
    <div className="stack">
      {cohort.status === 'draft' ? (
        <Notice tone={daysLeft >= 0 ? 'info' : 'warning'} title={`Recommended pre-reading deadline: ${formatDate(deadline)} (14 days before Day 1)`}>
          {daysLeft >= 0
            ? `Upload the mandatory pre-reading and select the pre-reading quiz, then publish within ${daysLeft} day${daysLeft === 1 ? '' : 's'} so learners get two full weeks.`
            : 'The recommended two-week window has passed. You can still publish, but learners will have less time for the pre-reading.'}
        </Notice>
      ) : (
        <Notice tone="info" title={daysLeft >= 0 ? `Pre-reading deadline: ${formatDate(deadline)} (in ${daysLeft} day${daysLeft === 1 ? '' : 's'})` : `Pre-reading deadline was ${formatDate(deadline)}`}>
          Learners download each mandatory file, then confirm their reading with the {cohort.templates.prereading_quiz ? `"${cohort.templates.prereading_quiz.name}"` : 'pre-reading'} quiz.
          Items added after the deadline are marked late.
        </Notice>
      )}

      {summary ? (
        <div className="grid-4">
          <KpiCard label="Learners enrolled" icon="cohorts" value={summary.learners} />
          <KpiCard label="Downloaded all mandatory" icon="download" tone="sky" value={summary.downloaded_all} note={`of ${summary.learners} learners`} />
          <KpiCard label="Completed pre-reading quiz" icon="checkCircle" tone="green" value={summary.quiz_completed} note={`of ${summary.learners} learners`} />
          <KpiCard label="Average quiz score" icon="target" tone="amber" value={formatPercent(summary.avg_quiz_score)} />
        </div>
      ) : null}

      <Card
        padded={false}
        title="Pre-reading materials"
        subtitle={cohort.templates.prereading_quiz ? `Quiz: ${cohort.templates.prereading_quiz.name} (${cohort.templates.prereading_quiz.question_count} questions)` : 'No pre-reading quiz selected. Choose one under Edit cohort.'}
        actions={
          <Button size="sm" variant="primary" icon="plus" onClick={() => open(null)}>
            Upload material
          </Button>
        }
      >
        {resources.length === 0 ? (
          <EmptyState icon="book" title="No pre-reading uploaded" action={<Button variant="primary" icon="plus" onClick={() => open(null)}>Upload the first file</Button>}>
            Upload the training manual, handouts or videos learners must study before Day 1 (PDF, Word, PowerPoint, Excel, images, MP3/MP4 up to 25 MB).
          </EmptyState>
        ) : (
          resources.map((resource) => {
            const type = TYPES.find((t) => t.value === resource.resource_type) ?? TYPES[4];
            const pct = summary?.learners ? (resource.opened_by / summary.learners) * 100 : 0;

            return (
              <div className="resource" key={resource.id}>
                <span className="resource-icon">
                  <Icon name={resource.has_file ? type.icon : 'link'} />
                </span>
                <div className="grow stack-sm" style={{ gap: 4 }}>
                  <div className="row-wrap">
                    {resource.has_file ? (
                      <a href={`${API_BASE}/cohorts/resources/file?cohort_id=${cohort.id}&id=${resource.id}`} className="strong" style={{ color: 'var(--text)' }}>
                        {resource.title}
                      </a>
                    ) : (
                      <a href={resource.url} target="_blank" rel="noreferrer" className="strong" style={{ color: 'var(--text)' }}>
                        {resource.title}
                      </a>
                    )}
                    <Badge tone={resource.is_mandatory ? 'amber' : 'grey'}>{resource.is_mandatory ? 'Mandatory' : 'Optional'}</Badge>
                    {resource.is_late ? <Badge tone="red">Added late</Badge> : null}
                  </div>
                  <span className="small muted">
                    {resource.has_file ? `${resource.original_name} · ${fileSize(resource.file_size)}` : 'External link'} · added {formatDate(resource.created_at)}
                  </span>
                  <div className="row" style={{ gap: 10 }}>
                    <div style={{ width: 160 }}>
                      <ProgressBar value={pct} label="Downloaded by learners" />
                    </div>
                    <span className="small muted">
                      {resource.has_file ? 'Downloaded' : 'Opened'} by {resource.opened_by} of {summary?.learners ?? 0}
                    </span>
                  </div>
                </div>
                <div className="row" style={{ gap: 4 }}>
                  <Button size="sm" variant="ghost" icon="edit" aria-label="Edit" onClick={() => open(resource)} />
                  <Button size="sm" variant="ghost" icon="trash" aria-label="Remove" onClick={() => setDeleting(resource)} />
                </div>
              </div>
            );
          })
        )}
      </Card>

      <Card title="Learner pre-reading progress" subtitle="Who has downloaded the mandatory materials and completed the quiz" padded={false}>
        {progress.loading && !progress.data ? (
          <Loading />
        ) : learners.length === 0 ? (
          <EmptyState icon="cohorts" title="No confirmed learners yet">
            Learners appear here once their registration is confirmed.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Learner</th>
                  {mandatory.map((r) => (
                    <th key={r.id} className="center" title={r.title}>
                      {r.title.length > 18 ? `${r.title.slice(0, 17)}…` : r.title}
                    </th>
                  ))}
                  <th className="center">Downloads</th>
                  <th>Quiz</th>
                </tr>
              </thead>
              <tbody>
                {learners.map((learner) => {
                  const p = learner.prereading ?? {};

                  return (
                    <tr key={learner.registration_id}>
                      <td>
                        <Link to={`/app/learners/${learner.learner_id}`} className="cell-title" style={{ color: 'var(--text)' }}>
                          {learner.name}
                        </Link>
                        <div className="cell-sub mono">{learner.learner_code}</div>
                      </td>
                      {mandatory.map((r) => {
                        const d = learner.downloads?.[r.id];

                        return (
                          <td key={r.id} className="center">
                            {d ? (
                              <span className="mcell m-done" title={`First downloaded ${formatDateTime(d.first_at)} · ${d.count} time(s)`}>
                                <Icon name="check" />
                              </span>
                            ) : (
                              <span className="mcell m-none" title="Not downloaded">
                                –
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="center small">
                        {p.mandatory_opened ?? 0}/{p.mandatory_total ?? mandatory.length}
                      </td>
                      <td>
                        {p.quiz_state === 'done' ? (
                          <span className="row" style={{ gap: 6 }}>
                            <Badge tone="green">{formatPercent(p.quiz_score)}</Badge>
                            <span className="tiny muted">{formatDateTime(p.quiz_submitted_at)}</span>
                          </span>
                        ) : p.quiz_state === 'available' ? (
                          <Badge tone="sky">Ready to take</Badge>
                        ) : p.quiz_state === 'not_configured' ? (
                          <span className="muted small">No quiz</span>
                        ) : (
                          <Badge tone="grey">Download first</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {!hasMandatory && cohort.rules.require_prereading ? <Notice tone="warning">Mark at least one material as mandatory. Learners must download every mandatory item before the quiz unlocks.</Notice> : null}

      <Modal
        open={Boolean(editing)}
        title={editing?.id ? 'Edit pre-reading material' : 'Upload pre-reading material'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              {form.mode === 'file' && file ? 'Upload' : 'Save'}
            </Button>
          </>
        }
      >
        <div className="stack">
          <Segmented
            label="Source"
            value={form.mode}
            onChange={(mode) => setForm({ ...form, mode, resource_type: mode === 'link' ? 'link' : form.resource_type === 'link' || form.resource_type === 'folder' ? 'pdf' : form.resource_type })}
            options={[
              { value: 'file', label: 'Upload a file' },
              { value: 'link', label: 'External link' },
            ]}
          />
          <TextInput label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} error={errors.title} placeholder="e.g. SHN Focal Point Teacher Manual - Module 1" />
          {form.mode === 'file' ? (
            <Field label="File" error={errors.file} hint={editing?.has_file && !file ? `Current file: ${editing.original_name}. Choose a new file to replace it.` : 'PDF, Word, PowerPoint, Excel, text, images, MP3 or MP4. Max 25 MB.'}>
              <label className={`file-drop ${file ? 'has-file' : ''}`}>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.jpg,.jpeg,.png,.mp3,.mp4"
                  onChange={(e) => {
                    const chosen = e.target.files?.[0] ?? null;
                    setFile(chosen);

                    if (chosen && !form.title) {
                      setForm((f) => ({ ...f, title: chosen.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') }));
                    }
                  }}
                />
                <Icon name="download" style={{ transform: 'rotate(180deg)' }} />
                {file ? (
                  <span>
                    <strong>{file.name}</strong> · {fileSize(file.size)}
                  </span>
                ) : (
                  <span>Tap to choose a file</span>
                )}
              </label>
            </Field>
          ) : (
            <TextInput label="Link (URL)" required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} error={errors.url} placeholder="https://…" hint="Make sure sharing is set so learners can open it." />
          )}
          <SelectInput
            label="Type"
            value={form.resource_type}
            onChange={(e) => setForm({ ...form, resource_type: e.target.value })}
            options={TYPES.filter((t) => (form.mode === 'file' ? !['folder', 'link'].includes(t.value) : true))}
          />
          <Switch label="Mandatory" description="Learners must download every mandatory item before they can take the pre-reading quiz." checked={form.is_mandatory} onChange={(value) => setForm({ ...form, is_mandatory: value })} />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this material?"
        message={`"${deleting?.title}" and its download log will be removed from the cohort.`}
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
    </div>
  );
}
