import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { formatDate, formatDateRange } from '../../shared/lib/format.js';
import { Button, Card, EmptyState, ErrorState, Icon, Loading, Notice, TextInput, useToast } from '../../shared/ui/index.jsx';
import { PortalShell, usePortal } from './PortalLayout.jsx';
import { CheckInForm } from './PortalEnrolmentPage.jsx';
import { downloadCertificatePdf, verificationUrl } from './certificatePdf.js';

/* ---------------------------------------------------------------- Certificate */
export function PortalCertificatePage() {
  const { id } = useParams();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { data, loading, error } = useApi(() => api.get('/learner/certificate', { registration_id: id }), [id]);

  useEffect(() => {
    document.title = 'My certificate · Healthy Learners';
  }, []);

  if (loading) {
    return <Loading label="Preparing your certificate…" />;
  }

  if (error) {
    return (
      <Card>
        <ErrorState error={error} />
        <Link to={`/learn/training/${id}`} className="btn btn-primary btn-block">
          Back to my training
        </Link>
      </Card>
    );
  }

  const { certificate, signatories } = data;

  async function download() {
    setBusy(true);

    try {
      await downloadCertificatePdf(certificate, signatories);
    } catch (pdfError) {
      toast.error('The PDF could not be generated. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const url = verificationUrl(certificate.serial_number);

    try {
      if (navigator.share) {
        await navigator.share({ title: 'My Healthy Learners certificate', url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Verification link copied.');
      }
    } catch {
      /* user cancelled */
    }
  }

  return (
    <>
      <Link to={`/learn/training/${id}`} className="row small" style={{ gap: 4 }}>
        <Icon name="arrowLeft" size={16} /> Back to my training
      </Link>
      <div className="cert-preview" aria-label="Certificate preview">
        <span className="cert-ribbon-top" aria-hidden="true" />
        <div className="cert-inner">
          <div className="cert-emblems">
            <img src="/Zambia.png" alt="Coat of arms of the Republic of Zambia" />
            <div className="cert-authority">
              <span>REPUBLIC OF ZAMBIA</span>
              <strong>MINISTRY OF EDUCATION</strong>
              <em>in partnership with Healthy Learners</em>
            </div>
            <img src="/Health-Learners-logo.png" alt="Healthy Learners" />
          </div>
          <div className="cert-title">CERTIFICATE OF COMPLETION</div>
          <div className="cert-meta">This is to certify that</div>
          <div className="cert-name">{certificate.learner_name}</div>
          <div className="cert-meta">has successfully completed</div>
          <strong style={{ color: '#103880', fontSize: 'clamp(0.75rem, 2.4vw, 1rem)' }}>{certificate.training_title}</strong>
          <div className="cert-meta">
            {formatDateRange(certificate.cohort_start_date, certificate.cohort_end_date)}
            {certificate.contact_hours ? ` · ${Number(certificate.contact_hours)} contact hours` : ''}
          </div>
          <div className="cert-meta mono">{certificate.serial_number}</div>
        </div>
      </div>
      <Button variant="accent" size="lg" block icon="download" loading={busy} onClick={download}>
        Download PDF certificate
      </Button>
      <Button block icon="link" onClick={share}>
        Share verification link
      </Button>
      <p className="center small muted">Issued {formatDate(certificate.issued_at)}. The QR code on the PDF links to a public page confirming it is genuine.</p>
    </>
  );
}

/* -------------------------------------------------------------- QR check-in */
export function PortalCheckInPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { enrolments = [], refresh } = usePortal();
  const code = params.get('cohort');
  const pin = (params.get('pin') || '').replace(/\D/g, '').slice(0, 6);
  const match = enrolments.find((e) => e.cohort.cohort_code === code && e.status !== 'withdrawn');
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.title = 'Check in · Healthy Learners';
  }, []);

  if (!match) {
    return (
      <Card>
        <EmptyState icon="alert" title="You are not enrolled in this training" action={<Button onClick={() => navigate('/learn/home')}>My trainings</Button>}>
          The QR code is for cohort {code ?? 'unknown'}. Ask your facilitator if you think this is a mistake.
        </EmptyState>
      </Card>
    );
  }

  return (
    <>
      <section className="portal-hero">
        <h1>Daily check-in</h1>
        <p>{match.cohort.title}</p>
      </section>
      <Card>
        {done ? (
          <EmptyState icon="checkCircle" title="You're checked in" action={<Button variant="primary" onClick={() => navigate(`/learn/training/${match.registration_id}`)}>Open my training</Button>}>
            Your facilitator will verify your attendance.
          </EmptyState>
        ) : (
          <CheckInForm
            registrationId={match.registration_id}
            dayNumber="Today's"
            initialPin={pin}
            onDone={() => {
              setDone(true);
              refresh?.();
            }}
          />
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------ Public verify */
export function VerifyPage() {
  const { serial: routeSerial } = useParams();
  const navigate = useNavigate();
  const [serial, setSerial] = useState(routeSerial ?? '');
  const [state, setState] = useState({ loading: Boolean(routeSerial), result: null, error: null });

  useEffect(() => {
    document.title = 'Verify a certificate · Healthy Learners';

    if (!routeSerial) {
      setState({ loading: false, result: null, error: null });

      return;
    }

    setState({ loading: true, result: null, error: null });
    api
      .get('/certificates/verify', { serial: routeSerial })
      .then((response) => setState({ loading: false, result: response.data, error: null }))
      .catch((error) => setState({ loading: false, result: null, error }));
  }, [routeSerial]);

  const result = state.result;

  return (
    <PortalShell>
      <section className="portal-hero">
        <h1>Certificate verification</h1>
        <p>Confirm that a Healthy Learners training certificate is genuine.</p>
      </section>

      <Card>
        <form
          className="row"
          onSubmit={(event) => {
            event.preventDefault();
            navigate(`/verify/${encodeURIComponent(serial.trim().toUpperCase())}`);
          }}
          style={{ alignItems: 'flex-end' }}
        >
          <TextInput className="grow" label="Certificate serial number" placeholder="HL-2026-XXXX-XXXX" value={serial} onChange={(e) => setSerial(e.target.value)} />
          <Button type="submit" variant="primary" icon="search" disabled={!serial.trim()}>
            Verify
          </Button>
        </form>
      </Card>

      {state.loading ? <Loading label="Checking…" /> : null}

      {state.error ? (
        <div className="card verify-card">
          <div className="verify-status invalid">
            <Icon name="xCircle" />
            <div>
              <strong>Not recognised</strong>
              <div className="small">{state.error.errors?.serial ?? state.error.message}</div>
            </div>
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="card verify-card">
          <div className={`verify-status ${result.valid ? 'valid' : 'invalid'}`}>
            <Icon name={result.valid ? 'checkCircle' : 'xCircle'} />
            <div>
              <strong style={{ fontSize: '1.05rem' }}>{result.valid ? 'Valid certificate' : 'This certificate has been revoked'}</strong>
              <div className="small">Issued by Healthy Learners</div>
            </div>
          </div>
          <div className="card-body">
            <dl className="kv">
              <dt>Holder</dt>
              <dd>{result.certificate.holder_name}</dd>
              <dt>Training</dt>
              <dd>{result.certificate.training_title}</dd>
              <dt>Programme</dt>
              <dd>{result.certificate.program_name}</dd>
              <dt>Completed</dt>
              <dd>{formatDate(result.certificate.completion_date)}</dd>
              <dt>Training dates</dt>
              <dd>{formatDateRange(...result.certificate.training_dates)}</dd>
              {result.certificate.contact_hours ? (
                <>
                  <dt>Contact hours</dt>
                  <dd>{result.certificate.contact_hours}</dd>
                </>
              ) : null}
              <dt>Serial number</dt>
              <dd className="mono">{result.certificate.serial_number}</dd>
            </dl>
          </div>
        </div>
      ) : null}

      {!routeSerial ? <Notice tone="info">Scan the QR code on the certificate, or type the serial number printed under it.</Notice> : null}
    </PortalShell>
  );
}
