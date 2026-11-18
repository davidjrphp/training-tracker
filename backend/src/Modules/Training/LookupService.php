<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\Request;
use App\Support\Access;

final class LookupService extends BaseService
{
    public const LEARNER_JOB_TITLES = [
        'School Health Focal Point Teacher',
        'School Health Coordinator',
        'Class Teacher',
        'Senior Teacher',
        'Head Teacher',
        'Deputy Head Teacher',
        'Guidance & Counselling Teacher',
        'School In-Service Coordinator (SIC)',
        'Zonal In-Service Coordinator (ZIC)',
        'Community School Teacher',
        'District Education Officer',
        'Other',
    ];

    public const QUALIFICATIONS = ['Certificate', 'Diploma', "Bachelor's degree", "Master's degree or higher", 'Other'];
    public const EXPERIENCE_BANDS = ['Less than 2 years', '2 - 5 years', '6 - 10 years', 'More than 10 years'];
    public const SCHOOL_TYPES = ['Primary School', 'Secondary School', 'Combined School', 'Community School', 'Special School', 'Early Childhood Centre'];
    public const OWNERSHIP_TYPES = ['Government', 'Grant-Aided', 'Community', 'Private'];

    /** GET /lookups/training - everything the staff forms need in one request. */
    public function training(Request $request): void
    {
        $this->access->require($request);

        $this->ok([
            'geography' => $this->geography(),
            'programs' => $this->fetchAll(
                'SELECT id, code, name, category, default_days, default_contact_hours
                 FROM training_programs WHERE is_active = 1 ORDER BY name'
            ),
            'templates' => $this->fetchAll(
                "SELECT t.id, t.code, t.name, t.kind, t.program_id,
                        (SELECT COUNT(*) FROM assessment_questions q WHERE q.template_id = t.id AND q.is_active = 1) AS question_count
                 FROM assessment_templates t
                 WHERE t.is_active = 1 AND t.kind <> 'legacy'
                 ORDER BY t.kind, t.name"
            ),
            'trainers' => array_map(
                static fn (array $row): array => [
                    'id' => (int) $row['id'],
                    'name' => trim($row['first_name'] . ' ' . $row['last_name']),
                    'email' => $row['email'],
                    'role' => $row['role_code'],
                ],
                $this->fetchAll(
                    "SELECT u.id, u.first_name, u.last_name, u.email, r.code AS role_code
                     FROM users u INNER JOIN roles r ON r.id = u.role_id
                     WHERE u.deleted_at IS NULL AND u.account_status = 'active'
                       AND r.code IN ('trainer', 'coordinator', 'admin')
                     ORDER BY (r.code = 'trainer') DESC, u.first_name, u.last_name"
                )
            ),
            'zones' => array_column($this->fetchAll(
                'SELECT DISTINCT zone_name FROM facilities WHERE zone_name IS NOT NULL AND deleted_at IS NULL ORDER BY zone_name'
            ), 'zone_name'),
            'job_titles' => self::LEARNER_JOB_TITLES,
            'qualifications' => self::QUALIFICATIONS,
            'experience_bands' => self::EXPERIENCE_BANDS,
            'school_types' => self::SCHOOL_TYPES,
            'ownership_types' => self::OWNERSHIP_TYPES,
            'roles' => [
                ['code' => Access::ADMIN, 'name' => 'System Administrator'],
                ['code' => Access::COORDINATOR, 'name' => 'Training Coordinator / M&E Officer'],
                ['code' => Access::TRAINER, 'name' => 'Trainer / Facilitator'],
            ],
        ]);
    }

    /** GET /lookups/schools?district_id=&q= */
    public function schools(Request $request): void
    {
        $this->access->require($request);

        $where = ['f.deleted_at IS NULL', 'f.is_active = 1'];
        $params = [];
        $districtId = $this->intInput($request, 'district_id');
        $search = $request->string('q');

        if ($districtId > 0) {
            $where[] = 'f.district_id = :district_id';
            $params['district_id'] = $districtId;
        }

        if ($search !== '') {
            $where[] = '(f.name LIKE :search OR f.emis_code LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        $this->ok([
            'schools' => $this->fetchAll(
                'SELECT f.id, f.name, f.emis_code, f.facility_type AS school_type, f.zone_name,
                        d.id AS district_id, d.name AS district_name, p.id AS province_id, p.name AS province_name
                 FROM facilities f
                 INNER JOIN districts d ON d.id = f.district_id
                 INNER JOIN provinces p ON p.id = d.province_id
                 WHERE ' . implode(' AND ', $where) . '
                 ORDER BY f.name
                 LIMIT 100',
                $params
            ),
        ]);
    }

    private function geography(): array
    {
        $provinces = [];

        foreach ($this->fetchAll('SELECT id, name FROM provinces ORDER BY name') as $province) {
            $provinces[(int) $province['id']] = [
                'id' => (int) $province['id'],
                'name' => $province['name'],
                'districts' => [],
            ];
        }

        foreach ($this->fetchAll('SELECT id, province_id, name FROM districts ORDER BY name') as $district) {
            $provinceId = (int) $district['province_id'];

            if (isset($provinces[$provinceId])) {
                $provinces[$provinceId]['districts'][] = ['id' => (int) $district['id'], 'name' => $district['name']];
            }
        }

        return array_values($provinces);
    }
}
