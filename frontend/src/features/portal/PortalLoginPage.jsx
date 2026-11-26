import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors, storage } from '../../shared/lib/hooks.js';
import { Button, Card, Icon, Notice, TextInput } from '../../shared/ui/index.jsx';
import { PortalShell } from './PortalLayout.jsx';

export function PortalLoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ learner_code: storage.get('hl-learner-code', ''), national_id: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Learner portal · Healthy Learners';
    api
      .get('/learner/me')
      .then(() => navigate(params.get('next') || '/learn/home', { replace: true }))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);

    try {
      await api.post('/learner/login', form);
      storage.set('hl-learner-code', form.learner_code.trim().toUpperCase());
      navigate(params.get('next') || '/learn/home', { replace: true });
    } catch (error) {
      setErrors(fieldErrors(error));
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PortalShell>
      <section className="portal-hero">
        <h1>Welcome to your training</h1>
        <p>Open your pre-reading, check in each day, take your tests, give feedback and download your certificate, all from your phone.</p>
      </section>

      <Card>
        <form className="stack" onSubmit={submit} noValidate>
          {params.get('next')?.includes('check-in') ? (
            <Notice tone="info">Sign in to check in to today&apos;s session.</Notice>
          ) : null}
          {message ? <Notice tone="danger">{message}</Notice> : null}
          <TextInput
            label="Learner ID"
            icon="key"
            placeholder="HL-LRN-00012"
            autoCapitalize="characters"
            autoComplete="username"
            value={form.learner_code}
            onChange={(e) => setForm({ ...form, learner_code: e.target.value })}
            error={errors.learner_code}
            hint="Given to you by your training coordinator when you were enrolled."
          />
          <TextInput
            label="NRC number (or employee ID)"
            icon="lock"
            placeholder="123456/78/1"
            autoComplete="current-password"
            value={form.national_id}
            onChange={(e) => setForm({ ...form, national_id: e.target.value })}
            error={errors.national_id}
          />
          <Button type="submit" variant="accent" size="lg" block loading={busy} iconRight="arrowRight">
            Continue
          </Button>
        </form>
      </Card>

      <div className="grid-3">
        {[
          ['book', 'Pre-reading', 'Open your materials before Day 1.'],
          ['smartphone', 'Daily check-in', 'Enter the PIN your facilitator shows.'],
          ['award', 'Certificate', 'Download it as soon as you complete.'],
        ].map(([icon, title, text]) => (
          <div key={title} className="card card-pad stack-sm" style={{ gap: 6 }}>
            <span className="kpi-icon">
              <Icon name={icon} />
            </span>
            <strong>{title}</strong>
            <span className="small muted">{text}</span>
          </div>
        ))}
      </div>

      <p className="center small muted">
        New here? <Link to="/register">Register for a training</Link> · <Link to="/register/status">Check my registration</Link>
        <br />
        Are you a coordinator or facilitator? <Link to="/login">Staff sign in</Link>
      </p>
    </PortalShell>
  );
}
