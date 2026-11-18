<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\HttpException;
use App\Core\Request;
use App\Support\Access;

/**
 * M&E analytics: dashboard KPIs (FR-7.1, FR-7.2), cohort results / item analysis and
 * anonymised evaluation summaries (FR-5.3).
 */
final class InsightsService extends BaseService
{
    /** Evaluation details are hidden until at least this many responses exist (protects anonymity). */
    public const MIN_RESPONSES = 3;

    /** GET /dashboard */
    public function dashboard(Request $request): void
    {
        $user = $this->access->require($request);
        $filters = $this->filters($request);
        $cohortIds = $this->filteredCohortIds($user, $filters);

        $this->engine()->refreshMany($cohortIds);

        if ($cohortIds === []) {
            $this->ok($this->emptyDashboard($filters));

            return;
        }

        [$from, $params] = $this->registrationBase($cohortIds, $filters);

        $kpi = $this->fetchOne(
            "SELECT COUNT(*) AS enrolments,
                    COUNT(DISTINCT tr.participant_id) AS learners,
                    COUNT(DISTINCT p.home_facility_id) AS schools,
                    SUM(tr.completion_status = 'completed') AS completed,
                    SUM(tr.completion_status = 'pending_evaluation') AS pending_evaluation,
                    SUM(COALESCE(att.attended, 0)) AS attended,
                    SUM(COALESCE(days.elapsed, 0)) AS possible,
                    AVG(pre.score) AS avg_pre,
                    AVG(post.best) AS avg_post,
                    AVG(CASE WHEN pre.score IS NOT NULL AND post.best IS NOT NULL THEN post.best - pre.score END) AS avg_gain,
                    SUM(pre.score IS NOT NULL) AS pre_taken,
                    SUM(post.best IS NOT NULL) AS post_taken,
                    SUM(post.best >= te.pass_mark_pct) AS post_passed,
                    SUM(c.id IS NOT NULL) AS certificates
             {$from}",
            $params
        );

        $statusRows = $this->fetchAll("SELECT tr.completion_status AS status, COUNT(*) AS total {$from} GROUP BY tr.completion_status", $params);
        $statusCounts = array_fill_keys(['not_started', 'in_progress', 'pending_evaluation', 'completed', 'incomplete'], 0);

        foreach ($statusRows as $row) {
            if (isset($statusCounts[$row['status']])) {
                $statusCounts[$row['status']] = (int) $row['total'];
            }
        }

        $byProvince = [];

        foreach ($this->fetchAll('SELECT id, name FROM provinces ORDER BY name') as $province) {
            $byProvince[(int) $province['id']] = [
                'province' => $province['name'],
                'enrolled' => 0,
                'completed' => 0,
                'schools' => 0,
                'avg_gain' => null,
            ];
        }

        foreach ($this->fetchAll(
            "SELECT p.home_province_id AS province_id, COUNT(*) AS enrolled, SUM(tr.completion_status = 'completed') AS completed,
                    COUNT(DISTINCT p.home_facility_id) AS schools,
                    AVG(CASE WHEN pre.score IS NOT NULL AND post.best IS NOT NULL THEN post.best - pre.score END) AS avg_gain
             {$from} GROUP BY p.home_province_id",
            $params
        ) as $row) {
            if (isset($byProvince[(int) $row['province_id']])) {
                $byProvince[(int) $row['province_id']] = [
                    'province' => $byProvince[(int) $row['province_id']]['province'],
                    'enrolled' => (int) $row['enrolled'],
                    'completed' => (int) $row['completed'],
                    'schools' => (int) $row['schools'],
                    'avg_gain' => $row['avg_gain'] !== null ? round((float) $row['avg_gain'], 1) : null,
                ];
            }
        }

        $cohortRows = $this->cohortSummaries($cohortIds, $filters);
        $monthly = $this->fetchAll(
            "SELECT DATE_FORMAT(te.start_date, '%Y-%m') AS month, COUNT(*) AS enrolled, SUM(tr.completion_status = 'completed') AS completed
             {$from} GROUP BY DATE_FORMAT(te.start_date, '%Y-%m') ORDER BY month",
            $params
        );

        $enrolments = (int) $kpi['enrolments'];
        $evaluationBase = (int) $kpi['completed'] + (int) $kpi['pending_evaluation'];

        $this->ok([
            'filters' => $filters,
            'kpis' => [
                'learners' => (int) $kpi['learners'],
                'enrolments' => $enrolments,
                'schools' => (int) $kpi['schools'],
                'cohorts' => count($cohortIds),
                'attendance_rate' => (int) $kpi['possible'] > 0 ? round(((int) $kpi['attended'] / (int) $kpi['possible']) * 100, 1) : null,
                'avg_pre' => $kpi['avg_pre'] !== null ? round((float) $kpi['avg_pre'], 1) : null,
                'avg_post' => $kpi['avg_post'] !== null ? round((float) $kpi['avg_post'], 1) : null,
                'avg_gain' => $kpi['avg_gain'] !== null ? round((float) $kpi['avg_gain'], 1) : null,
                'pre_taken' => (int) $kpi['pre_taken'],
                'post_taken' => (int) $kpi['post_taken'],
                'post_pass_rate' => (int) $kpi['post_taken'] > 0 ? round(((int) $kpi['post_passed'] / (int) $kpi['post_taken']) * 100, 1) : null,
                'evaluation_completion_rate' => $evaluationBase > 0 ? round(((int) $kpi['completed'] / $evaluationBase) * 100, 1) : null,
                'completed' => (int) $kpi['completed'],
                'completion_rate' => $enrolments > 0 ? round(((int) $kpi['completed'] / $enrolments) * 100, 1) : null,
                'certificates' => (int) $kpi['certificates'],
            ],
            'status_counts' => $statusCounts,
            'by_province' => array_values($byProvince),
            'monthly' => array_map(static fn (array $row): array => [
                'month' => $row['month'],
                'enrolled' => (int) $row['enrolled'],
                'completed' => (int) $row['completed'],
            ], $monthly),
            'cohorts' => $cohortRows,
        ]);
    }

