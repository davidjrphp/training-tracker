import { useEffect, useMemo, useRef, useState } from 'react';

/*
 * Lightweight SVG charts (no chart library - keeps the bundle small for low-bandwidth sites).
 * Palette (validated with the dataviz CVD validator, light + dark): --chart-1..4, assigned in
 * fixed order. Every chart ships a legend (>= 2 series), hover tooltips and a table view.
 */

/** Axis maximum that splits into 4 tidy (integer where possible) steps. */
function niceMax(value) {
  if (!value || value <= 0) {
    return 4;
  }

  const rawStep = value / 4;
  const exponent = 10 ** Math.floor(Math.log10(rawStep));
  const fraction = rawStep / exponent;
  const step = [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((candidate) => fraction <= candidate) * exponent;

  return Math.max(4, Math.ceil(step) * 4);
}

/** Tracks the rendered width of a container so SVG text stays at its true pixel size. */
function useWidth(fallback = 640) {
  const [width, setWidth] = useState(fallback);
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);

    return () => observer.disconnect();
  }, []);

  return [ref, width];
}

/** A bar whose data-end (top) is rounded 4px while the baseline end stays square. */
function barPath(x, y, width, height, radius = 4) {
  if (height <= 0) {
    return '';
  }

  const r = Math.min(radius, width / 2, height);

  return `M${x},${y + height} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height} Z`;
}

export function ChartLegend({ series }) {
  if (series.length < 2) {
    return null;
  }

  return (
    <div className="chart-legend">
      {series.map((item) => (
        <span key={item.key}>
          <i style={{ background: item.color }} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

function Tooltip({ tip }) {
  if (!tip) {
    return null;
  }

  return (
    <div className="chart-tooltip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 240), top: tip.y + 14 }}>
      <strong>{tip.title}</strong>
      {tip.rows.map((row) => (
        <div key={row.label} className="row" style={{ gap: 6 }}>
          <i style={{ width: 8, height: 8, borderRadius: 2, background: row.color, display: 'inline-block' }} />
          <span style={{ opacity: 0.8 }}>{row.label}</span>
          <span className="grow" />
          <b>{row.value}</b>
        </div>
      ))}
    </div>
  );
}

/**
 * Vertical grouped bars.
 * data: [{ label, values: { [seriesKey]: number|null } }]
 */
export function GroupedBarChart({ data, series, height = 260, format = (v) => v, maxValue, ariaLabel, emptyLabel = 'No data for these filters yet.' }) {
  const [tip, setTip] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const [containerRef, width] = useWidth();
  const rotate = data.length * 64 > width;
  const margin = { top: 12, right: 8, bottom: rotate ? 56 : 30, left: 40 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const max = useMemo(() => {
    const values = data.flatMap((row) => series.map((s) => Number(row.values[s.key]) || 0));

    return maxValue ?? niceMax(Math.max(0, ...values));
  }, [data, series, maxValue]);

  const hasData = data.some((row) => series.some((s) => Number(row.values[s.key]) > 0));
  const band = plotW / Math.max(1, data.length);
  const groupPad = Math.min(18, band * 0.22);
  const barGap = 2;
  const barW = Math.max(3, (band - groupPad * 2 - barGap * (series.length - 1)) / series.length);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);

  return (
    <div className="stack-sm" ref={containerRef}>
      <div className="row-between">
        <ChartLegend series={series} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowTable((value) => !value)}>
          {showTable ? 'View chart' : 'View as table'}
        </button>
      </div>

      {showTable ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Category</th>
                {series.map((s) => (
                  <th key={s.key} className="num">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  {series.map((s) => (
                    <td key={s.key} className="num">
                      {row.values[s.key] === null || row.values[s.key] === undefined ? '—' : format(row.values[s.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !hasData ? (
        <div className="empty" style={{ padding: '40px 10px' }}>
          <p>{emptyLabel}</p>
        </div>
      ) : (
        <svg className="chart" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} onMouseLeave={() => setTip(null)}>
          <g className="grid">
            {ticks.map((tick) => {
              const y = margin.top + plotH - (tick / max) * plotH;

              return (
                <g key={tick}>
                  <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} />
                  <text x={margin.left - 8} y={y + 4} textAnchor="end">
                    {format(Math.round(tick * 10) / 10)}
                  </text>
                </g>
              );
            })}
          </g>

          {data.map((row, index) => {
            const x0 = margin.left + index * band;

            return (
              <g key={row.label}>
                {series.map((s, sIndex) => {
                  const value = Number(row.values[s.key]) || 0;
                  const h = (Math.min(value, max) / max) * plotH;
                  const x = x0 + groupPad + sIndex * (barW + barGap);

                  return <path key={s.key} d={barPath(x, margin.top + plotH - h, barW, h)} fill={s.color} />;
                })}
                <text
                  className="axis-label"
                  x={x0 + band / 2}
                  y={margin.top + plotH + 16}
                  textAnchor={rotate ? 'end' : 'middle'}
                  transform={rotate ? `rotate(-28 ${x0 + band / 2} ${margin.top + plotH + 16})` : undefined}
                >
                  {row.label.length > 16 ? `${row.label.slice(0, 15)}…` : row.label}
                </text>
                {/* hit target: the whole category band */}
                <rect
                  x={x0}
                  y={margin.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  onMouseMove={(event) =>
                    setTip({
                      x: event.clientX,
                      y: event.clientY,
                      title: row.label,
                      rows: series.map((s) => ({
                        label: s.label,
                        color: s.color,
                        value: row.values[s.key] === null || row.values[s.key] === undefined ? '—' : format(row.values[s.key]),
                      })),
                    })
                  }
                />
              </g>
            );
          })}
          <line x1={margin.left} x2={width - margin.right} y1={margin.top + plotH} y2={margin.top + plotH} stroke="var(--border-strong)" />
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

/**
 * Horizontal labelled bars for a single measure across categories (e.g. status distribution).
 * items: [{ key, label, value, color }]
 */
export function LabelledBars({ items, total, format = (v) => v }) {
  const sum = total ?? items.reduce((acc, item) => acc + (Number(item.value) || 0), 0);

  return (
    <div className="status-bars">
      {items.map((item) => {
        const pct = sum > 0 ? (Number(item.value) / sum) * 100 : 0;

        return (
          <div className="status-bar-row" key={item.key} title={`${item.label}: ${format(item.value)} (${pct.toFixed(0)}%)`}>
            <span className="row" style={{ gap: 8 }}>
              <i style={{ width: 8, height: 8, borderRadius: 2, background: item.color, display: 'inline-block', flex: 'none' }} />
              {item.label}
            </span>
            <span className="bar">
              <span style={{ width: `${pct}%`, background: item.color }} />
            </span>
            <span className="num strong right">{format(item.value)}</span>
          </div>
        );
      })}
    </div>
  );
}
