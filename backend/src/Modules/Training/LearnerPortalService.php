<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\HttpException;
use App\Core\Request;
use Throwable;

/**
 * Learner (attendee) self-service - SRS section 2 "Learner" persona and section 6 journey.
 *
 * Learners sign in with their Learner ID (HL-LRN-xxxxx) and national ID / NRC. The session is
 * kept separate from staff sessions so a shared training-room device can never escalate.
 */
final class LearnerPortalService extends BaseService
{
    private const SESSION_KEY = 'learner_participant_id';
    private const LOGIN_FAILURES_KEY = 'learner_login_failures';
    private const PIN_FAILURES_KEY = 'learner_pin_failures';
    private const TEST_STARTED_KEY = 'learner_test_started';
    private const MAX_FAILURES = 5;
    private const LOCKOUT_SECONDS = 600;

    /** Test stages a learner can sit, and the cohort column holding each stage's template. */
    private const STAGE_TEMPLATES = [
        'prereading' => 'prereading_quiz_template_id',
        'pre' => 'pre_test_template_id',
        'post' => 'post_test_template_id',
    ];

    /** POST /learner/login  {learner_code, national_id} */
    public function login(Request $request): void
    {
        $this->guardRateLimit(self::LOGIN_FAILURES_KEY, 'sign-in');

        $code = strtoupper(preg_replace('/\s+/', '', $request->string('learner_code')) ?? '');
        $nationalId = strtoupper(preg_replace('/\s+/', '', $request->string('national_id')) ?? '');
        $errors = [];

        if ($code === '') {
            $errors['learner_code'] = 'Enter your Learner ID (e.g. HL-LRN-00012).';
        }

        if ($nationalId === '') {
            $errors['national_id'] = 'Enter your NRC or employee ID.';
        }

        $this->failIfErrors($errors);

        if (preg_match('/^\d{1,5}$/', $code)) {
            $code = 'HL-LRN-' . str_pad($code, 5, '0', STR_PAD_LEFT);
        }

        $learner = $this->fetchOne(
            'SELECT id, nrc, employee_number FROM participants WHERE learner_code = :code AND deleted_at IS NULL',
            ['code' => $code]
        );

        $matches = $learner !== null && (
            hash_equals(strtoupper((string) $learner['nrc']), $nationalId)
            || ($learner['employee_number'] !== null && hash_equals(strtoupper((string) $learner['employee_number']), $nationalId))
        );

        if (! $matches) {
            $this->recordFailure(self::LOGIN_FAILURES_KEY);

            throw new HttpException('We could not find a learner with those details.', 401, [
                'learner_code' => 'Check your Learner ID and NRC. Your Learner ID is on your enrolment message or from your coordinator.',
            ]);
        }

        unset($_SESSION[self::LOGIN_FAILURES_KEY]);
        session_regenerate_id(true);
        $_SESSION[self::SESSION_KEY] = (int) $learner['id'];
        $this->execute('UPDATE participants SET last_portal_login_at = CURRENT_TIMESTAMP WHERE id = :id', ['id' => (int) $learner['id']]);

        $this->ok(['learner' => $this->profile((int) $learner['id'])], 'Welcome back.');
    }

    /** POST /learner/logout */
    public function logout(Request $request): void
    {
        unset($_SESSION[self::SESSION_KEY], $_SESSION[self::TEST_STARTED_KEY]);
        session_regenerate_id(true);
        $this->ok(null, 'You have been signed out.');
    }

    /** GET /learner/me - profile plus all enrolments with live status (FR-1.4 transcript). */
    public function me(Request $request): void
    {
        $learnerId = $this->requireLearner();
        $engine = $this->engine();
        $enrolments = [];

        foreach ($this->fetchAll(
            "SELECT tr.id, te.id AS cohort_id, te.cohort_code, te.title, te.start_date, te.end_date, te.status AS cohort_status,
                    te.venue_name, tp.name AS program_name
             FROM training_registrations tr
             INNER JOIN training_events te ON te.id = tr.training_event_id
             INNER JOIN training_programs tp ON tp.id = te.program_id
             WHERE tr.participant_id = :id AND tr.deleted_at IS NULL AND te.deleted_at IS NULL AND te.status <> 'draft'
             ORDER BY te.start_date DESC",
            ['id' => $learnerId]
        ) as $row) {
            $ledger = $engine->refreshRegistration((int) $row['id']);
            $enrolments[] = [
                'registration_id' => (int) $row['id'],
                'cohort' => [
                    'id' => (int) $row['cohort_id'],
                    'cohort_code' => $row['cohort_code'],
                    'title' => $row['title'],
                    'program_name' => $row['program_name'],
                    'start_date' => $row['start_date'],
                    'end_date' => $row['end_date'],
                    'status' => $row['cohort_status'],
                    'venue_name' => $row['venue_name'],
                ],
                'status' => $ledger['status'] ?? 'not_started',
                'next_step' => $ledger !== null ? $this->nextStep($ledger) : null,
                'progress_pct' => $ledger !== null ? $this->progressPct($ledger) : 0,
                'certificate_serial' => $ledger['milestones']['certificate']['serial_number'] ?? null,
            ];
        }

        $this->ok(['learner' => $this->profile($learnerId), 'enrolments' => $enrolments]);
    }

