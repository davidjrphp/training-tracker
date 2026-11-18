<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use PDO;

final class TrainingCompletionService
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
                COUNT(*) AS total_visits,
                SUM(tv.total_staff) AS total_staff,
                SUM(tv.trained_staff) AS total_trained_staff,
                AVG(
                    CASE
                        WHEN tv.total_staff > 0 THEN (tv.trained_staff / tv.total_staff) * 100
                        ELSE NULL
                    END
                ) AS average_coverage
             " . $fromClause . ' ' . $whereClause
        );
        $summaryStatement->execute($params);
        $summary = $summaryStatement->fetch() ?: [];

        $itemsStatement = $this->db->prepare(
            'SELECT
                tv.id,
                tv.public_reference_code,
                tv.visit_date,
                tv.last_training_date,
                tv.incharge_name,
                tv.incharge_contact,
                tv.incharge_email,
                tv.biometrics_training,
                tv.classroom_training,
                tv.ojt_training,
                tv.submitted_incharge_name,
                tv.submitted_facility_name,
                tv.total_staff,
                tv.trained_staff,
                tv.created_at,
                tv.updated_at,
                prov.name AS province_name,
                dist.name AS district_name,
                fac.name AS facility_name
             ' . $fromClause . ' ' . $whereClause . '
             ORDER BY tv.visit_date DESC, tv.id DESC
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
            'message' => 'Training completion records loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $row): array => $this->transformRow($row),
                    $items
                ),
                'summary' => [
                    'total_visits' => (int) ($summary['total_visits'] ?? 0),
                    'total_staff' => (int) ($summary['total_staff'] ?? 0),
                    'total_trained_staff' => (int) ($summary['total_trained_staff'] ?? 0),
                    'average_coverage' => $summary['average_coverage'] !== null
                        ? round((float) $summary['average_coverage'], 2)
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

        $visitId = (int) $request->input('visit_id', 0);

        if ($visitId <= 0) {
            throw new HttpException('Training completion visit is required.', 422);
        }

        $statement = $this->db->prepare(
            'SELECT
                tv.id,
                tv.public_reference_code,
                tv.visit_date,
                tv.last_training_date,
                tv.incharge_name,
                tv.incharge_contact,
                tv.incharge_email,
                tv.biometrics_training,
                tv.classroom_training,
                tv.ojt_training,
                tv.submitted_incharge_name,
                tv.submitted_facility_name,
                tv.total_staff,
                tv.trained_staff,
                tv.created_at,
                tv.updated_at,
                prov.id AS province_id,
                prov.name AS province_name,
                dist.id AS district_id,
                dist.name AS district_name,
                fac.id AS facility_id,
                fac.name AS facility_name
             FROM training_validation_visits tv
             INNER JOIN provinces prov
                ON prov.id = tv.province_id
             INNER JOIN districts dist
                ON dist.id = tv.district_id
             INNER JOIN facilities fac
                ON fac.id = tv.facility_id
             WHERE tv.id = :visit_id
             LIMIT 1'
        );
        $statement->execute(['visit_id' => $visitId]);
        $visit = $statement->fetch();

        if (! is_array($visit)) {
            throw new HttpException('Training completion record not found.', 404);
        }

        Response::json([
            'success' => true,
            'message' => 'Training completion details loaded successfully.',
            'data' => [
                'visit' => $this->transformDetailRow($visit),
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
            FROM training_validation_visits tv
            INNER JOIN provinces prov
                ON prov.id = tv.province_id
            INNER JOIN districts dist
                ON dist.id = tv.district_id
            INNER JOIN facilities fac
                ON fac.id = tv.facility_id";

        $conditions = ['1 = 1'];
        $params = [];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'tv.province_id = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'tv.district_id = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'tv.facility_id = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['search'] !== '') {
            $conditions[] = '(
                tv.public_reference_code LIKE :search
                OR prov.name LIKE :search
                OR dist.name LIKE :search
                OR fac.name LIKE :search
                OR tv.incharge_name LIKE :search
                OR tv.incharge_contact LIKE :search
                OR tv.incharge_email LIKE :search
                OR tv.submitted_incharge_name LIKE :search
                OR tv.submitted_facility_name LIKE :search
            )';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function transformRow(array $row): array
    {
        $coverage = $this->coveragePercentage(
            (int) $row['trained_staff'],
            (int) $row['total_staff']
        );

        return [
            'id' => (int) $row['id'],
            'reference' => $row['public_reference_code'],
            'visit_date' => $row['visit_date'],
            'province_name' => $row['province_name'],
            'district_name' => $row['district_name'],
            'facility_name' => $row['facility_name'],
            'special_place' => $row['submitted_facility_name'],
            'incharge_name' => $row['incharge_name'],
            'incharge_contact' => $row['incharge_contact'],
            'incharge_email' => $row['incharge_email'],
            'total_staff' => (int) $row['total_staff'],
            'trained_staff' => (int) $row['trained_staff'],
            'coverage_percentage' => $coverage,
            'training_confirmation' => [
                'biometrics_training' => (bool) $row['biometrics_training'],
                'classroom_training' => (bool) $row['classroom_training'],
                'ojt_training' => (bool) $row['ojt_training'],
            ],
            'last_training_date' => $row['last_training_date'],
        ];
    }

    private function transformDetailRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'reference' => $row['public_reference_code'],
            'visit_date' => $row['visit_date'],
            'last_training_date' => $row['last_training_date'],
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
            'location' => [
                'province' => [
                    'id' => (int) $row['province_id'],
                    'name' => $row['province_name'],
                ],
                'district' => [
                    'id' => (int) $row['district_id'],
                    'name' => $row['district_name'],
                ],
                'facility' => [
                    'id' => (int) $row['facility_id'],
                    'name' => $row['facility_name'],
                ],
                'submitted_facility_name' => $row['submitted_facility_name'],
            ],
            'incharge' => [
                'name' => $row['incharge_name'],
                'contact' => $row['incharge_contact'],
                'email' => $row['incharge_email'],
                'submitted_name' => $row['submitted_incharge_name'],
            ],
            'staffing' => [
                'total_staff' => (int) $row['total_staff'],
                'trained_staff' => (int) $row['trained_staff'],
                'coverage_percentage' => $this->coveragePercentage(
                    (int) $row['trained_staff'],
                    (int) $row['total_staff']
                ),
            ],
            'training_confirmation' => [
                'biometrics_training' => (bool) $row['biometrics_training'],
                'classroom_training' => (bool) $row['classroom_training'],
                'ojt_training' => (bool) $row['ojt_training'],
            ],
        ];
    }

    private function coveragePercentage(int $trainedStaff, int $totalStaff): float
    {
        if ($totalStaff <= 0) {
            return 0.0;
        }

        return round(($trainedStaff / $totalStaff) * 100, 2);
    }
}
