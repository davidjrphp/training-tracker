import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';
import { STATUS_META, PHASE_META, initials } from '../lib/format.js';

export { Icon };

/* ------------------------------------------------------------------ Button */
export function Button({
  variant = 'default',
  size,
  icon,
  iconRight,
  loading = false,
  block = false,
  className = '',
  children,
  type = 'button',
  ...rest
}) {
  const classes = [
    'btn',
    variant !== 'default' ? `btn-${variant}` : '',
    size ? `btn-${size}` : '',
    block ? 'btn-block' : '',
    !children && icon ? 'btn-icon' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} disabled={loading || rest.disabled} {...rest}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} /> : null}
    </button>
  );
}

/* ------------------------------------------------------------------- Forms */
export function Field({ label, hint, error, required, children, className = '', htmlFor }) {
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      {label ? (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
          {required ? <span className="req" aria-hidden="true">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function TextInput({ label, hint, error, required, className, icon, ...rest }) {
  const id = useId();
  const input = <input id={id} className="input" aria-invalid={Boolean(error)} required={required} {...rest} />;

  return (
    <Field label={label} hint={hint} error={error} required={required} className={className} htmlFor={id}>
      {icon ? (
        <div className="input-icon">
          <Icon name={icon} />
          {input}
        </div>
      ) : (
        input
      )}
    </Field>
  );
}

export function SelectInput({ label, hint, error, required, className, options = [], placeholder, ...rest }) {
  const id = useId();

  return (
    <Field label={label} hint={hint} error={error} required={required} className={className} htmlFor={id}>
      <select id={id} className="select" aria-invalid={Boolean(error)} required={required} {...rest}>
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={String(option.value)} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function TextArea({ label, hint, error, required, className, ...rest }) {
  const id = useId();

  return (
    <Field label={label} hint={hint} error={error} required={required} className={className} htmlFor={id}>
      <textarea id={id} className="textarea" aria-invalid={Boolean(error)} required={required} {...rest} />
    </Field>
  );
}

export function Switch({ label, description, checked, onChange, disabled }) {
  return (
    <label className="switch">
      <span className="switch-text">
        <strong>{label}</strong>
        {description ? <span>{description}</span> : null}
      </span>
      <input type="checkbox" role="switch" checked={Boolean(checked)} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- Containers */
export function Card({ title, subtitle, actions, children, footer, className = '', bodyClassName = 'card-body', padded = true }) {
  return (
    <section className={`card ${className}`}>
      {title || actions ? (
        <header className="card-header">
          <div>
            {title ? <h2>{title}</h2> : null}
            {subtitle ? <p className="card-sub">{subtitle}</p> : null}
          </div>
          {actions ? <div className="row-wrap">{actions}</div> : null}
        </header>
      ) : null}
      {padded ? <div className={bodyClassName}>{children}</div> : children}
      {footer ? <footer className="card-footer">{footer}</footer> : null}
    </section>
  );
}

export function PageHeader({ title, description, actions, breadcrumb }) {
  return (
    <div className="page-header">
      <div>
        {breadcrumb ? <nav className="breadcrumb" aria-label="Breadcrumb">{breadcrumb}</nav> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}

export function Badge({ tone = 'grey', dot = true, children }) {
  return <span className={`badge badge-${tone} ${dot ? '' : 'no-dot'}`}>{children}</span>;
}

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { label: status || '—', tone: 'grey' };

  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function PhaseBadge({ phase }) {
  const meta = PHASE_META[phase] || { label: phase, tone: 'grey' };

  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function Avatar({ name, size }) {
  return (
    <span className={`avatar ${size === 'lg' ? 'avatar-lg' : ''}`} aria-hidden="true">
      {initials(name) || '?'}
    </span>
  );
}

export function KpiCard({ label, value, suffix, note, icon = 'chart', tone, loading }) {
  return (
    <div className="card kpi" data-tone={tone}>
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon">
          <Icon name={icon} />
        </span>
      </div>
      {loading ? (
        <div className="skeleton" style={{ height: 34, width: '60%' }} />
      ) : (
        <div className="kpi-value">
          {value}
          {suffix ? <small>{suffix}</small> : null}
        </div>
      )}
      {note ? <div className="kpi-note">{note}</div> : null}
    </div>
  );
}

export function ProgressBar({ value = 0, tone, label }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));

  return (
    <div className={`progress ${tone || ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Notice({ tone = 'info', title, children }) {
  const icon = tone === 'success' ? 'checkCircle' : tone === 'danger' ? 'xCircle' : tone === 'warning' ? 'alert' : 'info';

  return (
    <div className={`notice notice-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon} />
      <div className="stack-sm" style={{ gap: 2 }}>
        {title ? <strong>{title}</strong> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({ icon = 'info', title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} />
      </div>
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <span className="spinner spinner-lg" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <EmptyState icon="alert" title="Something went wrong" action={onRetry ? <Button icon="refresh" onClick={onRetry}>Try again</Button> : null}>
      {error?.message || 'The data could not be loaded.'}
    </EmptyState>
  );
}

export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          className="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon ? <Icon name={tab.icon} size={16} /> : null}
          {tab.label}
          {tab.count !== undefined && tab.count !== null ? <span className="count">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.total_pages <= 1) {
    return pagination ? (
      <div className="pagination">
        <span>
          {pagination.total} record{pagination.total === 1 ? '' : 's'}
        </span>
      </div>
    ) : null;
  }

  const { page, total_pages: totalPages, total, per_page: perPage } = pagination;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);

  return (
    <div className="pagination">
      <span>
        Showing {from}–{to} of {total}
      </span>
      <div className="row">
        <Button size="sm" icon="chevronLeft" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page" />
        <span className="small">
          Page {page} of {totalPages}
        </span>
        <Button size="sm" icon="chevronRight" disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Next page" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Modal */
export function Modal({ open, title, description, onClose, children, footer, size }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previous = document.activeElement;
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };

    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector('input, select, textarea, button:not(.modal-close)')?.focus(), 30);

    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <div className={`modal ${size === 'lg' ? 'modal-lg' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <Button variant="ghost" size="sm" icon="x" className="modal-close" onClick={onClose} aria-label="Close" />
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', tone = 'primary', requireReason, onConfirm, onClose, busy }) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
    }
  }, [open]);

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={tone}
            loading={busy}
            disabled={requireReason && reason.trim().length < 5}
            onClick={() => onConfirm(reason.trim())}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="stack">
        {message ? <p className="muted">{message}</p> : null}
        {requireReason ? (
          <TextArea
            label="Reason (recorded in the audit trail)"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this change is being made…"
          />
        ) : null}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------- Toast */
const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const push = useCallback(
    (message, tone = 'success') => {
      const id = Math.random().toString(36).slice(2);
      setToasts((current) => [...current.slice(-3), { id, message, tone }]);
      setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4500);
    },
    [dismiss]
  );

  const value = useMemo(
    () => ({
      success: (message) => push(message, 'success'),
      error: (message) => push(message, 'error'),
      info: (message) => push(message, 'info'),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            <Icon name={toast.tone === 'error' ? 'alert' : toast.tone === 'info' ? 'info' : 'checkCircle'} />
            <span>{toast.message}</span>
            <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
