<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use PDO;

final class SearchService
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
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'phone' => preg_replace('/\D+/', '', $request->string('phone')),
            'nrc' => strtoupper($request->string('nrc')),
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

        $itemsStatement = $this->db->prepare(
            'SELECT
                p.id,
                p.first_name,
                p.last_name,
                p.nrc,
                p.email,
                p.phone,
                p.sex,
                p.age_range,
                p.age_years,
                p.staff_category,
                p.role_name,
                p.specific_role_name,
                p.highest_education,
                p.years_of_experience,
                p.experience_band,
                p.created_at,
                org.name AS organization_name,
                COALESCE(home_prov.name, latest_reg.event_province_name) AS province_name,
                COALESCE(home_dist.name, latest_reg.event_district_name) AS district_name,
                COALESCE(home_fac.name, latest_reg.event_facility_name) AS facility_name,
                latest_reg.registration_reference,
                latest_reg.registration_status,
                latest_reg.registration_date,
                latest_reg.program_name,
                latest_reg.training_level
             ' . $fromClause . ' ' . $whereClause . '
             ORDER BY p.updated_at DESC, p.id DESC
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
            'message' => 'Trainee search completed successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $row): array => $this->transformRow($row),
                    $items
                ),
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

        $participantId = (int) $request->input('participant_id', 0);

        if ($participantId <= 0) {
            throw new HttpException('Participant is required.', 422);
        }

        $statement = $this->db->prepare(
            'SELECT
                p.id,
                p.first_name,
                p.last_name,
                p.nrc,
                p.email,
                p.phone,
                p.sex,
                p.age_range,
                p.age_years,
                p.staff_category,
                p.role_name,
                p.specific_role_name,
                p.highest_education,
                p.years_of_experience,
                p.experience_band,
                p.created_at,
                org.id AS organization_id,
                org.name AS organization_name,
                home_prov.id AS home_province_id,
                home_prov.name AS home_province_name,
                home_dist.id AS home_district_id,
                home_dist.name AS home_district_name,
                home_fac.id AS home_facility_id,
                home_fac.name AS home_facility_name,
                latest_reg.registration_reference,
                latest_reg.registration_status,
                latest_reg.registration_date,
                latest_reg.program_name,
                latest_reg.training_level,
                latest_reg.event_title,
                latest_reg.event_province_name,
                latest_reg.event_district_name,
                latest_reg.event_facility_name
             FROM participants p
             LEFT JOIN organizations org
                ON org.id = p.organization_id
             LEFT JOIN provinces home_prov
                ON home_prov.id = p.home_province_id
             LEFT JOIN districts home_dist
                ON home_dist.id = p.home_district_id
             LEFT JOIN facilities home_fac
                ON home_fac.id = p.home_facility_id
             LEFT JOIN (
                SELECT
                    tr.participant_id,
                    tr.public_reference_code AS registration_reference,
                    tr.registration_status,
                    tr.registration_date,
                    tp.name AS program_name,
                    te.training_level,
                    te.title AS event_title,
                    prov.name AS event_province_name,
                    dist.name AS event_district_name,
                    fac.name AS event_facility_name
                FROM training_registrations tr
                INNER JOIN (
                    SELECT participant_id, MAX(id) AS latest_registration_id
                    FROM training_registrations
                    WHERE deleted_at IS NULL
                    GROUP BY participant_id
                ) latest
                    ON latest.latest_registration_id = tr.id
                INNER JOIN training_events te
                    ON te.id = tr.training_event_id
                LEFT JOIN training_programs tp
                    ON tp.id = te.program_id
                LEFT JOIN provinces prov
                    ON prov.id = te.province_id
                LEFT JOIN districts dist
                    ON dist.id = te.district_id
                LEFT JOIN facilities fac
                    ON fac.id = te.facility_id
                WHERE tr.deleted_at IS NULL
             ) latest_reg
                ON latest_reg.participant_id = p.id
             WHERE p.id = :participant_id
               AND p.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['participant_id' => $participantId]);
        $participant = $statement->fetch();

        if (! is_array($participant)) {
            throw new HttpException('Trainee not found.', 404);
        }

        Response::json([
            'success' => true,
            'message' => 'Trainee details loaded successfully.',
            'data' => [
                'participant' => $this->transformDetailRow($participant),
            ],
        ]);
    }

    public function listByFacility(Request $request): void
    {
        $this->requireAdmin($request);

        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(100, max(10, (int) $request->input('per_page', 10)));
        $filters = [
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
        ];

        if ($filters['province_id'] < 1 || $filters['district_id'] < 1 || $filters['facility_id'] < 1) {
            throw new HttpException('Select province, district, and facility before searching.', 422);
        }

        [$fromClause, $whereClause, $params] = $this->buildFacilityQueryParts($filters);

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*) AS aggregate_count ' . $fromClause . ' ' . $whereClause
        );
        $countStatement->execute($params);
        $total = (int) ($countStatement->fetchColumn() ?: 0);
        $totalPages = max(1, (int) ceil($total / $perPage));
        $page = min($page, $totalPages);
        $offset = ($page - 1) * $perPage;

        $itemsStatement = $this->db->prepare(
            'SELECT
                p.id,
                p.first_name,
                p.last_name,
                p.nrc,
                p.email,
                p.phone,
                p.sex,
                p.age_range,
                p.age_years,
                p.staff_category,
                org.name AS organization_name,
                facility_reg.province_name,
                facility_reg.district_name,
                facility_reg.facility_name,
                facility_reg.registration_reference,
                facility_reg.registration_status,
                facility_reg.registration_date,
                facility_reg.program_name,
                facility_reg.training_level
             ' . $fromClause . ' ' . $whereClause . '
             ORDER BY p.last_name ASC, p.first_name ASC, p.id ASC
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
            'message' => 'Facility trainees loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $row): array => $this->transformRow($row),
                    $items
                ),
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
            FROM participants p
            LEFT JOIN organizations org
                ON org.id = p.organization_id
            LEFT JOIN provinces home_prov
                ON home_prov.id = p.home_province_id
            LEFT JOIN districts home_dist
                ON home_dist.id = p.home_district_id
            LEFT JOIN facilities home_fac
                ON home_fac.id = p.home_facility_id
            LEFT JOIN (
                SELECT
                    tr.participant_id,
                    tr.public_reference_code AS registration_reference,
                    tr.registration_status,
                    tr.registration_date,
                    tp.name AS program_name,
                    te.training_level,
                    prov.name AS event_province_name,
                    dist.name AS event_district_name,
                    fac.name AS event_facility_name
                FROM training_registrations tr
                INNER JOIN (
                    SELECT participant_id, MAX(id) AS latest_registration_id
                    FROM training_registrations
                    WHERE deleted_at IS NULL
                    GROUP BY participant_id
                ) latest
                    ON latest.latest_registration_id = tr.id
                INNER JOIN training_events te
                    ON te.id = tr.training_event_id
                LEFT JOIN training_programs tp
                    ON tp.id = te.program_id
                LEFT JOIN provinces prov
                    ON prov.id = te.province_id
                LEFT JOIN districts dist
                    ON dist.id = te.district_id
                LEFT JOIN facilities fac
                    ON fac.id = te.facility_id
                WHERE tr.deleted_at IS NULL
            ) latest_reg
                ON latest_reg.participant_id = p.id";

        $conditions = ['p.deleted_at IS NULL'];
        $params = [];

        if ($filters['first_name'] !== '') {
            $conditions[] = 'p.first_name LIKE :first_name';
            $params['first_name'] = '%' . $filters['first_name'] . '%';
        }

        if ($filters['last_name'] !== '') {
            $conditions[] = 'p.last_name LIKE :last_name';
            $params['last_name'] = '%' . $filters['last_name'] . '%';
        }

        if ($filters['phone'] !== '') {
            $conditions[] = 'REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(p.phone, ""), "+", ""), "-", ""), " ", ""), "(", "") LIKE :phone';
            $params['phone'] = '%' . $filters['phone'] . '%';
        }

        if ($filters['nrc'] !== '') {
            $conditions[] = 'p.nrc LIKE :nrc';
            $params['nrc'] = '%' . $filters['nrc'] . '%';
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function buildFacilityQueryParts(array $filters): array
    {
        $fromClause = "
            FROM participants p
            INNER JOIN (
                SELECT
                    tr.participant_id,
                    tr.public_reference_code AS registration_reference,
                    tr.registration_status,
                    tr.registration_date,
                    tp.name AS program_name,
                    te.training_level,
                    te.province_id,
                    te.district_id,
                    COALESCE(te.facility_id, tr.nominated_facility_id) AS facility_id,
                    prov.name AS province_name,
                    dist.name AS district_name,
                    fac.name AS facility_name
                FROM training_registrations tr
                INNER JOIN (
                    SELECT participant_id, MAX(id) AS latest_registration_id
                    FROM training_registrations
                    WHERE deleted_at IS NULL
                    GROUP BY participant_id
                ) latest
                    ON latest.latest_registration_id = tr.id
                INNER JOIN training_events te
                    ON te.id = tr.training_event_id
                LEFT JOIN training_programs tp
                    ON tp.id = te.program_id
                LEFT JOIN provinces prov
                    ON prov.id = te.province_id
                LEFT JOIN districts dist
                    ON dist.id = te.district_id
                LEFT JOIN facilities fac
                    ON fac.id = COALESCE(te.facility_id, tr.nominated_facility_id)
                WHERE tr.deleted_at IS NULL
            ) facility_reg
                ON facility_reg.participant_id = p.id
            LEFT JOIN organizations org
                ON org.id = p.organization_id";

        $conditions = [
            'p.deleted_at IS NULL',
            'facility_reg.province_id = :province_id',
            'facility_reg.district_id = :district_id',
            'facility_reg.facility_id = :facility_id',
        ];
        $params = [
            'province_id' => $filters['province_id'],
            'district_id' => $filters['district_id'],
            'facility_id' => $filters['facility_id'],
        ];

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function transformRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'full_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
            'nrc' => $row['nrc'],
            'age_label' => $this->ageLabel($row),
            'phone' => $row['phone'],
            'email' => $row['email'],
            'province_name' => $row['province_name'],
            'district_name' => $row['district_name'],
            'facility_name' => $row['facility_name'],
            'organization_name' => $row['organization_name'],
            'staff_category' => $row['staff_category'],
            'latest_registration' => [
                'reference' => $row['registration_reference'],
                'status' => $row['registration_status'],
                'date' => $row['registration_date'],
                'program_name' => $row['program_name'],
                'training_level' => $row['training_level'],
            ],
        ];
    }

    private function transformDetailRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'full_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
            'nrc' => $row['nrc'],
            'email' => $row['email'],
            'phone' => $row['phone'],
            'sex' => $row['sex'],
            'age_label' => $this->ageLabel($row),
            'organization' => [
                'id' => $row['organization_id'] !== null ? (int) $row['organization_id'] : null,
                'name' => $row['organization_name'],
            ],
            'work_profile' => [
                'staff_category' => $row['staff_category'],
                'role_name' => $row['role_name'],
                'specific_role_name' => $row['specific_role_name'],
                'highest_education' => $row['highest_education'],
                'years_of_experience' => $row['years_of_experience'],
                'experience_band' => $row['experience_band'],
            ],
            'home_location' => [
                'province' => $row['home_province_name'],
                'district' => $row['home_district_name'],
                'facility' => $row['home_facility_name'],
            ],
            'latest_registration' => [
                'reference' => $row['registration_reference'],
                'status' => $row['registration_status'],
                'date' => $row['registration_date'],
                'program_name' => $row['program_name'],
                'training_level' => $row['training_level'],
                'event_title' => $row['event_title'],
                'province' => $row['event_province_name'],
                'district' => $row['event_district_name'],
                'facility' => $row['event_facility_name'],
            ],
            'created_at' => $row['created_at'],
        ];
    }

    private function ageLabel(array $row): string
    {
        if (($row['age_range'] ?? null) !== null && trim((string) $row['age_range']) !== '') {
            return trim((string) $row['age_range']);
        }

        if (($row['age_years'] ?? null) !== null) {
            return (string) $row['age_years'] . ' years';
        }

        return 'Not recorded';
    }
}
