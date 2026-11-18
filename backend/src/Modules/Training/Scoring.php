<?php

declare(strict_types=1);

namespace App\Modules\Training;

/**
 * Auto-grading for objective questions (SRS FR-4.3).
 *
 *  single_choice / boolean : selected option must be flagged is_correct
 *  multi_choice            : selected set must equal the correct set (all-or-nothing)
 *  short_answer            : normalised text must match one of metadata.accepted_answers;
 *                            questions without accepted answers are left ungraded
 *
 * Likert, star and free-text questions are never scored.
 */
final class Scoring
{
    public const GRADABLE_TYPES = ['single_choice', 'boolean', 'multi_choice', 'short_answer'];

    /**
     * @param array $question question row with 'options' (list of option rows) and decoded 'metadata'
     * @param mixed $answer   option value, list of option values, or text
     * @return array{score: ?float, max: ?float, is_correct: ?bool}
     */
    public static function grade(array $question, mixed $answer): array
    {
        $type = (string) $question['question_type'];
        $max = $question['max_score'] !== null ? (float) $question['max_score'] : 1.0;

        if (! in_array($type, self::GRADABLE_TYPES, true)) {
            return ['score' => null, 'max' => null, 'is_correct' => null];
        }

        $correctValues = [];

        foreach ($question['options'] ?? [] as $option) {
            if ((int) $option['is_correct'] === 1) {
                $correctValues[] = (string) $option['option_value'];
            }
        }

        switch ($type) {
            case 'single_choice':
            case 'boolean':
                if ($correctValues === []) {
                    return ['score' => null, 'max' => null, 'is_correct' => null];
                }

                $isCorrect = is_scalar($answer) && in_array((string) $answer, $correctValues, true);
                break;

            case 'multi_choice':
                if ($correctValues === []) {
                    return ['score' => null, 'max' => null, 'is_correct' => null];
                }

                $selected = array_values(array_unique(array_map('strval', is_array($answer) ? $answer : [])));
                sort($selected);
                sort($correctValues);
                $isCorrect = $selected === $correctValues;
                break;

            case 'short_answer':
            default:
                $accepted = $question['metadata']['accepted_answers'] ?? [];

                if (! is_array($accepted) || $accepted === []) {
                    return ['score' => null, 'max' => null, 'is_correct' => null];
                }

                $given = self::normaliseText(is_scalar($answer) ? (string) $answer : '');
                $isCorrect = $given !== '' && in_array(
                    $given,
                    array_map(static fn ($value): string => self::normaliseText((string) $value), $accepted),
                    true
                );
                break;
        }

        return ['score' => $isCorrect ? $max : 0.0, 'max' => $max, 'is_correct' => $isCorrect];
    }

    public static function normaliseText(string $value): string
    {
        $value = mb_strtolower(trim($value));
        $value = str_replace('&', ' and ', $value);
        $value = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $value) ?? '';

        return trim(preg_replace('/\s+/', ' ', $value) ?? '');
    }
}
