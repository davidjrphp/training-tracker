import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { fieldErrors } from '../../shared/lib/hooks.js';
import { Button, Icon, Notice, TextInput } from '../../shared/ui/index.jsx';

const HERO_POINTS = [
  { icon: 'cohorts', title: 'Cohorts across all 10 provinces', text: 'Schedule multi-day trainings, assign facilitators and enrol teachers from every district.' },
  { icon: 'clipboard', title: 'Attendance, tests & evaluations', text: 'Daily registers, pre/post knowledge tests and anonymous feedback, all tied to each learner.' },
  { icon: 'award', title: 'Verified certificates', text: 'Certificates unlock automatically when every completion rule is met and can be verified by QR code.' },
];

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ identifier: '', password: '', remember_me: true, email: '', otp: '', new_password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Sign in · Healthy Learners Training Tracker';
    api
      .get('/auth/me')
      .then(() => navigate(params.get('next') || '/app', { replace: true }))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);

    try {
      if (mode === 'login') {
        await api.post('/auth/login', { identifier: form.identifier.trim(), password: form.password, remember_me: form.remember_me });
        navigate(params.get('next') || '/app', { replace: true });

        return;
      }

      if (mode === 'forgot') {
        const response = await api.post('/auth/forgot-password', { email: form.email.trim() });
        setMessage({ tone: 'success', text: response.message });
        setMode('reset');
      } else {
        const response = await api.post('/auth/reset-password', {
          email: form.email.trim(),
          otp: form.otp.trim(),
          password: form.new_password,
          password_confirmation: form.confirm,
        });
        setMessage({ tone: 'success', text: response.message });
        setMode('login');
      }
    } catch (error) {
      setErrors(fieldErrors(error));
      setMessage({ tone: 'danger', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="row" style={{ gap: 14 }}>
          <span className="brand-mark">
            <img src="/Health-Learners-logo.png" alt="Healthy Learners" />
          </span>
          <div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>Healthy Learners</strong>
            <div style={{ color: 'var(--sky-200)', fontSize: '0.8rem' }}>Training Tracking System</div>
          </div>
        </div>

        <div>
          <div className="hero-stripes" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <h1 className="hero-title">
            Every teacher trained.
            <br />
            Every <em>school</em> healthier.
          </h1>
          <p className="hero-lead">
            One place to plan, deliver and evaluate School Health &amp; Nutrition training for teachers across Zambia.
          </p>
          <div className="hero-points">
            {HERO_POINTS.map((point) => (
              <div className="hero-point" key={point.title}>
                <span className="hero-point-icon">
                  <Icon name={point.icon} />
                </span>
                <div>
                  <strong>{point.title}</strong>
                  <span>{point.text}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="hero-foot">
          <span>© {new Date().getFullYear()} Healthy Learners</span>
          <Link to="/verify" style={{ color: 'inherit' }}>
            Verify a certificate
          </Link>
        </div>
      </section>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={submit} noValidate>
          <div className="brand-mobile">
            <span className="brand-mark" style={{ boxShadow: 'var(--shadow)' }}>
              <img src="/Health-Learners-logo.png" alt="" />
            </span>
            <strong style={{ fontFamily: 'var(--font-display)' }}>Healthy Learners Training Tracker</strong>
          </div>

          <div className="stack-sm">
            <span className="kicker">{mode === 'login' ? 'Staff sign in' : 'Reset password'}</span>
            <h1>{mode === 'login' ? 'Welcome back' : mode === 'forgot' ? 'Forgot your password?' : 'Enter your reset code'}</h1>
            <p className="muted">
              {mode === 'login'
                ? 'For administrators, training coordinators, M&E officers and facilitators.'
                : mode === 'forgot'
                  ? 'Enter your account email and we will send you a 6-digit code.'
                  : 'Check your email for the 6-digit code, then choose a new password.'}
            </p>
          </div>

          {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

          {mode === 'login' ? (
            <>
              <TextInput
                label="Email or username"
                icon="mail"
                autoComplete="username"
                value={form.identifier}
                onChange={set('identifier')}
                error={errors.identifier}
                required
              />
              <TextInput
                label="Password"
                icon="lock"
                type="password"
                autoComplete="current-password"
                value={form.password}
                onChange={set('password')}
                error={errors.password}
                required
              />
              <div className="row-between">
                <label className="check">
                  <input type="checkbox" checked={form.remember_me} onChange={set('remember_me')} />
                  Keep me signed in
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMode('forgot'); setMessage(null); }}>
                  Forgot password?
                </button>
              </div>
              <Button type="submit" variant="primary" size="lg" block loading={busy} iconRight="arrowRight">
                Sign in
              </Button>
            </>
          ) : (
            <>
              <TextInput label="Account email" type="email" icon="mail" value={form.email} onChange={set('email')} error={errors.email} required />
              {mode === 'reset' ? (
                <>
                  <TextInput label="6-digit code" inputMode="numeric" maxLength={6} value={form.otp} onChange={set('otp')} error={errors.otp} required />
                  <TextInput
                    label="New password"
                    type="password"
                    autoComplete="new-password"
                    hint="At least 8 characters with upper-case, lower-case and a number."
                    value={form.new_password}
                    onChange={set('new_password')}
                    error={errors.password}
                    required
                  />
                  <TextInput
                    label="Confirm new password"
                    type="password"
                    autoComplete="new-password"
                    value={form.confirm}
                    onChange={set('confirm')}
                    error={errors.password_confirmation}
                    required
                  />
                </>
              ) : null}
              <Button type="submit" variant="primary" size="lg" block loading={busy}>
                {mode === 'forgot' ? 'Send reset code' : 'Update password'}
              </Button>
              <Button variant="ghost" block onClick={() => { setMode('login'); setMessage(null); }}>
                Back to sign in
              </Button>
            </>
          )}

          <Link to="/learn" className="auth-switch" style={{ textDecoration: 'none', color: 'inherit' }}>
            <Icon name="smartphone" />
            <span className="grow">
              <strong>Attending a training?</strong>
              <br />
              <span className="muted small">Register for a training, or sign in to the learner portal with your Learner ID.</span>
            </span>
            <Icon name="chevronRight" />
          </Link>
        </form>
      </section>
    </div>
  );
}
