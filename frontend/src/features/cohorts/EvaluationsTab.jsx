import { api, downloadExport } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { Avatar, Button, Card, EmptyState, ErrorState, Icon, Loading, Notice, useToast } from '../../shared/ui/index.jsx';

// Diverging 1-5 scale: two hues with a neutral grey midpoint.
const SCALE_COLORS = ['#c63434', '#e8846b', '#a3adbd', '#5aa9d6', '#1f56b0'];
const SCALE_LABELS = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];

function Stars({ value }) {
  return (
    <span className="stars" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" filled={value >= n - 0.25} style={{ opacity: value >= n - 0.75 ? 1 : 0.25 }} />
      ))}
    </span>
  );
}

function Summary({ summary }) {
  if (!summary.enough_responses) {
    return (
      <Notice tone="info" title={`${summary.responses} response${summary.responses === 1 ? '' : 's'} so far`}>
        Details appear once at least 3 learners have responded, so that no individual can be identified.
      </Notice>
    );
  }

  const ratingQuestions = summary.questions.filter((q) => q.type === 'likert');
  const otherQuestions = summary.questions.filter((q) => q.type !== 'likert');

  return (
    <div className="stack">
      <div className="row-wrap" style={{ gap: 24 }}>
        {summary.overall?.stars ? (
          <div className="stack-sm" style={{ gap: 2 }}>
            <span className="kicker">Overall rating</span>
            <div className="row">
              <span className="kpi-value">{summary.overall.stars.toFixed(1)}</span>
              <Stars value={summary.overall.stars} />
            </div>
          </div>
        ) : null}
        {summary.overall?.likert_average ? (
          <div className="stack-sm" style={{ gap: 2 }}>
            <span className="kicker">Average agreement</span>
            <span className="kpi-value">
              {summary.overall.likert_average.toFixed(2)}
              <small>/ 5</small>
            </span>
          </div>
        ) : null}
        <div className="stack-sm" style={{ gap: 2 }}>
          <span className="kicker">Responses</span>
          <span className="kpi-value">{summary.responses}</span>
        </div>
      </div>

      {summary.sections.length > 0 ? (
        <div className="row-wrap">
          {summary.sections.map((section) => (
            <span key={section.section} className="chip">
              {section.section}: <strong>{section.average.toFixed(2)}</strong>
            </span>
          ))}
        </div>
      ) : null}

      {ratingQuestions.length > 0 ? (
        <div>
          <div className="chart-legend" style={{ marginBottom: 8 }}>
            {SCALE_LABELS.map((label, index) => (
              <span key={label}>
                <i style={{ background: SCALE_COLORS[index] }} />
                {label}
              </span>
            ))}
          </div>
          {ratingQuestions.map((question) => {
            const total = question.distribution.reduce((sum, d) => sum + d.count, 0) || 1;

            return (
              <div className="likert-row" key={question.id}>
                <span>
                  {question.question}
                  <span className="tiny muted"> · {question.section}</span>
                </span>
                <span className="likert-bar" title={question.distribution.map((d) => `${SCALE_LABELS[d.score - 1]}: ${d.count}`).join('\n')}>
                  {question.distribution.map((d) =>
                    d.count > 0 ? <span key={d.score} style={{ width: `${(d.count / total) * 100}%`, background: SCALE_COLORS[d.score - 1], borderRight: '2px solid var(--surface)' }} /> : null
                  )}
                </span>
                <span className="strong right">{question.average?.toFixed(1)}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {otherQuestions.map((question) => (
        <div key={question.id} className="stack-sm">
          <strong className="small">{question.question}</strong>
          {question.options ? (
            <div className="row-wrap">
              {question.options.map((option) => (
                <span key={option.label} className="chip">
                  {option.label}: <strong>{option.count}</strong>
                </span>
              ))}
            </div>
          ) : question.comments ? (
            question.comments.length === 0 ? (
              <span className="small muted">No comments.</span>
            ) : (
              <div className="stack-sm">
                {question.comments.slice(0, 8).map((comment, index) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <div key={index} className="comment">
                    “{comment}”
                  </div>
                ))}
                {question.comments.length > 8 ? <span className="small muted">+{question.comments.length - 8} more in the export</span> : null}
              </div>
            )
          ) : question.type === 'stars' ? (
            <div className="row">
              <Stars value={question.average ?? 0} /> <span className="strong">{question.average?.toFixed(2)}</span>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function EvaluationsTab({ cohort }) {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(() => api.get('/cohorts/evaluations', { id: cohort.id }), [cohort.id]);

  if (loading && !data) {
    return <Loading label="Summarising feedback…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  return (
    <div className="stack">
      <Notice tone="info" title="Feedback is anonymous">
        Learners&apos; completion is recorded on their profile, but responses are stored without names and only shown in aggregate.
      </Notice>

      {data.trainer_evaluations.length === 0 ? (
        <Card>
          <EmptyState icon="star" title="No facilitator evaluations to show" />
        </Card>
      ) : (
        data.trainer_evaluations.map(({ trainer, summary }) => (
          <Card
            key={trainer.id}
            title={
              <span className="row">
                <Avatar name={trainer.name} />
                Trainer evaluation · {trainer.name}
              </span>
            }
            subtitle="Communication, subject mastery, time management and learner engagement"
          >
            <Summary summary={summary} />
          </Card>
        ))
      )}

      {data.training_evaluation ? (
        <Card
          title="Training evaluation"
          subtitle="Curriculum clarity, relevance, materials, venue/logistics and overall satisfaction"
          actions={
            <Button size="sm" icon="download" onClick={() => downloadExport('/exports/evaluations', { cohort_id: cohort.id }).catch((e) => toast.error(e.message))}>
              Export summary
            </Button>
          }
        >
          <Summary summary={data.training_evaluation} />
        </Card>
      ) : null}
    </div>
  );
}
