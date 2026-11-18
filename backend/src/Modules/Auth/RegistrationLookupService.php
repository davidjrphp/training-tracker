<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Support\Database;
use PDO;

final class RegistrationLookupService
{
    public function __construct(
        private readonly PDO $db,
        private readonly UserRepository $users,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, new UserRepository($db));
    }

    public function registrationLookups(): void
    {
        Response::json([
            'success' => true,
            'message' => 'Registration lookup data loaded.',
            'data' => [
                'job_titles' => $this->simpleList('job_titles', 'title'),
                'organizations' => $this->simpleList('organizations', 'name'),
                'provinces' => $this->simpleList('provinces', 'name'),
                'technical_lanes' => $this->technicalLanes(),
                'supervisors' => $this->users->listSupervisors(),
                'trainer_types' => [
                    ['value' => 'champion', 'label' => 'Champion'],
                    ['value' => 'facility_trainer', 'label' => 'Facility Trainer'],
                ],
            ],
        ]);
    }

    public function districts(Request $request): void
    {
        $provinceId = (int) $request->input('province_id', 0);

        if ($provinceId < 1) {
            throw new ValidationException('Province is required.', [
                'province_id' => 'Select a province first.',
            ]);
        }

        $statement = $this->db->prepare(
            'SELECT id, name AS label
             FROM districts
             WHERE province_id = :province_id
             ORDER BY name ASC'
        );
        $statement->execute(['province_id' => $provinceId]);

        Response::json([
            'success' => true,
            'message' => 'Districts loaded.',
            'data' => [
                'districts' => $statement->fetchAll() ?: [],
            ],
        ]);
    }

    public function facilities(Request $request): void
    {
        $districtId = (int) $request->input('district_id', 0);

        if ($districtId < 1) {
            throw new ValidationException('District is required.', [
                'district_id' => 'Select a district first.',
            ]);
        }

        $statement = $this->db->prepare(
            'SELECT id, name AS label, mfl_code
             FROM facilities
             WHERE district_id = :district_id
               AND deleted_at IS NULL
               AND is_active = 1
             ORDER BY name ASC'
        );
        $statement->execute(['district_id' => $districtId]);

        Response::json([
            'success' => true,
            'message' => 'Facilities loaded.',
            'data' => [
                'facilities' => $statement->fetchAll() ?: [],
            ],
        ]);
    }

    private function simpleList(string $table, string $labelColumn): array
    {
        $allowed = [
            'job_titles' => 'title',
            'organizations' => 'name',
            'provinces' => 'name',
        ];

        if (($allowed[$table] ?? null) !== $labelColumn) {
            return [];
        }

        $statement = $this->db->query(
            sprintf('SELECT id, %s AS label FROM %s ORDER BY %s ASC', $labelColumn, $table, $labelColumn)
        );

        return $statement->fetchAll() ?: [];
    }

    private function technicalLanes(): array
    {
        if (! $this->users->tableExists('technical_lanes')) {
            return [];
        }

        $statement = $this->db->query(
            'SELECT id, code, name AS label
             FROM technical_lanes
             WHERE is_active = 1
             ORDER BY name ASC'
        );

        return $statement->fetchAll() ?: [];
    }
}
