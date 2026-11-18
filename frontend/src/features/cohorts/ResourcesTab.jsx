import { useState } from 'react';
import { api } from '../../shared/lib/api.js';
import { fieldErrors } from '../../shared/lib/hooks.js';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Icon, Modal, ProgressBar, SelectInput, Switch, TextInput, useToast } from '../../shared/ui/index.jsx';

const TYPES = [
  { value: 'pdf', label: 'PDF document', icon: 'file' },
  { value: 'document', label: 'Document (Word / Google Doc)', icon: 'file' },
  { value: 'folder', label: 'Folder (Google Drive / OneDrive)', icon: 'folder' },
  { value: 'video', label: 'Instructional video', icon: 'video' },
  { value: 'link', label: 'Web page', icon: 'link' },
];

const EMPTY = { title: '', url: '', resource_type: 'pdf', is_mandatory: true };

export function ResourcesTab({ cohort, resources, enrolled, canManage, onChanged }) {
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null);

  function open(resource) {
    setForm(resource ? { title: resource.title, url: resource.url, resource_type: resource.resource_type, is_mandatory: resource.is_mandatory } : EMPTY);
    setErrors({});
    setEditing(resource ?? {});
  }

  async function save() {
    setBusy(true);

    try {
      const response = await api.post('/cohorts/resources/save', { cohort_id: cohort.id, id: editing?.id, ...form });
      toast.success(response.message);
      setEditing(null);
      onChanged();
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
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      padded={false}
      title="Pre-reading materials"
      subtitle={
        cohort.rules.require_prereading
          ? 'Learners must open every mandatory item and confirm they reviewed it. First opens are timestamped.'
          : 'Pre-reading is optional for this cohort (acknowledgement not required).'
      }
      actions={
        canManage ? (
          <Button size="sm" variant="primary" icon="plus" onClick={() => open(null)}>
            Add resource
          </Button>
        ) : null
      }
    >
      {resources.length === 0 ? (
        <EmptyState icon="book" title="No pre-reading attached" action={canManage ? <Button variant="primary" icon="plus" onClick={() => open(null)}>Add a link</Button> : null}>
          Link the training manual, handouts or videos (Google Drive, OneDrive, PDFs or YouTube).
        </EmptyState>
      ) : (
        resources.map((resource) => {
          const type = TYPES.find((t) => t.value === resource.resource_type) ?? TYPES[4];
          const pct = enrolled > 0 ? (resource.opened_by / enrolled) * 100 : 0;

          return (
            <div className="resource" key={resource.id}>
              <span className="resource-icon">
                <Icon name={type.icon} />
              </span>
              <div className="grow stack-sm" style={{ gap: 4 }}>
                <div className="row-wrap">
                  <a href={resource.url} target="_blank" rel="noreferrer" className="strong" style={{ color: 'var(--text)' }}>
                    {resource.title}
                  </a>
                  <Badge tone={resource.is_mandatory ? 'amber' : 'grey'}>{resource.is_mandatory ? 'Mandatory' : 'Optional'}</Badge>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <div style={{ width: 160 }}>
                    <ProgressBar value={pct} label="Opened by learners" />
                  </div>
                  <span className="small muted">
                    Opened by {resource.opened_by} of {enrolled}
                  </span>
                </div>
              </div>
              {canManage ? (
                <div className="row" style={{ gap: 4 }}>
                  <Button size="sm" variant="ghost" icon="edit" aria-label="Edit" onClick={() => open(resource)} />
                  <Button size="sm" variant="ghost" icon="trash" aria-label="Remove" onClick={() => setDeleting(resource)} />
                </div>
              ) : null}
            </div>
          );
        })
      )}

      <Modal
        open={Boolean(editing)}
        title={editing?.id ? 'Edit pre-reading resource' : 'Add pre-reading resource'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              Save resource
            </Button>
          </>
        }
      >
        <div className="stack">
          <TextInput label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} error={errors.title} placeholder="e.g. SHN Focal Point Teacher Manual - Module 1" />
          <TextInput label="Link (URL)" required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} error={errors.url} placeholder="https://drive.google.com/…" hint="Make sure sharing is set so learners can open it." />
          <SelectInput label="Type" value={form.resource_type} onChange={(e) => setForm({ ...form, resource_type: e.target.value })} options={TYPES} />
          <Switch label="Mandatory" description="Mandatory items must be opened before the learner can acknowledge." checked={form.is_mandatory} onChange={(value) => setForm({ ...form, is_mandatory: value })} />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this resource?"
        message={`"${deleting?.title}" and its access log will be removed from the cohort.`}
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
    </Card>
  );
}
