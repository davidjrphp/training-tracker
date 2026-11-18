<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use PDO;

final class AttendanceService
{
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

        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(100, max(10, (int) $request->input('per_page', 10)));

        $filters = [
            'search' => $request->string('search'),
            'status' => $request->string('status'),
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

        $summaryStatement = $this->db->prepare(
            "SELECT
                COUNT(*) AS total_registrations,
                SUM(CASE WHEN tr.registration_status = 'registered' THEN 1 ELSE 0 END) AS registered_count,
                SUM(CASE WHEN tr.registration_status = 'attended' THEN 1 ELSE 0 END) AS attended_count,
                SUM(CASE WHEN tr.registration_status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
                SUM(CASE WHEN progress.pretest_submitted_at IS NOT NULL THEN 1 ELSE 0 END) AS pretest_completed_count,
                SUM(CASE WHEN progress.posttest_submitted_at IS NOT NULL THEN 1 ELSE 0 END) AS posttest_completed_count,
                SUM(CASE WHEN progress.evaluation_submitted_at IS NOT NULL THEN 1 ELSE 0 END) AS evaluation_completed_count
            " . $fromClause . ' ' . $whereClause
        );
        $summaryStatement->execute($params);
        $summary = $summaryStatement->fetch() ?: [];

        $itemsStatement = $this->db->prepare(
            'SELECT
                tr.id,
                tr.public_reference_code,
                tr.registration_date,
                tr.registration_status,
                tr.specific_facility_name,
                tr.special_place,
                COALESCE(tr.participant_first_name, p.first_name) AS first_name,
                COALESCE(tr.participant_last_name, p.last_name) AS last_name,
                COALESCE(tr.participant_nrc, p.nrc) AS nrc,
                COALESCE(tr.participant_phone, p.phone) AS phone,
                COALESCE(tr.participant_email, p.email) AS email,
                COALESCE(tr.participant_staff_category, p.staff_category) AS staff_category,
                COALESCE(tr.participant_role_name, p.role_name) AS role_name,
                COALESCE(tr.participant_organization_name, org.name) AS organization_name,
                tp.name AS program_name,
                te.title AS event_title,
                te.training_level,
                prov.name AS province_name,
                dist.name AS district_name,
                fac.name AS facility_name,
                progress.pretest_score,
                progress.pretest_submitted_at,
                progress.posttest_score,
                progress.posttest_submitted_at,
                progress.evaluation_submitted_at
            ' . $fromClause . ' ' . $whereClause . '
            ORDER BY tr.registration_date DESC, tr.id DESC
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
            'message' => 'Attendance records loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $row): array => $this->transformRow($row),
                    $items
                ),
                'summary' => [
                    'total_registrations' => (int) ($summary['total_registrations'] ?? 0),
                    'registered_count' => (int) ($summary['registered_count'] ?? 0),
                    'attended_count' => (int) ($summary['attended_count'] ?? 0),
                    'completed_count' => (int) ($summary['completed_count'] ?? 0),
                    'pretest_completed_count' => (int) ($summary['pretest_completed_count'] ?? 0),
                    'posttest_completed_count' => (int) ($summary['posttest_completed_count'] ?? 0),
                    'evaluation_completed_count' => (int) ($summary['evaluation_completed_count'] ?? 0),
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
            FROM training_registrations tr
            INNER JOIN participants p
                ON p.id = tr.participant_id
               AND p.deleted_at IS NULL
            INNER JOIN training_events te
                ON te.id = tr.training_event_id
               AND te.deleted_at IS NULL
            LEFT JOIN training_programs tp
                ON tp.id = te.program_id
            LEFT JOIN organizations org
                ON org.id = p.organization_id
            LEFT JOIN provinces prov
                ON prov.id = te.province_id
            LEFT JOIN districts dist
                ON dist.id = te.district_id
            LEFT JOIN facilities fac
                ON fac.id = te.facility_id
            LEFT JOIN (
                SELECT
                    aa.training_registration_id,
                    MAX(CASE
                        WHEN tpl.code IN ('pre_test', 'manager_pre_test') THEN aa.percentage_score
                        ELSE NULL
                    END) AS pretest_score,
                    MAX(CASE
                        WHEN tpl.code IN ('pre_test', 'manager_pre_test') THEN aa.submitted_at
                        ELSE NULL
                    END) AS pretest_submitted_at,
                    MAX(CASE
                        WHEN tpl.code IN ('post_test', 'manager_post_test') THEN aa.percentage_score
                        ELSE NULL
                    END) AS posttest_score,
                    MAX(CASE
                        WHEN tpl.code IN ('post_test', 'manager_post_test') THEN aa.submitted_at
                        ELSE NULL
                    END) AS posttest_submitted_at,
                    MAX(CASE
                        WHEN tpl.code = 'training_evaluation' THEN aa.submitted_at
                        ELSE NULL
                    END) AS evaluation_submitted_at
                FROM assessment_attempts aa
                INNER JOIN assessment_templates tpl
                    ON tpl.id = aa.template_id
                WHERE aa.deleted_at IS NULL
                GROUP BY aa.training_registration_id
            ) progress
                ON progress.training_registration_id = tr.id";

        $conditions = ['tr.deleted_at IS NULL'];
        $params = [];

        if ($filters['status'] !== '') {
            $conditions[] = 'tr.registration_status = :status';
            $params['status'] = $filters['status'];
        }

        if ($filters['province_id'] > 0) {
            $conditions[] = 'te.province_id = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'te.district_id = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'te.facility_id = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['search'] !== '') {
            $conditions[] = '(
                tr.public_reference_code LIKE :search
                OR COALESCE(tr.participant_first_name, p.first_name) LIKE :search
                OR COALESCE(tr.participant_last_name, p.last_name) LIKE :search
                OR COALESCE(tr.participant_nrc, p.nrc) LIKE :search
                OR COALESCE(tr.participant_organization_name, org.name) LIKE :search
                OR fac.name LIKE :search
                OR te.title LIKE :search
            )';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function transformRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'reference' => $row['public_reference_code'],
            'registration_date' => $row['registration_date'],
            'registration_status' => $row['registration_status'],
            'participant' => [
                'full_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                'nrc' => $row['nrc'],
                'phone' => $row['phone'],
                'email' => $row['email'],
                'staff_type' => $row['staff_category'],
                'role_name' => $row['role_name'],
            ],
            'organization_name' => $row['organization_name'],
            'training' => [
                'event_title' => $row['event_title'],
                'program_name' => $row['program_name'],
                'training_level' => $row['training_level'],
                'label' => $this->trainingLabel($row),
            ],
            'location' => [
                'province_name' => $row['province_name'],
                'district_name' => $row['district_name'],
                'facility_name' => $row['facility_name'],
                'specific_facility_name' => $row['specific_facility_name'],
                'special_place' => $row['special_place'],
            ],
            'progress' => [
                'pre_test' => [
                    'completed' => $row['pretest_submitted_at'] !== null,
                    'score' => $row['pretest_score'] !== null ? (float) $row['pretest_score'] : null,
                    'submitted_at' => $row['pretest_submitted_at'],
                ],
                'post_test' => [
                    'completed' => $row['posttest_submitted_at'] !== null,
                    'score' => $row['posttest_score'] !== null ? (float) $row['posttest_score'] : null,
                    'submitted_at' => $row['posttest_submitted_at'],
                ],
                'evaluation' => [
                    'completed' => $row['evaluation_submitted_at'] !== null,
                    'submitted_at' => $row['evaluation_submitted_at'],
                ],
            ],
        ];
    }

    private function trainingLabel(array $row): string
    {
        return match ($row['training_level']) {
            'level_1' => 'Level 1 Training',
            'level_2', 'manager' => 'Level 2 Training',
            default => $row['program_name'] ?: $row['event_title'],
        };
    }
}
