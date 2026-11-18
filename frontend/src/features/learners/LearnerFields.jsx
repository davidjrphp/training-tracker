import { api } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { SelectInput, TextInput } from '../../shared/ui/index.jsx';
import { districtsOf, useSession } from '../workspace/session.jsx';

export const EMPTY_LEARNER = {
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
  province_id: '',
  district_id: '',
  school_id: '',
};

/**
 * Learner registration fields (SRS FR-1.1). Controlled: pass value + onChange(nextValue).
 */
export function LearnerFields({ value, onChange, errors = {} }) {
  const { lookups } = useSession();
  const schools = useApi(
    () => (value.district_id ? api.get('/lookups/schools', { district_id: value.district_id }) : Promise.resolve({ data: { schools: [] } })),
    [value.district_id]
  );

  const set = (key) => (event) => {
    const next = { ...value, [key]: event.target.value };

    if (key === 'province_id') {
      next.district_id = '';
      next.school_id = '';
    }

    if (key === 'district_id') {
      next.school_id = '';
    }

    onChange(next);
  };

  return (
    <div className="stack">
      <div className="grid-2">
        <TextInput label="First name" required autoComplete="off" value={value.first_name} onChange={set('first_name')} error={errors.first_name} />
        <TextInput label="Last name" required autoComplete="off" value={value.last_name} onChange={set('last_name')} error={errors.last_name} />
        <SelectInput
          label="Sex"
          required
          value={value.sex}
          onChange={set('sex')}
          error={errors.sex}
          placeholder="Select"
          options={[
            { value: 'female', label: 'Female' },
            { value: 'male', label: 'Male' },
          ]}
        />
        <TextInput label="NRC number" required placeholder="123456/78/1" value={value.nrc} onChange={set('nrc')} error={errors.nrc} hint="Used with the Learner ID to sign in to the portal." />
        <TextInput label="TS / employee number" placeholder="Optional" value={value.employee_number} onChange={set('employee_number')} />
        <TextInput label="Mobile number" type="tel" placeholder="0977 123 456" value={value.phone} onChange={set('phone')} error={errors.phone} />
        <TextInput label="Email" type="email" placeholder="Optional" value={value.email} onChange={set('email')} error={errors.email} className="span-2" />
      </div>

      <div className="grid-2">
        <SelectInput
          label="Job title"
          required
          value={value.job_title}
          onChange={set('job_title')}
          error={errors.job_title}
          placeholder="Select"
          options={(lookups?.job_titles ?? []).map((title) => ({ value: title, label: title }))}
        />
        <SelectInput
          label="Highest qualification"
          value={value.highest_education}
          onChange={set('highest_education')}
          placeholder="Select"
          options={(lookups?.qualifications ?? []).map((item) => ({ value: item, label: item }))}
        />
        <SelectInput
          label="Teaching experience"
          value={value.experience_band}
          onChange={set('experience_band')}
          placeholder="Select"
          options={(lookups?.experience_bands ?? []).map((item) => ({ value: item, label: item }))}
          className="span-2"
        />
      </div>

      <div className="grid-3">
        <SelectInput
          label="Province"
          required
          value={value.province_id}
          onChange={set('province_id')}
          placeholder="Select"
          options={(lookups?.geography ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
        />
        <SelectInput
          label="District"
          required
          value={value.district_id}
          onChange={set('district_id')}
          disabled={!value.province_id}
          placeholder="Select"
          options={districtsOf(lookups, value.province_id).map((d) => ({ value: String(d.id), label: d.name }))}
        />
        <SelectInput
          label="School"
          required
          value={value.school_id}
          onChange={set('school_id')}
          error={errors.school_id}
          disabled={!value.district_id}
          placeholder={schools.loading ? 'Loading…' : (schools.data?.schools ?? []).length === 0 && value.district_id ? 'No schools in this district yet' : 'Select'}
          options={(schools.data?.schools ?? []).map((s) => ({ value: String(s.id), label: `${s.name}${s.emis_code ? ` · ${s.emis_code}` : ''}` }))}
        />
      </div>
    </div>
  );
}
