<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use PDO;

final class TrainingResultsService
{
    private const RESULT_TYPES = [
        'competence_assessment' => [
            'template_code' => 'competence_assessment',
            'title' => 'Assessment Results',
            'audience' => 'Facility staff',
            'mode' => 'competence',
        ],
        'end_user_satisfaction' => [
            'template_code' => 'end_user_satisfaction',
            'title' => 'Satisfaction Results',
            'audience' => 'Facility staff',
            'mode' => 'satisfaction',
        ],
        'pre_test' => [
            'template_code' => 'pre_test',
            'title' => 'Pre Test Results',
            'audience' => 'Facility staff',
            'mode' => 'scored',
        ],
        'post_test' => [
            'template_code' => 'post_test',
            'title' => 'Post Test Results',
            'audience' => 'Facility staff',
            'mode' => 'scored',
        ],
        'manager_pre_test' => [
            'template_code' => 'manager_pre_test',
            'title' => "Manager's Pre Test",
            'audience' => 'Program managers',
            'mode' => 'scored',
        ],
        'manager_post_test' => [
            'template_code' => 'manager_post_test',
            'title' => "Manager's Post Test",
            'audience' => 'Program managers',
            'mode' => 'scored',
        ],
        'ojt_checklist' => [
            'template_code' => 'ojt_checklist',
            'title' => 'OJT Checklist Results',
            'audience' => 'Facility staff',
            'mode' => 'ojt',
        ],
        'training_evaluation' => [
            'template_code' => 'training_evaluation',
            'title' => 'Evaluation Results',
            'audience' => 'Facility staff',
            'mode' => 'evaluation',
        ],
    ];

    public function __construct(
        private readonly PDO $db,
        private readonly AuthService $auth,
    ) {
    }

    public static function make(): self
    {
        return new self(Database::connection(), AuthService::make());
    }

