import { useEffect, useMemo, useState } from 'react';
import { Notice } from '../../../shared/components/Notice.jsx';
import { PageLoader } from '../../../shared/components/PageLoader.jsx';
import { districtLookups, facilityLookups, registrationLookups } from '../../auth/api.js';
import { createDeployment, fetchDeploymentLookups } from './api.js';

const NETWORK_OPTIONS = ['None', 'Starlink', 'APN'];
const MOBILE_NETWORK_OPTIONS = ['Starlink', 'Zamtel', 'Airtel', 'MTN', 'GWAN'];

function getTodayInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function createInitialForm() {
  return {
    activatedAt: getTodayInputValue(),
    latestTxCur: '',
    latestTxNew: '',
    provinceId: '',
    districtId: '',
    facilityId: '',
    mflCode: '',
    networkType: '',
    antennaInstalled: '',
    latencyMs: '',
    rssiBefore: '',
    rssiAfter: '',
    primaryIpAddress: '',
    secondaryIpAddress: '',
    primaryNetwork: '',
    secondaryNetwork: '',
    primaryPhoneNumber: '',
    hasPowerBackup: '',
    careproAccessible: '',
    legacySearchable: '',
    legacyUninstalled: '',
    boostingRequired: '',
    status: 'pending',
    deploymentPhaseId: '',
    provincialTarget: '',
    notes: '',
  };
}

function ToggleField({ label, value, onChange, disabled = false }) {
  return (
    <div className="admin-deployment-toggle-field">
      <span>{label}</span>
      <div className={`admin-deployment-toggle${disabled ? ' is-disabled' : ''}`}>
        <button
          type="button"
          className={value === 'yes' ? 'is-selected' : ''}
          disabled={disabled}
          onClick={() => onChange('yes')}
        >
          Yes
        </button>
        <button
          type="button"
          className={value === 'no' ? 'is-selected' : ''}
          disabled={disabled}
          onClick={() => onChange('no')}
        >
          No
        </button>
      </div>
    </div>
  );
}

function normalizeBoolean(value) {
  if (value === 'yes') {
    return true;
  }

  if (value === 'no') {
    return false;
  }

  return null;
}

