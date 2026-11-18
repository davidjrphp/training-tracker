<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\Request;
use App\Support\Access;
use PDOException;

/**
 * School master data (stored in the facilities table).
 */
final class SchoolService extends BaseService
{
    /** GET /schools */
    public function list(Request $request): void
    {
        $this->access->require($request, Access::MANAGERS);
        [$page, $perPage] = $this->pagination($request, 25);

        $where = ['f.deleted_at IS NULL'];
        $params = [];

        foreach (['province_id' => 'p.id', 'district_id' => 'd.id'] as $key => $column) {
            $value = $this->intInput($request, $key);

            if ($value > 0) {
                $where[] = "{$column} = :{$key}";
                $params[$key] = $value;
            }
        }

        if (($search = $request->string('search')) !== '') {
            $where[] = '(f.name LIKE :search OR f.emis_code LIKE :search OR f.zone_name LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        if (($type = $request->string('school_type')) !== '') {
            $where[] = 'f.facility_type = :school_type';
            $params['school_type'] = $type;
        }

        $from = 'FROM facilities f
                 INNER JOIN districts d ON d.id = f.district_id
                 INNER JOIN provinces p ON p.id = d.province_id
                 WHERE ' . implode(' AND ', $where);

        $result = $this->paginate(
            'SELECT COUNT(*) ' . $from,
            'SELECT f.id, f.name, f.emis_code, f.facility_type AS school_type, f.zone_name, f.ownership,
                    f.head_teacher_name, f.contact_phone, f.is_active,
                    d.id AS district_id, d.name AS district_name, p.id AS province_id, p.name AS province_name,
                    (SELECT COUNT(*) FROM participants pa WHERE pa.home_facility_id = f.id AND pa.deleted_at IS NULL) AS learner_count
             ' . $from . ' ORDER BY p.name, d.name, f.name',
            $params,
            $page,
            $perPage
        );

        $result['summary'] = $this->fetchOne(
            'SELECT COUNT(*) AS total_schools,
                    COUNT(DISTINCT d.id) AS districts_covered,
                    COUNT(DISTINCT p.id) AS provinces_covered
             FROM facilities f
             INNER JOIN districts d ON d.id = f.district_id
             INNER JOIN provinces p ON p.id = d.province_id
             WHERE f.deleted_at IS NULL AND f.is_active = 1'
        );

        $this->ok($result);
    }

    /** POST /schools/save */
    public function save(Request $request): void
    {
        $user = $this->access->require($request, [Access::ADMIN]);
        $id = $this->intInput($request, 'id');
        $payload = [
            'name' => $request->string('name'),
            'district_id' => $this->intInput($request, 'district_id'),
            'emis_code' => strtoupper($request->string('emis_code')),
            'facility_type' => $request->string('school_type'),
            'zone_name' => $request->string('zone_name'),
            'ownership' => $request->string('ownership'),
            'head_teacher_name' => $request->string('head_teacher_name'),
            'contact_phone' => $request->string('contact_phone'),
            'is_active' => $this->boolValue($request->input('is_active', true), true) ? 1 : 0,
        ];

        $errors = [];

        if (mb_strlen($payload['name']) < 3) {
            $errors['name'] = 'Enter the school name.';
        }

        if ($payload['district_id'] <= 0 || $this->fetchValue('SELECT id FROM districts WHERE id = :id', ['id' => $payload['district_id']]) === null) {
            $errors['district_id'] = 'Select the district.';
        }

        if ($payload['facility_type'] !== '' && ! in_array($payload['facility_type'], LookupService::SCHOOL_TYPES, true)) {
            $errors['school_type'] = 'Select a valid school type.';
        }

        $this->failIfErrors($errors);

        foreach (['emis_code', 'facility_type', 'zone_name', 'ownership', 'head_teacher_name', 'contact_phone'] as $key) {
            $payload[$key] = $payload[$key] !== '' ? $payload[$key] : null;
        }

        try {
            if ($id > 0) {
                $before = $this->fetchOne('SELECT * FROM facilities WHERE id = :id AND deleted_at IS NULL', ['id' => $id]);

                if ($before === null) {
                    $this->notFound('School');
                }

                $this->execute(
                    'UPDATE facilities SET name = :name, district_id = :district_id, emis_code = :emis_code,
                        facility_type = :facility_type, zone_name = :zone_name, ownership = :ownership,
                        head_teacher_name = :head_teacher_name, contact_phone = :contact_phone, is_active = :is_active
                     WHERE id = :id',
                    $payload + ['id' => $id]
                );
                $this->audit->log($request, (int) $user['id'], 'school', $id, 'update', $before, $payload);
            } else {
                $this->execute(
                    'INSERT INTO facilities (name, district_id, emis_code, facility_type, zone_name, ownership, head_teacher_name, contact_phone, is_active)
                     VALUES (:name, :district_id, :emis_code, :facility_type, :zone_name, :ownership, :head_teacher_name, :contact_phone, :is_active)',
                    $payload
                );
                $id = (int) $this->db->lastInsertId();
                $this->audit->log($request, (int) $user['id'], 'school', $id, 'create', null, $payload);
            }
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                $this->failIfErrors([
                    'emis_code' => 'A school with this EMIS code, or with this name in the same district, already exists.',
                ]);
            }

            throw $exception;
        }

        $this->ok(['id' => $id], 'School saved.');
    }
}
