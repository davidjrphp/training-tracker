<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\HttpException;
use App\Core\Request;
use App\Support\Access;
use Throwable;

/**
 * Learner self-registration.
 *
 *  1. A learner opens the public registration form, gives their province / district / school and
 *     picks one of the OPEN cohorts matching that location (district matches first, then province;
 *     soonest start first - the top match is recommended).
 *  2. The request waits as "pending". It is NOT an enrolment, so it never appears in rosters,
 *     attendance, dashboards or completion rules.
 *  3. A facilitator assigned to the cohort (or a coordinator/admin) confirms or rejects it.
 *     Confirming creates/updates the learner profile, issues the Learner ID (HL-LRN-xxxxx) and the
 *     enrolment. The facilitator shares the Learner ID manually (e-mail/SMS integration later).
 */
final class RegistrationService extends BaseService
{
    private const SUBMIT_LIMIT_KEY = 'public_registration_submissions';
    private const STATUS_LIMIT_KEY = 'public_registration_status_checks';

    // ------------------------------------------------------------------ public

    /** GET /public/registration/lookups */
    public function lookups(Request $request): void
    {
        $provinces = [];

        foreach ($this->fetchAll('SELECT id, name FROM provinces ORDER BY name') as $row) {
            $provinces[(int) $row['id']] = ['id' => (int) $row['id'], 'name' => $row['name'], 'districts' => []];
        }

        foreach ($this->fetchAll('SELECT id, province_id, name FROM districts ORDER BY name') as $row) {
            $provinces[(int) $row['province_id']]['districts'][] = ['id' => (int) $row['id'], 'name' => $row['name']];
        }

        $this->ok([
            'geography' => array_values($provinces),
            'job_titles' => LookupService::LEARNER_JOB_TITLES,
            'qualifications' => LookupService::QUALIFICATIONS,
            'experience_bands' => LookupService::EXPERIENCE_BANDS,
        ]);
    }

    /** GET /public/registration/schools?district_id= */
    public function schools(Request $request): void
    {
        $this->ok([
            'schools' => $this->fetchAll(
                'SELECT id, name, emis_code, facility_type AS school_type FROM facilities
                 WHERE district_id = :district AND is_active = 1 AND deleted_at IS NULL ORDER BY name',
                ['district' => $this->intInput($request, 'district_id')]
            ),
        ]);
    }

