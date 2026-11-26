const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const DATE_SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
const DATETIME = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function toDate(value) {
  if (!value) {
    return null;
  }

  // Treat bare YYYY-MM-DD as a local calendar date (avoids timezone day shifts).
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(String(value).replace(' ', 'T'));

  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value, fallback = '—') {
  const date = toDate(value);

  return date ? DATE_FORMAT.format(date) : fallback;
}

export function formatShortDate(value, fallback = '—') {
  const date = toDate(value);

  return date ? DATE_SHORT.format(date) : fallback;
}

export function formatWeekday(value) {
  const date = toDate(value);

  return date ? WEEKDAY.format(date) : '';
}

export function formatDateTime(value, fallback = '—') {
  const date = toDate(value);

  return date ? DATETIME.format(date) : fallback;
}

export function formatDateRange(start, end) {
  if (!start) {
    return '—';
  }

  if (!end || end === start) {
    return formatDate(start);
  }

  const a = toDate(start);
  const b = toDate(end);

  if (a && b && a.getFullYear() === b.getFullYear()) {
    return `${DATE_SHORT.format(a)} – ${DATE_FORMAT.format(b)}`;
  }

  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function formatNumber(value, fallback = '—') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return fallback;
  }

  return Number(value).toLocaleString('en-GB');
}

export function formatPercent(value, digits = 0, fallback = '—') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return fallback;
  }

  return `${Number(value).toFixed(digits).replace(/\.0+$/, '')}%`;
}

export function formatGain(value, fallback = '—') {
  if (value === null || value === undefined) {
    return fallback;
  }

  const number = Number(value);
  const text = Math.abs(number).toFixed(1).replace(/\.0$/, '');

  return `${number >= 0 ? '+' : '−'}${text} pts`;
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export const STATUS_META = {
  not_started: { label: 'Not started', tone: 'grey', color: 'var(--st-neutral)' },
  in_progress: { label: 'In progress', tone: 'sky', color: 'var(--st-progress)' },
  pending_evaluation: { label: 'Pending evaluation', tone: 'amber', color: 'var(--st-warning)' },
  completed: { label: 'Completed', tone: 'green', color: 'var(--st-good)' },
  incomplete: { label: 'Incomplete', tone: 'red', color: 'var(--st-critical)' },
  withdrawn: { label: 'Withdrawn', tone: 'grey', color: 'var(--faint)' },
};

export const PHASE_META = {
  draft: { label: 'Draft', tone: 'grey' },
  upcoming: { label: 'Upcoming', tone: 'violet' },
  ongoing: { label: 'In session', tone: 'amber' },
  past: { label: 'Ended', tone: 'navy' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};

export const ATTENDANCE_META = {
  present: { label: 'Present', short: 'P', tone: 'green' },
  late: { label: 'Late', short: 'L', tone: 'amber' },
  absent: { label: 'Absent', short: 'A', tone: 'red' },
  excused: { label: 'Excused', short: 'E', tone: 'violet' },
  pending: { label: 'Awaiting verification', short: '?', tone: 'sky' },
};

export const QUESTION_TYPE_LABELS = {
  single_choice: 'Multiple choice (one answer)',
  multi_choice: 'Multiple select',
  boolean: 'True / False',
  short_answer: 'Short answer',
  likert: 'Likert scale (1–5)',
  stars: 'Star rating (1–5)',
  text: 'Open-ended text',
};

export const TEMPLATE_KIND_LABELS = {
  knowledge_test: 'Knowledge test',
  prereading_quiz: 'Pre-reading quiz',
  trainer_evaluation: 'Trainer evaluation',
  training_evaluation: 'Training evaluation',
};

export function personaFor(user) {
  const code = user?.role?.code;

  if (code === 'admin' || code === 'coordinator' || code === 'trainer') {
    return code;
  }

  if (code === 'supervisor' || code === 'program_manager') {
    return 'coordinator';
  }

  return null;
}

export const PERSONA_LABELS = {
  admin: 'System Administrator',
  coordinator: 'Training Coordinator / M&E',
  trainer: 'Trainer / Facilitator',
};
