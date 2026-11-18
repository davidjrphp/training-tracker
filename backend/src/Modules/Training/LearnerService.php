<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\Request;
use App\Support\Access;

/**
 * Learner profiles (SRS FR-1.1) and longitudinal transcripts (FR-1.4).
 */
final class LearnerService extends BaseService
{
    /** GET /learners */
    public function list(Request $request): void
    {
        $user = $this->access->require($request);
        [$page, $perPage] = $this->pagination($request, 25);

        $where = ['p.deleted_at IS NULL'];
        $params = [];

        if (! Access::isManager($user)) {
            // Trainers only see learners enrolled in their own cohorts.
            $where[] = 'EXISTS (SELECT 1 FROM training_registrations tr
                                INNER JOIN training_event_trainers tet ON tet.training_event_id = tr.training_event_id
                                WHERE tr.participant_id = p.id AND tet.user_id = :scope_user_id)';
            $params['scope_user_id'] = (int) $user['id'];
        }

        if (($search = $request->string('search')) !== '') {
            $where[] = '(p.first_name LIKE :search OR p.last_name LIKE :search OR CONCAT(p.first_name, \' \', p.last_name) LIKE :search
                         OR p.learner_code LIKE :search OR p.nrc LIKE :search OR p.phone LIKE :search OR p.email LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        foreach (['province_id' => 'p.home_province_id', 'district_id' => 'p.home_district_id', 'school_id' => 'p.home_facility_id'] as $key => $column) {
            $value = $this->intInput($request, $key);

            if ($value > 0) {
                $where[] = "{$column} = :{$key}";
                $params[$key] = $value;
            }
        }

        $from = 'FROM participants p
                 LEFT JOIN facilities f ON f.id = p.home_facility_id
                 LEFT JOIN districts d ON d.id = p.home_district_id
                 LEFT JOIN provinces pr ON pr.id = p.home_province_id
                 WHERE ' . implode(' AND ', $where);

        $result = $this->paginate(
            'SELECT COUNT(*) ' . $from,
            "SELECT p.id, p.learner_code, p.first_name, p.last_name, p.sex, p.nrc, p.phone, p.email, p.job_title,
                    f.name AS school_name, d.name AS district_name, pr.name AS province_name,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.participant_id = p.id AND tr.deleted_at IS NULL) AS enrolments,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.participant_id = p.id AND tr.deleted_at IS NULL AND tr.completion_status = 'completed') AS completed,
                    (SELECT COUNT(*) FROM certificates c INNER JOIN training_registrations tr ON tr.id = c.training_registration_id
                      WHERE tr.participant_id = p.id AND c.revoked_at IS NULL) AS certificates
             {$from}
             ORDER BY p.created_at DESC, p.id DESC",
            $params,
            $page,
            $perPage
        );

        $this->ok($result);
    }

    /** GET /learners/show?id= */
    public function show(Request $request): void
    {
        $user = $this->access->require($request);
        $learner = $this->findLearner($this->intInput($request, 'id'));

        if ($learner === null) {
            $this->notFound('Learner');
        }

        $enrolments = $this->fetchAll(
            'SELECT tr.id, tr.training_event_id, tr.registration_date, tr.registration_status, tr.completion_status, tr.completed_at
             FROM training_registrations tr
             WHERE tr.participant_id = :id AND tr.deleted_at IS NULL',
            ['id' => (int) $learner['id']]
        );

        if (! Access::isManager($user)) {
            [$scopeSql, $scopeParams] = $this->cohortScope($user);
            $allowed = array_map('intval', array_column($this->fetchAll(
                "SELECT te.id FROM training_events te WHERE {$scopeSql}",
                $scopeParams
            ), 'id'));

            if (array_intersect($allowed, array_map('intval', array_column($enrolments, 'training_event_id'))) === []) {
                $this->notFound('Learner');
            }
        }

        $engine = $this->engine();
        $transcript = [];

        foreach ($enrolments as $enrolment) {
            $ledger = $engine->refreshRegistration((int) $enrolment['id']);
            $cohort = $this->fetchOne(
                'SELECT te.id, te.cohort_code, te.title, te.start_date, te.end_date, te.contact_hours, te.status, tp.name AS program_name
                 FROM training_events te INNER JOIN training_programs tp ON tp.id = te.program_id WHERE te.id = :id',
                ['id' => (int) $enrolment['training_event_id']]
            );

            $transcript[] = [
                'registration_id' => (int) $enrolment['id'],
                'cohort' => $cohort,
                'enrolled_on' => $enrolment['registration_date'],
                'status' => $ledger['status'] ?? $enrolment['completion_status'],
                'completed_at' => $enrolment['completed_at'],
                'ledger' => $ledger,
            ];
        }

        usort($transcript, static fn (array $a, array $b): int => strcmp((string) ($b['cohort']['start_date'] ?? ''), (string) ($a['cohort']['start_date'] ?? '')));

        $this->ok([
            'learner' => $learner,
            'transcript' => $transcript,
        ]);
    }

    /** POST /learners/save */
    public function save(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $id = $this->intInput($request, 'id');
        $result = $this->upsertLearner($request->body(), $id > 0 ? $id : null);
        $this->audit->log($request, (int) $user['id'], 'learner', $result['id'], $result['created'] ? 'create' : 'update', null, $result['data']);

        if ($result['created']) {
            $this->events->record('learner.created', 'learner', $result['id'], [
                'learner_code' => $result['learner_code'],
            ]);
        }

        $this->ok(['id' => $result['id'], 'learner_code' => $result['learner_code']], 'Learner saved.');
    }

    public function findLearner(int $id): ?array
    {
        if ($id <= 0) {
            return null;
        }

        return $this->fetchOne(
            'SELECT p.id, p.learner_code, p.first_name, p.last_name, p.sex, p.nrc, p.employee_number, p.phone, p.email,
                    p.job_title, p.highest_education, p.experience_band, p.created_at, p.last_portal_login_at,
                    p.home_province_id AS province_id, pr.name AS province_name,
                    p.home_district_id AS district_id, d.name AS district_name,
                    p.home_facility_id AS school_id, f.name AS school_name, f.emis_code AS school_emis_code, f.zone_name
             FROM participants p
             LEFT JOIN provinces pr ON pr.id = p.home_province_id
             LEFT JOIN districts d ON d.id = p.home_district_id
             LEFT JOIN facilities f ON f.id = p.home_facility_id
             WHERE p.id = :id AND p.deleted_at IS NULL',
            ['id' => $id]
        );
    }

    /**
     * Validates and creates/updates a learner. When $id is null an existing learner with the same
     * national ID is updated instead of duplicated (participant identity is keyed on NRC).
     *
     * @return array{id: int, learner_code: string, created: bool, data: array}
     */
    public function upsertLearner(array $input, ?int $id = null): array
    {
        $value = static fn (string $key): string => is_scalar($input[$key] ?? null) ? trim((string) $input[$key]) : '';

        $data = [
            'first_name' => $value('first_name'),
            'last_name' => $value('last_name'),
            'sex' => strtolower($value('sex')),
            'nrc' => strtoupper(preg_replace('/\s+/', '', $value('nrc')) ?? ''),
            'employee_number' => $value('employee_number'),
            'phone' => preg_replace('/[^\d+]/', '', $value('phone')) ?? '',
            'email' => strtolower($value('email')),
            'job_title' => $value('job_title'),
            'highest_education' => $value('highest_education'),
            'experience_band' => $value('experience_band'),
            'home_facility_id' => $this->nullableInt($input['school_id'] ?? null),
        ];

        $errors = [];

        if (mb_strlen($data['first_name']) < 2) {
            $errors['first_name'] = 'Enter the first name.';
        }

        if (mb_strlen($data['last_name']) < 2) {
            $errors['last_name'] = 'Enter the last name.';
        }

        if (! in_array($data['sex'], ['male', 'female'], true)) {
            $errors['sex'] = 'Select sex.';
        }

        if (! preg_match('/^\d{6}\/\d{2}\/\d$/', $data['nrc']) && ! preg_match('/^[A-Z0-9\/-]{5,30}$/', $data['nrc'])) {
            $errors['nrc'] = 'Enter a valid NRC (e.g. 123456/78/1) or employee ID.';
        }

        if ($data['phone'] !== '' && ! preg_match('/^\+?\d{9,13}$/', $data['phone'])) {
            $errors['phone'] = 'Enter a valid phone number (e.g. 0977123456).';
        }

        if ($data['email'] !== '' && filter_var($data['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        }

        if ($data['job_title'] === '') {
            $errors['job_title'] = 'Select the job title.';
        }

        $school = null;

        if ($data['home_facility_id'] === null) {
            $errors['school_id'] = 'Select the school.';
        } else {
            $school = $this->fetchOne(
                'SELECT f.id, f.district_id, d.province_id FROM facilities f INNER JOIN districts d ON d.id = f.district_id
                 WHERE f.id = :id AND f.deleted_at IS NULL',
                ['id' => $data['home_facility_id']]
            );

            if ($school === null) {
                $errors['school_id'] = 'Select a valid school.';
            }
        }

        $existingByNrc = $data['nrc'] !== ''
            ? $this->fetchOne('SELECT id FROM participants WHERE nrc = :nrc', ['nrc' => $data['nrc']])
            : null;

        if ($id !== null && $existingByNrc !== null && (int) $existingByNrc['id'] !== $id) {
            $errors['nrc'] = 'Another learner is already registered with this NRC / ID.';
        }

        $this->failIfErrors($errors);

        foreach (['employee_number', 'phone', 'email', 'highest_education', 'experience_band'] as $key) {
            $data[$key] = $data[$key] !== '' ? $data[$key] : null;
        }

        $data['home_district_id'] = (int) $school['district_id'];
        $data['home_province_id'] = (int) $school['province_id'];
        $id ??= $existingByNrc !== null ? (int) $existingByNrc['id'] : null;
        $created = $id === null;

        if ($created) {
            $this->execute(
                'INSERT INTO participants (first_name, last_name, sex, nrc, employee_number, phone, email, job_title, role_name,
                                           highest_education, experience_band, home_facility_id, home_district_id, home_province_id)
                 VALUES (:first_name, :last_name, :sex, :nrc, :employee_number, :phone, :email, :job_title, :job_title_role,
                         :highest_education, :experience_band, :home_facility_id, :home_district_id, :home_province_id)',
                $data + ['job_title_role' => $data['job_title']]
            );
            $id = (int) $this->db->lastInsertId();
            $this->execute(
                "UPDATE participants SET learner_code = CONCAT('HL-LRN-', LPAD(id, 5, '0')) WHERE id = :id",
                ['id' => $id]
            );
        } else {
            if ($this->fetchValue('SELECT id FROM participants WHERE id = :id AND deleted_at IS NULL', ['id' => $id]) === null) {
                $this->notFound('Learner');
            }

            $this->execute(
                'UPDATE participants SET first_name = :first_name, last_name = :last_name, sex = :sex, nrc = :nrc,
                    employee_number = :employee_number, phone = :phone, email = :email, job_title = :job_title, role_name = :job_title_role,
                    highest_education = :highest_education, experience_band = :experience_band,
                    home_facility_id = :home_facility_id, home_district_id = :home_district_id, home_province_id = :home_province_id
                 WHERE id = :id',
                $data + ['job_title_role' => $data['job_title'], 'id' => $id]
            );
        }

        return [
            'id' => $id,
            'learner_code' => (string) $this->fetchValue('SELECT learner_code FROM participants WHERE id = :id', ['id' => $id]),
            'created' => $created,
            'data' => $data,
        ];
    }
}