export function DeploymentOverviewPanel({ onBack = null, currentUser = null }) {
  const [form, setForm] = useState(() => createInitialForm());
  const [lookups, setLookups] = useState({
    provinces: [],
    districts: [],
    facilities: [],
    phases: [],
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [errors, setErrors] = useState({});
  const [lastSaved, setLastSaved] = useState(null);

  useEffect(() => {
    let active = true;

    async function loadInitialData() {
      setLoading(true);

      try {
        const [registrationResponse, deploymentResponse] = await Promise.all([
          registrationLookups(),
          fetchDeploymentLookups(),
        ]);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          provinces: registrationResponse.data.provinces,
          phases: deploymentResponse.data.phases,
        }));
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

    loadInitialData();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProvinceDependencies() {
      try {
        if (!form.provinceId) {
          setLookups((current) => ({
            ...current,
            districts: [],
            facilities: [],
          }));

          const deploymentResponse = await fetchDeploymentLookups();

          if (!active) {
            return;
          }

          setLookups((current) => ({
            ...current,
            phases: deploymentResponse.data.phases,
          }));

          return;
        }

        const [districtResponse, deploymentResponse] = await Promise.all([
          districtLookups(form.provinceId),
          fetchDeploymentLookups(form.provinceId),
        ]);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          districts: districtResponse.data.districts,
          facilities: [],
          phases: deploymentResponse.data.phases,
        }));
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      }
    }

    if (!loading) {
      loadProvinceDependencies();
    }

    return () => {
      active = false;
    };
  }, [form.provinceId, loading]);

  useEffect(() => {
    let active = true;

    async function loadFacilitiesForDistrict() {
      if (!form.districtId) {
        setLookups((current) => ({
          ...current,
          facilities: [],
        }));
        return;
      }

      try {
        const response = await facilityLookups(form.districtId);

        if (!active) {
          return;
        }

        setLookups((current) => ({
          ...current,
          facilities: response.data.facilities,
        }));
      } catch (requestError) {
        if (active) {
          setFeedback({
            tone: 'error',
            title: requestError.message,
          });
        }
      }
    }

    loadFacilitiesForDistrict();

    return () => {
      active = false;
    };
  }, [form.districtId]);

  const selectedPhase = useMemo(
    () => lookups.phases.find((item) => String(item.id) === form.deploymentPhaseId) ?? null,
    [form.deploymentPhaseId, lookups.phases]
  );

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

  function handleProvinceChange(value) {
    setForm((current) => ({
      ...current,
      provinceId: value,
      districtId: '',
      facilityId: '',
      mflCode: '',
      deploymentPhaseId: '',
      provincialTarget: '',
    }));
  }

  function handleDistrictChange(value) {
    setForm((current) => ({
      ...current,
      districtId: value,
      facilityId: '',
      mflCode: '',
    }));
  }

  function handleFacilityChange(value) {
    const selectedFacility = lookups.facilities.find((item) => String(item.id) === value);

    setForm((current) => ({
      ...current,
      facilityId: value,
      mflCode: selectedFacility?.mfl_code ?? '',
    }));
  }

  function handlePhaseChange(value) {
    const phase = lookups.phases.find((item) => String(item.id) === value);

    setForm((current) => ({
      ...current,
      deploymentPhaseId: value,
      provincialTarget: phase?.target ?? '',
    }));
  }

  function handleNetworkTypeChange(value) {
    setForm((current) => ({
      ...current,
      networkType: value,
      antennaInstalled: value === 'Starlink' ? '' : current.antennaInstalled,
      rssiBefore: value === 'Starlink' ? '' : current.rssiBefore,
      rssiAfter: value === 'Starlink' ? '' : current.rssiAfter,
    }));
  }

  function handleAntennaChange(value) {
    setForm((current) => ({
      ...current,
      antennaInstalled: value,
      rssiBefore: value === 'yes' ? current.rssiBefore : '',
      rssiAfter: value === 'yes' ? current.rssiAfter : '',
    }));
  }

  function handleClear() {
    setErrors({});
    setFeedback(null);
    setForm(createInitialForm());
    setLookups((current) => ({
      ...current,
      districts: [],
      facilities: [],
    }));
  }

  function validateClient() {
    const nextErrors = {};

    if (!form.activatedAt) {
      nextErrors.activated_at = 'Activation date is required.';
    }

    if (!form.provinceId) {
      nextErrors.province_id = 'Select a province.';
    }

    if (!form.districtId) {
      nextErrors.district_id = 'Select a district.';
    }

    if (!form.facilityId) {
      nextErrors.facility_id = 'Select a facility.';
    }

    if (!form.networkType) {
      nextErrors.network_type = 'Select the network type installed.';
    }

    if (!form.primaryNetwork) {
      nextErrors.primary_network = 'Select the primary mobile network.';
    }

    if (!form.deploymentPhaseId) {
      nextErrors.deployment_phase_id = 'Select the deployment phase.';
    }

    if (!form.status) {
      nextErrors.status = 'Select the activation status.';
    }

    ['hasPowerBackup', 'careproAccessible', 'legacySearchable', 'legacyUninstalled', 'boostingRequired'].forEach((key) => {
      if (!form[key]) {
        nextErrors[key] = 'Select Yes or No.';
      }
    });

    if (form.networkType === 'APN') {
      if (!form.primaryIpAddress.trim()) {
        nextErrors.primary_ip_address = 'Primary IP address is required for APN.';
      }

      if (!form.primaryPhoneNumber.trim()) {
        nextErrors.primary_phone_number = 'Primary phone number is required for APN.';
      }
    }

    if (form.networkType !== 'Starlink' && form.antennaInstalled === 'yes') {
      if (!form.rssiBefore.trim()) {
        nextErrors.rssi_before = 'RSSI before boosting is required when antenna is installed.';
      }

      if (!form.rssiAfter.trim()) {
        nextErrors.rssi_after = 'RSSI after boosting is required when antenna is installed.';
      }
    }

    return nextErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFeedback(null);

    const clientErrors = validateClient();

    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      setFeedback({
        tone: 'error',
        title: 'Please complete the required deployment fields.',
      });
      return;
    }

    setSubmitting(true);

    try {
      const response = await createDeployment({
        facility_id: Number(form.facilityId),
        deployment_phase_id: Number(form.deploymentPhaseId),
        activated_at: form.activatedAt,
        latest_tx_cur: form.latestTxCur,
        latest_tx_new: form.latestTxNew,
        network_type: form.networkType,
        antenna_installed: normalizeBoolean(form.antennaInstalled),
        latency_ms: form.latencyMs,
        rssi_before: form.rssiBefore,
        rssi_after: form.rssiAfter,
        primary_ip_address: form.primaryIpAddress,
        secondary_ip_address: form.secondaryIpAddress,
        primary_network: form.primaryNetwork,
        secondary_network: form.secondaryNetwork,
        primary_phone_number: form.primaryPhoneNumber,
        has_power_backup: normalizeBoolean(form.hasPowerBackup),
        carepro_accessible: normalizeBoolean(form.careproAccessible),
        legacy_searchable: normalizeBoolean(form.legacySearchable),
        legacy_uninstalled: normalizeBoolean(form.legacyUninstalled),
        boosting_required: normalizeBoolean(form.boostingRequired),
        status: form.status,
        notes: form.notes,
      });

      setLastSaved(response.data.deployment ?? null);
      setFeedback({
        tone: 'success',
        title: response.message,
      });
      setErrors({});
      setForm(createInitialForm());
      setLookups((current) => ({
        ...current,
        districts: [],
        facilities: [],
      }));
    } catch (requestError) {
      setErrors(requestError.errors ?? {});
      setFeedback({
        tone: 'error',
        title: requestError.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <section className="admin-board">
        <div className="admin-trainers-loading">
          <PageLoader label="Loading deployment form" />
        </div>
      </section>
    );
  }

  return (
    <section className="admin-board">
      <div className="admin-board-head admin-board-head-trainers">
        <div>
          <span className="admin-surface-kicker">Operations</span>
          <h2>CarePro Deployment</h2>
          
        </div>
        <div className="admin-board-actions">
          {onBack ? (
            <button type="button" className="admin-ghost-button" onClick={onBack}>
              Back
            </button>
          ) : null}
        </div>
      </div>

      {feedback ? <Notice tone={feedback.tone} title={feedback.title} /> : null}

      {lastSaved ? (
        <div className="admin-filters-panel admin-deployment-confirmation">
          <div className="admin-filters-head">
            <div>
              <span className="admin-surface-kicker">Latest Submission</span>
              <h3>{lastSaved.facility_name}</h3>
            </div>
            <p>
              {lastSaved.phase_name} in {lastSaved.province_name} / {lastSaved.district_name}. Status:{' '}
              {lastSaved.status}.
            </p>
          </div>
        </div>
      ) : null}

      <div className="admin-filters-panel admin-deployment-panel">
        <div className="admin-filters-head">
          <div>
            <span className="admin-surface-kicker">Deployment Form</span>
            <h3>Facility activation and network readiness</h3>
          </div>
         
        </div>

        <form className="admin-deployment-form" onSubmit={handleSubmit}>
          <div className="admin-filters admin-deployment-grid">
            <label className="admin-filter">
              <span>Activation date</span>
              <input
                type="date"
                value={form.activatedAt}
                onChange={(event) => updateField('activatedAt', event.target.value)}
              />
            </label>

            <label className="admin-filter">
              <span>Latest Tx Cur (last month)</span>
              <input
                type="number"
                min="0"
                value={form.latestTxCur}
                onChange={(event) => updateField('latestTxCur', event.target.value)}
                placeholder="Optional"
              />
            </label>

            <label className="admin-filter">
              <span>Tx New (last month)</span>
              <input
                type="number"
                min="0"
                value={form.latestTxNew}
                onChange={(event) => updateField('latestTxNew', event.target.value)}
                placeholder="Optional"
              />
            </label>

            <label className="admin-filter">
              <span>Province</span>
              <select value={form.provinceId} onChange={(event) => handleProvinceChange(event.target.value)}>
                <option value="">Select province</option>
                {lookups.provinces.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label ?? item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>District</span>
              <select
                value={form.districtId}
                disabled={!form.provinceId}
                onChange={(event) => handleDistrictChange(event.target.value)}
              >
                <option value="">Select district</option>
                {lookups.districts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label ?? item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>Facility</span>
              <select
                value={form.facilityId}
                disabled={!form.districtId}
                onChange={(event) => handleFacilityChange(event.target.value)}
              >
                <option value="">Select facility</option>
                {lookups.facilities.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label ?? item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>MFL Code</span>
              <input type="text" value={form.mflCode} readOnly placeholder="Auto-filled from facility" />
            </label>

            <label className="admin-filter">
              <span>Network type installed</span>
              <select value={form.networkType} onChange={(event) => handleNetworkTypeChange(event.target.value)}>
                <option value="">Select network type</option>
                {NETWORK_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>Latency (ms)</span>
              <input
                type="number"
                min="0"
                value={form.latencyMs}
                onChange={(event) => updateField('latencyMs', event.target.value)}
                placeholder="Optional"
              />
            </label>

            <ToggleField
              label="High gain antenna installed"
              value={form.antennaInstalled}
              disabled={form.networkType === 'Starlink'}
              onChange={handleAntennaChange}
            />

            <label className="admin-filter">
              <span>RSSI before boosting</span>
              <input
                type="number"
                min="-150"
                max="0"
                step="0.01"
                value={form.rssiBefore}
                disabled={form.networkType === 'Starlink' || form.antennaInstalled !== 'yes'}
                onChange={(event) => updateField('rssiBefore', event.target.value)}
                placeholder="e.g. -85.5"
              />
            </label>

            <label className="admin-filter">
              <span>RSSI after boosting</span>
              <input
                type="number"
                min="-150"
                max="0"
                step="0.01"
                value={form.rssiAfter}
                disabled={form.networkType === 'Starlink' || form.antennaInstalled !== 'yes'}
                onChange={(event) => updateField('rssiAfter', event.target.value)}
                placeholder="e.g. -65.5"
              />
            </label>

            <label className="admin-filter">
              <span>Primary IP address</span>
              <input
                type="text"
                value={form.primaryIpAddress}
                onChange={(event) => updateField('primaryIpAddress', event.target.value)}
                placeholder={form.networkType === 'APN' ? 'Required for APN' : 'Optional'}
              />
            </label>

            <label className="admin-filter">
              <span>Secondary IP address</span>
              <input
                type="text"
                value={form.secondaryIpAddress}
                onChange={(event) => updateField('secondaryIpAddress', event.target.value)}
                placeholder="Optional"
              />
            </label>

            <label className="admin-filter">
              <span>Primary mobile network</span>
              <select value={form.primaryNetwork} onChange={(event) => updateField('primaryNetwork', event.target.value)}>
                <option value="">Select primary network</option>
                {MOBILE_NETWORK_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>Secondary mobile network</span>
              <select value={form.secondaryNetwork} onChange={(event) => updateField('secondaryNetwork', event.target.value)}>
                <option value="">Select secondary network</option>
                {MOBILE_NETWORK_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>Primary phone number</span>
              <input
                type="text"
                value={form.primaryPhoneNumber}
                onChange={(event) => updateField('primaryPhoneNumber', event.target.value)}
                placeholder={form.networkType === 'APN' ? 'Required for APN' : 'Optional'}
              />
            </label>

            <label className="admin-filter">
              <span>Deployment phase</span>
              <select
                value={form.deploymentPhaseId}
                disabled={!form.provinceId}
                onChange={(event) => handlePhaseChange(event.target.value)}
              >
                <option value="">Select phase</option>
                {lookups.phases.map((item) => (
                  <option key={item.id} value={item.id} disabled={!item.is_active}>
                    {item.name}{item.is_active ? '' : ' (Inactive)'}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-filter">
              <span>Provincial target</span>
              <input
                type="text"
                readOnly
                value={form.provincialTarget}
                placeholder="Auto-filled from provincial target"
              />
            </label>

            <div className="admin-filter admin-deployment-phase-meta">
              <span>Phase window</span>
              <div className="admin-deployment-phase-window">
                {selectedPhase?.start_date && selectedPhase?.end_date
                  ? `${selectedPhase.start_date} to ${selectedPhase.end_date}`
                  : 'No target window configured for the selected province yet.'}
              </div>
            </div>

            <div className="admin-deployment-toggle-stack">
              <ToggleField
                label="Power backup installed"
                value={form.hasPowerBackup}
                onChange={(value) => updateField('hasPowerBackup', value)}
              />
              <ToggleField
                label="CarePro accessible on all devices"
                value={form.careproAccessible}
                onChange={(value) => updateField('careproAccessible', value)}
              />
            </div>

            <div className="admin-deployment-toggle-stack">
              <ToggleField
                label="Users can search legacy EHR records"
                value={form.legacySearchable}
                onChange={(value) => updateField('legacySearchable', value)}
              />
              <ToggleField
                label="Legacy SmartCare uninstalled"
                value={form.legacyUninstalled}
                onChange={(value) => updateField('legacyUninstalled', value)}
              />
            </div>

            <div className="admin-deployment-toggle-stack">
              <ToggleField
                label="Network signal boosting required"
                value={form.boostingRequired}
                onChange={(value) => updateField('boostingRequired', value)}
              />
              <div className="admin-deployment-toggle-field">
                <span>Activation status</span>
                <div className="admin-deployment-toggle">
                  <button
                    type="button"
                    className={form.status === 'pending' ? 'is-selected is-pending' : 'is-pending'}
                    onClick={() => updateField('status', 'pending')}
                  >
                    Pending
                  </button>
                  <button
                    type="button"
                    className={form.status === 'completed' ? 'is-selected is-completed' : 'is-completed'}
                    onClick={() => updateField('status', 'completed')}
                  >
                    Completed
                  </button>
                </div>
              </div>
            </div>

            <label className="admin-filter admin-deployment-notes">
              <span>Notes</span>
              <textarea
                value={form.notes}
                onChange={(event) => updateField('notes', event.target.value)}
                placeholder="Optional deployment notes"
              />
            </label>

            <div className="admin-filter admin-deployment-submit-meta">
              <span>Submitted by</span>
              <div className="admin-deployment-phase-window">
                {currentUser?.full_name ?? 'Authenticated user'}
              </div>
            </div>
          </div>

          {Object.keys(errors).length > 0 ? (
            <div className="admin-deployment-errors">
              {Object.entries(errors).map(([key, message]) => (
                <div key={key}>{message}</div>
              ))}
            </div>
          ) : null}

          <div className="admin-board-actions admin-deployment-actions">
            <button type="button" className="admin-ghost-button" onClick={handleClear} disabled={submitting}>
              Clear
            </button>
            <button type="submit" className="admin-primary-button" disabled={submitting}>
              {submitting ? 'Submitting deployment...' : 'Submit Deployment'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