    /** GET /public/registration/cohorts?province_id=&district_id= - open cohorts matching the location */
    public function openCohorts(Request $request): void
    {
        $provinceId = $this->intInput($request, 'province_id');
        $districtId = $this->intInput($request, 'district_id');

        if ($provinceId <= 0) {
            $this->failIfErrors(['province_id' => 'Select your province.']);
        }

        $rows = $this->fetchAll(
            "SELECT te.id, te.cohort_code, te.title, te.description, te.start_date, te.end_date, te.daily_start_time,
                    te.venue_name, te.contact_hours, te.district_id, tp.name AS program_name,
                    d.name AS district_name, p.name AS province_name,
                    (SELECT COUNT(*) FROM cohort_days cd WHERE cd.training_event_id = te.id) AS day_count,
                    CASE WHEN te.district_id = :district THEN 'district' ELSE 'province' END AS match_level
             FROM training_events te
             INNER JOIN training_programs tp ON tp.id = te.program_id
             LEFT JOIN districts d ON d.id = te.district_id
             LEFT JOIN provinces p ON p.id = te.province_id
             WHERE te.deleted_at IS NULL AND te.cohort_code IS NOT NULL
               AND te.status = 'scheduled' AND te.self_registration_open = 1
               AND te.start_date >= CURRENT_DATE
               AND te.province_id = :province
             ORDER BY (te.district_id = :district_order) DESC, te.start_date ASC, te.id ASC",
            ['district' => $districtId, 'district_order' => $districtId, 'province' => $provinceId]
        );

        $this->ok([
            'cohorts' => array_map(static fn (array $row, int $index): array => [
                'id' => (int) $row['id'],
                'cohort_code' => $row['cohort_code'],
                'title' => $row['title'],
                'description' => $row['description'],
                'program_name' => $row['program_name'],
                'start_date' => $row['start_date'],
                'end_date' => $row['end_date'],
                'daily_start_time' => substr((string) $row['daily_start_time'], 0, 5),
                'day_count' => (int) $row['day_count'],
                'venue_name' => $row['venue_name'],
                'contact_hours' => $row['contact_hours'] !== null ? (float) $row['contact_hours'] : null,
                'district_name' => $row['district_name'],
                'province_name' => $row['province_name'],
                'match_level' => $row['match_level'],
                'recommended' => $index === 0,
                'registration_closes' => $row['start_date'],
            ], $rows, array_keys($rows)),
            // Published cohorts in the province that are NOT open, with the reason - so learners
            // understand why a training they know about is not listed.
            'unavailable' => array_map(static function (array $row): array {
                $today = date('Y-m-d');
                $end = $row['end_date'] ?: $row['start_date'];

                return [
                    'title' => $row['title'],
                    'cohort_code' => $row['cohort_code'],
                    'start_date' => $row['start_date'],
                    'end_date' => $end,
                    'district_name' => $row['district_name'],
                    'reason' => (int) $row['self_registration_open'] !== 1
                        ? 'self_registration_off'
                        : ($end < $today ? 'ended' : 'in_session'),
                ];
            }, $this->fetchAll(
                "SELECT te.title, te.cohort_code, te.start_date, te.end_date, te.self_registration_open, d.name AS district_name
                 FROM training_events te LEFT JOIN districts d ON d.id = te.district_id
                 WHERE te.deleted_at IS NULL AND te.cohort_code IS NOT NULL AND te.status = 'scheduled'
                   AND te.province_id = :province
                   AND NOT (te.self_registration_open = 1 AND te.start_date >= CURRENT_DATE)
                   AND COALESCE(te.end_date, te.start_date) >= DATE_SUB(CURRENT_DATE, INTERVAL 30 DAY)
                 ORDER BY (te.district_id = :district) DESC, te.start_date DESC
                 LIMIT 5",
                ['province' => $provinceId, 'district' => $districtId]
            )),
        ]);
    }

    /** POST /public/registration - a learner registers themselves for a cohort */
    public function submit(Request $request): void
    {
        $input = $request->body();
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
            'school_id' => $this->nullableInt($input['school_id'] ?? null),
        ];
        $cohortId = $this->nullableInt($input['cohort_id'] ?? null);
        $errors = [];

        if (mb_strlen($data['first_name']) < 2) {
            $errors['first_name'] = 'Enter your first name.';
        }

        if (mb_strlen($data['last_name']) < 2) {
            $errors['last_name'] = 'Enter your last name.';
        }

        if (! in_array($data['sex'], ['male', 'female'], true)) {
            $errors['sex'] = 'Select your sex.';
        }

        if (! preg_match('/^\d{6}\/\d{2}\/\d$/', $data['nrc'])) {
            $errors['nrc'] = 'Enter your NRC number in the format 123456/78/1.';
        }

        if ($data['phone'] === '' || ! preg_match('/^\+?\d{9,13}$/', $data['phone'])) {
            $errors['phone'] = 'Enter a mobile number we can reach you on (e.g. 0977123456).';
        }