    /** GET /learner/enrolment?id= - the full learner journey for one cohort. */
    public function enrolment(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'id'));
        $ledger = $this->engine()->refreshRegistration((int) $registration['id']);
        $cohortService = new CohortService($this->db, $this->access, $this->audit, $this->events);
        $opened = array_flip(array_map('intval', array_column($this->fetchAll(
            'SELECT resource_id FROM resource_access_logs WHERE training_registration_id = :id',
            ['id' => (int) $registration['id']]
        ), 'resource_id')));

        $today = date('Y-m-d');
        $todaySession = $this->fetchOne(
            'SELECT day_number, session_date, checkin_pin IS NOT NULL AND pin_expires_at > NOW() AS pin_open
             FROM cohort_days WHERE training_event_id = :id AND session_date = :today',
            ['id' => (int) $cohort['id'], 'today' => $today]
        );
        $todayRecord = $todaySession !== null ? $this->fetchOne(
            'SELECT attendance_status, verification_status, check_in_method FROM attendance_records
             WHERE training_registration_id = :id AND attendance_date = :today',
            ['id' => (int) $registration['id'], 'today' => $today]
        ) : null;

        $trainers = $cohortService->trainers((int) $cohort['id']);
        $completedTrainerIds = $ledger['milestones']['trainer_eval']['completed_trainer_ids'] ?? [];

        $this->ok([
            'registration_id' => (int) $registration['id'],
            'cohort' => $cohortService->transformCohort($cohort),
            'days' => array_map(static fn (array $day): array => [
                'day_number' => (int) $day['day_number'],
                'session_date' => $day['session_date'],
            ], $this->engine()->fetchDays((int) $cohort['id'])),
            'trainers' => array_map(static fn (array $trainer): array => [
                'id' => $trainer['id'],
                'name' => $trainer['name'],
                'is_lead' => $trainer['is_lead'],
                'evaluated' => in_array($trainer['id'], $completedTrainerIds, true),
            ], $trainers),
            'resources' => array_map(static fn (array $resource): array => [
                'id' => $resource['id'],
                'title' => $resource['title'],
                'resource_type' => $resource['resource_type'],
                'is_mandatory' => $resource['is_mandatory'],
                'has_file' => $resource['has_file'],
                'original_name' => $resource['original_name'],
                'file_size' => $resource['file_size'],
                'url' => $resource['has_file'] ? null : $resource['url'],
                'opened' => isset($opened[$resource['id']]),
            ], $cohortService->resources((int) $cohort['id'])),
            'check_in' => [
                'enabled' => (int) $cohort['self_checkin_enabled'] === 1 && $cohort['status'] === 'scheduled',
                'today_is_session' => $todaySession !== null,
                'day_number' => $todaySession !== null ? (int) $todaySession['day_number'] : null,
                'pin_open' => $todaySession !== null && (int) $todaySession['pin_open'] === 1,
                'record' => $todayRecord,
            ],
            'ledger' => $ledger,
            'next_step' => $ledger !== null ? $this->nextStep($ledger) : null,
        ]);
    }

    /** POST /learner/resource-open  {registration_id, resource_id} - FR-2.2 first-click timestamp */
    public function openResource(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        $resource = $this->fetchOne(
            'SELECT id, url FROM cohort_resources WHERE id = :id AND training_event_id = :cohort',
            ['id' => $this->intInput($request, 'resource_id'), 'cohort' => (int) $cohort['id']]
        );

        if ($resource === null) {
            $this->notFound('Resource');
        }

        $this->execute(
            'INSERT INTO resource_access_logs (resource_id, training_registration_id) VALUES (:resource, :registration)
             ON DUPLICATE KEY UPDATE last_opened_at = CURRENT_TIMESTAMP, open_count = open_count + 1',
            ['resource' => (int) $resource['id'], 'registration' => (int) $registration['id']]
        );
        $this->engine()->refreshRegistration((int) $registration['id']);

        $this->ok(['url' => $resource['url']]);
    }

    /**
     * GET /learner/resource-file?registration_id=&resource_id=
     * Streams an uploaded pre-reading file and records the download (first-download timestamp + count).
     */
    public function downloadResource(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        $resource = $this->fetchOne(
            'SELECT id, storage_path, original_name, mime_type FROM cohort_resources WHERE id = :id AND training_event_id = :cohort',
            ['id' => $this->intInput($request, 'resource_id'), 'cohort' => (int) $cohort['id']]
        );
        $path = \App\Support\FileStorage::absolute($resource['storage_path'] ?? null);

        if ($resource === null || $path === null) {
            $this->notFound('File');
        }

        $this->execute(
            'INSERT INTO resource_access_logs (resource_id, training_registration_id) VALUES (:resource, :registration)
             ON DUPLICATE KEY UPDATE last_opened_at = CURRENT_TIMESTAMP, open_count = open_count + 1',
            ['resource' => (int) $resource['id'], 'registration' => (int) $registration['id']]
        );
        $this->engine()->refreshRegistration((int) $registration['id']);

        \App\Core\Response::file($path, (string) $resource['original_name'], $resource['mime_type']);
    }

    /** POST /learner/acknowledge  {registration_id} - "I confirm I have reviewed the pre-reading materials" */
    public function acknowledge(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));

        if (($cohort['prereading_quiz_template_id'] ?? null) !== null) {
            throw new HttpException('Complete the short pre-reading quiz to confirm your pre-reading.', 409);
        }

        $unopened = (int) $this->fetchValue(
            'SELECT COUNT(*) FROM cohort_resources cr
             WHERE cr.training_event_id = :cohort AND cr.is_mandatory = 1
               AND NOT EXISTS (SELECT 1 FROM resource_access_logs ral WHERE ral.resource_id = cr.id AND ral.training_registration_id = :registration)',
            ['cohort' => (int) $cohort['id'], 'registration' => (int) $registration['id']]
        );

        if ($unopened > 0) {
            throw new HttpException('Open every mandatory pre-reading item before confirming.', 422, [
                'resources' => $unopened . ' mandatory item(s) not opened yet.',
            ]);
        }

        $this->execute(
            'UPDATE training_registrations SET prereading_acknowledged_at = COALESCE(prereading_acknowledged_at, CURRENT_TIMESTAMP) WHERE id = :id',
            ['id' => (int) $registration['id']]
        );
        $ledger = $this->engine()->refreshRegistration((int) $registration['id']);

        $this->ok(['ledger' => $ledger], 'Thank you - your pre-reading confirmation has been recorded.');
    }

    /** GET /learner/test?registration_id=&stage=pre|post */
    public function testForm(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        $stage = $this->stage($request);
        $ledger = $this->engine()->refreshRegistration((int) $registration['id']);
        $this->assertTestOpen($ledger, $stage);

        $templateId = (int) $cohort[self::STAGE_TEMPLATES[$stage]];
        $template = $this->fetchOne('SELECT id, name, instructions, randomize_questions FROM assessment_templates WHERE id = :id', ['id' => $templateId]);
        $builder = new AssessmentBuilderService($this->db, $this->access, $this->audit, $this->events);
        $questions = $builder->questions($templateId, false);
        $attemptNumber = $stage === 'post' ? ((int) $ledger['milestones']['post_test']['attempts_used'] + 1) : 1;

        if ((int) $template['randomize_questions'] === 1) {
            // Deterministic per learner + attempt so a page refresh keeps the same order.
            mt_srand(crc32($registration['id'] . '-' . $stage . '-' . $attemptNumber));
            shuffle($questions);
            mt_srand();
        }

        $_SESSION[self::TEST_STARTED_KEY][$registration['id'] . ':' . $stage . ':' . $attemptNumber] ??= time();

        $this->ok([
            'stage' => $stage,
            'template' => ['id' => (int) $template['id'], 'name' => $template['name'], 'instructions' => $template['instructions']],
            'cohort' => ['cohort_code' => $cohort['cohort_code'], 'title' => $cohort['title']],
            'attempt_number' => $attemptNumber,
            'attempts_max' => $stage === 'post' ? (int) $cohort['max_post_attempts'] : 1,
            'pass_mark_pct' => $stage === 'post' ? (int) $cohort['pass_mark_pct'] : null,
            'time_limit_minutes' => $stage !== 'prereading' && $cohort['test_time_limit_minutes'] !== null ? (int) $cohort['test_time_limit_minutes'] : null,
            'started_at' => date('c', $_SESSION[self::TEST_STARTED_KEY][$registration['id'] . ':' . $stage . ':' . $attemptNumber]),
            'questions' => $questions,
        ]);
    }

    /** POST /learner/test  {registration_id, stage, answers: {question_id: value}, client_submission_id} */
    public function submitTest(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        $stage = $this->stage($request);
        $clientId = substr(preg_replace('/[^A-Za-z0-9-]/', '', $request->string('client_submission_id')) ?? '', 0, 64);

        // Idempotent replay: an offline retry of an already-stored submission returns the original result.
        if ($clientId !== '') {
            $previous = $this->fetchOne(
                'SELECT id FROM assessment_attempts WHERE client_submission_id = :client AND training_registration_id = :registration',
                ['client' => $clientId, 'registration' => (int) $registration['id']]
            );

            if ($previous !== null) {
                $this->ok($this->attemptResult((int) $previous['id'], $cohort), 'Your answers were already received.');

                return;
            }
        }

        $ledger = $this->engine()->refreshRegistration((int) $registration['id']);
        $this->assertTestOpen($ledger, $stage);

        $templateId = (int) $cohort[self::STAGE_TEMPLATES[$stage]];
        $builder = new AssessmentBuilderService($this->db, $this->access, $this->audit, $this->events);
        $questions = $builder->gradingQuestions($templateId);
        $answers = $request->input('answers');
        $answers = is_array($answers) ? $answers : [];
        $attemptNumber = $stage === 'post' ? ((int) $ledger['milestones']['post_test']['attempts_used'] + 1) : 1;

        $missing = [];

        foreach ($questions as $questionId => $question) {
            $value = $answers[(string) $questionId] ?? $answers[$questionId] ?? null;

            if ($question['is_required'] && ($value === null || $value === '' || $value === [])) {
                $missing[] = $questionId;
            }
        }

        if ($missing !== []) {
            throw new HttpException('Please answer every question before submitting.', 422, [
                'missing_question_ids' => $missing,
            ]);
        }

        $startedKey = $registration['id'] . ':' . $stage . ':' . $attemptNumber;
        $startedAt = $_SESSION[self::TEST_STARTED_KEY][$startedKey] ?? null;
        $duration = $startedAt !== null ? max(0, time() - (int) $startedAt) : null;
        $limit = $stage !== 'prereading' && $cohort['test_time_limit_minutes'] !== null ? (int) $cohort['test_time_limit_minutes'] * 60 : null;
        $lateSubmission = $limit !== null && $duration !== null && $duration > $limit + 300;

        $graded = [];
        $total = 0.0;
        $max = 0.0;
        $correct = 0;

        foreach ($questions as $questionId => $question) {
            $value = $answers[(string) $questionId] ?? $answers[$questionId] ?? null;
            $grade = Scoring::grade($question, $value);
            $graded[$questionId] = ['value' => $value, 'grade' => $grade];

            if ($grade['max'] !== null) {
                $max += $grade['max'];
                $total += (float) $grade['score'];
                $correct += $grade['is_correct'] ? 1 : 0;
            }
        }

        $percentage = $max > 0 ? round(($total / $max) * 100, 2) : 0.0;
        $passed = $stage === 'post' ? $percentage >= (float) $cohort['pass_mark_pct'] : null;

        $this->db->beginTransaction();

        try {
            $attemptId = $this->insertAttempt([
                'template_id' => $templateId,
                'stage' => $stage,
                'participant_id' => (int) $registration['participant_id'],
                'training_event_id' => (int) $cohort['id'],
                'training_registration_id' => (int) $registration['id'],
                'attempt_number' => $attemptNumber,
                'province_id' => $cohort['province_id'],
                'district_id' => $cohort['district_id'],
                'facility_id' => $cohort['facility_id'],
                'started_at' => $startedAt !== null ? date('Y-m-d H:i:s', (int) $startedAt) : null,
                'submitted_at' => date('Y-m-d H:i:s'),
                'duration_seconds' => $duration,
                'total_score' => $total,
                'percentage_score' => $percentage,
                'outcome' => $stage === 'post' ? ($passed ? 'passed' : 'failed') : ($stage === 'pre' ? 'baseline' : 'prereading_confirmed'),
                'client_submission_id' => $clientId !== '' ? $clientId : null,
                'notes' => $lateSubmission ? 'Submitted after the time limit.' : null,
            ]);
            $this->insertAnswers($attemptId, $questions, $graded);
            $this->db->commit();
        } catch (Throwable $exception) {
            $this->db->rollBack();

            throw $exception;
        }

        unset($_SESSION[self::TEST_STARTED_KEY][$startedKey]);

        if ($stage === 'prereading') {
            // Completing the quiz confirms the pre-reading (whatever the score).
            $this->execute(
                'UPDATE training_registrations SET prereading_acknowledged_at = COALESCE(prereading_acknowledged_at, CURRENT_TIMESTAMP) WHERE id = :id',
                ['id' => (int) $registration['id']]
            );
        }

        $this->events->record('assessment.submitted', 'assessment_attempt', $attemptId, [
            'cohort_code' => $cohort['cohort_code'],
            'stage' => $stage,
            'attempt_number' => $attemptNumber,
            'percentage_score' => $percentage,
            'passed' => $passed,
        ]);
        $this->engine()->refreshRegistration((int) $registration['id']);

        $this->ok($this->attemptResult($attemptId, $cohort), 'Your answers have been submitted.');
    }

    /** GET /learner/evaluation?registration_id=&type=trainer|training&trainer_id= */
    public function evaluationForm(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        [$type, $trainerId, $templateId] = $this->evaluationTarget($request, $cohort, (int) $registration['id']);
        $template = $this->fetchOne('SELECT id, name, instructions FROM assessment_templates WHERE id = :id', ['id' => $templateId]);
        $builder = new AssessmentBuilderService($this->db, $this->access, $this->audit, $this->events);
        $trainer = $trainerId > 0 ? $this->fetchOne('SELECT first_name, last_name FROM users WHERE id = :id', ['id' => $trainerId]) : null;

        $this->ok([
            'type' => $type,
            'trainer' => $trainer !== null ? ['id' => $trainerId, 'name' => $trainer['first_name'] . ' ' . $trainer['last_name']] : null,
            'template' => ['id' => (int) $template['id'], 'name' => $template['name'], 'instructions' => $template['instructions']],
            'cohort' => ['cohort_code' => $cohort['cohort_code'], 'title' => $cohort['title']],
            'questions' => $builder->questions($templateId, false),
        ]);
    }

    /**
     * POST /learner/evaluation  {registration_id, type, trainer_id?, answers, client_submission_id}
     *
     * FR-5.3: the response is stored WITHOUT participant or registration references; only an
     * evaluation_receipts row (completion flag) is tied to the learner.
     */
    public function submitEvaluation(Request $request): void
    {
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        [$type, $trainerId, $templateId] = $this->evaluationTarget($request, $cohort, (int) $registration['id'], true);
        $builder = new AssessmentBuilderService($this->db, $this->access, $this->audit, $this->events);
        $questions = $builder->gradingQuestions($templateId);
        $answers = $request->input('answers');
        $answers = is_array($answers) ? $answers : [];
        $missing = [];

        foreach ($questions as $questionId => $question) {
            $value = $answers[(string) $questionId] ?? $answers[$questionId] ?? null;

            if ($question['is_required'] && ($value === null || $value === '' || $value === [])) {
                $missing[] = $questionId;
            }
        }

        if ($missing !== []) {
            throw new HttpException('Please answer every required question.', 422, ['missing_question_ids' => $missing]);
        }

        $graded = [];

        foreach ($questions as $questionId => $question) {
            $graded[$questionId] = [
                'value' => $answers[(string) $questionId] ?? $answers[$questionId] ?? null,
                'grade' => ['score' => null, 'max' => null, 'is_correct' => null],
            ];
        }

        $today = date('Y-m-d');

        $this->db->beginTransaction();

        try {
            $receipt = $this->db->prepare(
                'INSERT IGNORE INTO evaluation_receipts (training_registration_id, evaluation_type, subject_user_id, submitted_on)
                 VALUES (:registration, :type, :subject, :today)'
            );
            $receipt->execute([
                'registration' => (int) $registration['id'],
                'type' => $type,
                'subject' => $trainerId,
                'today' => $today,
            ]);

            if ($receipt->rowCount() === 0) {
                $this->db->rollBack();
                $this->ok(['already_submitted' => true], 'You have already submitted this evaluation.');

                return;
            }

            $attemptId = $this->insertAttempt([
                'template_id' => $templateId,
                'stage' => $type === 'trainer' ? 'trainer_eval' : 'training_eval',
                'participant_id' => null,
                'training_event_id' => (int) $cohort['id'],
                'training_registration_id' => null,
                'attempt_number' => 1,
                'trainer_user_id' => $trainerId > 0 ? $trainerId : null,
                'province_id' => $cohort['province_id'],
                'district_id' => $cohort['district_id'],
                'facility_id' => $cohort['facility_id'],
                'started_at' => null,
                // Date-only timestamps make it harder to re-identify a respondent by submission time.
                'submitted_at' => $today . ' 00:00:00',
                'created_at' => $today . ' 00:00:00',
                'duration_seconds' => null,
                'total_score' => null,
                'percentage_score' => null,
                'outcome' => null,
                'client_submission_id' => null,
                'notes' => null,
            ]);
            $this->insertAnswers($attemptId, $questions, $graded);

            $column = $type === 'trainer' ? 'trainer_eval_completed_at' : 'training_eval_completed_at';

            if ($type === 'training' || $this->allTrainersEvaluated((int) $cohort['id'], (int) $registration['id'])) {
                $this->execute("UPDATE training_registrations SET {$column} = COALESCE({$column}, CURRENT_TIMESTAMP) WHERE id = :id", ['id' => (int) $registration['id']]);
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw $exception;
        }

        $ledger = $this->engine()->refreshRegistration((int) $registration['id']);

        $this->ok([
            'ledger' => $ledger,
            'certificate_issued' => ($ledger['milestones']['certificate']['state'] ?? null) === 'issued',
        ], 'Thank you for your feedback.');
    }

    /** POST /learner/check-in  {registration_id, pin} - FR-3.2 learner self check-in */
    public function checkIn(Request $request): void
    {
        $this->guardRateLimit(self::PIN_FAILURES_KEY, 'check-in');
        [$registration, $cohort] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        $pin = preg_replace('/\D/', '', $request->string('pin')) ?? '';
        $today = date('Y-m-d');

        if ((int) $cohort['self_checkin_enabled'] !== 1 || $cohort['status'] !== 'scheduled') {
            throw new HttpException('Self check-in is not available for this training. Your facilitator will take a roll call.', 422);
        }

        $day = $this->fetchOne(
            'SELECT id, day_number, checkin_pin, pin_expires_at FROM cohort_days WHERE training_event_id = :id AND session_date = :today',
            ['id' => (int) $cohort['id'], 'today' => $today]
        );

        if ($day === null) {
            throw new HttpException('There is no training session scheduled for today.', 422);
        }

        if ($day['checkin_pin'] === null || $day['pin_expires_at'] <= date('Y-m-d H:i:s')) {
            throw new HttpException('Check-in has not been opened yet. Ask your facilitator to display today\'s PIN.', 422);
        }

        if (! hash_equals((string) $day['checkin_pin'], $pin)) {
            $this->recordFailure(self::PIN_FAILURES_KEY);
            $this->failIfErrors(['pin' => 'That PIN is not correct. Check the PIN shown by your facilitator.']);
        }

        unset($_SESSION[self::PIN_FAILURES_KEY]);

        $existing = $this->fetchOne(
            'SELECT verification_status FROM attendance_records WHERE training_registration_id = :id AND attendance_date = :today',
            ['id' => (int) $registration['id'], 'today' => $today]
        );

        if ($existing === null) {
            $startTime = new \DateTimeImmutable($today . ' ' . $cohort['daily_start_time']);
            $isLate = new \DateTimeImmutable('now') > $startTime->modify('+30 minutes');
            $this->execute(
                "INSERT INTO attendance_records (training_registration_id, attendance_date, attendance_status, check_in_method,
                    verification_status, checked_in_at)
                 VALUES (:id, :today, :status, 'self_check_in', 'pending', CURRENT_TIMESTAMP)",
                ['id' => (int) $registration['id'], 'today' => $today, 'status' => $isLate ? 'late' : 'present']
            );
            $this->events->record('attendance.recorded', 'training_registration', (int) $registration['id'], [
                'cohort_code' => $cohort['cohort_code'],
                'day_number' => (int) $day['day_number'],
                'method' => 'self_check_in',
            ]);
        }

        $this->engine()->refreshRegistration((int) $registration['id']);

        $this->ok(
            ['day_number' => (int) $day['day_number'], 'status' => $existing['verification_status'] ?? 'pending'],
            $existing === null
                ? 'You are checked in for Day ' . $day['day_number'] . '. Your facilitator will verify your attendance.'
                : 'Your attendance for today is already recorded.'
        );
    }

    /** GET /learner/certificate?registration_id= */
    public function certificate(Request $request): void
    {
        [$registration] = $this->requireEnrolment($this->intInput($request, 'registration_id'));
        $ledger = $this->engine()->refreshRegistration((int) $registration['id']);

        if (($ledger['milestones']['certificate']['state'] ?? null) !== 'issued') {
            throw new HttpException('Your certificate unlocks once every completion requirement is met.', 403);
        }

        $certificate = $this->fetchOne(
            'SELECT serial_number, learner_name, learner_code, training_title, program_name, cohort_code,
                    cohort_start_date, cohort_end_date, contact_hours, issued_at
             FROM certificates WHERE training_registration_id = :id AND revoked_at IS NULL',
            ['id' => (int) $registration['id']]
        );

        $this->ok([
            'certificate' => $certificate,
            'signatories' => json_decode((string) $this->fetchValue(
                "SELECT setting_value FROM app_settings WHERE setting_key = 'certificate.signatories'"
            ), true) ?: [],
        ]);
    }

    /** GET /certificates/verify?serial= - public authenticity check (FR-6.3) */
    public function verify(Request $request): void
    {
        $serial = strtoupper(preg_replace('/[^A-Za-z0-9-]/', '', $request->string('serial')) ?? '');

        if ($serial === '') {
            $this->failIfErrors(['serial' => 'Enter the certificate serial number.']);
        }

        $certificate = $this->fetchOne(
            'SELECT id, serial_number, learner_name, training_title, program_name, cohort_start_date, cohort_end_date,
                    contact_hours, issued_at, revoked_at
             FROM certificates WHERE serial_number = :serial',
            ['serial' => $serial]
        );

        if ($certificate === null) {
            throw new HttpException('No certificate matches this serial number.', 404, [
                'serial' => 'This serial number is not recognised. The certificate may not be genuine.',
            ]);
        }

        $this->execute('UPDATE certificates SET verification_count = verification_count + 1 WHERE id = :id', ['id' => (int) $certificate['id']]);
        unset($certificate['id']);

        $this->ok([
            'valid' => $certificate['revoked_at'] === null,
            'certificate' => [
                'serial_number' => $certificate['serial_number'],
                'holder_name' => $certificate['learner_name'],
                'training_title' => $certificate['training_title'],
                'program_name' => $certificate['program_name'],
                'completion_date' => $certificate['cohort_end_date'],
                'training_dates' => [$certificate['cohort_start_date'], $certificate['cohort_end_date']],
                'contact_hours' => $certificate['contact_hours'] !== null ? (float) $certificate['contact_hours'] : null,
                'issued_at' => $certificate['issued_at'],
                'revoked' => $certificate['revoked_at'] !== null,
            ],
        ]);
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    private function requireLearner(): int
    {
        $id = $_SESSION[self::SESSION_KEY] ?? null;

        if (! is_numeric($id)) {
            throw new HttpException('Please sign in with your Learner ID.', 401);
        }

        return (int) $id;
    }

    /**
     * @return array{0: array, 1: array} [registration, cohort]
     */
    private function requireEnrolment(int $registrationId): array
    {
        $learnerId = $this->requireLearner();
        $registration = $this->fetchOne(
            "SELECT tr.* FROM training_registrations tr
             INNER JOIN training_events te ON te.id = tr.training_event_id
             WHERE tr.id = :id AND tr.participant_id = :learner AND tr.deleted_at IS NULL
               AND te.deleted_at IS NULL AND te.status <> 'draft'",
            ['id' => $registrationId, 'learner' => $learnerId]
        );

        if ($registration === null) {
            $this->notFound('Enrolment');
        }

        $cohort = $this->engine()->fetchCohort((int) $registration['training_event_id']);

        return [$registration, $cohort];
    }

    private function profile(int $learnerId): array
    {
        $learners = new LearnerService($this->db, $this->access, $this->audit, $this->events);
        $learner = $learners->findLearner($learnerId) ?? [];

        return [
            'id' => $learnerId,
            'learner_code' => $learner['learner_code'] ?? null,
            'first_name' => $learner['first_name'] ?? null,
            'last_name' => $learner['last_name'] ?? null,
            'job_title' => $learner['job_title'] ?? null,
            'school_name' => $learner['school_name'] ?? null,
            'district_name' => $learner['district_name'] ?? null,
            'province_name' => $learner['province_name'] ?? null,
        ];
    }

    private function stage(Request $request): string
    {
        $stage = $request->string('stage');

        if (! array_key_exists($stage, self::STAGE_TEMPLATES)) {
            $this->failIfErrors(['stage' => 'Unknown test.']);
        }

        return $stage;
    }

    private function assertTestOpen(?array $ledger, string $stage): void
    {
        if ($ledger === null) {
            $this->notFound('Enrolment');
        }

        if ($stage === 'prereading') {
            $milestone = $ledger['milestones']['prereading'];
            $message = match ($milestone['quiz_state'] ?? 'not_configured') {
                'available' => null,
                'done' => 'You have already completed the pre-reading quiz.',
                'not_configured' => 'This training does not have a pre-reading quiz.',
                default => 'Download every mandatory pre-reading file first, then take the quiz.',
            };

            if ($message !== null) {
                throw new HttpException($message, 409);
            }

            return;
        }

        $milestone = $ledger['milestones'][$stage === 'pre' ? 'pre_test' : 'post_test'];

        $message = match ($milestone['state']) {
            'available', 'retake_available' => null,
            'not_configured' => 'This cohort does not have a ' . ($stage === 'pre' ? 'pre-test' : 'post-test') . '.',
            'done' => 'You have already completed the pre-test.',
            'closed' => 'The pre-test closed when Day 1 instruction began.',
            'passed' => 'You have already passed the post-test.',
            'failed' => 'You have used all your post-test attempts. Please speak to your coordinator.',
            default => $milestone['lock_reason'] ?? 'This test is not open yet.',
        };

        if ($message !== null) {
            throw new HttpException($message, 409);
        }
    }

    /**
     * @return array{0: string, 1: int, 2: int} [type, trainerId, templateId]
     */
    private function evaluationTarget(Request $request, array $cohort, int $registrationId, bool $forSubmit = false): array
    {
        $type = $request->string('type');
        $trainerId = $this->intInput($request, 'trainer_id');

        if (! in_array($type, ['trainer', 'training'], true)) {
            $this->failIfErrors(['type' => 'Unknown evaluation.']);
        }

        $ledger = $this->engine()->refreshRegistration($registrationId);
        $milestone = $ledger['milestones'][$type === 'trainer' ? 'trainer_eval' : 'training_eval'] ?? null;

        if ($milestone === null || $milestone['state'] === 'not_required') {
            throw new HttpException('This evaluation is not part of your training.', 409);
        }

        if ($milestone['state'] === 'locked') {
            throw new HttpException('Evaluations open after you pass the post-test.', 409);
        }

        if ($type === 'trainer') {
            $assigned = (int) $this->fetchValue(
                'SELECT COUNT(*) FROM training_event_trainers WHERE training_event_id = :cohort AND user_id = :trainer',
                ['cohort' => (int) $cohort['id'], 'trainer' => $trainerId]
            );

            if ($assigned === 0) {
                $this->failIfErrors(['trainer_id' => 'Select one of your facilitators.']);
            }

            if (! $forSubmit && in_array($trainerId, $milestone['completed_trainer_ids'] ?? [], true)) {
                throw new HttpException('You have already evaluated this facilitator.', 409);
            }
        } else {
            $trainerId = 0;

            if (! $forSubmit && $milestone['state'] === 'done') {
                throw new HttpException('You have already evaluated this training.', 409);
            }
        }

        $templateId = (int) $cohort[$type === 'trainer' ? 'trainer_eval_template_id' : 'training_eval_template_id'];

        return [$type, $trainerId, $templateId];
    }

    private function allTrainersEvaluated(int $cohortId, int $registrationId): bool
    {
        return (int) $this->fetchValue(
            "SELECT COUNT(*) FROM training_event_trainers tet
             WHERE tet.training_event_id = :cohort
               AND NOT EXISTS (SELECT 1 FROM evaluation_receipts er WHERE er.training_registration_id = :registration
                               AND er.evaluation_type = 'trainer' AND er.subject_user_id = tet.user_id)",
            ['cohort' => $cohortId, 'registration' => $registrationId]
        ) === 0;
    }

    private function insertAttempt(array $data): int
    {
        $data += ['trainer_user_id' => null, 'created_at' => null];
        $createdAt = $data['created_at'];
        unset($data['created_at']);

        $columns = array_keys($data);
        $this->execute(
            'INSERT INTO assessment_attempts (' . implode(', ', $columns) . ', status, reference_code' . ($createdAt !== null ? ', created_at, updated_at' : '') . ')
             VALUES (:' . implode(', :', $columns) . ", 'submitted', :reference_code" . ($createdAt !== null ? ', :created_at, :updated_at' : '') . ')',
            $data + ['reference_code' => 'HL-ATT-' . strtoupper(bin2hex(random_bytes(5)))]
                + ($createdAt !== null ? ['created_at' => $createdAt, 'updated_at' => $createdAt] : [])
        );

        return (int) $this->db->lastInsertId();
    }

    private function insertAnswers(int $attemptId, array $questions, array $graded): void
    {
        $statement = $this->db->prepare(
            'INSERT INTO assessment_attempt_answers (attempt_id, question_id, option_id, answer_text, answer_number, answer_boolean,
                answer_json, score_awarded, is_correct)
             VALUES (:attempt, :question, :option, :text, :number, :boolean, :json, :score, :correct)'
        );

        foreach ($questions as $questionId => $question) {
            $value = $graded[$questionId]['value'];
            $grade = $graded[$questionId]['grade'];

            if ($value === null || $value === '' || $value === []) {
                continue;
            }

            $optionId = null;
            $text = null;
            $number = null;
            $boolean = null;
            $json = null;
            $optionsByValue = [];

            foreach ($question['options'] as $option) {
                $optionsByValue[(string) $option['option_value']] = $option['id'];
            }

            switch ($question['question_type']) {
                case 'multi_choice':
                    $values = array_values(array_filter(array_map('strval', (array) $value), static fn (string $v): bool => isset($optionsByValue[$v])));
                    $json = json_encode($values);
                    break;
                case 'single_choice':
                case 'boolean':
                case 'likert':
                case 'stars':
                    $optionId = $optionsByValue[(string) $value] ?? null;

                    if ($question['question_type'] === 'boolean') {
                        $boolean = (string) $value === 'true' ? 1 : 0;
                    }

                    if (in_array($question['question_type'], ['likert', 'stars'], true) && is_numeric($value)) {
                        $number = max(1, min(5, (int) $value));
                    }

                    break;
                default:
                    $text = mb_substr(is_scalar($value) ? trim((string) $value) : '', 0, 4000);
                    break;
            }

            $statement->execute([
                'attempt' => $attemptId,
                'question' => $questionId,
                'option' => $optionId,
                'text' => $text,
                'number' => $number,
                'boolean' => $boolean,
                'json' => $json,
                'score' => $grade['score'],
                'correct' => $grade['is_correct'] === null ? null : ($grade['is_correct'] ? 1 : 0),
            ]);
        }
    }

    private function attemptResult(int $attemptId, array $cohort): array
    {
        $attempt = $this->fetchOne(
            'SELECT id, stage, attempt_number, percentage_score, total_score, outcome, submitted_at, training_registration_id
             FROM assessment_attempts WHERE id = :id',
            ['id' => $attemptId]
        );
        $sections = $this->fetchAll(
            'SELECT COALESCE(q.section_label, \'General\') AS section, COUNT(*) AS questions, SUM(a.is_correct = 1) AS correct
             FROM assessment_attempt_answers a INNER JOIN assessment_questions q ON q.id = a.question_id
             WHERE a.attempt_id = :id AND a.is_correct IS NOT NULL
             GROUP BY COALESCE(q.section_label, \'General\')
             ORDER BY MIN(q.sequence_no)',
            ['id' => $attemptId]
        );
        $ledger = $this->engine()->refreshRegistration((int) $attempt['training_registration_id']);

        return [
            'attempt_id' => (int) $attempt['id'],
            'stage' => $attempt['stage'],
            'attempt_number' => (int) $attempt['attempt_number'],
            'percentage_score' => (float) $attempt['percentage_score'],
            'passed' => $attempt['stage'] === 'post' ? $attempt['outcome'] === 'passed' : null,
            'pass_mark_pct' => (int) $cohort['pass_mark_pct'],
            'correct' => (int) array_sum(array_column($sections, 'correct')),
            'gradable' => (int) array_sum(array_column($sections, 'questions')),
            'sections' => array_map(static fn (array $row): array => [
                'section' => $row['section'],
                'questions' => (int) $row['questions'],
                'correct' => (int) $row['correct'],
            ], $sections),
            'ledger' => $ledger,
        ];
    }

    private function nextStep(array $ledger): ?array
    {
        $m = $ledger['milestones'];

        if ($ledger['status'] === 'withdrawn') {
            return null;
        }

        if ($m['prereading']['state'] === 'pending') {
            return ($m['prereading']['quiz_state'] ?? '') === 'available'
                ? ['key' => 'prereading', 'label' => 'Take the short pre-reading quiz']
                : ['key' => 'prereading', 'label' => 'Download the pre-reading materials'];
        }

        if ($m['pre_test']['state'] === 'available') {
            return ['key' => 'pre_test', 'label' => 'Take the pre-test before Day 1 starts'];
        }

        if (in_array($m['post_test']['state'], ['available', 'retake_available'], true)) {
            return ['key' => 'post_test', 'label' => $m['post_test']['state'] === 'available' ? 'Take the post-test' : 'Retake the post-test'];
        }

        if ($m['trainer_eval']['state'] === 'available') {
            return ['key' => 'trainer_eval', 'label' => 'Evaluate your facilitators'];
        }

        if ($m['training_eval']['state'] === 'available') {
            return ['key' => 'training_eval', 'label' => 'Evaluate the training'];
        }

        if ($m['certificate']['state'] === 'issued') {
            return ['key' => 'certificate', 'label' => 'Download your certificate'];
        }

        if ($m['post_test']['state'] === 'locked' || $m['attendance']['days_attended'] < $m['attendance']['days_total']) {
            return ['key' => 'attendance', 'label' => 'Attend every training day and check in'];
        }

        return null;
    }

    private function progressPct(array $ledger): int
    {
        $m = $ledger['milestones'];
        $steps = [];

        if ($m['prereading']['state'] !== 'not_required') {
            $steps[] = $m['prereading']['state'] === 'done';
        }

        if ($m['pre_test']['state'] !== 'not_configured') {
            $steps[] = $m['pre_test']['state'] === 'done';
        }

        $steps[] = $m['attendance']['met'];

        if ($m['post_test']['state'] !== 'not_configured') {
            $steps[] = $m['post_test']['state'] === 'passed';
        }

        if ($m['trainer_eval']['state'] !== 'not_required') {
            $steps[] = $m['trainer_eval']['state'] === 'done';
        }

        if ($m['training_eval']['state'] !== 'not_required') {
            $steps[] = $m['training_eval']['state'] === 'done';
        }

        $steps[] = $m['certificate']['state'] === 'issued';

        return (int) round((count(array_filter($steps)) / max(1, count($steps))) * 100);
    }

    private function guardRateLimit(string $key, string $label): void
    {
        $state = $_SESSION[$key] ?? null;

        if (is_array($state) && ($state['count'] ?? 0) >= self::MAX_FAILURES && (time() - ($state['at'] ?? 0)) < self::LOCKOUT_SECONDS) {
            throw new HttpException('Too many unsuccessful ' . $label . ' attempts. Please wait 10 minutes and try again.', 429);
        }

        if (is_array($state) && (time() - ($state['at'] ?? 0)) >= self::LOCKOUT_SECONDS) {
            unset($_SESSION[$key]);
        }
    }

    private function recordFailure(string $key): void
    {
        $state = $_SESSION[$key] ?? ['count' => 0, 'at' => time()];
        $_SESSION[$key] = ['count' => (int) $state['count'] + 1, 'at' => time()];
    }
}
