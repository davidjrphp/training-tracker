import { Icon } from '../../shared/ui/index.jsx';

const LIKERT = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];

export function isAnswered(value) {
  return !(value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0));
}

/** Renders one question for learners (no answer key). */
export function QuestionInput({ question, value, onChange, index, missing }) {
  const type = question.question_type;
  const name = `q-${question.id}`;

  return (
    <fieldset className={`card question ${missing ? 'missing' : ''}`} id={name} style={{ margin: 0 }}>
      <legend className="sr-only">Question {index + 1}</legend>
      <div className="question-meta">
        <span className="badge badge-navy no-dot">
          {index + 1}
        </span>
        {question.section_label ? <span className="badge badge-sky no-dot">{question.section_label}</span> : null}
        {type === 'multi_choice' ? <span className="badge badge-amber no-dot">Select all that apply</span> : null}
        {!question.is_required ? <span className="badge no-dot">Optional</span> : null}
      </div>
      <div className="question-text">{question.question_text}</div>

      {type === 'single_choice' || type === 'boolean' ? (
        <div className="choices" role="radiogroup">
          {question.options.map((option) => (
            <label key={option.value} className={`choice ${value === option.value ? 'selected' : ''}`}>
              <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
              {option.label}
            </label>
          ))}
        </div>
      ) : null}

      {type === 'multi_choice' ? (
        <div className="choices">
          {question.options.map((option) => {
            const selected = Array.isArray(value) && value.includes(option.value);

            return (
              <label key={option.value} className={`choice ${selected ? 'selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(event) => {
                    const current = Array.isArray(value) ? value : [];
                    onChange(event.target.checked ? [...current, option.value] : current.filter((item) => item !== option.value));
                  }}
                />
                {option.label}
              </label>
            );
          })}
        </div>
      ) : null}

      {type === 'short_answer' ? (
        <input className="input" placeholder="Type your answer" value={value ?? ''} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      ) : null}

      {type === 'text' ? <textarea className="textarea" rows={3} placeholder="Your feedback" value={value ?? ''} onChange={(e) => onChange(e.target.value)} maxLength={4000} /> : null}

      {type === 'likert' ? (
        <div className="scale" role="radiogroup">
          {[1, 2, 3, 4, 5].map((score) => (
            <button key={score} type="button" role="radio" aria-checked={String(value) === String(score)} aria-pressed={String(value) === String(score)} onClick={() => onChange(String(score))}>
              <strong>{score}</strong>
              {LIKERT[score - 1]}
            </button>
          ))}
        </div>
      ) : null}

      {type === 'stars' ? (
        <div className="star-input" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((score) => (
            <button
              key={score}
              type="button"
              role="radio"
              aria-checked={String(value) === String(score)}
              aria-label={`${score} star${score === 1 ? '' : 's'}`}
              className={Number(value) >= score ? 'on' : ''}
              onClick={() => onChange(String(score))}
            >
              <Icon name="star" filled={Number(value) >= score} />
            </button>
          ))}
        </div>
      ) : null}

      {missing ? <span className="field-error">Please answer this question.</span> : null}
    </fieldset>
  );
}
