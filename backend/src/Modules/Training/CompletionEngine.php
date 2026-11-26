<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Support\IntegrationEvents;
use DateTimeImmutable;
use PDO;

/**
 * Computes every learner's milestone ledger and training status for a cohort
 * (SRS FR-1.2, FR-1.3, FR-3.3, FR-4.4, FR-6.1) and issues certificates automatically
 * the moment all mandatory completion rules are satisfied.
 *
 * Status values: not_started | in_progress | pending_evaluation | completed | incomplete | withdrawn
 */
final class CompletionEngine
{
    public const STATUSES = ['not_started', 'in_progress', 'pending_evaluation', 'completed', 'incomplete', 'withdrawn'];

    private DateTimeImmutable $now;

    public function __construct(
        private readonly PDO $db,
        ?DateTimeImmutable $now = null,
    ) {
        $this->now = $now ?? new DateTimeImmutable('now');
    }

    /**
     * Evaluates (and persists status / certificates for) every enrolment in a cohort.
     *
     * @return array<int, array> ledger keyed by training_registration_id
     */
    public function refreshCohort(int $cohortId, ?array $onlyRegistrationIds = null): array
    {
        $cohort = $this->fetchCohort($cohortId);

        if ($cohort === null) {
            return [];
        }

        $ledgers = $this->evaluate($cohort, $onlyRegistrationIds);
        $this->persist($cohort, $ledgers);

        return $ledgers;
    }

    public function refreshRegistration(int $registrationId): ?array
    {
        $statement = $this->db->prepare('SELECT training_event_id FROM training_registrations WHERE id = :id AND deleted_at IS NULL');
        $statement->execute(['id' => $registrationId]);
        $cohortId = $statement->fetchColumn();

        if ($cohortId === false) {
            return null;
        }

        $ledgers = $this->refreshCohort((int) $cohortId, [$registrationId]);

        return $ledgers[$registrationId] ?? null;
    }

    /**
     * Refreshes every non-cancelled cohort (used before dashboard aggregation so time-based
     * transitions such as "cohort ended -> incomplete" are reflected).
     *
     * @param list<int>|null $cohortIds
     */
    public function refreshMany(?array $cohortIds = null): void
    {
        if ($cohortIds === null) {
            $cohortIds = array_map(
                'intval',
                $this->db->query(
                    "SELECT id FROM training_events
                     WHERE deleted_at IS NULL AND cohort_code IS NOT NULL AND status <> 'cancelled'"
                )->fetchAll(PDO::FETCH_COLUMN) ?: []
            );
        }

        foreach ($cohortIds as $cohortId) {
            $this->refreshCohort((int) $cohortId);
        }
    }

    public function fetchCohort(int $cohortId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT te.*, tp.name AS program_name
             FROM training_events te
             INNER JOIN training_programs tp ON tp.id = te.program_id
             WHERE te.id = :id AND te.deleted_at IS NULL'
        );
        $statement->execute(['id' => $cohortId]);
        $cohort = $statement->fetch();

