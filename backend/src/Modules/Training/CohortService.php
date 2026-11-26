<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Support\Access;
use DateInterval;
use DatePeriod;
use DateTimeImmutable;
use Throwable;

/**
 * Training cohorts (training_events) - SRS 3.2, 3.3, 7.3.
 */
final class CohortService extends BaseService
{
    private const STATUSES = ['draft', 'scheduled', 'completed', 'cancelled'];
    private const RESOURCE_TYPES = ['document', 'pdf', 'folder', 'video', 'link'];
    private const MAX_DAYS = 60;
    public const PREREADING_LEAD_DAYS = 14;

    /** GET /cohorts */
    public function list(Request $request): void
    {
        $user = $this->access->require($request);
        [$page, $perPage] = $this->pagination($request, 20);
        [$scopeSql, $params] = $this->cohortScope($user);
        $where = ['te.deleted_at IS NULL', 'te.cohort_code IS NOT NULL', $scopeSql];
        $today = date('Y-m-d');

        if (($search = $request->string('search')) !== '') {
            $where[] = '(te.title LIKE :search OR te.cohort_code LIKE :search OR te.venue_name LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        foreach (['program_id' => 'te.program_id', 'province_id' => 'te.province_id', 'district_id' => 'te.district_id'] as $key => $column) {
            $value = $this->intInput($request, $key);

            if ($value > 0) {
                $where[] = "{$column} = :{$key}";
                $params[$key] = $value;
            }
        }

        if (($trainerId = $this->intInput($request, 'trainer_id')) > 0) {
            $where[] = 'EXISTS (SELECT 1 FROM training_event_trainers ft WHERE ft.training_event_id = te.id AND ft.user_id = :trainer_id)';
            $params['trainer_id'] = $trainerId;
        }

        switch ($request->string('phase')) {
            case 'upcoming':
                $where[] = "te.start_date > :today AND te.status IN ('draft', 'scheduled')";
                $params['today'] = $today;
                break;
            case 'ongoing':
                $where[] = "te.start_date <= :today AND COALESCE(te.end_date, te.start_date) >= :today AND te.status = 'scheduled'";
                $params['today'] = $today;
                break;
            case 'past':
                $where[] = "(COALESCE(te.end_date, te.start_date) < :today OR te.status IN ('completed', 'cancelled'))";
                $params['today'] = $today;
                break;
        }

        if (in_array($status = $request->string('status'), self::STATUSES, true)) {
            $where[] = 'te.status = :status';
            $params['status'] = $status;
        }

        $from = 'FROM training_events te
                 INNER JOIN training_programs tp ON tp.id = te.program_id
                 LEFT JOIN provinces p ON p.id = te.province_id
                 LEFT JOIN districts d ON d.id = te.district_id
                 LEFT JOIN facilities f ON f.id = te.facility_id
                 WHERE ' . implode(' AND ', $where);

        $result = $this->paginate(
            'SELECT COUNT(*) ' . $from,
            "SELECT te.id, te.cohort_code, te.title, te.status, te.start_date, te.end_date, te.venue_name, te.contact_hours,
                    tp.name AS program_name, p.name AS province_name, d.name AS district_name, f.name AS school_name,
                    (SELECT COUNT(*) FROM cohort_days cd WHERE cd.training_event_id = te.id) AS day_count,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.training_event_id = te.id AND tr.deleted_at IS NULL AND tr.registration_status <> 'cancelled') AS enrolled,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.training_event_id = te.id AND tr.deleted_at IS NULL AND tr.completion_status = 'completed') AS completed,
                    (SELECT GROUP_CONCAT(CONCAT(u.first_name, ' ', u.last_name) ORDER BY tet.is_lead DESC SEPARATOR ', ')
                       FROM training_event_trainers tet INNER JOIN users u ON u.id = tet.user_id
                      WHERE tet.training_event_id = te.id) AS trainer_names
             {$from}
             ORDER BY (te.status = 'cancelled'), te.start_date DESC, te.id DESC",
            $params,
            $page,
            $perPage
        );

        $result['items'] = array_map(fn (array $row): array => $row + ['phase' => $this->phase($row)], $result['items']);

        $this->ok($result);
    }

    /** GET /cohorts/show?id= */
    public function show(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'id'));
        $ledgers = $this->engine()->refreshCohort((int) $cohort['id']);

        $statusCounts = array_fill_keys(CompletionEngine::STATUSES, 0);
        $preScores = [];
        $postScores = [];
        $gains = [];

        foreach ($ledgers as $ledger) {
            $statusCounts[$ledger['status']]++;

            if ($ledger['status'] === 'withdrawn') {
                continue;
            }

            if (($score = $ledger['milestones']['pre_test']['score_pct']) !== null) {
                $preScores[] = (float) $score;
            }

            if (($score = $ledger['milestones']['post_test']['best_pct']) !== null) {
                $postScores[] = (float) $score;
            }

            if ($ledger['knowledge_gain'] !== null) {
                $gains[] = (float) $ledger['knowledge_gain'];
            }
        }

        $active = count($ledgers) - $statusCounts['withdrawn'];
        $attendance = $this->fetchOne(
            "SELECT
                SUM(CASE WHEN ar.verification_status = 'verified' AND ar.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) AS attended,
                SUM(CASE WHEN ar.verification_status = 'pending' THEN 1 ELSE 0 END) AS pending
             FROM attendance_records ar
             INNER JOIN training_registrations tr ON tr.id = ar.training_registration_id
             WHERE tr.training_event_id = :id AND tr.registration_status <> 'cancelled'",
            ['id' => (int) $cohort['id']]
        );
        $days = $this->engine()->fetchDays((int) $cohort['id']);
        $elapsed = count(array_filter($days, static fn (array $day): bool => $day['session_date'] <= date('Y-m-d')));
        $possible = $elapsed * $active;

        $this->ok([
            'cohort' => $this->transformCohort($cohort),
            'days' => array_map(static fn (array $day): array => [
                'id' => (int) $day['id'],
                'day_number' => (int) $day['day_number'],
                'session_date' => $day['session_date'],
            ], $days),
            'trainers' => $this->trainers((int) $cohort['id']),
            'resources' => $this->resources((int) $cohort['id']),
            'summary' => [
                'enrolled' => $active,
                'withdrawn' => $statusCounts['withdrawn'],
                'status_counts' => $statusCounts,
                'attendance_rate' => $possible > 0 ? round(((int) $attendance['attended'] / $possible) * 100, 1) : null,
                'pending_verifications' => (int) ($attendance['pending'] ?? 0),
                'avg_pre' => $preScores !== [] ? round(array_sum($preScores) / count($preScores), 1) : null,
                'avg_post' => $postScores !== [] ? round(array_sum($postScores) / count($postScores), 1) : null,
                'avg_gain' => $gains !== [] ? round(array_sum($gains) / count($gains), 1) : null,
                'certificates' => (int) $this->fetchValue(
                    'SELECT COUNT(*) FROM certificates c INNER JOIN training_registrations tr ON tr.id = c.training_registration_id
                     WHERE tr.training_event_id = :id AND c.revoked_at IS NULL',
                    ['id' => (int) $cohort['id']]
                ),
            ],
            'permissions' => [
                'can_manage' => Access::isManager($user),
                'can_mark_attendance' => true,
            ],
            'pending_requests' => (int) $this->fetchValue(
                "SELECT COUNT(*) FROM registration_requests WHERE training_event_id = :id AND status = 'pending'",
                ['id' => (int) $cohort['id']]
            ),
            'publish_checklist' => $cohort['status'] === 'draft' ? $this->publishProblems($cohort) : [],
            'publish_warnings' => $cohort['status'] === 'draft' ? $this->publishWarnings($cohort) : [],
        ]);
    }

    /** POST /cohorts/save */
    public function save(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $id = $this->intInput($request, 'id');
        $existing = $id > 0 ? $this->requireCohortAccess($user, $id) : null;
        $input = $request->body();
        $errors = [];

        $data = [
            'program_id' => $this->intInput($request, 'program_id'),
            'title' => $request->string('title'),
            'description' => $request->string('description'),
            'province_id' => $this->nullableInt($request->input('province_id')),
            'district_id' => $this->nullableInt($request->input('district_id')),
            'facility_id' => $this->nullableInt($request->input('school_id')),
            'venue_name' => $request->string('venue_name'),
            'daily_start_time' => $request->string('daily_start_time', '08:00') ?: '08:00',
            'contact_hours' => is_numeric($request->input('contact_hours')) ? round((float) $request->input('contact_hours'), 1) : null,
            'pre_test_template_id' => $this->nullableInt($request->input('pre_test_template_id')),
            'post_test_template_id' => $this->nullableInt($request->input('post_test_template_id')),
            'trainer_eval_template_id' => $this->nullableInt($request->input('trainer_eval_template_id')),
            'training_eval_template_id' => $this->nullableInt($request->input('training_eval_template_id')),
            'prereading_quiz_template_id' => $this->nullableInt($request->input('prereading_quiz_template_id')),
            'self_registration_open' => $this->boolValue($request->input('self_registration_open'), true) ? 1 : 0,
            'min_attendance_pct' => (int) $request->input('min_attendance_pct', 80),
            'pass_mark_pct' => (int) $request->input('pass_mark_pct', 75),
            'max_post_attempts' => (int) $request->input('max_post_attempts', 2),
            'test_time_limit_minutes' => $this->nullableInt($request->input('test_time_limit_minutes')),
            'lock_pretest_on_day1' => $this->boolValue($request->input('lock_pretest_on_day1'), true) ? 1 : 0,
            'require_prereading' => $this->boolValue($request->input('require_prereading'), true) ? 1 : 0,
            'require_evaluations' => $this->boolValue($request->input('require_evaluations'), true) ? 1 : 0,
            'self_checkin_enabled' => $this->boolValue($request->input('self_checkin_enabled'), true) ? 1 : 0,
        ];

        if ($this->fetchValue('SELECT id FROM training_programs WHERE id = :id AND is_active = 1', ['id' => $data['program_id']]) === null) {
            $errors['program_id'] = 'Select the training programme.';
        }

        if (mb_strlen($data['title']) < 4) {
            $errors['title'] = 'Give the cohort a descriptive title.';
        }

        if ($data['province_id'] === null) {
            $errors['province_id'] = 'Select the province.';
        }

        if (! preg_match('/^\d{2}:\d{2}(:\d{2})?$/', $data['daily_start_time'])) {
            $errors['daily_start_time'] = 'Enter the daily start time (HH:MM).';
        }

        if ($data['min_attendance_pct'] < 0 || $data['min_attendance_pct'] > 100) {
            $errors['min_attendance_pct'] = 'Enter a percentage between 0 and 100.';
        }

        if ($data['pass_mark_pct'] < 1 || $data['pass_mark_pct'] > 100) {
            $errors['pass_mark_pct'] = 'Enter a pass mark between 1 and 100.';
        }

        if ($data['max_post_attempts'] < 1 || $data['max_post_attempts'] > 10) {
            $errors['max_post_attempts'] = 'Allow between 1 and 10 post-test attempts.';
        }

        if ($data['test_time_limit_minutes'] !== null && $data['test_time_limit_minutes'] > 300) {
            $errors['test_time_limit_minutes'] = 'Time limit cannot exceed 300 minutes.';
        }

        foreach ([
            'pre_test_template_id' => 'knowledge_test',
            'post_test_template_id' => 'knowledge_test',
            'trainer_eval_template_id' => 'trainer_evaluation',
            'training_eval_template_id' => 'training_evaluation',
            'prereading_quiz_template_id' => 'prereading_quiz',
        ] as $key => $kind) {
            if ($data[$key] !== null && $this->fetchValue(
                'SELECT id FROM assessment_templates WHERE id = :id AND kind = :kind AND is_active = 1',
                ['id' => $data[$key], 'kind' => $kind]
            ) === null) {
                $errors[$key] = 'Select a valid template.';
            }
        }

        $sessionDates = $this->resolveSessionDates($input, $errors);

        $trainerIds = array_values(array_unique(array_filter(array_map(
            'intval',
            is_array($input['trainer_ids'] ?? null) ? $input['trainer_ids'] : []
        ))));
        $leadTrainerId = $this->nullableInt($input['lead_trainer_id'] ?? null) ?? ($trainerIds[0] ?? null);

        if ($trainerIds === []) {
            $errors['trainer_ids'] = 'Assign at least one trainer / facilitator.';
        } elseif ((int) $this->fetchValue(
            'SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND id IN (' . implode(',', $trainerIds) . ')'
        ) !== count($trainerIds)) {
            $errors['trainer_ids'] = 'One or more selected trainers no longer exist.';
        }

        $this->failIfErrors($errors);

        $data['description'] = $data['description'] !== '' ? $data['description'] : null;
        $data['venue_name'] = $data['venue_name'] !== '' ? $data['venue_name'] : null;
        $data['start_date'] = $sessionDates[0];
        $data['end_date'] = $sessionDates[count($sessionDates) - 1];
        $data['daily_start_time'] = strlen($data['daily_start_time']) === 5 ? $data['daily_start_time'] . ':00' : $data['daily_start_time'];

        $this->db->beginTransaction();

        try {
            if ($existing !== null) {
                $this->execute(
                    'UPDATE training_events SET program_id = :program_id, title = :title, description = :description,
                        province_id = :province_id, district_id = :district_id, facility_id = :facility_id, venue_name = :venue_name,
                        start_date = :start_date, end_date = :end_date, daily_start_time = :daily_start_time, contact_hours = :contact_hours,
                        pre_test_template_id = :pre_test_template_id, post_test_template_id = :post_test_template_id,
                        trainer_eval_template_id = :trainer_eval_template_id, training_eval_template_id = :training_eval_template_id,
                        prereading_quiz_template_id = :prereading_quiz_template_id, self_registration_open = :self_registration_open,
                        min_attendance_pct = :min_attendance_pct, pass_mark_pct = :pass_mark_pct, max_post_attempts = :max_post_attempts,
                        test_time_limit_minutes = :test_time_limit_minutes, lock_pretest_on_day1 = :lock_pretest_on_day1,
                        require_prereading = :require_prereading, require_evaluations = :require_evaluations,
                        self_checkin_enabled = :self_checkin_enabled, updated_by = :updated_by
                     WHERE id = :id',
                    $data + ['updated_by' => (int) $user['id'], 'id' => $id]
                );
            } else {
                $data['cohort_code'] = $this->nextCohortCode($data['start_date']);
                $this->execute(
                    "INSERT INTO training_events (cohort_code, program_id, title, description, province_id, district_id, facility_id,
                        venue_type, venue_name, training_level, start_date, end_date, daily_start_time, contact_hours,
                        pre_test_template_id, post_test_template_id, trainer_eval_template_id, training_eval_template_id,
                        prereading_quiz_template_id, self_registration_open,
                        min_attendance_pct, pass_mark_pct, max_post_attempts, test_time_limit_minutes, lock_pretest_on_day1,
                        require_prereading, require_evaluations, self_checkin_enabled, status, created_by, updated_by)
                     VALUES (:cohort_code, :program_id, :title, :description, :province_id, :district_id, :facility_id,
                        'facility', :venue_name, 'other', :start_date, :end_date, :daily_start_time, :contact_hours,
                        :pre_test_template_id, :post_test_template_id, :trainer_eval_template_id, :training_eval_template_id,
                        :prereading_quiz_template_id, :self_registration_open,
                        :min_attendance_pct, :pass_mark_pct, :max_post_attempts, :test_time_limit_minutes, :lock_pretest_on_day1,
                        :require_prereading, :require_evaluations, :self_checkin_enabled, 'draft', :created_by, :created_by)",
                    $data + ['created_by' => (int) $user['id']]
                );
                $id = (int) $this->db->lastInsertId();
            }

            $this->syncDays($id, $sessionDates);
            $this->syncTrainers($id, $trainerIds, $leadTrainerId);
            $this->db->commit();
        } catch (Throwable $exception) {
            $this->db->rollBack();

            throw $exception;
        }

        $this->audit->log($request, (int) $user['id'], 'cohort', $id, $existing ? 'update' : 'create', $existing, $data + [
            'session_dates' => $sessionDates,
            'trainer_ids' => $trainerIds,
        ]);
        $this->engine()->refreshCohort($id);

        $this->ok(['id' => $id], $existing ? 'Cohort updated.' : 'Cohort created as a draft. Publish it when you are ready to enrol learners.');
    }

    /** POST /cohorts/status  {id, status, reason?} */
    public function setStatus(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'id'));
        $status = $request->string('status');
        $reason = $request->string('reason');

        if (! in_array($status, self::STATUSES, true)) {
            $this->failIfErrors(['status' => 'Select a valid status.']);
        }

        if ($status === 'cancelled' && mb_strlen($reason) < 5) {
            $this->failIfErrors(['reason' => 'Give a reason for cancelling this cohort.']);
        }

        if ($status === 'scheduled' && $cohort['status'] === 'draft') {
            $problems = $this->publishProblems($cohort);

            if ($problems !== []) {
                throw new \App\Core\ValidationException(
                    'This cohort is not ready to publish yet.',
                    ['status' => implode(' ', $problems), 'checklist' => $problems]
                );
            }
        }

        $this->execute(
            'UPDATE training_events SET status = :status, updated_by = :user,
                published_at = CASE WHEN :is_publish = 1 THEN COALESCE(published_at, CURRENT_TIMESTAMP) ELSE published_at END
             WHERE id = :id',
            ['status' => $status, 'user' => (int) $user['id'], 'is_publish' => $status === 'scheduled' ? 1 : 0, 'id' => (int) $cohort['id']]
        );
        $this->audit->log($request, (int) $user['id'], 'cohort', (int) $cohort['id'], 'status_change',
            ['status' => $cohort['status']], ['status' => $status, 'reason' => $reason ?: null]);
        $this->engine()->refreshCohort((int) $cohort['id']);

        $labels = ['draft' => 'moved back to draft', 'scheduled' => 'published', 'completed' => 'closed', 'cancelled' => 'cancelled'];
        $warnings = $status === 'scheduled' && $cohort['status'] === 'draft' ? $this->publishWarnings($cohort) : [];
        $this->ok(['status' => $status, 'warnings' => $warnings], 'Cohort ' . $labels[$status] . '.' . ($warnings !== [] ? ' Note: learners have less than 14 days for the pre-reading.' : ''));
    }

    /**
     * POST /cohorts/resources/save (multipart/form-data or JSON)
     * {cohort_id, id?, title, resource_type, is_mandatory, file? | url?}
     *
     * Managers and the cohort's own facilitators may upload. A resource is either an uploaded
     * file (downloaded through the portal, every download logged) or an external link.
     */
    public function saveResource(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $id = $this->intInput($request, 'id');
        $existing = $id > 0
            ? $this->fetchOne('SELECT * FROM cohort_resources WHERE id = :id AND training_event_id = :cohort', ['id' => $id, 'cohort' => (int) $cohort['id']])
            : null;

        if ($id > 0 && $existing === null) {
            $this->notFound('Resource');
        }

        $upload = $request->file('file');
        $hasUpload = $upload !== null && (int) ($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;
        $url = $request->string('url');
        $data = [
            'title' => $request->string('title'),
            'resource_type' => $request->string('resource_type', 'pdf') ?: 'pdf',
            'is_mandatory' => $this->boolValue($request->input('is_mandatory'), true) ? 1 : 0,
        ];
        $errors = [];

        if (mb_strlen($data['title']) < 3) {
            $errors['title'] = 'Enter a title learners will recognise.';
        }

        if (! in_array($data['resource_type'], self::RESOURCE_TYPES, true)) {
            $errors['resource_type'] = 'Select the resource type.';
        }

        $keepsFile = ! $hasUpload && $url === '' && $existing !== null && $existing['storage_path'] !== null;

        if (! $hasUpload && ! $keepsFile) {
            if ($url === '') {
                $errors['file'] = 'Upload the file learners should download (or give a link).';
            } elseif (filter_var($url, FILTER_VALIDATE_URL) === false || ! preg_match('#^https?://#i', $url)) {
                $errors['url'] = 'Enter a full link starting with https://.';
            }
        }

        $this->failIfErrors($errors);

        $file = $hasUpload ? \App\Support\FileStorage::storePrereading($upload, (int) $cohort['id']) : null;

        if ($file !== null) {
            $data += $file + ['url' => null];
        } elseif (! $keepsFile) {
            $data += ['url' => $url, 'storage_path' => null, 'original_name' => null, 'mime_type' => null, 'file_size' => null];
        }

        if ($existing !== null) {
            $sets = implode(', ', array_map(static fn (string $key): string => "{$key} = :{$key}", array_keys($data)));
            $this->execute("UPDATE cohort_resources SET {$sets} WHERE id = :id", $data + ['id' => $id]);

            if (($file !== null || array_key_exists('url', $data)) && $existing['storage_path'] !== null && ($data['storage_path'] ?? null) !== $existing['storage_path']) {
                \App\Support\FileStorage::delete($existing['storage_path']);
            }
        } else {
            $data += ['url' => null, 'storage_path' => null, 'original_name' => null, 'mime_type' => null, 'file_size' => null];
            $sort = (int) $this->fetchValue('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM cohort_resources WHERE training_event_id = :id', ['id' => (int) $cohort['id']]);
            $this->execute(
                'INSERT INTO cohort_resources (training_event_id, title, url, storage_path, original_name, mime_type, file_size,
                    resource_type, is_mandatory, sort_order, created_by)
                 VALUES (:cohort_id, :title, :url, :storage_path, :original_name, :mime_type, :file_size,
                    :resource_type, :is_mandatory, :sort_order, :created_by)',
                $data + ['cohort_id' => (int) $cohort['id'], 'sort_order' => $sort, 'created_by' => (int) $user['id']]
            );
            $id = (int) $this->db->lastInsertId();
        }

        $this->audit->log($request, (int) $user['id'], 'cohort_resource', $id, $existing ? 'update' : 'create', null, array_diff_key($data, ['storage_path' => 1]));
        $this->engine()->refreshCohort((int) $cohort['id']);
        $this->ok(['resources' => $this->resources((int) $cohort['id'])], 'Pre-reading saved.');
    }

    /** GET /cohorts/resources/file?cohort_id=&id= - staff download of an uploaded file */
    public function downloadResource(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $resource = $this->fetchOne(
            'SELECT storage_path, original_name, mime_type FROM cohort_resources WHERE id = :id AND training_event_id = :cohort',
            ['id' => $this->intInput($request, 'id'), 'cohort' => (int) $cohort['id']]
        );
        $path = \App\Support\FileStorage::absolute($resource['storage_path'] ?? null);

        if ($path === null) {
            $this->notFound('File');
        }

        Response::file($path, (string) $resource['original_name'], $resource['mime_type']);
    }

    /** GET /cohorts/prereading?id= - who downloaded what, and pre-reading quiz results */
    public function prereadingProgress(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'id'));
        $ledgers = $this->engine()->refreshCohort((int) $cohort['id']);
        $resources = $this->resources((int) $cohort['id']);
        $downloads = [];

        foreach ($this->fetchAll(
            'SELECT ral.training_registration_id AS reg_id, ral.resource_id, ral.first_opened_at, ral.open_count
             FROM resource_access_logs ral INNER JOIN cohort_resources cr ON cr.id = ral.resource_id
             WHERE cr.training_event_id = :id',
            ['id' => (int) $cohort['id']]
        ) as $row) {
            $downloads[(int) $row['reg_id']][(int) $row['resource_id']] = [
                'first_at' => $row['first_opened_at'],
                'count' => (int) $row['open_count'],
            ];
        }

        $learners = [];

        foreach ($this->fetchAll(
            "SELECT tr.id AS registration_id, p.id AS learner_id, p.learner_code, p.first_name, p.last_name, f.name AS school_name
             FROM training_registrations tr
             INNER JOIN participants p ON p.id = tr.participant_id
             LEFT JOIN facilities f ON f.id = p.home_facility_id
             WHERE tr.training_event_id = :id AND tr.deleted_at IS NULL AND tr.registration_status <> 'cancelled'
             ORDER BY p.first_name, p.last_name",
            ['id' => (int) $cohort['id']]
        ) as $row) {
            $milestone = $ledgers[(int) $row['registration_id']]['milestones']['prereading'] ?? null;
            $learners[] = [
                'registration_id' => (int) $row['registration_id'],
                'learner_id' => (int) $row['learner_id'],
                'learner_code' => $row['learner_code'],
                'name' => $row['first_name'] . ' ' . $row['last_name'],
                'school_name' => $row['school_name'],
                'downloads' => $downloads[(int) $row['registration_id']] ?? (object) [],
                'prereading' => $milestone,
            ];
        }

        $quizScores = array_values(array_filter(array_map(static fn ($l) => $l['prereading']['quiz_score'] ?? null, $learners), static fn ($v) => $v !== null));

        $this->ok([
            'cohort' => $this->transformCohort($cohort),
            'resources' => $resources,
            'learners' => $learners,
            'summary' => [
                'learners' => count($learners),
                'downloaded_all' => count(array_filter($learners, static fn ($l) => ($l['prereading']['mandatory_total'] ?? 0) > 0
                    && ($l['prereading']['mandatory_opened'] ?? 0) >= ($l['prereading']['mandatory_total'] ?? 0))),
                'quiz_completed' => count($quizScores),
                'avg_quiz_score' => $quizScores !== [] ? round(array_sum($quizScores) / count($quizScores), 1) : null,
            ],
        ]);
    }

    /**
     * Publishing checklist (draft -> published). Pre-reading must be in place at least 14 days
     * before Day 1 so learners have two weeks to download it and sit the pre-reading quiz.
     *
     * @return list<string>
     */
    /**
     * Non-blocking publishing advice. The 14-day pre-reading lead time is recommended but, for
     * flexibility, cohorts may also be published within the final two weeks before Day 1.
     *
     * @return list<string>
     */
    public function publishWarnings(array $cohort): array
    {
        $start = new \DateTimeImmutable((string) $cohort['start_date']);
        $daysToStart = (int) (new \DateTimeImmutable('today'))->diff($start)->format('%r%a');

        if ($daysToStart >= self::PREREADING_LEAD_DAYS) {
            return [];
        }

        return [sprintf(
            'Day 1 is %s, so learners will have less than the recommended %d days for the pre-reading. You can still publish; consider extending the pre-reading time if possible.',
            $daysToStart > 1 ? 'in ' . $daysToStart . ' days' : ($daysToStart === 1 ? 'tomorrow' : ($daysToStart === 0 ? 'today' : 'already past')),
            self::PREREADING_LEAD_DAYS
        )];
    }

    public function publishProblems(array $cohort): array
    {
        $problems = [];
        $cohortId = (int) $cohort['id'];

        if ((int) $this->fetchValue('SELECT COUNT(*) FROM cohort_days WHERE training_event_id = :id', ['id' => $cohortId]) === 0) {
            $problems[] = 'Add the training schedule.';
        }

        if ((int) $cohort['require_prereading'] === 1) {
            if ((int) $this->fetchValue('SELECT COUNT(*) FROM cohort_resources WHERE training_event_id = :id AND is_mandatory = 1', ['id' => $cohortId]) === 0) {
                $problems[] = 'Upload at least one mandatory pre-reading file.';
            }

            if ($cohort['prereading_quiz_template_id'] === null) {
                $problems[] = 'Select a pre-reading quiz.';
            } elseif ((int) $this->fetchValue(
                'SELECT COUNT(*) FROM assessment_questions WHERE template_id = :id AND is_active = 1',
                ['id' => (int) $cohort['prereading_quiz_template_id']]
            ) === 0) {
                $problems[] = 'The selected pre-reading quiz has no questions.';
            }
        }

        if ((int) $this->fetchValue('SELECT COUNT(*) FROM training_event_trainers WHERE training_event_id = :id', ['id' => $cohortId]) === 0) {
            $problems[] = 'Assign at least one facilitator.';
        }

        return $problems;
    }

    /** POST /cohorts/resources/delete  {cohort_id, id} */
    public function deleteResource(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $id = $this->intInput($request, 'id');
        $storagePath = $this->fetchValue('SELECT storage_path FROM cohort_resources WHERE id = :id AND training_event_id = :cohort_id', ['id' => $id, 'cohort_id' => (int) $cohort['id']]);
        $this->execute('DELETE FROM cohort_resources WHERE id = :id AND training_event_id = :cohort_id', ['id' => $id, 'cohort_id' => (int) $cohort['id']]);
        \App\Support\FileStorage::delete(is_string($storagePath) ? $storagePath : null);
        $this->audit->log($request, (int) $user['id'], 'cohort_resource', $id, 'delete');
        $this->engine()->refreshCohort((int) $cohort['id']);
        $this->ok(['resources' => $this->resources((int) $cohort['id'])], 'Resource removed.');
    }

    /**
     * POST /cohorts/enroll
     * {cohort_id, learner_id} for an existing learner, or {cohort_id, learner: {...profile}} for a new one.
     * Optional registration_details: {previous_shn_training, school_has_health_club, school_feeding_programme, grades_taught}
     */
    public function enroll(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));

        if ($cohort['status'] === 'cancelled' || $cohort['status'] === 'completed') {
            throw new HttpException('Learners cannot be enrolled into a closed or cancelled cohort.', 422);
        }

        $learners = new LearnerService($this->db, $this->access, $this->audit, $this->events);
        $learnerId = $this->intInput($request, 'learner_id');
        $createdLearner = false;

        if ($learnerId <= 0) {
            $learnerInput = $request->input('learner');
            $result = $learners->upsertLearner(is_array($learnerInput) ? $learnerInput : []);
            $learnerId = $result['id'];
            $createdLearner = $result['created'];

            if ($createdLearner) {
                $this->events->record('learner.created', 'learner', $learnerId, ['learner_code' => $result['learner_code']]);
            }
        }

        $learner = $learners->findLearner($learnerId);

        if ($learner === null) {
            $this->notFound('Learner');
        }

        $registrationId = $this->enrolParticipant($cohort, $learner, $this->registrationDetails($request->input('registration_details')), (int) $user['id']);

        $this->audit->log($request, (int) $user['id'], 'enrolment', $registrationId, 'enroll', null, [
            'cohort_code' => $cohort['cohort_code'],
            'learner_code' => $learner['learner_code'],
            'new_learner' => $createdLearner,
        ]);
        $this->engine()->refreshCohort((int) $cohort['id']);

        $this->ok([
            'registration_id' => $registrationId,
            'learner' => [
                'id' => $learnerId,
                'learner_code' => $learner['learner_code'],
                'name' => $learner['first_name'] . ' ' . $learner['last_name'],
            ],
        ], $learner['first_name'] . ' ' . $learner['last_name'] . ' (' . $learner['learner_code'] . ') enrolled.');
    }

    /**
     * Creates (or re-activates) the enrolment of a learner in a cohort. Shared by direct staff
     * enrolment and by confirming a learner's self-registration request.
     */
    public function enrolParticipant(array $cohort, array $learner, array $details, int $actorUserId): int
    {
        $learnerId = (int) $learner['id'];
        $existing = $this->fetchOne(
            'SELECT id, registration_status FROM training_registrations WHERE training_event_id = :cohort AND participant_id = :learner',
            ['cohort' => (int) $cohort['id'], 'learner' => $learnerId]
        );

        if ($existing !== null) {
            if ($existing['registration_status'] !== 'cancelled') {
                $this->failIfErrors(['learner_id' => $learner['first_name'] . ' ' . $learner['last_name'] . ' is already enrolled in this cohort.']);
            }

            $this->execute(
                "UPDATE training_registrations SET registration_status = 'registered', withdrawn_reason = NULL, deleted_at = NULL,
                    completion_status = 'not_started', registration_details = :details WHERE id = :id",
                ['details' => json_encode($details), 'id' => (int) $existing['id']]
            );
            $registrationId = (int) $existing['id'];
        } else {
            $this->execute(
                "INSERT INTO training_registrations (training_event_id, participant_id, decision, nominated_facility_id,
                    participant_first_name, participant_last_name, participant_nrc, participant_email, participant_phone,
                    participant_sex, participant_role_name, registration_date, registration_details, used_smartcare,
                    registration_status, registered_by, public_reference_code, completion_status)
                 VALUES (:cohort, :learner, 'facility', :school, :first_name, :last_name, :nrc, :email, :phone, :sex, :job_title,
                    CURRENT_DATE, :details, 0, 'registered', :registered_by, :reference, 'not_started')",
                [
                    'cohort' => (int) $cohort['id'],
                    'learner' => $learnerId,
                    'school' => $learner['school_id'],
                    'first_name' => $learner['first_name'],
                    'last_name' => $learner['last_name'],
                    'nrc' => $learner['nrc'],
                    'email' => $learner['email'],
                    'phone' => $learner['phone'],
                    'sex' => $learner['sex'],
                    'job_title' => $learner['job_title'],
                    'details' => json_encode($details),
                    'registered_by' => $actorUserId,
                    'reference' => 'HL-ENR-TMP-' . bin2hex(random_bytes(6)),
                ]
            );
            $registrationId = (int) $this->db->lastInsertId();
            $this->execute(
                "UPDATE training_registrations SET public_reference_code = CONCAT('HL-ENR-', LPAD(id, 6, '0')) WHERE id = :id",
                ['id' => $registrationId]
            );
        }

        return $registrationId;
    }

    /** POST /cohorts/withdraw  {registration_id, reason} */
    public function withdraw(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);
        $registration = $this->fetchOne(
            'SELECT id, training_event_id, registration_status FROM training_registrations WHERE id = :id AND deleted_at IS NULL',
            ['id' => $this->intInput($request, 'registration_id')]
        );

        if ($registration === null) {
            $this->notFound('Enrolment');
        }

        $this->requireCohortAccess($user, (int) $registration['training_event_id']);
        $reason = $request->string('reason');

        if (mb_strlen($reason) < 5) {
            $this->failIfErrors(['reason' => 'Give a reason for withdrawing this learner.']);
        }

        $this->execute(
            "UPDATE training_registrations SET registration_status = 'cancelled', withdrawn_reason = :reason WHERE id = :id",
            ['reason' => $reason, 'id' => (int) $registration['id']]
        );
        $this->audit->log($request, (int) $user['id'], 'enrolment', (int) $registration['id'], 'withdraw',
            ['registration_status' => $registration['registration_status']], ['registration_status' => 'cancelled', 'reason' => $reason]);
        $this->engine()->refreshCohort((int) $registration['training_event_id']);

        $this->ok(null, 'Learner withdrawn from the cohort.');
    }

    /** GET /cohorts/progress?id=  - Individual Learner Progress Matrix (FR-7.3) */
    public function progress(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'id'));
        $this->ok($this->buildProgress($cohort));
    }

    public function buildProgress(array $cohort): array
    {
        $ledgers = $this->engine()->refreshCohort((int) $cohort['id']);
        $learners = [];

        foreach ($this->fetchAll(
            'SELECT tr.id AS registration_id, tr.registration_status, tr.withdrawn_reason, p.id, p.learner_code, p.first_name, p.last_name,
                    p.sex, p.phone, p.job_title, f.name AS school_name, d.name AS district_name
             FROM training_registrations tr
             INNER JOIN participants p ON p.id = tr.participant_id
             LEFT JOIN facilities f ON f.id = p.home_facility_id
             LEFT JOIN districts d ON d.id = p.home_district_id
             WHERE tr.training_event_id = :id AND tr.deleted_at IS NULL
             ORDER BY p.first_name, p.last_name',
            ['id' => (int) $cohort['id']]
        ) as $row) {
            $learners[] = [
                'registration_id' => (int) $row['registration_id'],
                'learner_id' => (int) $row['id'],
                'learner_code' => $row['learner_code'],
                'name' => $row['first_name'] . ' ' . $row['last_name'],
                'sex' => $row['sex'],
                'phone' => $row['phone'],
                'job_title' => $row['job_title'],
                'school_name' => $row['school_name'],
                'district_name' => $row['district_name'],
                'withdrawn_reason' => $row['withdrawn_reason'],
                'ledger' => $ledgers[(int) $row['registration_id']] ?? null,
            ];
        }

        return [
            'cohort' => $this->transformCohort($cohort),
            'days' => array_map(static fn (array $day): array => [
                'day_number' => (int) $day['day_number'],
                'session_date' => $day['session_date'],
            ], $this->engine()->fetchDays((int) $cohort['id'])),
            'trainers' => $this->trainers((int) $cohort['id']),
            'learners' => $learners,
        ];
    }

    public function transformCohort(array $cohort): array
    {
        return [
            'id' => (int) $cohort['id'],
            'cohort_code' => $cohort['cohort_code'],
            'title' => $cohort['title'],
            'description' => $cohort['description'],
            'status' => $cohort['status'],
            'phase' => $this->phase($cohort),
            'program' => ['id' => (int) $cohort['program_id'], 'name' => $cohort['program_name'] ?? null],
            'province_id' => $cohort['province_id'] !== null ? (int) $cohort['province_id'] : null,
            'district_id' => $cohort['district_id'] !== null ? (int) $cohort['district_id'] : null,
            'school_id' => $cohort['facility_id'] !== null ? (int) $cohort['facility_id'] : null,
            'province_name' => $this->fetchValue('SELECT name FROM provinces WHERE id = :id', ['id' => (int) $cohort['province_id']]),
            'district_name' => $this->fetchValue('SELECT name FROM districts WHERE id = :id', ['id' => (int) $cohort['district_id']]),
            'school_name' => $this->fetchValue('SELECT name FROM facilities WHERE id = :id', ['id' => (int) $cohort['facility_id']]),
            'venue_name' => $cohort['venue_name'],
            'start_date' => $cohort['start_date'],
            'end_date' => $cohort['end_date'],
            'daily_start_time' => substr((string) $cohort['daily_start_time'], 0, 5),
            'contact_hours' => $cohort['contact_hours'] !== null ? (float) $cohort['contact_hours'] : null,
            'templates' => [
                'pre_test' => $this->templateRef($cohort['pre_test_template_id']),
                'post_test' => $this->templateRef($cohort['post_test_template_id']),
                'trainer_eval' => $this->templateRef($cohort['trainer_eval_template_id']),
                'training_eval' => $this->templateRef($cohort['training_eval_template_id']),
                'prereading_quiz' => $this->templateRef($cohort['prereading_quiz_template_id'] ?? null),
            ],
            'published_at' => $cohort['published_at'] ?? null,
            'prereading_deadline' => (new DateTimeImmutable((string) $cohort['start_date']))->modify('-' . self::PREREADING_LEAD_DAYS . ' days')->format('Y-m-d'),
            'rules' => [
                'min_attendance_pct' => (int) $cohort['min_attendance_pct'],
                'pass_mark_pct' => (int) $cohort['pass_mark_pct'],
                'max_post_attempts' => (int) $cohort['max_post_attempts'],
                'test_time_limit_minutes' => $cohort['test_time_limit_minutes'] !== null ? (int) $cohort['test_time_limit_minutes'] : null,
                'lock_pretest_on_day1' => (int) $cohort['lock_pretest_on_day1'] === 1,
                'require_prereading' => (int) $cohort['require_prereading'] === 1,
                'require_evaluations' => (int) $cohort['require_evaluations'] === 1,
                'self_checkin_enabled' => (int) $cohort['self_checkin_enabled'] === 1,
                'self_registration_open' => (int) ($cohort['self_registration_open'] ?? 1) === 1,
            ],
        ];
    }

    public function trainers(int $cohortId): array
    {
        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'name' => $row['first_name'] . ' ' . $row['last_name'],
            'email' => $row['email'],
            'is_lead' => (int) $row['is_lead'] === 1,
        ], $this->fetchAll(
            'SELECT u.id, u.first_name, u.last_name, u.email, tet.is_lead
             FROM training_event_trainers tet INNER JOIN users u ON u.id = tet.user_id
             WHERE tet.training_event_id = :id ORDER BY tet.is_lead DESC, u.first_name',
            ['id' => $cohortId]
        ));
    }

    public function resources(int $cohortId): array
    {
        $deadline = (string) $this->fetchValue(
            'SELECT DATE_SUB(start_date, INTERVAL ' . self::PREREADING_LEAD_DAYS . ' DAY) FROM training_events WHERE id = :id',
            ['id' => $cohortId]
        );

        return array_map(function (array $row) use ($cohortId, $deadline): array {
            $row['id'] = (int) $row['id'];
            $row['is_mandatory'] = (int) $row['is_mandatory'] === 1;
            $row['has_file'] = $row['storage_path'] !== null;
            $row['file_size'] = $row['file_size'] !== null ? (int) $row['file_size'] : null;
            $row['is_late'] = substr((string) $row['created_at'], 0, 10) > $deadline;
            unset($row['storage_path']);
            $row['opened_by'] = (int) $this->fetchValue(
                "SELECT COUNT(*) FROM resource_access_logs ral
                 INNER JOIN training_registrations tr ON tr.id = ral.training_registration_id
                 WHERE ral.resource_id = :id AND tr.training_event_id = :cohort AND tr.registration_status <> 'cancelled'",
                ['id' => $row['id'], 'cohort' => $cohortId]
            );

            return $row;
        }, $this->fetchAll(
            'SELECT id, title, url, storage_path, original_name, mime_type, file_size, resource_type, is_mandatory, sort_order, created_at
             FROM cohort_resources
             WHERE training_event_id = :id ORDER BY sort_order, id',
            ['id' => $cohortId]
        ));
    }

    private function templateRef(mixed $id): ?array
    {
        if ($id === null) {
            return null;
        }

        $row = $this->fetchOne(
            'SELECT t.id, t.name, (SELECT COUNT(*) FROM assessment_questions q WHERE q.template_id = t.id AND q.is_active = 1) AS question_count
             FROM assessment_templates t WHERE t.id = :id',
            ['id' => (int) $id]
        );

        return $row ? ['id' => (int) $row['id'], 'name' => $row['name'], 'question_count' => (int) $row['question_count']] : null;
    }

    private function phase(array $cohort): string
    {
        $today = date('Y-m-d');
        $end = $cohort['end_date'] ?: $cohort['start_date'];

        return match (true) {
            $cohort['status'] === 'cancelled' => 'cancelled',
            $cohort['status'] === 'draft' => 'draft',
            $cohort['status'] === 'completed' || $end < $today => 'past',
            $cohort['start_date'] > $today => 'upcoming',
            default => 'ongoing',
        };
    }

    /**
     * @param array<string, string> $errors
     * @return list<string>
     */
    private function resolveSessionDates(array $input, array &$errors): array
    {
        $dates = [];

        if (is_array($input['session_dates'] ?? null) && $input['session_dates'] !== []) {
            foreach ($input['session_dates'] as $date) {
                if (! is_string($date) || ! $this->isValidDate($date)) {
                    $errors['session_dates'] = 'One or more training dates are invalid.';

                    return [date('Y-m-d')];
                }

                $dates[] = $date;
            }
        } else {
            $start = is_string($input['start_date'] ?? null) ? $input['start_date'] : '';
            $end = is_string($input['end_date'] ?? null) && $input['end_date'] !== '' ? $input['end_date'] : $start;

            if (! $this->isValidDate($start)) {
                $errors['start_date'] = 'Select the first training day.';

                return [date('Y-m-d')];
            }

            if (! $this->isValidDate($end) || $end < $start) {
                $errors['end_date'] = 'The last day must be on or after the first day.';

                return [$start];
            }

            $skipWeekends = $this->boolValue($input['skip_weekends'] ?? false);
            $period = new DatePeriod(new DateTimeImmutable($start), new DateInterval('P1D'), (new DateTimeImmutable($end))->modify('+1 day'));

            foreach ($period as $day) {
                if ($skipWeekends && (int) $day->format('N') >= 6) {
                    continue;
                }

                $dates[] = $day->format('Y-m-d');
            }
        }

        $dates = array_values(array_unique($dates));
        sort($dates);

        if ($dates === []) {
            $errors['session_dates'] = 'The schedule must contain at least one training day.';

            return [date('Y-m-d')];
        }

        if (count($dates) > self::MAX_DAYS) {
            $errors['session_dates'] = 'A cohort can have at most ' . self::MAX_DAYS . ' training days.';
        }

        return $dates;
    }

    /**
     * @param list<string> $dates
     */
    private function syncDays(int $cohortId, array $dates): void
    {
        $existing = $this->fetchAll('SELECT id, session_date FROM cohort_days WHERE training_event_id = :id', ['id' => $cohortId]);
        $keep = array_flip($dates);

        foreach ($existing as $day) {
            if (isset($keep[$day['session_date']])) {
                continue;
            }

            $recorded = (int) $this->fetchValue(
                'SELECT COUNT(*) FROM attendance_records ar INNER JOIN training_registrations tr ON tr.id = ar.training_registration_id
                 WHERE tr.training_event_id = :cohort AND ar.attendance_date = :date',
                ['cohort' => $cohortId, 'date' => $day['session_date']]
            );

            if ($recorded > 0) {
                $this->failIfErrors([
                    'session_dates' => 'Attendance has already been recorded on ' . $day['session_date'] . '. That day cannot be removed from the schedule.',
                ]);
            }

            $this->execute('DELETE FROM cohort_days WHERE id = :id', ['id' => (int) $day['id']]);
        }

        // Two-phase renumber so the (cohort, day_number) unique key never collides.
        $this->execute('UPDATE cohort_days SET day_number = day_number + 1000 WHERE training_event_id = :id', ['id' => $cohortId]);
        $existingDates = array_flip(array_column(
            $this->fetchAll('SELECT session_date FROM cohort_days WHERE training_event_id = :id', ['id' => $cohortId]),
            'session_date'
        ));

        foreach ($dates as $index => $date) {
            if (isset($existingDates[$date])) {
                $this->execute(
                    'UPDATE cohort_days SET day_number = :day WHERE training_event_id = :id AND session_date = :date',
                    ['day' => $index + 1, 'id' => $cohortId, 'date' => $date]
                );
            } else {
                $this->execute(
                    'INSERT INTO cohort_days (training_event_id, day_number, session_date) VALUES (:id, :day, :date)',
                    ['id' => $cohortId, 'day' => $index + 1, 'date' => $date]
                );
            }
        }
    }

    /**
     * @param list<int> $trainerIds
     */
    private function syncTrainers(int $cohortId, array $trainerIds, ?int $leadTrainerId): void
    {
        $this->execute(
            'DELETE FROM training_event_trainers WHERE training_event_id = :id AND user_id NOT IN (' . implode(',', $trainerIds) . ')',
            ['id' => $cohortId]
        );

        foreach ($trainerIds as $trainerId) {
            $this->execute(
                'INSERT INTO training_event_trainers (training_event_id, user_id, is_lead) VALUES (:id, :user, :lead)
                 ON DUPLICATE KEY UPDATE is_lead = VALUES(is_lead)',
                ['id' => $cohortId, 'user' => $trainerId, 'lead' => $trainerId === $leadTrainerId ? 1 : 0]
            );
        }
    }

    private function nextCohortCode(string $startDate): string
    {
        $year = substr($startDate, 0, 4);
        $sequence = (int) $this->fetchValue(
            'SELECT COUNT(*) FROM training_events WHERE cohort_code LIKE :prefix',
            ['prefix' => 'HL-COH-' . $year . '-%']
        );

        do {
            $sequence++;
            $code = sprintf('HL-COH-%s-%03d', $year, $sequence);
        } while ($this->fetchValue('SELECT id FROM training_events WHERE cohort_code = :code', ['code' => $code]) !== null);

        return $code;
    }

    public function registrationDetails(mixed $input): array
    {
        $input = is_array($input) ? $input : [];
        $yesNo = static fn (mixed $value): ?string => in_array($value, ['yes', 'no'], true) ? $value : null;

        return [
            'previous_shn_training' => $yesNo($input['previous_shn_training'] ?? null),
            'school_has_health_club' => $yesNo($input['school_has_health_club'] ?? null),
            'school_feeding_programme' => $yesNo($input['school_feeding_programme'] ?? null),
            'grades_taught' => is_string($input['grades_taught'] ?? null) ? mb_substr(trim($input['grades_taught']), 0, 120) : null,
        ];
    }
}
