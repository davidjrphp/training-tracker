<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\Request;
use App\Support\Access;
use PDOException;
use Throwable;

/**
 * Assessment & evaluation template builder (SRS FR-4.1, FR-5.1, FR-5.2) and programme catalogue.
 */
final class AssessmentBuilderService extends BaseService
{
    public const KINDS = ['knowledge_test', 'prereading_quiz', 'trainer_evaluation', 'training_evaluation'];
    /** Kinds that are auto-graded tests (scored, answer key required). */
    public const GRADED_KINDS = ['knowledge_test', 'prereading_quiz'];
    public const TEST_TYPES = ['single_choice', 'multi_choice', 'boolean', 'short_answer'];
    public const EVALUATION_TYPES = ['likert', 'stars', 'single_choice', 'multi_choice', 'text'];

    private const LIKERT = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];

    /** GET /assessments */
    public function list(Request $request): void
    {
        $this->access->require($request, Access::MANAGERS);

        $templates = $this->fetchAll(
            "SELECT t.id, t.code, t.name, t.kind, t.description, t.randomize_questions, t.is_active, t.updated_at,
                    t.program_id, tp.name AS program_name,
                    (SELECT COUNT(*) FROM assessment_questions q WHERE q.template_id = t.id AND q.is_active = 1) AS question_count,
                    (SELECT COUNT(*) FROM assessment_attempts a WHERE a.template_id = t.id AND a.deleted_at IS NULL) AS attempt_count,
                    (SELECT COUNT(*) FROM training_events te
                      WHERE te.deleted_at IS NULL AND t.id IN (te.pre_test_template_id, te.post_test_template_id, te.trainer_eval_template_id, te.training_eval_template_id)
                    ) AS cohort_count
             FROM assessment_templates t
             LEFT JOIN training_programs tp ON tp.id = t.program_id
             WHERE t.kind <> 'legacy'
             ORDER BY t.is_active DESC, FIELD(t.kind, 'knowledge_test', 'prereading_quiz', 'trainer_evaluation', 'training_evaluation'), t.name"
        );

        $programs = $this->fetchAll(
            "SELECT tp.id, tp.code, tp.name, tp.category, tp.description, tp.default_days, tp.default_contact_hours, tp.is_active,
                    (SELECT COUNT(*) FROM training_events te WHERE te.program_id = tp.id AND te.deleted_at IS NULL AND te.cohort_code IS NOT NULL) AS cohort_count
             FROM training_programs tp
             WHERE tp.code NOT IN ('smartcare_level_1', 'smartcare_level_2', 'manager_training', 'ojt', 'deployment')
             ORDER BY tp.is_active DESC, tp.name"
        );

        $this->ok(['templates' => $templates, 'programs' => $programs]);
    }

    /** GET /assessments/show?id= */
    public function show(Request $request): void
    {
        $this->access->require($request, Access::MANAGERS);
        $template = $this->requireTemplate($this->intInput($request, 'id'));

        $this->ok([
            'template' => $template + [
                'attempt_count' => (int) $this->fetchValue('SELECT COUNT(*) FROM assessment_attempts WHERE template_id = :id AND deleted_at IS NULL', ['id' => $template['id']]),
            ],
            'questions' => $this->questions((int) $template['id'], true),
            'allowed_types' => in_array($template['kind'], self::GRADED_KINDS, true) ? self::TEST_TYPES : self::EVALUATION_TYPES,
        ]);
    }

    /** POST /assessments/save  {id?, name, kind, description, instructions, program_id, randomize_questions, is_active} */
    public function saveTemplate(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $id = $this->intInput($request, 'id');
        $existing = $id > 0 ? $this->requireTemplate($id) : null;

        $data = [
            'name' => $request->string('name'),
            'kind' => $existing['kind'] ?? $request->string('kind'),
            'description' => $request->string('description'),
            'instructions' => $request->string('instructions'),
            'program_id' => $this->nullableInt($request->input('program_id')),
            'randomize_questions' => $this->boolValue($request->input('randomize_questions')) ? 1 : 0,
            'is_active' => $this->boolValue($request->input('is_active', true), true) ? 1 : 0,
        ];
        $errors = [];

        if (mb_strlen($data['name']) < 3) {
            $errors['name'] = 'Enter a template name.';
        }

        if (! in_array($data['kind'], self::KINDS, true)) {
            $errors['kind'] = 'Select the template type.';
        }

        $this->failIfErrors($errors);

        $data['description'] = $data['description'] !== '' ? $data['description'] : null;
        $data['instructions'] = $data['instructions'] !== '' ? $data['instructions'] : null;
        $data['category'] = in_array($data['kind'], self::GRADED_KINDS, true) ? 'test' : 'evaluation';
        $data['scoring_method'] = in_array($data['kind'], self::GRADED_KINDS, true) ? 'auto' : 'none';

        if ($existing !== null) {
            $this->execute(
                'UPDATE assessment_templates SET name = :name, description = :description, instructions = :instructions,
                    program_id = :program_id, randomize_questions = :randomize_questions, is_active = :is_active
                 WHERE id = :id',
                array_diff_key($data, array_flip(['kind', 'category', 'scoring_method'])) + ['id' => $id]
            );
        } else {
            $data['code'] = $this->uniqueCode($data['name']);
            $this->execute(
                'INSERT INTO assessment_templates (code, name, category, kind, program_id, description, instructions, scoring_method,
                    randomize_questions, is_active, created_by)
                 VALUES (:code, :name, :category, :kind, :program_id, :description, :instructions, :scoring_method,
                    :randomize_questions, :is_active, :created_by)',
                $data + ['created_by' => (int) $user['id']]
            );
            $id = (int) $this->db->lastInsertId();
        }

        $this->audit->log($request, (int) $user['id'], 'assessment_template', $id, $existing ? 'update' : 'create', $existing, $data);
        $this->ok(['id' => $id], 'Template saved.');
    }

    /** POST /assessments/duplicate  {id} */
    public function duplicate(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $source = $this->requireTemplate($this->intInput($request, 'id'));

        $this->db->beginTransaction();

        try {
            $code = $this->uniqueCode($source['name'] . ' copy');
            $this->execute(
                'INSERT INTO assessment_templates (code, name, category, kind, program_id, description, instructions, scoring_method,
                    randomize_questions, is_active, created_by)
                 SELECT :code, CONCAT(name, \' (copy)\'), category, kind, program_id, description, instructions, scoring_method,
                    randomize_questions, 1, :user FROM assessment_templates WHERE id = :id',
                ['code' => $code, 'user' => (int) $user['id'], 'id' => $source['id']]
            );
            $newId = (int) $this->db->lastInsertId();

            foreach ($this->fetchAll('SELECT * FROM assessment_questions WHERE template_id = :id AND is_active = 1 ORDER BY sequence_no', ['id' => $source['id']]) as $index => $question) {
                $this->execute(
                    'INSERT INTO assessment_questions (template_id, sequence_no, section_label, question_text, question_type, max_score, is_required, is_active, metadata)
                     VALUES (:template, :seq, :section, :text, :type, :max, :required, 1, :metadata)',
                    [
                        'template' => $newId,
                        'seq' => $index + 1,
                        'section' => $question['section_label'],
                        'text' => $question['question_text'],
                        'type' => $question['question_type'],
                        'max' => $question['max_score'],
                        'required' => $question['is_required'],
                        'metadata' => $question['metadata'],
                    ]
                );
                $questionId = (int) $this->db->lastInsertId();
                $this->execute(
                    'INSERT INTO assessment_question_options (question_id, option_value, option_label, score_value, is_correct, sort_order)
                     SELECT :new_id, option_value, option_label, score_value, is_correct, sort_order
                     FROM assessment_question_options WHERE question_id = :old_id',
                    ['new_id' => $questionId, 'old_id' => (int) $question['id']]
                );
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            $this->db->rollBack();

            throw $exception;
        }

        $this->audit->log($request, (int) $user['id'], 'assessment_template', $newId, 'duplicate', null, ['source_id' => $source['id']]);
        $this->ok(['id' => $newId], 'Template duplicated.');
    }

    /**
     * POST /assessments/questions/save
     * {template_id, id?, question_text, question_type, section_label, is_required, max_score,
     *  options: [{label, is_correct}], accepted_answers: [..], correct_boolean: true|false}
     */
    public function saveQuestion(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $template = $this->requireTemplate($this->intInput($request, 'template_id'));
        $id = $this->intInput($request, 'id');
        $isTest = in_array($template['kind'], self::GRADED_KINDS, true);
        $type = $request->string('question_type');
        $text = $request->string('question_text');
        $errors = [];

        $existing = null;

        if ($id > 0) {
            $existing = $this->fetchOne('SELECT * FROM assessment_questions WHERE id = :id AND template_id = :template', ['id' => $id, 'template' => $template['id']]);

            if ($existing === null) {
                $this->notFound('Question');
            }
        }

        if (mb_strlen($text) < 5) {
            $errors['question_text'] = 'Write the question.';
        }

        if (! in_array($type, $isTest ? self::TEST_TYPES : self::EVALUATION_TYPES, true)) {
            $errors['question_type'] = 'Select a supported question type.';
        }

        $options = [];
        $metadata = null;
        $rawOptions = $request->input('options');

        if (in_array($type, ['single_choice', 'multi_choice'], true)) {
            foreach (is_array($rawOptions) ? $rawOptions : [] as $option) {
                $label = is_array($option) && is_string($option['label'] ?? null) ? trim($option['label']) : '';

                if ($label !== '') {
                    $options[] = ['label' => mb_substr($label, 0, 255), 'is_correct' => $isTest && $this->boolValue($option['is_correct'] ?? false) ? 1 : 0];
                }
            }

            $correct = array_sum(array_column($options, 'is_correct'));

            if (count($options) < 2) {
                $errors['options'] = 'Add at least two answer options.';
            } elseif (count($options) > 10) {
                $errors['options'] = 'Use at most ten answer options.';
            } elseif ($isTest && $type === 'single_choice' && $correct !== 1) {
                $errors['options'] = 'Mark exactly one option as the correct answer.';
            } elseif ($isTest && $type === 'multi_choice' && $correct < 1) {
                $errors['options'] = 'Mark every correct option (at least one).';
            }

            $letters = range('a', 'j');

            foreach ($options as $index => &$option) {
                $option['value'] = $letters[$index];
                $option['score'] = null;
            }
            unset($option);
        } elseif ($type === 'boolean') {
            $correctBoolean = $this->boolValue($request->input('correct_boolean'));
            $options = [
                ['value' => 'true', 'label' => 'True', 'is_correct' => $correctBoolean ? 1 : 0, 'score' => null],
                ['value' => 'false', 'label' => 'False', 'is_correct' => $correctBoolean ? 0 : 1, 'score' => null],
            ];
        } elseif ($type === 'short_answer') {
            $accepted = array_values(array_filter(array_map(
                static fn ($value): string => is_string($value) ? trim($value) : '',
                (array) $request->input('accepted_answers', [])
            )));

            if ($accepted === []) {
                $errors['accepted_answers'] = 'Add at least one accepted answer so the question can be auto-graded.';
            }

            $metadata = ['accepted_answers' => $accepted];
        } elseif ($type === 'likert' || $type === 'stars') {
            foreach (range(1, 5) as $score) {
                $options[] = [
                    'value' => (string) $score,
                    'label' => $type === 'likert' ? self::LIKERT[$score - 1] : $score . ($score === 1 ? ' star' : ' stars'),
                    'is_correct' => 0,
                    'score' => $score,
                ];
            }
        }

        $this->failIfErrors($errors);

        $data = [
            'section_label' => $request->string('section_label') ?: null,
            'question_text' => $text,
            'question_type' => $type,
            'max_score' => $isTest ? max(0.5, min(100, (float) $request->input('max_score', 1))) : null,
            'is_required' => $this->boolValue($request->input('is_required', true), true) ? 1 : 0,
            'metadata' => $metadata !== null ? json_encode($metadata, JSON_UNESCAPED_UNICODE) : null,
        ];

        $this->db->beginTransaction();

        try {
            if ($existing !== null) {
                $this->execute(
                    'UPDATE assessment_questions SET section_label = :section_label, question_text = :question_text,
                        question_type = :question_type, max_score = :max_score, is_required = :is_required, metadata = :metadata, is_active = 1
                     WHERE id = :id',
                    $data + ['id' => $id]
                );
            } else {
                $sequence = (int) $this->fetchValue('SELECT COALESCE(MAX(sequence_no), 0) + 1 FROM assessment_questions WHERE template_id = :id', ['id' => $template['id']]);
                $this->execute(
                    'INSERT INTO assessment_questions (template_id, sequence_no, section_label, question_text, question_type, max_score, is_required, is_active, metadata)
                     VALUES (:template_id, :sequence_no, :section_label, :question_text, :question_type, :max_score, :is_required, 1, :metadata)',
                    $data + ['template_id' => $template['id'], 'sequence_no' => $sequence]
                );
                $id = (int) $this->db->lastInsertId();
            }

            $values = array_column($options, 'value');
            $this->execute(
                'DELETE FROM assessment_question_options WHERE question_id = :id'
                . ($values !== [] ? ' AND option_value NOT IN (' . implode(',', array_map(fn ($value) => $this->db->quote($value), $values)) . ')' : ''),
                ['id' => $id]
            );

            foreach ($options as $index => $option) {
                $this->execute(
                    'INSERT INTO assessment_question_options (question_id, option_value, option_label, score_value, is_correct, sort_order)
                     VALUES (:question, :value, :label, :score, :correct, :sort)
                     ON DUPLICATE KEY UPDATE option_label = VALUES(option_label), score_value = VALUES(score_value),
                        is_correct = VALUES(is_correct), sort_order = VALUES(sort_order)',
                    [
                        'question' => $id,
                        'value' => $option['value'],
                        'label' => $option['label'],
                        'score' => $option['score'],
                        'correct' => $option['is_correct'],
                        'sort' => $index + 1,
                    ]
                );
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            $this->db->rollBack();

            throw $exception;
        }

        $this->audit->log($request, (int) $user['id'], 'assessment_question', $id, $existing ? 'update' : 'create', $existing, $data + ['options' => $options]);
        $this->ok(['questions' => $this->questions((int) $template['id'], true)], 'Question saved.');
    }

    /** POST /assessments/questions/delete  {template_id, id} */
    public function deleteQuestion(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $template = $this->requireTemplate($this->intInput($request, 'template_id'));
        $id = $this->intInput($request, 'id');
        $answered = (int) $this->fetchValue('SELECT COUNT(*) FROM assessment_attempt_answers WHERE question_id = :id', ['id' => $id]);

        if ($answered > 0) {
            // Keep answered questions for historical reports; just retire them.
            $this->execute('UPDATE assessment_questions SET is_active = 0 WHERE id = :id AND template_id = :template', ['id' => $id, 'template' => $template['id']]);
        } else {
            $this->execute('DELETE FROM assessment_questions WHERE id = :id AND template_id = :template', ['id' => $id, 'template' => $template['id']]);
        }

        $this->resequence((int) $template['id']);
        $this->audit->log($request, (int) $user['id'], 'assessment_question', $id, $answered > 0 ? 'retire' : 'delete');
        $this->ok(['questions' => $this->questions((int) $template['id'], true)], $answered > 0 ? 'Question retired (kept for past results).' : 'Question deleted.');
    }

    /** POST /assessments/questions/reorder  {template_id, question_ids: [..in order..]} */
    public function reorder(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $template = $this->requireTemplate($this->intInput($request, 'template_id'));
        $ids = array_values(array_map('intval', (array) $request->input('question_ids', [])));
        $this->resequence((int) $template['id'], $ids);
        $this->audit->log($request, (int) $user['id'], 'assessment_template', (int) $template['id'], 'reorder', null, ['question_ids' => $ids]);
        $this->ok(['questions' => $this->questions((int) $template['id'], true)], 'Question order saved.');
    }

    /** POST /programs/save  {id?, name, category, description, default_days, default_contact_hours, is_active} */
    public function saveProgram(Request $request): void
    {
        $user = $this->access->require($request, [Access::ADMIN, Access::COORDINATOR]);
        $id = $this->intInput($request, 'id');
        $data = [
            'name' => $request->string('name'),
            'category' => $request->string('category') ?: null,
            'description' => $request->string('description') ?: null,
            'default_days' => $this->nullableInt($request->input('default_days')),
            'default_contact_hours' => is_numeric($request->input('default_contact_hours')) ? round((float) $request->input('default_contact_hours'), 1) : null,
            'is_active' => $this->boolValue($request->input('is_active', true), true) ? 1 : 0,
        ];

        if (mb_strlen($data['name']) < 4) {
            $this->failIfErrors(['name' => 'Enter the programme name.']);
        }

        try {
            if ($id > 0) {
                $this->execute(
                    'UPDATE training_programs SET name = :name, category = :category, description = :description,
                        default_days = :default_days, default_contact_hours = :default_contact_hours, is_active = :is_active WHERE id = :id',
                    $data + ['id' => $id]
                );
            } else {
                $data['code'] = $this->uniqueProgramCode($data['name']);
                $this->execute(
                    'INSERT INTO training_programs (code, name, category, description, default_days, default_contact_hours, is_active)
                     VALUES (:code, :name, :category, :description, :default_days, :default_contact_hours, :is_active)',
                    $data
                );
                $id = (int) $this->db->lastInsertId();
            }
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                $this->failIfErrors(['name' => 'A programme with this name already exists.']);
            }

            throw $exception;
        }

        $this->audit->log($request, (int) $user['id'], 'training_program', $id, 'save', null, $data);
        $this->ok(['id' => $id], 'Programme saved.');
    }

    /**
     * Questions with options. $withAnswerKey = false strips is_correct / accepted answers (learner view).
     */
    public function questions(int $templateId, bool $withAnswerKey, bool $activeOnly = true): array
    {
        $questions = $this->fetchAll(
            'SELECT id, sequence_no, section_label, question_text, question_type, max_score, is_required, is_active, metadata
             FROM assessment_questions WHERE template_id = :id' . ($activeOnly ? ' AND is_active = 1' : '') . '
             ORDER BY sequence_no',
            ['id' => $templateId]
        );

        if ($questions === []) {
            return [];
        }

        $options = [];

        foreach ($this->fetchAll(
            'SELECT id, question_id, option_value, option_label, score_value, is_correct, sort_order
             FROM assessment_question_options
             WHERE question_id IN (' . implode(',', array_map(static fn (array $q): int => (int) $q['id'], $questions)) . ')
             ORDER BY sort_order, id'
        ) as $option) {
            $options[(int) $option['question_id']][] = $option;
        }

        return array_map(static function (array $question) use ($options, $withAnswerKey): array {
            $metadata = $question['metadata'] !== null ? (json_decode((string) $question['metadata'], true) ?: []) : [];
            $result = [
                'id' => (int) $question['id'],
                'sequence_no' => (int) $question['sequence_no'],
                'section_label' => $question['section_label'],
                'question_text' => $question['question_text'],
                'question_type' => $question['question_type'],
                'max_score' => $question['max_score'] !== null ? (float) $question['max_score'] : null,
                'is_required' => (int) $question['is_required'] === 1,
                'options' => array_map(static function (array $option) use ($withAnswerKey): array {
                    $item = [
                        'id' => (int) $option['id'],
                        'value' => $option['option_value'],
                        'label' => $option['option_label'],
                    ];

                    if ($withAnswerKey) {
                        $item['is_correct'] = (int) $option['is_correct'] === 1;
                    }

                    return $item;
                }, $options[(int) $question['id']] ?? []),
            ];

            if ($withAnswerKey) {
                $result['accepted_answers'] = $metadata['accepted_answers'] ?? [];
            }

            return $result;
        }, $questions);
    }

    /**
     * Raw question rows with options + decoded metadata (for grading).
     */
    public function gradingQuestions(int $templateId): array
    {
        $rows = [];

        foreach ($this->questions($templateId, true) as $question) {
            $rows[$question['id']] = [
                'id' => $question['id'],
                'question_type' => $question['question_type'],
                'max_score' => $question['max_score'],
                'is_required' => $question['is_required'],
                'metadata' => ['accepted_answers' => $question['accepted_answers'] ?? []],
                'options' => array_map(static fn (array $option): array => [
                    'id' => $option['id'],
                    'option_value' => $option['value'],
                    'is_correct' => $option['is_correct'] ? 1 : 0,
                ], $question['options']),
            ];
        }

        return $rows;
    }

    private function requireTemplate(int $id): array
    {
        $template = $this->fetchOne(
            "SELECT t.id, t.code, t.name, t.kind, t.description, t.instructions, t.program_id, t.randomize_questions, t.is_active,
                    tp.name AS program_name
             FROM assessment_templates t LEFT JOIN training_programs tp ON tp.id = t.program_id
             WHERE t.id = :id AND t.kind <> 'legacy'",
            ['id' => $id]
        );

        if ($template === null) {
            $this->notFound('Template');
        }

        $template['id'] = (int) $template['id'];
        $template['randomize_questions'] = (int) $template['randomize_questions'] === 1;
        $template['is_active'] = (int) $template['is_active'] === 1;

        return $template;
    }

    /**
     * @param list<int>|null $orderedIds
     */
    private function resequence(int $templateId, ?array $orderedIds = null): void
    {
        $current = array_map('intval', array_column($this->fetchAll(
            'SELECT id FROM assessment_questions WHERE template_id = :id ORDER BY is_active DESC, sequence_no',
            ['id' => $templateId]
        ), 'id'));

        if ($orderedIds !== null) {
            $orderedIds = array_values(array_intersect($orderedIds, $current));
            $current = array_merge($orderedIds, array_values(array_diff($current, $orderedIds)));
        }

        $this->execute('UPDATE assessment_questions SET sequence_no = sequence_no + 10000 WHERE template_id = :id', ['id' => $templateId]);

        foreach ($current as $index => $questionId) {
            $this->execute('UPDATE assessment_questions SET sequence_no = :seq WHERE id = :id', ['seq' => $index + 1, 'id' => $questionId]);
        }
    }

    private function uniqueCode(string $name): string
    {
        $base = trim(preg_replace('/[^a-z0-9]+/', '_', strtolower($name)) ?? 'template', '_') ?: 'template';
        $base = substr($base, 0, 50);
        $candidate = $base;
        $suffix = 1;

        while ($this->fetchValue('SELECT id FROM assessment_templates WHERE code = :code', ['code' => $candidate]) !== null) {
            $candidate = substr($base, 0, 54) . '_' . (++$suffix);
        }

        return $candidate;
    }

    private function uniqueProgramCode(string $name): string
    {
        $base = substr(trim(preg_replace('/[^a-z0-9]+/', '_', strtolower($name)) ?? 'programme', '_') ?: 'programme', 0, 44);
        $candidate = $base;
        $suffix = 1;

        while ($this->fetchValue('SELECT id FROM training_programs WHERE code = :code', ['code' => $candidate]) !== null) {
            $candidate = $base . '_' . (++$suffix);
        }

        return $candidate;
    }
}