    /** GET /cohorts/results?id= - score distribution, per-learner gains and item analysis */
    public function results(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'id'));
        $cohortId = (int) $cohort['id'];
        $this->engine()->refreshCohort($cohortId);

        $learners = $this->fetchAll(
            "SELECT tr.id AS registration_id, p.learner_code, p.first_name, p.last_name, p.sex,
                    pre.score AS pre_score, post.best AS post_score, post.attempts AS post_attempts
             FROM training_registrations tr
             INNER JOIN participants p ON p.id = tr.participant_id
             LEFT JOIN (SELECT training_registration_id AS rid, MAX(percentage_score) AS score FROM assessment_attempts
                        WHERE stage = 'pre' AND status = 'submitted' AND deleted_at IS NULL GROUP BY training_registration_id) pre ON pre.rid = tr.id
             LEFT JOIN (SELECT training_registration_id AS rid, MAX(percentage_score) AS best, COUNT(*) AS attempts FROM assessment_attempts
                        WHERE stage = 'post' AND status = 'submitted' AND deleted_at IS NULL GROUP BY training_registration_id) post ON post.rid = tr.id
             WHERE tr.training_event_id = :id AND tr.deleted_at IS NULL AND tr.registration_status <> 'cancelled'
             ORDER BY p.first_name, p.last_name",
            ['id' => $cohortId]
        );

        $bands = ['0-49' => [0, 49.99], '50-74' => [50, 74.99], '75-89' => [75, 89.99], '90-100' => [90, 100]];
        $distribution = [];

        foreach ($bands as $label => [$low, $high]) {
            $distribution[] = [
                'band' => $label,
                'pre' => count(array_filter($learners, static fn ($row) => $row['pre_score'] !== null && (float) $row['pre_score'] >= $low && (float) $row['pre_score'] <= $high)),
                'post' => count(array_filter($learners, static fn ($row) => $row['post_score'] !== null && (float) $row['post_score'] >= $low && (float) $row['post_score'] <= $high)),
            ];
        }

        $this->ok([
            'cohort' => ['id' => $cohortId, 'cohort_code' => $cohort['cohort_code'], 'title' => $cohort['title'], 'pass_mark_pct' => (int) $cohort['pass_mark_pct']],
            'learners' => array_map(static fn (array $row): array => [
                'registration_id' => (int) $row['registration_id'],
                'learner_code' => $row['learner_code'],
                'name' => $row['first_name'] . ' ' . $row['last_name'],
                'sex' => $row['sex'],
                'pre_score' => $row['pre_score'] !== null ? (float) $row['pre_score'] : null,
                'post_score' => $row['post_score'] !== null ? (float) $row['post_score'] : null,
                'post_attempts' => (int) ($row['post_attempts'] ?? 0),
                'gain' => $row['pre_score'] !== null && $row['post_score'] !== null ? round((float) $row['post_score'] - (float) $row['pre_score'], 1) : null,
            ], $learners),
            'distribution' => $distribution,
            'items' => [
                'pre' => $this->itemAnalysis($cohortId, 'pre'),
                'post' => $this->itemAnalysis($cohortId, 'post'),
            ],
        ]);
    }

    /** GET /cohorts/evaluations?id= - anonymised, aggregated evaluation feedback */
    public function evaluations(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'id'));
        $cohortId = (int) $cohort['id'];
        $isManager = Access::isManager($user);
        $cohortService = new CohortService($this->db, $this->access, $this->audit, $this->events);
        $trainerSummaries = [];

        foreach ($cohortService->trainers($cohortId) as $trainer) {
            // Trainers only ever see their own (anonymised) evaluation summary.
            if (! $isManager && $trainer['id'] !== (int) $user['id']) {
                continue;
            }

            $trainerSummaries[] = [
                'trainer' => $trainer,
                'summary' => $this->evaluationSummary($cohortId, 'trainer_eval', $trainer['id']),
            ];
        }

        $this->ok([
            'cohort' => ['id' => $cohortId, 'cohort_code' => $cohort['cohort_code'], 'title' => $cohort['title']],
            'min_responses' => self::MIN_RESPONSES,
            'trainer_evaluations' => $trainerSummaries,
            'training_evaluation' => $isManager ? $this->evaluationSummary($cohortId, 'training_eval', null) : null,
        ]);
    }

    /** POST /certificates/revoke  {serial_number, reason} and reinstate {serial_number, reinstate: true} */
    public function revokeCertificate(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $serial = strtoupper($request->string('serial_number'));
        $reinstate = $this->boolValue($request->input('reinstate'));
        $reason = $request->string('reason');
        $certificate = $this->fetchOne('SELECT * FROM certificates WHERE serial_number = :serial', ['serial' => $serial]);

        if ($certificate === null) {
            $this->notFound('Certificate');
        }

        if (mb_strlen($reason) < 5) {
            $this->failIfErrors(['reason' => 'A reason is required for the audit trail.']);
        }

        $this->execute(
            $reinstate
                ? 'UPDATE certificates SET revoked_at = NULL, revoked_reason = NULL, revoked_by = NULL WHERE id = :id'
                : 'UPDATE certificates SET revoked_at = CURRENT_TIMESTAMP, revoked_reason = :reason, revoked_by = :user WHERE id = :id',
            $reinstate ? ['id' => (int) $certificate['id']] : ['reason' => $reason, 'user' => (int) $user['id'], 'id' => (int) $certificate['id']]
        );
        $this->audit->log($request, (int) $user['id'], 'certificate', (int) $certificate['id'], $reinstate ? 'reinstate' : 'revoke',
            ['revoked_at' => $certificate['revoked_at']], ['serial_number' => $serial, 'reason' => $reason]);

        $this->ok(null, $reinstate ? 'Certificate reinstated.' : 'Certificate revoked. Verification will now show it as invalid.');
    }

    // ---------------------------------------------------------------------

    public function filters(Request $request): array
    {
        $dateFrom = $request->string('date_from');
        $dateTo = $request->string('date_to');

        return [
            'date_from' => $this->isValidDate($dateFrom) ? $dateFrom : null,
            'date_to' => $this->isValidDate($dateTo) ? $dateTo : null,
            'province_id' => $this->nullableInt($request->input('province_id')),
            'district_id' => $this->nullableInt($request->input('district_id')),
            'zone' => $request->string('zone') ?: null,
            'program_id' => $this->nullableInt($request->input('program_id')),
            'cohort_id' => $this->nullableInt($request->input('cohort_id')),
            'trainer_id' => $this->nullableInt($request->input('trainer_id')),
        ];
    }

    /**
     * Cohort-level filters: dates (overlap), programme, cohort, trainer + role scope.
     *
     * @return list<int>
     */
    public function filteredCohortIds(array $user, array $filters): array
    {
        [$scopeSql, $params] = $this->cohortScope($user);
        $where = ['te.deleted_at IS NULL', 'te.cohort_code IS NOT NULL', "te.status NOT IN ('draft', 'cancelled')", $scopeSql];

        if ($filters['date_from'] !== null) {
            $where[] = 'COALESCE(te.end_date, te.start_date) >= :date_from';
            $params['date_from'] = $filters['date_from'];
        }

        if ($filters['date_to'] !== null) {
            $where[] = 'te.start_date <= :date_to';
            $params['date_to'] = $filters['date_to'];
        }

        if ($filters['program_id'] !== null) {
            $where[] = 'te.program_id = :program_id';
            $params['program_id'] = $filters['program_id'];
        }

        if ($filters['cohort_id'] !== null) {
            $where[] = 'te.id = :cohort_id';
            $params['cohort_id'] = $filters['cohort_id'];
        }

        if ($filters['trainer_id'] !== null) {
            $where[] = 'EXISTS (SELECT 1 FROM training_event_trainers ft WHERE ft.training_event_id = te.id AND ft.user_id = :trainer_id)';
            $params['trainer_id'] = $filters['trainer_id'];
        }

        return array_map('intval', array_column(
            $this->fetchAll('SELECT te.id FROM training_events te WHERE ' . implode(' AND ', $where), $params),
            'id'
        ));
    }

    /**
     * Enrolment-level FROM clause. Geography filters apply to the learner's school.
     *
     * @param list<int> $cohortIds
     * @return array{0: string, 1: array}
     */
    public function registrationBase(array $cohortIds, array $filters): array
    {
        $where = [
            'tr.training_event_id IN (' . implode(',', array_map('intval', $cohortIds ?: [0])) . ')',
            'tr.deleted_at IS NULL',
            "tr.registration_status <> 'cancelled'",
        ];
        $params = [];

        if ($filters['province_id'] !== null) {
            $where[] = 'p.home_province_id = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] !== null) {
            $where[] = 'p.home_district_id = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['zone'] !== null) {
            $where[] = 'f.zone_name = :zone';
            $params['zone'] = $filters['zone'];
        }

        $from = "FROM training_registrations tr
                 INNER JOIN training_events te ON te.id = tr.training_event_id
                 INNER JOIN participants p ON p.id = tr.participant_id
                 LEFT JOIN facilities f ON f.id = p.home_facility_id
                 LEFT JOIN (SELECT training_registration_id AS rid, MAX(percentage_score) AS score FROM assessment_attempts
                            WHERE stage = 'pre' AND status = 'submitted' AND deleted_at IS NULL GROUP BY training_registration_id) pre ON pre.rid = tr.id
                 LEFT JOIN (SELECT training_registration_id AS rid, MAX(percentage_score) AS best FROM assessment_attempts
                            WHERE stage = 'post' AND status = 'submitted' AND deleted_at IS NULL GROUP BY training_registration_id) post ON post.rid = tr.id
                 LEFT JOIN (SELECT training_registration_id AS rid,
                                   SUM(verification_status = 'verified' AND attendance_status IN ('present', 'late')) AS attended
                            FROM attendance_records GROUP BY training_registration_id) att ON att.rid = tr.id
                 LEFT JOIN (SELECT training_event_id AS eid, SUM(session_date <= CURRENT_DATE) AS elapsed, COUNT(*) AS total
                            FROM cohort_days GROUP BY training_event_id) days ON days.eid = te.id
                 LEFT JOIN certificates c ON c.training_registration_id = tr.id AND c.revoked_at IS NULL
                 WHERE " . implode(' AND ', $where);

        return [$from, $params];
    }

    /**
     * @param list<int> $cohortIds
     */
    public function cohortSummaries(array $cohortIds, array $filters): array
    {
        if ($cohortIds === []) {
            return [];
        }

        [$from, $params] = $this->registrationBase($cohortIds, $filters);

        $rows = $this->fetchAll(
            "SELECT te.id, te.cohort_code, te.title, te.start_date, te.end_date, te.status, te.pass_mark_pct,
                    (SELECT name FROM provinces WHERE id = te.province_id) AS province_name,
                    COUNT(*) AS enrolled,
                    SUM(COALESCE(att.attended, 0)) AS attended,
                    SUM(COALESCE(days.elapsed, 0)) AS possible,
                    AVG(pre.score) AS avg_pre,
                    AVG(post.best) AS avg_post,
                    AVG(CASE WHEN pre.score IS NOT NULL AND post.best IS NOT NULL THEN post.best - pre.score END) AS avg_gain,
                    SUM(tr.completion_status = 'completed') AS completed,
                    SUM(c.id IS NOT NULL) AS certificates
             {$from}
             GROUP BY te.id, te.cohort_code, te.title, te.start_date, te.end_date, te.status, te.pass_mark_pct, te.province_id
             ORDER BY te.start_date DESC",
            $params
        );

        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'cohort_code' => $row['cohort_code'],
            'title' => $row['title'],
            'start_date' => $row['start_date'],
            'end_date' => $row['end_date'],
            'status' => $row['status'],
            'province_name' => $row['province_name'],
            'enrolled' => (int) $row['enrolled'],
            'attendance_rate' => (int) $row['possible'] > 0 ? round(((int) $row['attended'] / (int) $row['possible']) * 100, 1) : null,
            'avg_pre' => $row['avg_pre'] !== null ? round((float) $row['avg_pre'], 1) : null,
            'avg_post' => $row['avg_post'] !== null ? round((float) $row['avg_post'], 1) : null,
            'avg_gain' => $row['avg_gain'] !== null ? round((float) $row['avg_gain'], 1) : null,
            'completed' => (int) $row['completed'],
            'certificates' => (int) $row['certificates'],
        ], $rows);
    }

    public function itemAnalysis(int $cohortId, string $stage): array
    {
        $templateId = $this->fetchValue(
            'SELECT ' . ($stage === 'pre' ? 'pre_test_template_id' : 'post_test_template_id') . ' FROM training_events WHERE id = :id',
            ['id' => $cohortId]
        );

        if ($templateId === null) {
            return [];
        }

        // For the post-test analyse each learner's best attempt only.
        $attemptFilter = $stage === 'pre'
            ? "a.stage = 'pre'"
            : "a.stage = 'post' AND a.id = (SELECT a2.id FROM assessment_attempts a2 WHERE a2.training_registration_id = a.training_registration_id
                AND a2.stage = 'post' AND a2.status = 'submitted' AND a2.deleted_at IS NULL ORDER BY a2.percentage_score DESC, a2.id LIMIT 1)";

        return array_map(static fn (array $row): array => [
            'question_id' => (int) $row['id'],
            'sequence_no' => (int) $row['sequence_no'],
            'section' => $row['section_label'],
            'question' => $row['question_text'],
            'type' => $row['question_type'],
            'responses' => (int) $row['responses'],
            'correct' => (int) $row['correct'],
            'pct_correct' => (int) $row['responses'] > 0 ? round(((int) $row['correct'] / (int) $row['responses']) * 100, 1) : null,
        ], $this->fetchAll(
            "SELECT q.id, q.sequence_no, q.section_label, q.question_text, q.question_type,
                    COUNT(ans.id) AS responses, SUM(ans.is_correct = 1) AS correct
             FROM assessment_questions q
             LEFT JOIN (
                 SELECT aa.id, aa.question_id, aa.is_correct
                 FROM assessment_attempt_answers aa
                 INNER JOIN assessment_attempts a ON a.id = aa.attempt_id
                 INNER JOIN training_registrations tr ON tr.id = a.training_registration_id AND tr.registration_status <> 'cancelled'
                 WHERE a.training_event_id = :cohort AND a.status = 'submitted' AND a.deleted_at IS NULL AND {$attemptFilter}
             ) ans ON ans.question_id = q.id
             WHERE q.template_id = :template AND q.question_type IN ('single_choice', 'multi_choice', 'boolean', 'short_answer')
             GROUP BY q.id, q.sequence_no, q.section_label, q.question_text, q.question_type
             ORDER BY q.sequence_no",
            ['cohort' => $cohortId, 'template' => (int) $templateId]
        ));
    }

    public function evaluationSummary(int $cohortId, string $stage, ?int $trainerId): array
    {
        $params = ['cohort' => $cohortId, 'stage' => $stage];
        $trainerSql = '';

        if ($trainerId !== null) {
            $trainerSql = ' AND a.trainer_user_id = :trainer';
            $params['trainer'] = $trainerId;
        }

        $responses = (int) $this->fetchValue(
            "SELECT COUNT(*) FROM assessment_attempts a WHERE a.training_event_id = :cohort AND a.stage = :stage AND a.status = 'submitted' AND a.deleted_at IS NULL{$trainerSql}",
            $params
        );
        $enough = $responses >= self::MIN_RESPONSES;

        $templateId = $this->fetchValue(
            'SELECT ' . ($stage === 'trainer_eval' ? 'trainer_eval_template_id' : 'training_eval_template_id') . ' FROM training_events WHERE id = :id',
            ['id' => $cohortId]
        );

        if ($templateId === null || ! $enough) {
            return ['responses' => $responses, 'enough_responses' => $enough, 'overall' => null, 'sections' => [], 'questions' => []];
        }

        $builder = new AssessmentBuilderService($this->db, $this->access, $this->audit, $this->events);
        $questions = [];
        $sections = [];
        $ratingTotals = [];

        foreach ($builder->questions((int) $templateId, false) as $question) {
            $answers = $this->fetchAll(
                "SELECT aa.answer_number, aa.answer_text, aa.answer_json, o.option_value
                 FROM assessment_attempt_answers aa
                 INNER JOIN assessment_attempts a ON a.id = aa.attempt_id
                 LEFT JOIN assessment_question_options o ON o.id = aa.option_id
                 WHERE aa.question_id = :question AND a.training_event_id = :cohort AND a.stage = :stage
                   AND a.status = 'submitted' AND a.deleted_at IS NULL{$trainerSql}",
                ['question' => $question['id']] + $params
            );

            $item = [
                'id' => $question['id'],
                'section' => $question['section_label'],
                'question' => $question['question_text'],
                'type' => $question['question_type'],
                'responses' => count($answers),
            ];

            if (in_array($question['question_type'], ['likert', 'stars'], true)) {
                $values = array_map(static fn (array $row): int => (int) $row['answer_number'], array_filter($answers, static fn ($row) => $row['answer_number'] !== null));
                $item['average'] = $values !== [] ? round(array_sum($values) / count($values), 2) : null;
                $item['distribution'] = array_map(static fn (int $score): array => [
                    'score' => $score,
                    'count' => count(array_filter($values, static fn (int $value): bool => $value === $score)),
                ], range(1, 5));

                if ($question['question_type'] === 'likert' && $item['average'] !== null) {
                    $section = $question['section_label'] ?? 'General';
                    $sections[$section][] = $item['average'];
                    $ratingTotals[] = $item['average'];
                }

                if ($question['question_type'] === 'stars') {
                    $item['is_overall'] = true;
                }
            } elseif (in_array($question['question_type'], ['single_choice', 'multi_choice'], true)) {
                $counts = array_fill_keys(array_column($question['options'], 'value'), 0);

                foreach ($answers as $answer) {
                    $selected = $question['question_type'] === 'multi_choice'
                        ? (json_decode((string) $answer['answer_json'], true) ?: [])
                        : [$answer['option_value']];

                    foreach ($selected as $value) {
                        if (isset($counts[$value])) {
                            $counts[$value]++;
                        }
                    }
                }

                $item['options'] = array_map(static fn (array $option): array => [
                    'label' => $option['label'],
                    'count' => $counts[$option['value']] ?? 0,
                ], $question['options']);
            } else {
                $comments = array_values(array_filter(array_map(
                    static fn (array $row): string => trim((string) $row['answer_text']),
                    $answers
                )));
                shuffle($comments);
                $item['comments'] = $comments;
            }

            $questions[] = $item;
        }

        $overallStars = null;

        foreach ($questions as $question) {
            if (! empty($question['is_overall'])) {
                $overallStars = $question['average'];
            }
        }

        return [
            'responses' => $responses,
            'enough_responses' => true,
            'overall' => [
                'stars' => $overallStars,
                'likert_average' => $ratingTotals !== [] ? round(array_sum($ratingTotals) / count($ratingTotals), 2) : null,
            ],
            'sections' => array_map(
                static fn (string $label, array $values): array => ['section' => $label, 'average' => round(array_sum($values) / count($values), 2)],
                array_keys($sections),
                array_values($sections)
            ),
            'questions' => $questions,
        ];
    }

    private function emptyDashboard(array $filters): array
    {
        return [
            'filters' => $filters,
            'kpis' => [
                'learners' => 0, 'enrolments' => 0, 'schools' => 0, 'cohorts' => 0, 'attendance_rate' => null,
                'avg_pre' => null, 'avg_post' => null, 'avg_gain' => null, 'pre_taken' => 0, 'post_taken' => 0,
                'post_pass_rate' => null, 'evaluation_completion_rate' => null, 'completed' => 0, 'completion_rate' => null,
                'certificates' => 0,
            ],
            'status_counts' => array_fill_keys(['not_started', 'in_progress', 'pending_evaluation', 'completed', 'incomplete'], 0),
            'by_province' => array_map(
                static fn (array $row): array => ['province' => $row['name'], 'enrolled' => 0, 'completed' => 0, 'schools' => 0, 'avg_gain' => null],
                $this->fetchAll('SELECT name FROM provinces ORDER BY name')
            ),
            'monthly' => [],
            'cohorts' => [],
        ];
    }
}
