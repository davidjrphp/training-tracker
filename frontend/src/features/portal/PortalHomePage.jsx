import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { formatDateRange } from '../../shared/lib/format.js';
import { Card, EmptyState, Icon, ProgressBar, StatusBadge } from '../../shared/ui/index.jsx';
import { usePortal } from './PortalLayout.jsx';

export function PortalHomePage() {
  const { learner, enrolments = [] } = usePortal();

  useEffect(() => {
    document.title = 'My trainings · Healthy Learners';
  }, []);

  const active = enrolments.filter((e) => !['completed', 'withdrawn', 'incomplete'].includes(e.status));
  const history = enrolments.filter((e) => ['completed', 'incomplete'].includes(e.status));

  return (
    <>
      <section className="portal-hero">
        <span style={{ color: '#ffd27a', fontWeight: 700, fontSize: '0.8rem', letterSpacing: '0.06em', textTransform: 'uppercase', position: 'relative', zIndex: 1 }}>
          {learner.learner_code}
        </span>
        <h1>Hello, {learner.first_name}</h1>
        <p>
          {learner.job_title}
          {learner.school_name ? ` · ${learner.school_name}` : ''}
        </p>
      </section>

      {enrolments.length === 0 ? (
        <Card>
          <EmptyState icon="book" title="No trainings yet">
            Trainings appear here once your registration is confirmed. <Link to="/register">Register for another training</Link>.
          </EmptyState>
        </Card>
      ) : null}

      {active.length > 0 ? <h2>Current trainings</h2> : null}
      {active.map((enrolment) => (
        <TrainingCard key={enrolment.registration_id} enrolment={enrolment} />
      ))}

      {history.length > 0 ? <h2>Training history</h2> : null}
      {history.map((enrolment) => (
        <TrainingCard key={enrolment.registration_id} enrolment={enrolment} />
      ))}
    </>
  );
}

function TrainingCard({ enrolment }) {
  const { cohort } = enrolment;

  return (
    <Link to={`/learn/training/${enrolment.registration_id}`} className="card card-pad stack" style={{ textDecoration: 'none', color: 'inherit' }}>
      <div className="row-between">
        <StatusBadge status={enrolment.status} />
        <span className="mono small muted">{cohort.cohort_code}</span>
      </div>
      <div className="stack-sm" style={{ gap: 4 }}>
        <h3>{cohort.title}</h3>
        <span className="small muted row" style={{ gap: 6 }}>
          <Icon name="calendar" size={15} />
          {formatDateRange(cohort.start_date, cohort.end_date)}
          {cohort.venue_name ? ` · ${cohort.venue_name}` : ''}
        </span>
      </div>
      <div className="stack-sm" style={{ gap: 6 }}>
        <div className="row-between small">
          <span className="muted">Progress</span>
          <span className="strong">{enrolment.progress_pct}%</span>
        </div>
        <ProgressBar value={enrolment.progress_pct} tone={enrolment.status === 'completed' ? 'green' : 'amber'} label="Training progress" />
      </div>
      {enrolment.next_step ? (
        <div className="row" style={{ gap: 8, color: 'var(--primary)', fontWeight: 600 }}>
          <Icon name={enrolment.next_step.key === 'certificate' ? 'award' : 'arrowRight'} size={18} />
          {enrolment.next_step.label}
        </div>
      ) : null}
    </Link>
  );
}