    public function list(Request $request): void
    {
        $this->requireAdmin($request);

        $resultType = $request->string('result_type');
        $config = self::RESULT_TYPES[$resultType] ?? null;

        if ($config === null) {
            throw new HttpException('Unsupported training result type.', 422);
        }

        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(100, max(10, (int) $request->input('per_page', 10)));
        $filters = [
            'template_code' => $config['template_code'],
            'search' => $request->string('search'),
            'outcome' => $request->string('outcome'),
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
        ];

        [$fromClause, $whereClause, $params] = $this->buildQueryParts($filters);

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*) AS aggregate_count ' . $fromClause . ' ' . $whereClause
        );
        $countStatement->execute($params);
        $total = (int) ($countStatement->fetchColumn() ?: 0);
        $totalPages = max(1, (int) ceil($total / $perPage));
        $page = min($page, $totalPages);
        $offset = ($page - 1) * $perPage;

        $mode = $config['mode'] ?? 'scored';

        if ($mode === 'ojt') {
            $this->listOjtResults($config, $filters, $page, $perPage);

            return;
        }

        if ($mode === 'competence') {
            $summarySql = "SELECT
                COUNT(*) AS total_attempts,
                SUM(CASE WHEN " . $this->competenceOutcomeCountSql('completed') . " THEN 1 ELSE 0 END) AS completed_count,
                SUM(CASE WHEN " . $this->competenceOutcomeCountSql('completed_with_assistance') . " THEN 1 ELSE 0 END) AS assistance_count,
                SUM(CASE WHEN " . $this->competenceOutcomeCountSql('needs_training') . " THEN 1 ELSE 0 END) AS needs_training_count
             " . $fromClause . ' ' . $whereClause;
        } elseif (in_array($mode, ['satisfaction', 'evaluation'], true)) {
            $summarySql = "SELECT
                COUNT(*) AS total_attempts,
                SUM(CASE WHEN LOWER(COALESCE(p.sex, '')) = 'female' THEN 1 ELSE 0 END) AS female_count,
                SUM(CASE WHEN LOWER(COALESCE(p.sex, '')) = 'male' THEN 1 ELSE 0 END) AS male_count,
                AVG(
                    (
                        SELECT COUNT(*)
                        FROM assessment_attempt_answers answer_rows
                        WHERE answer_rows.attempt_id = aa.id
                    )
                ) AS average_responses
             " . $fromClause . ' ' . $whereClause;
        } else {
            $summarySql = "SELECT
                COUNT(*) AS total_attempts,
                SUM(CASE WHEN aa.outcome = 'pass' THEN 1 ELSE 0 END) AS pass_count,
                SUM(CASE WHEN aa.outcome = 'fail' THEN 1 ELSE 0 END) AS fail_count,
                AVG(aa.percentage_score) AS average_score
             " . $fromClause . ' ' . $whereClause;
        }

        $summaryStatement = $this->db->prepare($summarySql);
        $summaryStatement->execute($params);
        $summary = $summaryStatement->fetch() ?: [];

        $itemsStatement = $this->db->prepare(
            'SELECT
                aa.id,
                aa.participant_id,
                aa.training_registration_id,
                aa.submitted_at,
                aa.total_score,
                aa.percentage_score,
                aa.outcome,
                aa.reference_code,
                tr.public_reference_code,
                p.first_name,
                p.last_name,
                p.email,
                p.phone,
                p.nrc,
                p.sex,
                p.staff_category,
                p.role_name,
                org.name AS organization_name,
                CONCAT_WS(CHAR(32), assessor.first_name, assessor.last_name) AS assessor_name,
                (
                    SELECT option_rows.option_label
                    FROM assessment_attempt_answers answer_rows
                    INNER JOIN assessment_questions question_rows
                        ON question_rows.id = answer_rows.question_id
                    LEFT JOIN assessment_question_options option_rows
                        ON option_rows.id = answer_rows.option_id
                    WHERE answer_rows.attempt_id = aa.id
                      AND question_rows.sequence_no = 1
                    ORDER BY answer_rows.id ASC
                    LIMIT 1
                ) AS module_label,
                (
                    SELECT option_rows.option_label
                    FROM assessment_attempt_answers answer_rows
                    INNER JOIN assessment_questions question_rows
                        ON question_rows.id = answer_rows.question_id
                    LEFT JOIN assessment_question_options option_rows
                        ON option_rows.id = answer_rows.option_id
                    WHERE answer_rows.attempt_id = aa.id
                      AND question_rows.sequence_no = 2
                    ORDER BY answer_rows.id ASC
                    LIMIT 1
                ) AS grade_label,
                prov.name AS province_name,
                dist.name AS district_name,
                fac.name AS facility_name,
                tr.special_place,
                (
                    SELECT COUNT(*)
                    FROM assessment_attempt_answers answer_count_rows
                    WHERE answer_count_rows.attempt_id = aa.id
                ) AS response_count
             ' . $fromClause . ' ' . $whereClause . '
             ORDER BY aa.submitted_at DESC, aa.id DESC
             LIMIT :limit OFFSET :offset'
        );

        foreach ($params as $key => $value) {
            $itemsStatement->bindValue(':' . $key, $value);
        }

        $itemsStatement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $itemsStatement->bindValue(':offset', $offset, PDO::PARAM_INT);
        $itemsStatement->execute();
        $items = $itemsStatement->fetchAll() ?: [];

        if (in_array($mode, ['satisfaction', 'evaluation'], true)) {
            foreach ($items as &$itemRow) {
                $itemRow['facilitator_name'] = $this->resolveFacilitatorName(
                    isset($itemRow['training_registration_id']) ? (int) $itemRow['training_registration_id'] : null,
                    isset($itemRow['participant_id']) ? (int) $itemRow['participant_id'] : null,
                );
            }
            unset($itemRow);
        }

        Response::json([
            'success' => true,
            'message' => 'Training results loaded successfully.',
            'data' => [
                'meta' => [
                    'result_type' => $resultType,
                    'title' => $config['title'],
                    'audience' => $config['audience'],
                    'mode' => $config['mode'] ?? 'scored',
                ],
                'items' => array_map(
                    fn (array $row): array => $this->transformListRow($row),
                    $items
                ),
                'summary' => $this->transformSummary($summary, $config),
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total' => $total,
                    'total_pages' => $totalPages,
                ],
            ],
        ]);
    }

    private function listOjtResults(array $config, array $filters, int $page, int $perPage): void
    {
        [$baseQuery, $params] = $this->buildOjtQuery($filters);

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*) AS aggregate_count FROM (' . $baseQuery . ') AS ojt_rows'
        );
        $countStatement->execute($params);
        $total = (int) ($countStatement->fetchColumn() ?: 0);
        $totalPages = max(1, (int) ceil($total / $perPage));
        $page = min($page, $totalPages);
        $offset = ($page - 1) * $perPage;

        $summaryStatement = $this->db->prepare(
            "SELECT
                COUNT(*) AS total_attempts,
                SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_count,
                SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft_count,
                AVG(completed_sections) AS average_completed_sections
             FROM (" . $baseQuery . ') AS ojt_rows'
        );
        $summaryStatement->execute($params);
        $summary = $summaryStatement->fetch() ?: [];

        $itemsStatement = $this->db->prepare(
            $baseQuery . '
             ORDER BY updated_at DESC, id DESC
             LIMIT :limit OFFSET :offset'
        );

        foreach ($params as $key => $value) {
            $itemsStatement->bindValue(':' . $key, $value);
        }

        $itemsStatement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $itemsStatement->bindValue(':offset', $offset, PDO::PARAM_INT);
        $itemsStatement->execute();
        $items = $itemsStatement->fetchAll() ?: [];

        Response::json([
            'success' => true,
            'message' => 'Training results loaded successfully.',
            'data' => [
                'meta' => [
                    'result_type' => 'ojt_checklist',
                    'title' => $config['title'],
                    'audience' => $config['audience'],
                    'mode' => 'ojt',
                ],
                'items' => array_map(
                    fn (array $row): array => $this->transformOjtListRow($row),
                    $items
                ),
                'summary' => [
                    'total_attempts' => (int) ($summary['total_attempts'] ?? 0),
                    'submitted_count' => (int) ($summary['submitted_count'] ?? 0),
                    'draft_count' => (int) ($summary['draft_count'] ?? 0),
                    'average_completed_sections' => $summary['average_completed_sections'] !== null
                        ? round((float) $summary['average_completed_sections'], 1)
                        : null,
                ],
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total' => $total,
                    'total_pages' => $totalPages,
                ],
            ],
        ]);
    }

    public function details(Request $request): void
    {
        $this->requireAdmin($request);

        $attemptId = (int) $request->input('attempt_id', 0);

        if ($attemptId <= 0) {
            throw new HttpException('Assessment attempt is required.', 422);
        }

        $statement = $this->db->prepare(
            "SELECT
                aa.id,
                aa.template_id,
                aa.participant_id,
                aa.training_registration_id,
                aa.submitted_at,
                aa.total_score,
                aa.percentage_score,
                aa.outcome,
                aa.reference_code,
                tpl.code AS template_code,
                tpl.name AS template_name,
                p.first_name,
                p.last_name,
                p.email,
                p.phone,
                p.nrc,
                p.sex,
                p.staff_category,
                p.role_name,
                org.name AS organization_name,
                CONCAT_WS(CHAR(32), assessor.first_name, assessor.last_name) AS assessor_name,
                (
                    SELECT option_rows.option_label
                    FROM assessment_attempt_answers answer_rows
                    INNER JOIN assessment_questions question_rows
                        ON question_rows.id = answer_rows.question_id
                    LEFT JOIN assessment_question_options option_rows
                        ON option_rows.id = answer_rows.option_id
                    WHERE answer_rows.attempt_id = aa.id
                      AND question_rows.sequence_no = 1
                    ORDER BY answer_rows.id ASC
                    LIMIT 1
                ) AS module_label,
                (
                    SELECT option_rows.option_label
                    FROM assessment_attempt_answers answer_rows
                    INNER JOIN assessment_questions question_rows
                        ON question_rows.id = answer_rows.question_id
                    LEFT JOIN assessment_question_options option_rows
                        ON option_rows.id = answer_rows.option_id
                    WHERE answer_rows.attempt_id = aa.id
                      AND question_rows.sequence_no = 2
                    ORDER BY answer_rows.id ASC
                    LIMIT 1
                ) AS grade_label,
                prov.name AS province_name,
                dist.name AS district_name,
                fac.name AS facility_name,
                tr.public_reference_code,
                tr.special_place
             FROM assessment_attempts aa
             INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
             LEFT JOIN participants p
                ON p.id = aa.participant_id
             LEFT JOIN training_registrations tr
                ON tr.id = aa.training_registration_id
             LEFT JOIN training_events te
                ON te.id = COALESCE(aa.training_event_id, tr.training_event_id)
             LEFT JOIN organizations org
                ON org.id = p.organization_id
             LEFT JOIN users assessor
                ON assessor.id = aa.assessor_user_id
             LEFT JOIN provinces prov
                ON prov.id = COALESCE(aa.province_id, te.province_id)
             LEFT JOIN districts dist
                ON dist.id = COALESCE(aa.district_id, te.district_id)
             LEFT JOIN facilities fac
                ON fac.id = COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id)
             WHERE aa.id = :attempt_id
               AND aa.deleted_at IS NULL
             LIMIT 1"
        );
        $statement->execute(['attempt_id' => $attemptId]);
        $attempt = $statement->fetch();

        if (! is_array($attempt)) {
            throw new HttpException('Training result not found.', 404);
        }

        if (in_array(($attempt['template_code'] ?? null), ['end_user_satisfaction', 'training_evaluation'], true)) {
            $attempt['facilitator_name'] = $this->resolveFacilitatorName(
                isset($attempt['training_registration_id']) ? (int) $attempt['training_registration_id'] : null,
                isset($attempt['participant_id']) ? (int) $attempt['participant_id'] : null,
            );
        } else {
            $attempt['facilitator_name'] = null;
        }

        if (! in_array($attempt['template_code'], array_column(self::RESULT_TYPES, 'template_code'), true)) {
            throw new HttpException('This assessment attempt is not available in the training results workspace.', 404);
        }

        $questionStatement = $this->db->prepare(
            "SELECT
                q.id AS question_id,
                q.sequence_no,
                q.question_text,
                q.question_type,
                ans.answer_text,
                ans.answer_number,
                ans.answer_boolean,
                ans.score_awarded,
                ans.is_correct,
                selected.option_label AS selected_option_label,
                (
                    SELECT GROUP_CONCAT(correct_options.option_label ORDER BY correct_options.sort_order SEPARATOR ' | ')
                    FROM assessment_question_options correct_options
                    WHERE correct_options.question_id = q.id
                      AND correct_options.is_correct = 1
                ) AS correct_option_labels
             FROM assessment_questions q
             LEFT JOIN assessment_attempt_answers ans
                ON ans.question_id = q.id
               AND ans.attempt_id = :attempt_id
             LEFT JOIN assessment_question_options selected
                ON selected.id = ans.option_id
             WHERE q.template_id = :template_id
               AND q.is_active = 1
             ORDER BY q.sequence_no ASC"
        );
        $questionStatement->execute([
            'attempt_id' => $attemptId,
            'template_id' => $attempt['template_id'] ?? $this->resolveTemplateId($attemptId),
        ]);
        $questions = $questionStatement->fetchAll() ?: [];

        Response::json([
            'success' => true,
            'message' => 'Training result details loaded successfully.',
            'data' => [
                'attempt' => $this->transformAttempt($attempt),
                'questions' => array_map(
                    fn (array $row): array => $this->transformQuestionRow($row),
                    $questions
                ),
            ],
        ]);
    }

    private function requireAdmin(Request $request): array
    {
        $user = $this->auth->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        if (! in_array($user['role_code'] ?? null, ['admin', 'supervisor', 'trainer'], true)) {
            throw new HttpException('You are not authorized to access this resource.', 403);
        }

        return $user;
    }

    private function buildQueryParts(array $filters): array
    {
        $fromClause = "
            FROM assessment_attempts aa
            INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
            LEFT JOIN participants p
                ON p.id = aa.participant_id
               AND p.deleted_at IS NULL
            LEFT JOIN training_registrations tr
                ON tr.id = aa.training_registration_id
               AND tr.deleted_at IS NULL
            LEFT JOIN training_events te
                ON te.id = COALESCE(aa.training_event_id, tr.training_event_id)
            LEFT JOIN organizations org
                ON org.id = p.organization_id
            LEFT JOIN users assessor
                ON assessor.id = aa.assessor_user_id
            LEFT JOIN provinces prov
                ON prov.id = COALESCE(aa.province_id, te.province_id)
            LEFT JOIN districts dist
                ON dist.id = COALESCE(aa.district_id, te.district_id)
            LEFT JOIN facilities fac
                ON fac.id = COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id)";

        $conditions = [
            'aa.deleted_at IS NULL',
            'tpl.code = :template_code',
        ];
        $params = [
            'template_code' => $filters['template_code'],
        ];

        if ($filters['outcome'] !== '') {
            if (($filters['template_code'] ?? '') === 'competence_assessment') {
                $conditions[] = $this->competenceOutcomeSql($filters['outcome']);
            } else {
                $conditions[] = 'aa.outcome = :outcome';
            }
            $params['outcome'] = $filters['outcome'];
        }

        if ($filters['province_id'] > 0) {
            $conditions[] = 'COALESCE(aa.province_id, te.province_id) = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'COALESCE(aa.district_id, te.district_id) = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id) = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['search'] !== '') {
            $conditions[] = '(
                p.first_name LIKE :search
                OR p.last_name LIKE :search
                OR p.email LIKE :search
                OR p.phone LIKE :search
                OR p.nrc LIKE :search
                OR org.name LIKE :search
                OR prov.name LIKE :search
                OR dist.name LIKE :search
                OR fac.name LIKE :search
                OR tr.public_reference_code LIKE :search
            )';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function buildOjtQuery(array $filters): array
    {
        $fromClause = "
            FROM assessment_attempts aa
            INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
            LEFT JOIN participants p
                ON p.id = aa.participant_id
               AND p.deleted_at IS NULL
            LEFT JOIN training_registrations tr
                ON tr.id = aa.training_registration_id
               AND tr.deleted_at IS NULL
            LEFT JOIN training_events te
                ON te.id = COALESCE(aa.training_event_id, tr.training_event_id)
            LEFT JOIN facilities fac
                ON fac.id = COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id)
            LEFT JOIN districts dist
                ON dist.id = COALESCE(aa.district_id, te.district_id)
            LEFT JOIN provinces prov
                ON prov.id = COALESCE(aa.province_id, te.province_id)
            LEFT JOIN assessment_attempt_sections sec
                ON sec.attempt_id = aa.id";

        $conditions = [
            'aa.deleted_at IS NULL',
            "tpl.code = 'ojt_checklist'",
        ];
        $params = [];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'COALESCE(aa.province_id, te.province_id) = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'COALESCE(aa.district_id, te.district_id) = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id) = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['search'] !== '') {
            $conditions[] = '(
                p.first_name LIKE :search
                OR p.last_name LIKE :search
                OR p.nrc LIKE :search
                OR fac.name LIKE :search
                OR tr.public_reference_code LIKE :search
            )';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        $query = "SELECT
                aa.id,
                aa.reference_code,
                aa.status,
                aa.updated_at,
                p.first_name,
                p.last_name,
                p.nrc,
                prov.name AS province_name,
                dist.name AS district_name,
                fac.name AS facility_name,
                MAX(CASE
                    WHEN sec.section_code = 'section_1'
                    THEN JSON_UNQUOTE(JSON_EXTRACT(sec.payload_json, '$.ojt_start_date'))
                    ELSE NULL
                END) AS ojt_start_date,
                MAX(CASE
                    WHEN sec.section_code = 'section_1'
                    THEN JSON_UNQUOTE(JSON_EXTRACT(sec.payload_json, '$.ojt_end_date'))
                    ELSE NULL
                END) AS ojt_end_date,
                COUNT(DISTINCT CASE WHEN sec.is_complete = 1 THEN sec.section_code END) AS completed_sections
             " . $fromClause . '
             WHERE ' . implode(' AND ', $conditions) . '
             GROUP BY
                aa.id,
                aa.reference_code,
                aa.status,
                aa.updated_at,
                p.first_name,
                p.last_name,
                p.nrc,
                prov.name,
                dist.name,
                fac.name';

        return [$query, $params];
    }

    private function transformListRow(array $row): array
    {
        $percentageScore = $row['percentage_score'] !== null ? (float) $row['percentage_score'] : null;
        $resolvedOutcome = $this->resolveCompetenceOutcome(
            is_string($row['outcome'] ?? null) ? $row['outcome'] : null,
            is_string($row['grade_label'] ?? null) ? $row['grade_label'] : null,
        );

        return [
            'id' => (int) $row['id'],
            'attempt_id' => (int) $row['id'],
            'submitted_at' => $row['submitted_at'],
            'total_score' => $row['total_score'] !== null ? (float) $row['total_score'] : null,
            'percentage_score' => $percentageScore,
            'outcome' => $resolvedOutcome,
            'reference_code' => $row['reference_code'],
            'registration_reference' => $row['public_reference_code'] ?? null,
            'participant' => [
                'full_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                'email' => $row['email'],
                'phone' => $row['phone'],
                'nrc' => $row['nrc'],
                'sex' => $row['sex'],
                'staff_type' => $row['staff_category'],
                'role_name' => $row['role_name'] ?? null,
            ],
            'assessor_name' => ($row['assessor_name'] ?? null) ?: null,
            'facilitator_name' => ($row['facilitator_name'] ?? null) ?: null,
            'module_label' => ($row['module_label'] ?? null) ?: null,
            'grade_label' => ($row['grade_label'] ?? null) ?: null,
            'response_count' => isset($row['response_count']) ? (int) $row['response_count'] : null,
            'location' => [
                'province_name' => $row['province_name'],
                'district_name' => $row['district_name'],
                'facility_name' => $row['facility_name'],
                'special_place' => $row['special_place'],
            ],
            'organization_name' => $row['organization_name'],
        ];
    }

    private function transformOjtListRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'attempt_id' => (int) $row['id'],
            'reference_code' => $row['reference_code'],
            'status' => $row['status'],
            'updated_at' => $row['updated_at'],
            'ojt_start_date' => $row['ojt_start_date'] ?: null,
            'ojt_end_date' => $row['ojt_end_date'] ?: null,
            'completed_sections' => (int) ($row['completed_sections'] ?? 0),
            'participant' => [
                'full_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                'nrc' => $row['nrc'],
            ],
            'location' => [
                'province_name' => $row['province_name'],
                'district_name' => $row['district_name'],
                'facility_name' => $row['facility_name'],
            ],
        ];
    }

    private function transformAttempt(array $row): array
    {
        $resolvedOutcome = $this->resolveCompetenceOutcome(
            is_string($row['outcome'] ?? null) ? $row['outcome'] : null,
            is_string($row['grade_label'] ?? null) ? $row['grade_label'] : null,
        );

        return [
            'id' => (int) $row['id'],
            'submitted_at' => $row['submitted_at'],
            'total_score' => $row['total_score'] !== null ? (float) $row['total_score'] : null,
            'percentage_score' => $row['percentage_score'] !== null ? (float) $row['percentage_score'] : null,
            'outcome' => $resolvedOutcome,
            'reference_code' => $row['reference_code'],
            'template_code' => $row['template_code'],
            'template_name' => $row['template_name'],
            'registration_reference' => $row['public_reference_code'],
            'participant' => [
                'full_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                'email' => $row['email'],
                'phone' => $row['phone'],
                'nrc' => $row['nrc'],
                'sex' => $row['sex'],
                'staff_type' => $row['staff_category'],
                'role_name' => $row['role_name'] ?? null,
            ],
            'assessor_name' => ($row['assessor_name'] ?? null) ?: null,
            'facilitator_name' => ($row['facilitator_name'] ?? null) ?: null,
            'module_label' => ($row['module_label'] ?? null) ?: null,
            'grade_label' => ($row['grade_label'] ?? null) ?: null,
            'location' => [
                'province_name' => $row['province_name'],
                'district_name' => $row['district_name'],
                'facility_name' => $row['facility_name'],
                'special_place' => $row['special_place'],
            ],
            'organization_name' => $row['organization_name'],
        ];
    }

    private function transformQuestionRow(array $row): array
    {
        $submittedAnswer = $row['selected_option_label']
            ?? $this->fallbackAnswerLabel($row);
        $correctAnswer = $row['correct_option_labels'] ?: null;

        return [
            'question_id' => (int) $row['question_id'],
            'sequence_no' => (int) $row['sequence_no'],
            'question_text' => $row['question_text'],
            'question_type' => $row['question_type'],
            'submitted_answer' => $submittedAnswer ?: 'No answer submitted',
            'correct_answer' => $correctAnswer,
            'score_awarded' => $row['score_awarded'] !== null ? (float) $row['score_awarded'] : null,
            'is_correct' => $row['is_correct'] !== null ? (bool) $row['is_correct'] : null,
        ];
    }

    private function fallbackAnswerLabel(array $row): ?string
    {
        if ($row['answer_text'] !== null && trim((string) $row['answer_text']) !== '') {
            return trim((string) $row['answer_text']);
        }

        if ($row['answer_number'] !== null) {
            return (string) $row['answer_number'];
        }

        if ($row['answer_boolean'] !== null) {
            return (int) $row['answer_boolean'] === 1 ? 'True' : 'False';
        }

        return null;
    }

    private function resolveTemplateId(int $attemptId): int
    {
        $statement = $this->db->prepare(
            'SELECT template_id
             FROM assessment_attempts
             WHERE id = :attempt_id
             LIMIT 1'
        );
        $statement->execute(['attempt_id' => $attemptId]);

        return (int) ($statement->fetchColumn() ?: 0);
    }

    private function resolveFacilitatorName(?int $trainingRegistrationId, ?int $participantId): ?string
    {
        if (($trainingRegistrationId ?? 0) < 1 && ($participantId ?? 0) < 1) {
            return null;
        }

        $statement = $this->db->prepare(
            "SELECT CONCAT_WS(CHAR(32), facilitator.first_name, facilitator.last_name) AS facilitator_name
             FROM assessment_attempts aa
             INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
             LEFT JOIN users facilitator
                ON facilitator.id = aa.assessor_user_id
             WHERE aa.deleted_at IS NULL
               AND tpl.code = 'competence_assessment'
               AND (
                    (:training_registration_id > 0 AND aa.training_registration_id = :training_registration_id)
                    OR (
                        :training_registration_id = 0
                        AND :participant_id > 0
                        AND aa.participant_id = :participant_id
                    )
               )
             ORDER BY aa.submitted_at DESC, aa.id DESC
             LIMIT 1"
        );
        $statement->execute([
            'training_registration_id' => max(0, (int) $trainingRegistrationId),
            'participant_id' => max(0, (int) $participantId),
        ]);

        $result = $statement->fetchColumn();

        return is_string($result) && trim($result) !== '' ? trim($result) : null;
    }

    private function transformSummary(array $summary, array $config): array
    {
        if (($config['mode'] ?? 'scored') === 'competence') {
            return [
                'total_attempts' => (int) ($summary['total_attempts'] ?? 0),
                'completed_count' => (int) ($summary['completed_count'] ?? 0),
                'assistance_count' => (int) ($summary['assistance_count'] ?? 0),
                'needs_training_count' => (int) ($summary['needs_training_count'] ?? 0),
                'average_score' => null,
            ];
        }

        if (in_array(($config['mode'] ?? 'scored'), ['satisfaction', 'evaluation'], true)) {
            return [
                'total_attempts' => (int) ($summary['total_attempts'] ?? 0),
                'female_count' => (int) ($summary['female_count'] ?? 0),
                'male_count' => (int) ($summary['male_count'] ?? 0),
                'average_responses' => $summary['average_responses'] !== null
                    ? round((float) $summary['average_responses'], 1)
                    : null,
            ];
        }

        return [
            'total_attempts' => (int) ($summary['total_attempts'] ?? 0),
            'pass_count' => (int) ($summary['pass_count'] ?? 0),
            'fail_count' => (int) ($summary['fail_count'] ?? 0),
            'average_score' => $summary['average_score'] !== null
                ? round((float) $summary['average_score'], 2)
                : null,
        ];
    }

    private function competenceOutcomeSql(string $targetOutcome): string
    {
        return $this->buildCompetenceOutcomeSql($targetOutcome, ':outcome');
    }

    private function competenceOutcomeCountSql(string $targetOutcome): string
    {
        return $this->buildCompetenceOutcomeSql($targetOutcome, "'" . $targetOutcome . "'");
    }

    private function buildCompetenceOutcomeSql(string $targetOutcome, string $outcomeExpression): string
    {
        $optionValues = match ($targetOutcome) {
            'completed' => ['1'],
            'completed_with_assistance' => ['2', '3', '4'],
            'needs_training' => ['5'],
            default => [],
        };

        if ($optionValues === []) {
            return '0 = 1';
        }

        $quotedValues = implode(', ', array_map(
            static fn (string $value): string => "'" . $value . "'",
            $optionValues,
        ));

        return sprintf(
            "(aa.outcome = %s OR (
                aa.outcome IS NULL
                AND EXISTS (
                    SELECT 1
                    FROM assessment_attempt_answers answer_rows
                    INNER JOIN assessment_questions question_rows
                        ON question_rows.id = answer_rows.question_id
                    INNER JOIN assessment_question_options option_rows
                        ON option_rows.id = answer_rows.option_id
                    WHERE answer_rows.attempt_id = aa.id
                      AND question_rows.template_id = aa.template_id
                      AND question_rows.sequence_no = 2
                      AND option_rows.option_value IN (%s)
                )
            ))",
            $outcomeExpression,
            $quotedValues,
        );
    }

    private function resolveCompetenceOutcome(?string $outcome, ?string $gradeLabel): ?string
    {
        if ($outcome !== null && $outcome !== '') {
            return $outcome;
        }

        if ($gradeLabel === null || $gradeLabel === '') {
            return $outcome;
        }

        $normalizedLabel = strtolower($gradeLabel);

        if ($normalizedLabel === 'completed') {
            return 'completed';
        }

        if (str_contains($normalizedLabel, 'completed with assistance')) {
            return 'completed_with_assistance';
        }

        if ($normalizedLabel === 'needs training') {
            return 'needs_training';
        }

        return $outcome;
    }
}