        return $cohort ?: null;
    }

    /**
     * @return array<int, array>
     */
    public function evaluate(array $cohort, ?array $onlyRegistrationIds = null): array
    {
        $cohortId = (int) $cohort['id'];
        $today = $this->now->format('Y-m-d');
        $days = $this->fetchDays($cohortId);
        $dayCount = count($days);
        $dayByDate = [];

        foreach ($days as $day) {
            $dayByDate[$day['session_date']] = (int) $day['day_number'];
        }

        $firstDay = $days[0]['session_date'] ?? $cohort['start_date'];
        $finalDay = $days[$dayCount - 1]['session_date'] ?? ($cohort['end_date'] ?: $cohort['start_date']);
        $daysElapsed = count(array_filter($days, static fn (array $day): bool => $day['session_date'] <= $today));
        $day1Start = new DateTimeImmutable($firstDay . ' ' . ($cohort['daily_start_time'] ?: '08:00:00'));
        $cohortEnded = $today > $finalDay;
        $cohortClosed = in_array($cohort['status'], ['completed', 'cancelled'], true);
        $cohortOpen = ! in_array($cohort['status'], ['draft', 'cancelled'], true);

        $resources = $this->fetchAll('SELECT id, is_mandatory FROM cohort_resources WHERE training_event_id = :id', ['id' => $cohortId]);
        $resourceCount = count($resources);
        $trainerIds = array_map('intval', $this->fetchColumn(
            'SELECT user_id FROM training_event_trainers WHERE training_event_id = :id ORDER BY is_lead DESC, id',
            ['id' => $cohortId]
        ));

        $registrations = $this->fetchAll(
            'SELECT id, participant_id, registration_status, prereading_acknowledged_at, completion_status, completed_at
             FROM training_registrations
             WHERE training_event_id = :id AND deleted_at IS NULL
             ORDER BY id',
            ['id' => $cohortId]
        );

        if ($onlyRegistrationIds !== null) {
            $only = array_flip(array_map('intval', $onlyRegistrationIds));
            $registrations = array_values(array_filter(
                $registrations,
                static fn (array $row): bool => isset($only[(int) $row['id']])
            ));
        }

        $opens = $this->groupCount(
            'SELECT ral.training_registration_id AS reg_id, COUNT(*) AS total
             FROM resource_access_logs ral
             INNER JOIN cohort_resources cr ON cr.id = ral.resource_id
             WHERE cr.training_event_id = :id
             GROUP BY ral.training_registration_id',
            $cohortId
        );
        $mandatoryOpens = $this->groupCount(
            'SELECT ral.training_registration_id AS reg_id, COUNT(*) AS total
             FROM resource_access_logs ral
             INNER JOIN cohort_resources cr ON cr.id = ral.resource_id
             WHERE cr.training_event_id = :id AND cr.is_mandatory = 1
             GROUP BY ral.training_registration_id',
            $cohortId
        );
        $mandatoryTotal = count(array_filter($resources, static fn (array $r): bool => (int) $r['is_mandatory'] === 1));
        $hasQuiz = ($cohort['prereading_quiz_template_id'] ?? null) !== null;

        $attendance = [];

        foreach ($this->fetchAll(
            'SELECT ar.training_registration_id AS reg_id, ar.attendance_date, ar.attendance_status, ar.verification_status
             FROM attendance_records ar
             INNER JOIN training_registrations tr ON tr.id = ar.training_registration_id
             WHERE tr.training_event_id = :id',
            ['id' => $cohortId]
        ) as $row) {
            $dayNumber = $dayByDate[$row['attendance_date']] ?? null;

            if ($dayNumber === null) {
                continue;
            }

            $attendance[(int) $row['reg_id']][$dayNumber] = $row['verification_status'] === 'verified'
                ? $row['attendance_status']
                : ($row['verification_status'] === 'pending' ? 'pending' : 'absent');
        }

        $attempts = [];

        foreach ($this->fetchAll(
            "SELECT training_registration_id AS reg_id, stage, attempt_number, percentage_score, submitted_at
             FROM assessment_attempts
             WHERE training_event_id = :id
               AND training_registration_id IS NOT NULL
               AND stage IN ('pre', 'post', 'prereading')
               AND status = 'submitted'
               AND deleted_at IS NULL
             ORDER BY attempt_number",
            ['id' => $cohortId]
        ) as $row) {
            $attempts[(int) $row['reg_id']][$row['stage']][] = $row;
        }

        $receipts = [];

        foreach ($this->fetchAll(
            'SELECT er.training_registration_id AS reg_id, er.evaluation_type, er.subject_user_id
             FROM evaluation_receipts er
             INNER JOIN training_registrations tr ON tr.id = er.training_registration_id
             WHERE tr.training_event_id = :id',
            ['id' => $cohortId]
        ) as $row) {
            $receipts[(int) $row['reg_id']][$row['evaluation_type']][] = (int) $row['subject_user_id'];
        }

        $certificates = [];

        foreach ($this->fetchAll(
            'SELECT c.training_registration_id AS reg_id, c.serial_number, c.issued_at, c.revoked_at
             FROM certificates c
             INNER JOIN training_registrations tr ON tr.id = c.training_registration_id
             WHERE tr.training_event_id = :id',
            ['id' => $cohortId]
        ) as $row) {
            $certificates[(int) $row['reg_id']] = $row;
        }

        $minAttendance = (int) $cohort['min_attendance_pct'];
        $passMark = (float) $cohort['pass_mark_pct'];
        $maxPostAttempts = max(1, (int) $cohort['max_post_attempts']);
        $prereadingRequired = (int) $cohort['require_prereading'] === 1 && $resourceCount > 0;
        $evaluationsRequired = (int) $cohort['require_evaluations'] === 1;
        $hasPre = $cohort['pre_test_template_id'] !== null;
        $hasPost = $cohort['post_test_template_id'] !== null;
        $hasTrainerEval = $cohort['trainer_eval_template_id'] !== null && $trainerIds !== [];
        $hasTrainingEval = $cohort['training_eval_template_id'] !== null;

        $ledgers = [];

        foreach ($registrations as $registration) {
            $regId = (int) $registration['id'];
            $withdrawn = $registration['registration_status'] === 'cancelled';

            // Pre-reading -------------------------------------------------------
            // Learners download every mandatory item, then confirm by submitting the short
            // pre-reading quiz (completion confirms, whatever the score). Cohorts without a quiz
            // fall back to the "I confirm I have reviewed" acknowledgement.
            $opened = $opens[$regId] ?? 0;
            $mandatoryOpened = min($mandatoryTotal, $mandatoryOpens[$regId] ?? 0);
            $downloadsDone = $mandatoryOpened >= $mandatoryTotal;
            $quizAttempt = $attempts[$regId]['prereading'][0] ?? null;
            $acknowledged = $registration['prereading_acknowledged_at'] !== null || $quizAttempt !== null;
            $prereadingDone = ! $prereadingRequired || $acknowledged;
            $prereading = [
                'required' => $prereadingRequired,
                'state' => $resourceCount === 0 ? 'not_required' : ($acknowledged ? 'done' : 'pending'),
                'acknowledged_at' => $registration['prereading_acknowledged_at'] ?? ($quizAttempt['submitted_at'] ?? null),
                'opened' => $opened,
                'total' => $resourceCount,
                'mandatory_opened' => $mandatoryOpened,
                'mandatory_total' => $mandatoryTotal,
                'quiz_state' => ! $hasQuiz || $resourceCount === 0
                    ? 'not_configured'
                    : ($quizAttempt !== null ? 'done' : (! $cohortOpen || $withdrawn ? 'locked' : ($downloadsDone ? 'available' : 'locked'))),
                'quiz_score' => $quizAttempt !== null ? (float) $quizAttempt['percentage_score'] : null,
                'quiz_submitted_at' => $quizAttempt['submitted_at'] ?? null,
            ];

            // Attendance --------------------------------------------------------
            $byDay = [];
            $attended = 0;
            $pending = 0;

            foreach ($days as $day) {
                $dayNumber = (int) $day['day_number'];
                $status = $attendance[$regId][$dayNumber] ?? null;
                $byDay[$dayNumber] = $status;

                if ($status === 'present' || $status === 'late') {
                    $attended++;
                } elseif ($status === 'pending') {
                    $pending++;
                }
            }

            $attendancePct = $dayCount > 0 ? round(($attended / $dayCount) * 100, 1) : 0.0;
            $attendanceMet = $dayCount > 0 && $attendancePct >= $minAttendance;
            $attendanceLedger = [
                'days_total' => $dayCount,
                'days_elapsed' => $daysElapsed,
                'days_attended' => $attended,
                'days_pending_verification' => $pending,
                'pct' => $attendancePct,
                'required_pct' => $minAttendance,
                'met' => $attendanceMet,
                'by_day' => $byDay,
            ];

            // Pre-test ----------------------------------------------------------
            $preAttempts = $attempts[$regId]['pre'] ?? [];
            $preScore = $preAttempts !== [] ? (float) $preAttempts[0]['percentage_score'] : null;

            if (! $hasPre) {
                $preState = 'not_configured';
            } elseif ($preAttempts !== []) {
                $preState = 'done';
            } elseif (! $cohortOpen || $withdrawn) {
                $preState = 'locked';
            } elseif ((int) $cohort['lock_pretest_on_day1'] === 1 && $this->now >= $day1Start) {
                $preState = 'closed';
            } else {
                $preState = 'available';
            }

            $preTest = [
                'state' => $preState,
                'score_pct' => $preScore,
                'submitted_at' => $preAttempts[0]['submitted_at'] ?? null,
                'closes_at' => (int) $cohort['lock_pretest_on_day1'] === 1 ? $day1Start->format('Y-m-d H:i:s') : null,
            ];

            // Post-test ---------------------------------------------------------
            $postAttempts = $attempts[$regId]['post'] ?? [];
            $attemptsUsed = count($postAttempts);
            $bestPost = null;

            foreach ($postAttempts as $attempt) {
                $score = (float) $attempt['percentage_score'];
                $bestPost = $bestPost === null ? $score : max($bestPost, $score);
            }

            $postPassed = $bestPost !== null && $bestPost >= $passMark;
            $postLockReason = null;

            if (! $hasPost) {
                $postState = 'not_configured';
            } elseif ($postPassed) {
                $postState = 'passed';
            } elseif ($attemptsUsed >= $maxPostAttempts) {
                $postState = 'failed';
            } else {
                if (! $cohortOpen || $withdrawn) {
                    $postLockReason = 'This cohort is not open for assessments.';
                } elseif ($today < $finalDay) {
                    $postLockReason = 'Opens on the final training day (' . date('j M Y', (int) strtotime($finalDay)) . ').';
                } elseif (! $attendanceMet) {
                    $postLockReason = sprintf(
                        'Requires at least %d%% attendance (you have %s%%).',
                        $minAttendance,
                        rtrim(rtrim(number_format($attendancePct, 1), '0'), '.')
                    );
                }

                $postState = $postLockReason !== null ? 'locked' : ($attemptsUsed > 0 ? 'retake_available' : 'available');
            }

            $postTest = [
                'state' => $postState,
                'attempts_used' => $attemptsUsed,
                'attempts_max' => $maxPostAttempts,
                'best_pct' => $bestPost,
                'pass_mark' => $passMark,
                'lock_reason' => $postLockReason,
            ];

            // Evaluations (unlock once the post-test is passed - SRS journey step 5)
            $evaluationsUnlocked = $hasPost ? $postPassed : ($today >= $finalDay);
            $trainerDone = array_values(array_intersect($trainerIds, $receipts[$regId]['trainer'] ?? []));
            $trainerEvalDone = ! $hasTrainerEval || count($trainerDone) >= count($trainerIds);
            $trainingEvalDone = ! $hasTrainingEval || ! empty($receipts[$regId]['training']);

            $trainerEval = [
                'state' => ! $hasTrainerEval ? 'not_required' : ($trainerEvalDone ? 'done' : ($evaluationsUnlocked && ! $withdrawn ? 'available' : 'locked')),
                'required' => count($trainerIds),
                'completed' => count($trainerDone),
                'completed_trainer_ids' => $trainerDone,
                'mandatory' => $evaluationsRequired,
            ];
            $trainingEval = [
                'state' => ! $hasTrainingEval ? 'not_required' : ($trainingEvalDone ? 'done' : ($evaluationsUnlocked && ! $withdrawn ? 'available' : 'locked')),
                'mandatory' => $evaluationsRequired,
            ];
            $evaluationsDone = ! $evaluationsRequired || ($trainerEvalDone && $trainingEvalDone);

            // Certificate gate (FR-6.1) ------------------------------------------
            $eligible = ! $withdrawn
                && $prereadingDone
                && $attendanceMet
                && (! $hasPost || $postPassed)
                && ($hasPost || $today >= $finalDay)
                && $evaluationsDone;

            $certificateRow = $certificates[$regId] ?? null;
            $certificate = [
                'state' => $certificateRow !== null
                    ? ($certificateRow['revoked_at'] !== null ? 'revoked' : 'issued')
                    : ($eligible ? 'eligible' : 'locked'),
                'serial_number' => $certificateRow['serial_number'] ?? null,
                'issued_at' => $certificateRow['issued_at'] ?? null,
            ];

            // Status (FR-1.3) ----------------------------------------------------
            $anyActivity = $acknowledged || $opened > 0 || $attended > 0 || $pending > 0 || $preAttempts !== [] || $postAttempts !== [];
            $postGateSatisfied = $hasPost ? $postPassed : $today >= $finalDay;

            if ($withdrawn) {
                $status = 'withdrawn';
            } elseif ($eligible) {
                $status = 'completed';
            } elseif ($cohortClosed || ($cohortEnded && (! $attendanceMet || $postState === 'failed'))) {
                $status = 'incomplete';
            } elseif ($postGateSatisfied && $attendanceMet && $prereadingDone && ! $evaluationsDone) {
                $status = 'pending_evaluation';
            } elseif (! $anyActivity) {
                $status = 'not_started';
            } else {
                $status = 'in_progress';
            }

            $knowledgeGain = $preScore !== null && $bestPost !== null ? round($bestPost - $preScore, 1) : null;

            $ledgers[$regId] = [
                'registration_id' => $regId,
                'participant_id' => (int) $registration['participant_id'],
                'status' => $status,
                'eligible_for_certificate' => $eligible,
                'knowledge_gain' => $knowledgeGain,
                'milestones' => [
                    'prereading' => $prereading,
                    'attendance' => $attendanceLedger,
                    'pre_test' => $preTest,
                    'post_test' => $postTest,
                    'trainer_eval' => $trainerEval,
                    'training_eval' => $trainingEval,
                    'certificate' => $certificate,
                ],
                '_previous_status' => $registration['completion_status'],
            ];
        }

        return $ledgers;
    }

    private function persist(array $cohort, array &$ledgers): void
    {
        $events = new IntegrationEvents($this->db);
        $update = $this->db->prepare(
            'UPDATE training_registrations
             SET completion_status = :status,
                 completed_at = CASE WHEN :is_completed = 1 THEN COALESCE(completed_at, CURRENT_TIMESTAMP) ELSE NULL END,
                 registration_status = CASE
                     WHEN registration_status = \'cancelled\' THEN registration_status
                     WHEN :is_completed_status = 1 THEN \'completed\'
                     ELSE registration_status
                 END
             WHERE id = :id'
        );

        foreach ($ledgers as $regId => &$ledger) {
            $isCompleted = $ledger['status'] === 'completed';

            if ($ledger['eligible_for_certificate'] && $ledger['milestones']['certificate']['state'] === 'eligible') {
                $certificate = $this->issueCertificate($cohort, $regId);

                if ($certificate !== null) {
                    $ledger['milestones']['certificate'] = [
                        'state' => 'issued',
                        'serial_number' => $certificate['serial_number'],
                        'issued_at' => $certificate['issued_at'],
                    ];
                    $events->record('certificate.issued', 'certificate', $certificate['id'], [
                        'serial_number' => $certificate['serial_number'],
                        'training_registration_id' => $regId,
                        'cohort_code' => $cohort['cohort_code'],
                    ]);
                }
            }

            if ($ledger['_previous_status'] !== $ledger['status']) {
                $update->execute([
                    'status' => $ledger['status'],
                    'is_completed' => $isCompleted ? 1 : 0,
                    'is_completed_status' => $isCompleted ? 1 : 0,
                    'id' => $regId,
                ]);

                if ($isCompleted) {
                    $events->record('training.completed', 'training_registration', $regId, [
                        'cohort_code' => $cohort['cohort_code'],
                        'participant_id' => $ledger['participant_id'],
                        'knowledge_gain' => $ledger['knowledge_gain'],
                    ]);
                }
            }

            unset($ledger['_previous_status']);
        }
        unset($ledger);
    }

    private function issueCertificate(array $cohort, int $registrationId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT p.first_name, p.last_name, p.learner_code
             FROM training_registrations tr
             INNER JOIN participants p ON p.id = tr.participant_id
             WHERE tr.id = :id'
        );
        $statement->execute(['id' => $registrationId]);
        $learner = $statement->fetch();

        if (! $learner) {
            return null;
        }

        $insert = $this->db->prepare(
            'INSERT IGNORE INTO certificates (
                training_registration_id, serial_number, learner_name, learner_code, training_title,
                program_name, cohort_code, cohort_start_date, cohort_end_date, contact_hours
             ) VALUES (
                :registration_id, :serial, :learner_name, :learner_code, :training_title,
                :program_name, :cohort_code, :start_date, :end_date, :contact_hours
             )'
        );

        for ($try = 0; $try < 5; $try++) {
            $serial = self::generateSerial();
            $insert->execute([
                'registration_id' => $registrationId,
                'serial' => $serial,
                'learner_name' => trim($learner['first_name'] . ' ' . $learner['last_name']),
                'learner_code' => $learner['learner_code'],
                'training_title' => $cohort['title'],
                'program_name' => $cohort['program_name'] ?? null,
                'cohort_code' => $cohort['cohort_code'],
                'start_date' => $cohort['start_date'],
                'end_date' => $cohort['end_date'] ?: $cohort['start_date'],
                'contact_hours' => $cohort['contact_hours'],
            ]);

            if ($insert->rowCount() === 1) {
                break;
            }

            // Either the serial collided or another request already issued it.
            $existing = $this->db->prepare('SELECT id FROM certificates WHERE training_registration_id = :id');
            $existing->execute(['id' => $registrationId]);

            if ($existing->fetchColumn() !== false) {
                break;
            }
        }

        $statement = $this->db->prepare('SELECT id, serial_number, issued_at FROM certificates WHERE training_registration_id = :id');
        $statement->execute(['id' => $registrationId]);
        $row = $statement->fetch();

        return $row ? ['id' => (int) $row['id'], 'serial_number' => $row['serial_number'], 'issued_at' => $row['issued_at']] : null;
    }

    public static function generateSerial(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $chunk = static function () use ($alphabet): string {
            $value = '';

            for ($i = 0; $i < 4; $i++) {
                $value .= $alphabet[random_int(0, strlen($alphabet) - 1)];
            }

            return $value;
        };

        return 'HL-' . date('Y') . '-' . $chunk() . '-' . $chunk();
    }

    /**
     * @return list<array{day_number: int|string, session_date: string}>
     */
    public function fetchDays(int $cohortId): array
    {
        return $this->fetchAll(
            'SELECT id, day_number, session_date, checkin_pin, pin_expires_at
             FROM cohort_days WHERE training_event_id = :id ORDER BY day_number',
            ['id' => $cohortId]
        );
    }

    private function fetchAll(string $sql, array $params): array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);

        return $statement->fetchAll() ?: [];
    }

    private function fetchColumn(string $sql, array $params): array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);

        return $statement->fetchAll(PDO::FETCH_COLUMN) ?: [];
    }

    /**
     * @return array<int, int>
     */
    private function groupCount(string $sql, int $cohortId): array
    {
        $result = [];

        foreach ($this->fetchAll($sql, ['id' => $cohortId]) as $row) {
            $result[(int) $row['reg_id']] = (int) $row['total'];
        }

        return $result;
    }
}
