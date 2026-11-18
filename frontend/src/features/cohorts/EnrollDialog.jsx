import { useEffect, useState } from 'react';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, useApi, useDebounced } from '../../shared/lib/hooks.js';
import { Avatar, Button, EmptyState, Modal, Notice, Segmented, SelectInput, TextInput, useToast } from '../../shared/ui/index.jsx';
import { EMPTY_LEARNER, LearnerFields } from '../learners/LearnerFields.jsx';

const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const EMPTY_DETAILS = { previous_shn_training: '', school_has_health_club: '', school_feeding_programme: '', grades_taught: '' };

/**
 * Enrol an existing learner (search) or register a new one into a cohort.
 */
export function EnrollDialog({ open, cohort, onClose, onEnrolled }) {
  const toast = useToast();
  const [mode, setMode] = useState('existing');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [learner, setLearner] = useState(EMPTY_LEARNER);
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [lastEnrolled, setLastEnrolled] = useState(null);

  const results = useApi(
    () => (open && mode === 'existing' && debounced.length >= 2 ? api.get('/learners', { search: debounced, per_page: 8 }) : Promise.resolve({ data: { items: [] } })),
    [open, mode, debounced]
  );

  useEffect(() => {
    if (open) {
      setSearch('');
      setLearner(EMPTY_LEARNER);
      setDetails(EMPTY_DETAILS);
      setErrors({});
      setMessage(null);
      setLastEnrolled(null);
    }
  }, [open]);

  async function enroll(payload, key) {
    setBusyId(key);
    setErrors({});
    setMessage(null);

    try {
      const response = await api.post('/cohorts/enroll', { cohort_id: cohort.id, registration_details: details, ...payload });
      toast.success(response.message);
      setLastEnrolled(response.data.learner);
      onEnrolled?.();

      if (mode === 'new') {
        setLearner((current) => ({ ...EMPTY_LEARNER, province_id: current.province_id, district_id: current.district_id, school_id: current.school_id }));
        setDetails(EMPTY_DETAILS);
      }
    } catch (error) {
      setErrors(fieldErrors(error));
      setMessage(error.errors?.learner_id || error.message);
    } finally {
      setBusyId(null);
    }
  }

  const setDetail = (key) => (event) => setDetails((current) => ({ ...current, [key]: event.target.value }));

  return (
    <Modal
      open={open}
      size="lg"
      title="Enrol learners"
      description={`${cohort.cohort_code} · ${cohort.title}`}
      onClose={onClose}
      footer={
        mode === 'new' ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
            <Button variant="primary" icon="userPlus" loading={busyId === 'new'} onClick={() => enroll({ learner }, 'new')}>
              Register &amp; enrol
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      <div className="stack">
        <Segmented
          label="Enrolment mode"
          value={mode}
          onChange={(next) => {
            setMode(next);
            setMessage(null);
            setErrors({});
          }}
          options={[
            { value: 'existing', label: 'Find an existing learner' },
            { value: 'new', label: 'Register a new learner' },
          ]}
        />

        {lastEnrolled ? (
          <Notice tone="success" title={`${lastEnrolled.name} is enrolled`}>
            Learner ID <strong className="mono">{lastEnrolled.learner_code}</strong>. Share it with the learner: they sign in to the portal with this ID and their NRC.
          </Notice>
        ) : null}
        {message ? <Notice tone="danger">{message}</Notice> : null}

        {mode === 'existing' ? (
          <>
            <TextInput icon="search" label="Search learners" placeholder="Name, Learner ID, NRC or phone" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
            {debounced.length < 2 ? (
              <p className="small muted">Type at least two characters. Learners keep one profile and transcript across every training they attend.</p>
            ) : (results.data?.items ?? []).length === 0 && !results.loading ? (
              <EmptyState icon="learner" title="No matching learner" action={<Button variant="soft" icon="userPlus" onClick={() => setMode('new')}>Register a new learner</Button>}>
                This may be their first Healthy Learners training.
              </EmptyState>
            ) : (
              <div className="card" style={{ boxShadow: 'none' }}>
                {(results.data?.items ?? []).map((row) => (
                  <div key={row.id} className="roll-row">
                    <div className="person">
                      <Avatar name={`${row.first_name} ${row.last_name}`} />
                      <div style={{ minWidth: 0 }}>
                        <div className="strong">
                          {row.first_name} {row.last_name} <span className="mono muted small">{row.learner_code}</span>
                        </div>
                        <div className="small muted">
                          {row.job_title} · {row.school_name ?? 'No school'} · {row.district_name}
                        </div>
                      </div>
                    </div>
                    <Button size="sm" variant="primary" icon="plus" loading={busyId === row.id} onClick={() => enroll({ learner_id: row.id }, row.id)}>
                      Enrol
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <LearnerFields value={learner} onChange={setLearner} errors={errors} />
            <div className="stack-sm">
              <span className="kicker">School health context</span>
              <div className="grid-2">
                <SelectInput label="Attended SHN training before?" value={details.previous_shn_training} onChange={setDetail('previous_shn_training')} placeholder="Select" options={YES_NO} />
                <SelectInput label="School has a health club?" value={details.school_has_health_club} onChange={setDetail('school_has_health_club')} placeholder="Select" options={YES_NO} />
                <SelectInput label="School runs a feeding programme?" value={details.school_feeding_programme} onChange={setDetail('school_feeding_programme')} placeholder="Select" options={YES_NO} />
                <TextInput label="Grades taught" placeholder="e.g. Grades 5-7" value={details.grades_taught} onChange={setDetail('grades_taught')} />
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
