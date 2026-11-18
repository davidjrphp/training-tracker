import { useState } from 'react';
import { api, downloadExport } from '../../shared/lib/api.js';
import { useApi } from '../../shared/lib/hooks.js';
import { QUESTION_TYPE_LABELS, formatGain, formatPercent } from '../../shared/lib/format.js';
import { Button, Card, EmptyState, ErrorState, KpiCard, Loading, ProgressBar, Segmented, useToast } from '../../shared/ui/index.jsx';
import { GroupedBarChart } from '../../shared/ui/charts.jsx';

function average(values) {
  const list = values.filter((value) => value !== null && value !== undefined);

  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}

export function ResultsTab({ cohort }) {
  const toast = useToast();
  const [stage, setStage] = useState('post');
  const { data, loading, error, reload } = useApi(() => api.get('/cohorts/results', { id: cohort.id }), [cohort.id]);

  if (loading && !data) {
    return <Loading label="Analysing test results…" />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={reload} />;
  }

  const learners = data.learners;
  const avgPre = average(learners.map((l) => l.pre_score));
  const avgPost = average(learners.map((l) => l.post_score));
  const avgGain = average(learners.map((l) => l.gain));
  const passed = learners.filter((l) => l.post_score !== null && l.post_score >= data.cohort.pass_mark_pct).length;
  const items = data.items[stage];
  const hardest = [...items].filter((i) => i.pct_correct !== null).sort((a, b) => a.pct_correct - b.pct_correct).slice(0, 3);

  return (
    <div className="stack">
      <div className="grid-4">
        <KpiCard label="Average pre-test" icon="clipboard" value={formatPercent(avgPre, 1)} note={`${learners.filter((l) => l.pre_score !== null).length} learners`} />
        <KpiCard label="Average post-test (best)" icon="target" tone="sky" value={formatPercent(avgPost, 1)} note={`${learners.filter((l) => l.post_score !== null).length} learners`} />
        <KpiCard label="Average knowledge gain" icon="trendingUp" tone="green" value={avgGain === null ? '—' : formatGain(avgGain).replace(' pts', '')} suffix={avgGain === null ? null : 'pts'} note="Post-test % − pre-test %" />
        <KpiCard label="Passed post-test" icon="checkCircle" tone="amber" value={passed} note={`Pass mark ${data.cohort.pass_mark_pct}%`} />
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="Score distribution" subtitle="Number of learners in each score band">
          <GroupedBarChart
            ariaLabel="Pre-test and post-test score distribution"
            data={data.distribution.map((band) => ({ label: `${band.band}%`, values: { pre: band.pre, post: band.post } }))}
            series={[
              { key: 'pre', label: 'Pre-test', color: 'var(--chart-2)' },
              { key: 'post', label: 'Post-test', color: 'var(--chart-1)' },
            ]}
            height={240}
          />
        </Card>
        <Card
          title="Learner scores"
          padded={false}
          subtitle="Sorted by knowledge gain"
          actions={
            <Button size="sm" icon="download" onClick={() => downloadExport('/exports/progress', { cohort_id: cohort.id }).catch((e) => toast.error(e.message))}>
              Export
            </Button>
          }
        >
          {learners.length === 0 ? (
            <EmptyState icon="clipboard" title="No results yet" />
          ) : (
            <div className="table-wrap" style={{ maxHeight: 360 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Learner</th>
                    <th className="num">Pre</th>
                    <th className="num">Post</th>
                    <th className="num">Gain</th>
                  </tr>
                </thead>
                <tbody>
                  {[...learners]
                    .sort((a, b) => (b.gain ?? -999) - (a.gain ?? -999))
                    .map((row) => (
                      <tr key={row.registration_id}>
                        <td>
                          <div className="cell-title">{row.name}</div>
                          <div className="cell-sub mono">{row.learner_code}</div>
                        </td>
                        <td className="num">{formatPercent(row.pre_score)}</td>
                        <td className="num">
                          <span className={row.post_score !== null && row.post_score >= data.cohort.pass_mark_pct ? 'text-success strong' : ''}>{formatPercent(row.post_score)}</span>
                          {row.post_attempts > 1 ? <span className="tiny muted"> ({row.post_attempts} tries)</span> : null}
                        </td>
                        <td className="num nowrap">{row.gain === null ? '—' : formatGain(row.gain)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Item analysis"
        subtitle="Share of learners answering each question correctly. Low scores point to topics that need more teaching time."
        padded={false}
        actions={
          <>
            <Segmented
              label="Test"
              value={stage}
              onChange={setStage}
              options={[
                { value: 'pre', label: 'Pre-test' },
                { value: 'post', label: 'Post-test' },
              ]}
            />
            <Button size="sm" icon="download" onClick={() => downloadExport('/exports/item-analysis', { cohort_id: cohort.id }).catch((e) => toast.error(e.message))}>
              Export
            </Button>
          </>
        }
      >
        {hardest.length > 0 && hardest[0].responses > 0 ? (
          <div className="card-body" style={{ paddingBottom: 0 }}>
            <div className="notice notice-warning">
              <div>
                <strong>Hardest questions: </strong>
                {hardest.map((item) => `Q${item.sequence_no} ${item.section ?? ''} (${formatPercent(item.pct_correct)})`).join(' · ')}
              </div>
            </div>
          </div>
        ) : null}
        {items.length === 0 ? (
          <EmptyState icon="chart" title="No test configured" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Question</th>
                  <th>Type</th>
                  <th className="num">Responses</th>
                  <th style={{ width: 220 }}>% correct</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.question_id}>
                    <td className="muted">{item.sequence_no}</td>
                    <td>
                      <div className="cell-title" style={{ fontWeight: 500 }}>{item.question}</div>
                      <div className="cell-sub">{item.section}</div>
                    </td>
                    <td className="small muted nowrap">{QUESTION_TYPE_LABELS[item.type]}</td>
                    <td className="num">{item.responses}</td>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <div className="grow">
                          <ProgressBar value={item.pct_correct ?? 0} tone={item.pct_correct !== null && item.pct_correct < 50 ? 'amber' : 'green'} label="Percent correct" />
                        </div>
                        <span className="strong small" style={{ width: 42, textAlign: 'right' }}>
                          {formatPercent(item.pct_correct)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