        if ($data['email'] !== '' && filter_var($data['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address, or leave it blank.';
        }

        if (! in_array($data['job_title'], LookupService::LEARNER_JOB_TITLES, true)) {
            $errors['job_title'] = 'Select your job title.';
        }

        if ($data['highest_education'] !== '' && ! in_array($data['highest_education'], LookupService::QUALIFICATIONS, true)) {
            $errors['highest_education'] = 'Select your qualification.';
        }

        if ($data['experience_band'] !== '' && ! in_array($data['experience_band'], LookupService::EXPERIENCE_BANDS, true)) {
            $errors['experience_band'] = 'Select your experience.';
        }

        if (! $this->boolValue($input['consent'] ?? false)) {
            $errors['consent'] = 'Please confirm your details are correct and agree to how they are used.';
        }

        $school = $data['school_id'] !== null ? $this->fetchOne(
            'SELECT f.id, f.district_id, d.province_id FROM facilities f INNER JOIN districts d ON d.id = f.district_id
             WHERE f.id = :id AND f.is_active = 1 AND f.deleted_at IS NULL',
            ['id' => $data['school_id']]
        ) : null;

        if ($school === null) {
            $errors['school_id'] = 'Select your school.';
        }

        $cohort = $cohortId !== null ? $this->fetchOne(
            "SELECT id, cohort_code, title, start_date, end_date, venue_name, province_id, status, self_registration_open
             FROM training_events WHERE id = :id AND deleted_at IS NULL AND cohort_code IS NOT NULL",
            ['id' => $cohortId]
        ) : null;

        if ($cohort === null || $cohort['status'] !== 'scheduled' || (int) $cohort['self_registration_open'] !== 1 || $cohort['start_date'] < date('Y-m-d')) {
            $errors['cohort_id'] = 'Choose one of the trainings that are open for registration.';
        } elseif ($school !== null && (int) $cohort['province_id'] !== (int) $school['province_id']) {
            $errors['cohort_id'] = 'This training is not in your province. Choose a training near your school.';
        }

        $this->failIfErrors($errors);

        $duplicate = $this->fetchOne(
            "SELECT reference_code, status FROM registration_requests
             WHERE training_event_id = :cohort AND nrc = :nrc AND status IN ('pending', 'confirmed')",
            ['cohort' => $cohortId, 'nrc' => $data['nrc']]
        );

        if ($duplicate !== null) {
            throw new HttpException(
                $duplicate['status'] === 'pending'
                    ? 'You have already registered for this training and are waiting for confirmation.'
                    : 'Your registration for this training is already confirmed.',
                409,
                ['reference' => $duplicate['reference_code']]
            );
        }

        $existingParticipantId = $this->fetchValue('SELECT id FROM participants WHERE nrc = :nrc AND deleted_at IS NULL', ['nrc' => $data['nrc']]);

        if ($existingParticipantId !== null && $this->fetchValue(
            "SELECT id FROM training_registrations WHERE training_event_id = :cohort AND participant_id = :p AND deleted_at IS NULL AND registration_status <> 'cancelled'",
            ['cohort' => $cohortId, 'p' => (int) $existingParticipantId]
        ) !== null) {
            throw new HttpException('You are already enrolled in this training. Sign in to the learner portal with your Learner ID.', 409);
        }

        $details = (new CohortService($this->db, $this->access, $this->audit, $this->events))->registrationDetails($input['registration_details'] ?? null);

        foreach (['employee_number', 'email', 'highest_education', 'experience_band'] as $key) {
            $data[$key] = $data[$key] !== '' ? $data[$key] : null;
        }

        $this->rateLimit(self::SUBMIT_LIMIT_KEY, 10, 'registrations');
        $reference = $this->newReference();
        $this->execute(
            'INSERT INTO registration_requests (reference_code, training_event_id, existing_participant_id, first_name, last_name, sex, nrc,
                employee_number, phone, email, job_title, highest_education, experience_band, school_id, district_id, province_id,
                registration_details, status, consent_given_at, ip_address)
             VALUES (:reference, :cohort, :existing, :first_name, :last_name, :sex, :nrc, :employee_number, :phone, :email, :job_title,
                :highest_education, :experience_band, :school_id, :district_id, :province_id, :details, \'pending\', CURRENT_TIMESTAMP, :ip)',
            $data + [
                'reference' => $reference,
                'cohort' => $cohortId,
                'existing' => $existingParticipantId !== null ? (int) $existingParticipantId : null,
                'district_id' => (int) $school['district_id'],
                'province_id' => (int) $school['province_id'],
                'details' => json_encode($details),
                'ip' => mb_substr((string) $request->ipAddress(), 0, 45) ?: null,
            ]
        );
        $requestId = (int) $this->db->lastInsertId();
        $this->audit->log($request, null, 'registration_request', $requestId, 'submit', null, [
            'reference' => $reference,
            'cohort_code' => $cohort['cohort_code'],
        ]);

        $this->ok([
            'reference' => $reference,
            'cohort' => [
                'cohort_code' => $cohort['cohort_code'],
                'title' => $cohort['title'],
                'start_date' => $cohort['start_date'],
                'end_date' => $cohort['end_date'],
                'venue_name' => $cohort['venue_name'],
            ],
        ], 'Registration received. Your facilitator will confirm it and give you your Learner ID.', 201);
    }

    /** GET /public/registration/status?reference=&nrc= */
    public function status(Request $request): void
    {
        $this->rateLimit(self::STATUS_LIMIT_KEY, 20, 'status checks');
        $reference = strtoupper(trim($request->string('reference')));
        $nrc = strtoupper(preg_replace('/\s+/', '', $request->string('nrc')) ?? '');
        $row = $this->fetchOne(
            'SELECT rr.reference_code, rr.status, rr.review_note, rr.created_at, rr.reviewed_at, rr.first_name,
                    te.cohort_code, te.title, te.start_date, te.end_date, te.venue_name
             FROM registration_requests rr INNER JOIN training_events te ON te.id = rr.training_event_id
             WHERE rr.reference_code = :reference AND rr.nrc = :nrc',
            ['reference' => $reference, 'nrc' => $nrc]
        );

        if ($row === null) {
            throw new HttpException('No registration matches that reference number and NRC.', 404);
        }

        $this->ok([
            'reference' => $row['reference_code'],
            'status' => $row['status'],
            'first_name' => $row['first_name'],
            'submitted_at' => $row['created_at'],
            'reviewed_at' => $row['reviewed_at'],
            'note' => $row['status'] === 'rejected' ? $row['review_note'] : null,
            'cohort' => [
                'cohort_code' => $row['cohort_code'],
                'title' => $row['title'],
                'start_date' => $row['start_date'],
                'end_date' => $row['end_date'],
                'venue_name' => $row['venue_name'],
            ],
        ]);
    }

    // ------------------------------------------------------------------- staff

    /** GET /registrations?status=pending&cohort_id=&search= */
    public function list(Request $request): void
    {
        $user = $this->access->require($request);
        [$page, $perPage] = $this->pagination($request, 25);
        [$scopeSql, $params] = $this->cohortScope($user);
        $where = [$scopeSql, 'te.deleted_at IS NULL'];
        $status = $request->string('status', 'pending') ?: 'pending';

        if ($status !== 'all') {
            $where[] = 'rr.status = :status';
            $params['status'] = $status;
        }

        if (($cohortId = $this->intInput($request, 'cohort_id')) > 0) {
            $where[] = 'rr.training_event_id = :cohort_id';
            $params['cohort_id'] = $cohortId;
        }

        if (($search = $request->string('search')) !== '') {
            $where[] = '(rr.first_name LIKE :search OR rr.last_name LIKE :search OR rr.nrc LIKE :search OR rr.phone LIKE :search OR rr.reference_code LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        $from = 'FROM registration_requests rr
                 INNER JOIN training_events te ON te.id = rr.training_event_id
                 INNER JOIN facilities f ON f.id = rr.school_id
                 INNER JOIN districts d ON d.id = rr.district_id
                 INNER JOIN provinces p ON p.id = rr.province_id
                 LEFT JOIN participants ep ON ep.id = rr.existing_participant_id
                 LEFT JOIN users ru ON ru.id = rr.reviewed_by
                 LEFT JOIN training_registrations tr ON tr.id = rr.training_registration_id
                 LEFT JOIN participants cp ON cp.id = tr.participant_id
                 WHERE ' . implode(' AND ', $where);

        $result = $this->paginate(
            'SELECT COUNT(*) ' . $from,
            "SELECT rr.id, rr.reference_code, rr.status, rr.first_name, rr.last_name, rr.sex, rr.nrc, rr.employee_number, rr.phone, rr.email,
                    rr.job_title, rr.highest_education, rr.experience_band, rr.registration_details, rr.created_at, rr.reviewed_at, rr.review_note,
                    f.name AS school_name, f.emis_code, d.name AS district_name, p.name AS province_name,
                    te.id AS cohort_id, te.cohort_code, te.title AS cohort_title, te.start_date, te.end_date, te.venue_name, te.status AS cohort_status,
                    ep.learner_code AS existing_learner_code,
                    COALESCE(cp.learner_code, ep.learner_code) AS learner_code,
                    CONCAT(ru.first_name, ' ', ru.last_name) AS reviewed_by_name
             {$from}
             ORDER BY (rr.status = 'pending') DESC, rr.created_at " . ($status === 'pending' ? 'ASC' : 'DESC'),
            $params,
            $page,
            $perPage
        );

        $result['items'] = array_map(static function (array $row): array {
            $row['id'] = (int) $row['id'];
            $row['cohort_id'] = (int) $row['cohort_id'];
            $row['registration_details'] = $row['registration_details'] !== null ? json_decode((string) $row['registration_details'], true) : null;

            return $row;
        }, $result['items']);
        $result['counts'] = $this->countsFor($user);

        $this->ok($result);
    }

    /** GET /registrations/summary - pending count for navigation badges */
    public function summary(Request $request): void
    {
        $user = $this->access->require($request);
        $this->ok($this->countsFor($user));
    }

    /** POST /registrations/confirm {id} */
    public function confirm(Request $request): void
    {
        $user = $this->access->require($request);
        $row = $this->requireRequest($user, $this->intInput($request, 'id'));

        if ($row['status'] !== 'pending') {
            throw new HttpException('This registration has already been ' . $row['status'] . '.', 409);
        }

        $cohortService = new CohortService($this->db, $this->access, $this->audit, $this->events);
        $cohort = $this->requireCohortAccess($user, (int) $row['training_event_id']);

        if (in_array($cohort['status'], ['completed', 'cancelled'], true)) {
            throw new HttpException('This cohort is closed. Learners can no longer be confirmed.', 422);
        }

        $learners = new LearnerService($this->db, $this->access, $this->audit, $this->events);
        $this->db->beginTransaction();

        try {
            $result = $learners->upsertLearner([
                'first_name' => $row['first_name'],
                'last_name' => $row['last_name'],
                'sex' => $row['sex'],
                'nrc' => $row['nrc'],
                'employee_number' => $row['employee_number'],
                'phone' => $row['phone'],
                'email' => $row['email'],
                'job_title' => $row['job_title'],
                'highest_education' => $row['highest_education'],
                'experience_band' => $row['experience_band'],
                'school_id' => $row['school_id'],
            ]);
            $learner = $learners->findLearner($result['id']);
            $details = json_decode((string) $row['registration_details'], true) ?: [];
            $registrationId = $cohortService->enrolParticipant($cohort, $learner, $details, (int) $user['id']);
            $this->execute(
                "UPDATE registration_requests SET status = 'confirmed', reviewed_by = :user, reviewed_at = CURRENT_TIMESTAMP,
                    training_registration_id = :registration WHERE id = :id",
                ['user' => (int) $user['id'], 'registration' => $registrationId, 'id' => (int) $row['id']]
            );
            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw $exception;
        }

        if ($result['created']) {
            $this->events->record('learner.created', 'learner', $result['id'], ['learner_code' => $result['learner_code']]);
        }

        $this->audit->log($request, (int) $user['id'], 'registration_request', (int) $row['id'], 'confirm', ['status' => 'pending'], [
            'status' => 'confirmed',
            'reference' => $row['reference_code'],
            'learner_code' => $result['learner_code'],
            'cohort_code' => $cohort['cohort_code'],
        ]);
        $this->engine()->refreshCohort((int) $cohort['id']);

        $this->ok([
            'learner' => [
                'id' => $result['id'],
                'learner_code' => $result['learner_code'],
                'first_name' => $row['first_name'],
                'last_name' => $row['last_name'],
                'phone' => $row['phone'],
                'email' => $row['email'],
                'new_learner' => $result['created'],
            ],
            'cohort' => [
                'cohort_code' => $cohort['cohort_code'],
                'title' => $cohort['title'],
                'start_date' => $cohort['start_date'],
                'end_date' => $cohort['end_date'],
                'venue_name' => $cohort['venue_name'],
            ],
        ], $row['first_name'] . ' ' . $row['last_name'] . ' confirmed. Learner ID ' . $result['learner_code'] . '.');
    }

    /** POST /registrations/reject {id, reason} */
    public function reject(Request $request): void
    {
        $user = $this->access->require($request);
        $row = $this->requireRequest($user, $this->intInput($request, 'id'));
        $reason = $request->string('reason');

        if ($row['status'] !== 'pending') {
            throw new HttpException('This registration has already been ' . $row['status'] . '.', 409);
        }

        if (mb_strlen($reason) < 5) {
            $this->failIfErrors(['reason' => 'Give a short reason. The learner sees it when they check their registration.']);
        }

        $this->execute(
            "UPDATE registration_requests SET status = 'rejected', reviewed_by = :user, reviewed_at = CURRENT_TIMESTAMP, review_note = :reason WHERE id = :id",
            ['user' => (int) $user['id'], 'reason' => mb_substr($reason, 0, 255), 'id' => (int) $row['id']]
        );
        $this->audit->log($request, (int) $user['id'], 'registration_request', (int) $row['id'], 'reject', ['status' => 'pending'], [
            'status' => 'rejected',
            'reason' => $reason,
            'reference' => $row['reference_code'],
        ]);

        $this->ok(null, 'Registration rejected.');
    }

    // ----------------------------------------------------------------- helpers

    private function requireRequest(array $user, int $id): array
    {
        $row = $this->fetchOne('SELECT * FROM registration_requests WHERE id = :id', ['id' => $id]);

        if ($row === null) {
            $this->notFound('Registration');
        }

        // Throws 404 when the user may not manage this cohort (trainers: assigned cohorts only).
        $this->requireCohortAccess($user, (int) $row['training_event_id']);

        return $row;
    }

    private function countsFor(array $user): array
    {
        [$scopeSql, $params] = $this->cohortScope($user);
        $row = $this->fetchOne(
            "SELECT SUM(rr.status = 'pending') AS pending, SUM(rr.status = 'confirmed') AS confirmed, SUM(rr.status = 'rejected') AS rejected
             FROM registration_requests rr INNER JOIN training_events te ON te.id = rr.training_event_id
             WHERE te.deleted_at IS NULL AND {$scopeSql}",
            $params
        );

        return [
            'pending' => (int) ($row['pending'] ?? 0),
            'confirmed' => (int) ($row['confirmed'] ?? 0),
            'rejected' => (int) ($row['rejected'] ?? 0),
        ];
    }

    private function newReference(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

        do {
            $code = 'HL-REG-';

            for ($i = 0; $i < 6; $i++) {
                $code .= $alphabet[random_int(0, strlen($alphabet) - 1)];
            }
        } while ($this->fetchValue('SELECT id FROM registration_requests WHERE reference_code = :code', ['code' => $code]) !== null);

        return $code;
    }

    /** Per-session limit for public endpoints (simple abuse protection). */
    private function rateLimit(string $key, int $max, string $label): void
    {
        $window = 3600;
        $now = time();
        $hits = array_values(array_filter((array) ($_SESSION[$key] ?? []), static fn ($t) => is_int($t) && $now - $t < $window));

        if (count($hits) >= $max) {
            throw new HttpException('Too many ' . $label . ' from this device. Please try again later.', 429);
        }

        $hits[] = $now;
        $_SESSION[$key] = $hits;
    }
}
