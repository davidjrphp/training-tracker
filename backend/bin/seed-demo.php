<?php

declare(strict_types=1);

/*
 * Healthy Learners TTS - demonstration data seeder.
 *
 *   php backend/bin/seed-demo.php            # refuses to run when APP_ENV=production
 *   php backend/bin/seed-demo.php --force    # run anyway (never on a live database!)
 *
 * Creates staff accounts, seven cohorts in different states (completed, ongoing, final day,
 * upcoming, draft), ~120 learners, attendance, graded pre/post-tests, anonymous evaluations and
 * auto-issued certificates. All names, IDs and phone numbers are fictitious.
 *
 * Demo staff password for every seeded account: Demo1234!
 * Re-running the seeder first removes the previous demo data (identified by the @demo.healthylearners.local
 * e-mail domain and the DEMO- NRC prefix).
 */

use App\Modules\Training\AssessmentBuilderService;
use App\Modules\Training\CompletionEngine;
use App\Modules\Training\Scoring;
use App\Support\Access;
use App\Support\AuditLogger;
use App\Support\Database;
use App\Support\Env;
use App\Support\IntegrationEvents;

require dirname(__DIR__) . '/src/bootstrap.php';

if (Env::get('APP_ENV') === 'production' && ! in_array('--force', $argv, true)) {
    fwrite(STDERR, "Refusing to seed demo data while APP_ENV=production. Use --force if you are absolutely sure.\n");
    exit(1);
}

Database::setBasePath(dirname(__DIR__));
$db = Database::connection();
mt_srand(20260518);

$say = static fn (string $message) => fwrite(STDOUT, $message . PHP_EOL);
$one = static function (string $sql, array $params = []) use ($db): mixed {
    $statement = $db->prepare($sql);
    $statement->execute($params);
    $value = $statement->fetchColumn();

    return $value === false ? null : $value;
};
$run = static function (string $sql, array $params = []) use ($db): int {
    $statement = $db->prepare($sql);
    $statement->execute($params);

    return (int) $db->lastInsertId();
};
$all = static function (string $sql, array $params = []) use ($db): array {
    $statement = $db->prepare($sql);
    $statement->execute($params);

    return $statement->fetchAll();
};
// One transaction: dramatically faster (single fsync) and all-or-nothing.
$db->beginTransaction();
register_shutdown_function(static function () use ($db): void {
    if ($db->inTransaction()) {
        $db->rollBack();
        fwrite(STDERR, "Seeding failed - all changes were rolled back.\n");
    }
});

$pick = static fn (array $items) => $items[mt_rand(0, count($items) - 1)];
$chance = static fn (float $p): bool => mt_rand() / mt_getrandmax() < $p;

// ---------------------------------------------------------------------------
// 0. Remove previous demo data
// ---------------------------------------------------------------------------
$say('Removing previous demo data...');
$demoCohorts = array_column($all("SELECT id FROM training_events WHERE cohort_code LIKE 'HL-COH-%' AND created_by IN (SELECT id FROM users WHERE email LIKE '%@demo.healthylearners.local')"), 'id');

if ($demoCohorts !== []) {
    $in = implode(',', array_map('intval', $demoCohorts));
    $db->exec("DELETE c FROM certificates c INNER JOIN training_registrations tr ON tr.id = c.training_registration_id WHERE tr.training_event_id IN ({$in})");
    $db->exec("DELETE FROM assessment_attempts WHERE training_event_id IN ({$in})");
    $db->exec("DELETE FROM training_registrations WHERE training_event_id IN ({$in})");
    $db->exec("DELETE FROM training_events WHERE id IN ({$in})");
}

$db->exec("DELETE FROM registration_requests WHERE nrc LIKE 'DEMO-%'");
$db->exec("DELETE FROM participants WHERE nrc LIKE 'DEMO-%'");
$db->exec("DELETE FROM user_remember_tokens WHERE user_id IN (SELECT id FROM (SELECT id FROM users WHERE email LIKE '%@demo.healthylearners.local') x)");
$db->exec("UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id IN (SELECT id FROM (SELECT id FROM users WHERE email LIKE '%@demo.healthylearners.local') x)");
$db->exec("DELETE FROM users WHERE email LIKE '%@demo.healthylearners.local'");

// ---------------------------------------------------------------------------
// 1. Staff
// ---------------------------------------------------------------------------
$say('Creating staff accounts...');
$hash = password_hash('Demo1234!', PASSWORD_DEFAULT);
$roleId = static fn (string $code) => (int) $one('SELECT id FROM roles WHERE code = :code', ['code' => $code]);
$staff = [
    ['coordinator', 'Mwila', 'Banda', 'coordinator'],
    ['trainer', 'Chanda', 'Mulenga', 'chanda.mulenga'],
    ['trainer', 'Natasha', 'Phiri', 'natasha.phiri'],
    ['trainer', 'Joseph', 'Tembo', 'joseph.tembo'],
    ['trainer', 'Ruth', 'Zulu', 'ruth.zulu'],
    ['trainer', 'Bwalya', 'Kapambwe', 'bwalya.kapambwe'],
];
$staffIds = [];

foreach ($staff as [$role, $first, $last, $username]) {
    $staffIds[$username] = $run(
        "INSERT INTO users (role_id, first_name, last_name, username, email, phone, password_hash, account_status, email_verified_at, password_changed_at)
         VALUES (:role, :first, :last, :username, :email, :phone, :hash, 'active', NOW(), NOW())",
        [
            'role' => $roleId($role),
            'first' => $first,
            'last' => $last,
            'username' => $username,
            'email' => $username . '@demo.healthylearners.local',
            'phone' => '+26097' . mt_rand(1000000, 9999999),
            'hash' => $hash,
        ]
    );
}

$coordinatorId = $staffIds['coordinator'];

// ---------------------------------------------------------------------------
// 2. Cohorts
// ---------------------------------------------------------------------------
$programId = (int) $one("SELECT id FROM training_programs WHERE code = 'shn_focal_point'");
$template = static fn (string $code) => (int) $one('SELECT id FROM assessment_templates WHERE code = :code', ['code' => $code]);
$preTemplate = $template('shn_pre_test');
$postTemplate = $template('shn_post_test');
$trainerEvalTemplate = $template('hl_trainer_evaluation');
$trainingEvalTemplate = $template('hl_training_evaluation');
$quizTemplate = $template('shn_prereading_quiz') ?: null;
$today = new DateTimeImmutable('today');

/*
 * offset = days from today to Day 1; learners = enrolment size; status; trainers.
 */
$cohortPlans = [
    ['Copperbelt', 'Ndola', -75, 5, 22, 'completed', ['chanda.mulenga', 'natasha.phiri'], 'SHN Focal Point Teacher Training - Copperbelt Cohort 1', 'Ndola Teachers\' Resource Centre'],
    ['Southern', 'Choma', -46, 5, 20, 'completed', ['joseph.tembo', 'ruth.zulu'], 'SHN Focal Point Teacher Training - Southern Cohort 1', 'Choma District Resource Centre'],
    ['Eastern', 'Chipata', -24, 5, 18, 'scheduled', ['natasha.phiri', 'bwalya.kapambwe'], 'SHN Focal Point Teacher Training - Eastern Cohort 1', 'Chipata College of Education Hall'],
    ['Lusaka', 'Lusaka', -2, 5, 20, 'scheduled', ['chanda.mulenga', 'ruth.zulu'], 'SHN Focal Point Teacher Training - Lusaka Cohort 2', 'Lusaka Provincial Resource Centre'],
    ['Northern', 'Kasama', -4, 5, 16, 'scheduled', ['joseph.tembo'], 'SHN Focal Point Teacher Training - Northern Cohort 1', 'Kasama District Resource Centre'],
    ['Western', 'Mongu', 26, 5, 12, 'scheduled', ['bwalya.kapambwe', 'natasha.phiri'], 'SHN Focal Point Teacher Training - Western Cohort 1', 'Mongu Teachers\' Resource Centre'],
    ['Central', 'Kabwe', 47, 5, 0, 'draft', ['ruth.zulu'], 'SHN Focal Point Teacher Training - Central Cohort 1', 'Kabwe Provincial Resource Centre'],
];

$firstNames = [
    'male' => ['Mutale', 'Chileshe', 'Mwansa', 'Kelvin', 'Bwalya', 'Lubinda', 'Mapalo', 'Musonda', 'Kondwani', 'Tiyamike', 'Chipo', 'Mubanga', 'Emmanuel', 'Brian', 'Patrick', 'Moses', 'Gift', 'Daniel', 'Lungu', 'Felix'],
    'female' => ['Mwaka', 'Chilufya', 'Natasha', 'Thandiwe', 'Mercy', 'Esther', 'Precious', 'Mutinta', 'Namakau', 'Mulenga', 'Grace', 'Ruth', 'Memory', 'Chisomo', 'Faith', 'Loveness', 'Inonge', 'Bupe', 'Charity', 'Martha'],
];
$lastNames = ['Banda', 'Phiri', 'Mwale', 'Tembo', 'Zulu', 'Mulenga', 'Chanda', 'Bwalya', 'Kabwe', 'Ngoma', 'Sakala', 'Lungu', 'Daka', 'Mumba', 'Chirwa', 'Hamoonga', 'Mweemba', 'Siame', 'Kapembwa', 'Nyirenda', 'Simbaya', 'Mutale', 'Musonda', 'Kasonde', 'Lubasi', 'Nalumino'];
$jobTitles = ['School Health Focal Point Teacher', 'School Health Focal Point Teacher', 'School Health Focal Point Teacher', 'Class Teacher', 'Senior Teacher', 'Guidance & Counselling Teacher', 'Deputy Head Teacher', 'School Health Coordinator'];
$qualifications = ['Certificate', 'Diploma', 'Diploma', "Bachelor's degree", "Bachelor's degree"];
$experience = ['Less than 2 years', '2 - 5 years', '6 - 10 years', 'More than 10 years'];
$comments = [
    'well' => ['Very practical demonstrations, especially the first aid session.', 'Explained deworming clearly with local examples.', 'Patient and answered every question.', 'Good use of group work and role plays.', 'Made the nutrition topic easy to understand.', 'Kept everyone engaged even in the afternoon sessions.'],
    'better' => ['Give more time for questions after each module.', 'Share slides before the session.', 'Some sessions ran late.', 'More local language examples would help.', 'Speak a little slower during demonstrations.'],
    'implement' => ['Start a school health club and plan a handwashing day.', 'Build tippy-taps near the latrines.', 'Set up a health screening register for my school.', 'Talk to the head teacher about a referral system with the clinic.', 'Organise a menstrual health talk for Grade 6 and 7 girls.', 'Restock the first aid box and train prefects.'],
    'suggest' => ['Add a practical session at a nearby clinic.', 'Provide printed manuals for every participant.', 'Extend the training to six days.', 'Include more on school feeding programmes.', 'Invite environmental health officers.'],
];

$builder = new AssessmentBuilderService($db, Access::make(), new AuditLogger($db), new IntegrationEvents($db));
$preQuestions = $builder->gradingQuestions($preTemplate);
$postQuestions = $builder->gradingQuestions($postTemplate);
$trainerEvalQuestions = $builder->gradingQuestions($trainerEvalTemplate);
$trainingEvalQuestions = $builder->gradingQuestions($trainingEvalTemplate);
$quizQuestions = $quizTemplate ? $builder->gradingQuestions($quizTemplate) : [];
$cohortIdsByProvince = [];

/**
 * Builds an answer set with roughly $skill probability of answering each item correctly.
 */
$answerTest = static function (array $questions, float $skill) use ($chance, $pick): array {
    $answers = [];

    foreach ($questions as $id => $question) {
        $correct = array_values(array_map(static fn ($o) => $o['option_value'], array_filter($question['options'], static fn ($o) => $o['is_correct'] === 1)));
        $wrong = array_values(array_map(static fn ($o) => $o['option_value'], array_filter($question['options'], static fn ($o) => $o['is_correct'] !== 1)));
        $right = $chance($skill);

        switch ($question['question_type']) {
            case 'multi_choice':
                $answers[$id] = $right ? $correct : array_slice($correct, 0, max(1, count($correct) - 1));

                if (! $right && $wrong !== [] && $chance(0.5)) {
                    $answers[$id][] = $pick($wrong);
                }

                break;
            case 'short_answer':
                $answers[$id] = $right ? $question['metadata']['accepted_answers'][0] : $pick(['not sure', 'albendazole', 'water and soap']);
                break;
            default:
                $answers[$id] = $right || $wrong === [] ? $correct[0] : $pick($wrong);
        }
    }

    return $answers;
};

$insertAttempt = static function (array $data) use ($run): int {
    $columns = array_keys($data);

    return $run(
        'INSERT INTO assessment_attempts (' . implode(',', $columns) . ", status, reference_code)
         VALUES (:" . implode(',:', $columns) . ", 'submitted', :ref)",
        $data + ['ref' => 'HL-ATT-' . strtoupper(bin2hex(random_bytes(5)))]
    );
};

$storeAnswers = static function (int $attemptId, array $questions, array $answers) use ($db): array {
    $statement = $db->prepare(
        'INSERT INTO assessment_attempt_answers (attempt_id, question_id, option_id, answer_text, answer_number, answer_boolean, answer_json, score_awarded, is_correct)
         VALUES (:a, :q, :o, :t, :n, :b, :j, :s, :c)'
    );
    $total = 0.0;
    $max = 0.0;

    foreach ($questions as $id => $question) {
        if (! array_key_exists($id, $answers) || $answers[$id] === null || $answers[$id] === '') {
            continue;
        }

        $value = $answers[$id];
        $grade = Scoring::grade($question, $value);
        $byValue = array_column($question['options'], 'id', 'option_value');
        $type = $question['question_type'];

        if ($grade['max'] !== null) {
            $max += $grade['max'];
            $total += (float) $grade['score'];
        }

        $statement->execute([
            'a' => $attemptId,
            'q' => $id,
            'o' => in_array($type, ['single_choice', 'boolean', 'likert', 'stars'], true) ? ($byValue[(string) $value] ?? null) : null,
            't' => in_array($type, ['short_answer', 'text'], true) ? (string) $value : null,
            'n' => in_array($type, ['likert', 'stars'], true) ? (int) $value : null,
            'b' => $type === 'boolean' ? ((string) $value === 'true' ? 1 : 0) : null,
            'j' => $type === 'multi_choice' ? json_encode(array_values((array) $value)) : null,
            's' => $grade['score'],
            'c' => $grade['is_correct'] === null ? null : ($grade['is_correct'] ? 1 : 0),
        ]);
    }

    return ['total' => $total, 'pct' => $max > 0 ? round(($total / $max) * 100, 2) : 0.0];
};

$learnerCounter = 0;
$cohortSequence = [];

foreach ($cohortPlans as $planIndex => [$provinceName, $districtName, $offset, $dayCount, $size, $status, $trainers, $title, $venue]) {
    $province = $all('SELECT id FROM provinces WHERE name = :name', ['name' => $provinceName])[0];
    $district = $all('SELECT id FROM districts WHERE name = :name AND province_id = :p', ['name' => $districtName, 'p' => $province['id']])[0];
    $schools = $all(
        'SELECT f.id, f.district_id FROM facilities f INNER JOIN districts d ON d.id = f.district_id WHERE d.province_id = :p AND f.deleted_at IS NULL',
        ['p' => $province['id']]
    );
    $start = $today->modify(($offset >= 0 ? '+' : '') . $offset . ' days');
    $dates = [];

    for ($i = 0; $i < $dayCount; $i++) {
        $dates[] = $start->modify('+' . $i . ' days')->format('Y-m-d');
    }

    $year = substr($dates[0], 0, 4);
    $cohortSequence[$year] = ($cohortSequence[$year] ?? (int) $one("SELECT COUNT(*) FROM training_events WHERE cohort_code LIKE :p", ['p' => "HL-COH-{$year}-%"])) + 1;
    $code = sprintf('HL-COH-%s-%03d', $year, $cohortSequence[$year]);

    $cohortId = $run(
        "INSERT INTO training_events (cohort_code, program_id, title, description, province_id, district_id, facility_id, venue_type, venue_name,
            training_level, start_date, end_date, daily_start_time, contact_hours, pre_test_template_id, post_test_template_id,
            trainer_eval_template_id, training_eval_template_id, prereading_quiz_template_id, published_at, min_attendance_pct, pass_mark_pct, max_post_attempts,
            test_time_limit_minutes, lock_pretest_on_day1, require_prereading, require_evaluations, self_checkin_enabled, status, created_by, updated_by)
         VALUES (:code, :program, :title, :description, :province, :district, :school, 'facility', :venue, 'other', :start, :end, '08:00:00', 30.0,
            :pre, :post, :teval, :treval, :quiz, :published_at, 80, 75, 2, 30, 1, 1, 1, 1, :status, :coordinator, :coordinator)",
        [
            'code' => $code,
            'program' => $programId,
            'title' => $title,
            'description' => 'Five-day residential training for School Health Focal Point Teachers in ' . $provinceName . ' Province.',
            'province' => $province['id'],
            'district' => $district['id'],
            'school' => $schools[0]['id'],
            'venue' => $venue,
            'start' => $dates[0],
            'end' => $dates[count($dates) - 1],
            'pre' => $preTemplate,
            'post' => $postTemplate,
            'teval' => $trainerEvalTemplate,
            'treval' => $trainingEvalTemplate,
            'quiz' => $quizTemplate,
            'published_at' => $status === 'draft' ? null : min($start->modify('-21 days')->format('Y-m-d') . ' 09:00:00', date('Y-m-d H:i:s', strtotime('-1 day'))),
            'status' => $status,
            'coordinator' => $coordinatorId,
        ]
    );

    foreach ($dates as $index => $date) {
        $run('INSERT INTO cohort_days (training_event_id, day_number, session_date) VALUES (:c, :d, :date)', ['c' => $cohortId, 'd' => $index + 1, 'date' => $date]);
    }

    foreach ($trainers as $index => $username) {
        $run('INSERT INTO training_event_trainers (training_event_id, user_id, is_lead) VALUES (:c, :u, :l)', ['c' => $cohortId, 'u' => $staffIds[$username], 'l' => $index === 0 ? 1 : 0]);
    }

    $resources = [
        ['SHN Focal Point Teacher Manual (sample link)', 'https://www.who.int/health-topics/health-promoting-schools', 'pdf', 1],
        ['WASH in Schools - UNICEF overview', 'https://www.unicef.org/wash/schools', 'link', 1],
        ['Deworming fact sheet - WHO', 'https://www.who.int/news-room/fact-sheets/detail/soil-transmitted-helminth-infections', 'document', 0],
    ];
    $resourceIds = [];

    foreach ($resources as $index => [$rTitle, $url, $type, $mandatory]) {
        $resourceIds[] = [$run(
            'INSERT INTO cohort_resources (training_event_id, title, url, resource_type, is_mandatory, sort_order, created_by)
             VALUES (:c, :t, :u, :type, :m, :s, :by)',
            ['c' => $cohortId, 't' => $rTitle, 'u' => $url, 'type' => $type, 'm' => $mandatory, 's' => $index + 1, 'by' => $coordinatorId]
        ), $mandatory];
    }

    $todayStr = $today->format('Y-m-d');
    $finalDay = $dates[count($dates) - 1];
    $elapsedDates = array_values(array_filter($dates, static fn ($d) => $d < $todayStr || ($d === $todayStr)));

    for ($n = 0; $n < $size; $n++) {
        $learnerCounter++;
        $sex = $chance(0.58) ? 'female' : 'male';
        $first = $pick($firstNames[$sex]);
        $last = $pick($lastNames);
        $school = $pick($schools);
        $participantId = $run(
            'INSERT INTO participants (first_name, last_name, sex, nrc, employee_number, phone, email, job_title, role_name, highest_education,
                experience_band, home_facility_id, home_district_id, home_province_id)
             VALUES (:f, :l, :sex, :nrc, :emp, :phone, :email, :job, :job, :edu, :exp, :school, :district, :province)',
            [
                'f' => $first,
                'l' => $last,
                'sex' => $sex,
                'nrc' => sprintf('DEMO-%06d/%02d/1', 100000 + $learnerCounter, mt_rand(10, 99)),
                'emp' => 'TS' . mt_rand(100000, 999999),
                'phone' => '097' . mt_rand(1000000, 9999999),
                'email' => $chance(0.6) ? strtolower($first . '.' . $last . $learnerCounter) . '@example.org' : null,
                'job' => $pick($jobTitles),
                'edu' => $pick($qualifications),
                'exp' => $pick($experience),
                'school' => $school['id'],
                'district' => $school['district_id'],
                'province' => $province['id'],
            ]
        );
        $db->prepare("UPDATE participants SET learner_code = CONCAT('HL-LRN-', LPAD(id, 5, '0')) WHERE id = :id")->execute(['id' => $participantId]);

        $registrationId = $run(
            "INSERT INTO training_registrations (training_event_id, participant_id, decision, nominated_facility_id, participant_first_name,
                participant_last_name, participant_nrc, participant_sex, participant_role_name, registration_date, registration_details,
                used_smartcare, registration_status, registered_by, public_reference_code, completion_status)
             VALUES (:c, :p, 'facility', :school, :f, :l, :nrc, :sex, 'Teacher', :reg_date, :details, 0, 'registered', :by, :ref, 'not_started')",
            [
                'c' => $cohortId,
                'p' => $participantId,
                'school' => $school['id'],
                'f' => $first,
                'l' => $last,
                'nrc' => 'DEMO',
                'sex' => $sex,
                'reg_date' => $start->modify('-14 days')->format('Y-m-d'),
                'details' => json_encode([
                    'previous_shn_training' => $chance(0.25) ? 'yes' : 'no',
                    'school_has_health_club' => $chance(0.4) ? 'yes' : 'no',
                    'school_feeding_programme' => $chance(0.55) ? 'yes' : 'no',
                    'grades_taught' => $pick(['Grades 1-4', 'Grades 5-7', 'Grades 8-9', 'Grades 10-12']),
                ]),
                'by' => $coordinatorId,
                'ref' => 'HL-ENR-DEMO-' . $learnerCounter,
            ]
        );
        $db->prepare("UPDATE training_registrations SET public_reference_code = CONCAT('HL-ENR-', LPAD(id, 6, '0')) WHERE id = :id")->execute(['id' => $registrationId]);

        if ($status === 'draft') {
            continue;
        }

        // Pre-reading: most learners open materials; ~85% acknowledge.
        $engaged = $chance($offset > 0 ? 0.55 : 0.9);

        if ($engaged) {
            foreach ($resourceIds as [$resourceId, $mandatory]) {
                if ($mandatory || $chance(0.5)) {
                    $run('INSERT INTO resource_access_logs (resource_id, training_registration_id, first_opened_at, last_opened_at, open_count)
                          VALUES (:r, :t, :at, :at, :n)', [
                        'r' => $resourceId,
                        't' => $registrationId,
                        'at' => $start->modify('-' . mt_rand(2, 10) . ' days')->format('Y-m-d') . ' ' . sprintf('%02d:%02d:00', mt_rand(7, 21), mt_rand(0, 59)),
                        'n' => mt_rand(1, 4),
                    ]);
                }
            }

            if ($chance(0.92)) {
                $quizAt = $start->modify('-' . mt_rand(2, 9) . ' days')->format('Y-m-d') . ' 20:15:00';

                if ($quizAt > date('Y-m-d H:i:s')) {
                    $quizAt = date('Y-m-d H:i:s', strtotime('-' . mt_rand(1, 72) . ' hours'));
                }

                // Pre-reading is confirmed by completing the short pre-reading quiz.
                if ($quizTemplate) {
                    $quizAttemptId = $insertAttempt([
                        'template_id' => $quizTemplate, 'stage' => 'prereading', 'participant_id' => $participantId, 'training_event_id' => $cohortId,
                        'training_registration_id' => $registrationId, 'attempt_number' => 1, 'province_id' => $province['id'],
                        'submitted_at' => $quizAt, 'duration_seconds' => mt_rand(120, 420),
                    ]);
                    $quizScore = $storeAnswers($quizAttemptId, $quizQuestions, $answerTest($quizQuestions, 0.55 + mt_rand(0, 40) / 100));
                    $db->prepare("UPDATE assessment_attempts SET total_score = :t, percentage_score = :p, outcome = 'prereading_confirmed' WHERE id = :id")
                        ->execute(['t' => $quizScore['total'], 'p' => $quizScore['pct'], 'id' => $quizAttemptId]);
                }

                $db->prepare('UPDATE training_registrations SET prereading_acknowledged_at = :at WHERE id = :id')
                    ->execute(['at' => $quizAt, 'id' => $registrationId]);
            }
        }

        if ($offset > 0) {
            continue; // upcoming cohort: nothing else yet
        }

        $skillPre = 0.35 + mt_rand(0, 30) / 100;
        $attendanceProfile = $chance(0.1) ? 0.55 : 0.97;

        // Pre-test (taken the evening before Day 1)
        if ($chance(0.94)) {
            $answers = $answerTest($preQuestions, $skillPre);
            $attemptId = $insertAttempt([
                'template_id' => $preTemplate, 'stage' => 'pre', 'participant_id' => $participantId, 'training_event_id' => $cohortId,
                'training_registration_id' => $registrationId, 'attempt_number' => 1, 'province_id' => $province['id'],
                'submitted_at' => $start->modify('-1 day')->format('Y-m-d') . ' 20:' . sprintf('%02d', mt_rand(0, 59)) . ':00',
                'duration_seconds' => mt_rand(600, 1700),
            ]);
            $score = $storeAnswers($attemptId, $preQuestions, $answers);
            $db->prepare("UPDATE assessment_attempts SET total_score = :t, percentage_score = :p, outcome = 'baseline' WHERE id = :id")
                ->execute(['t' => $score['total'], 'p' => $score['pct'], 'id' => $attemptId]);
        }

        // Attendance
        $attendedDays = 0;

        foreach ($elapsedDates as $date) {
            $isToday = $date === $todayStr;

            if ($isToday && $chance(0.35)) {
                continue; // today's roll call still in progress
            }

            $present = $chance($attendanceProfile);
            $statusValue = $present ? ($chance(0.06) ? 'late' : 'present') : ($chance(0.4) ? 'excused' : 'absent');
            $selfCheckIn = $isToday && $present && $chance(0.5);
            $run(
                'INSERT INTO attendance_records (training_registration_id, attendance_date, attendance_status, check_in_method, verification_status,
                    captured_by, verified_by, verified_at, checked_in_at)
                 VALUES (:r, :d, :s, :m, :v, :by, :vb, :va, :ci)',
                [
                    'r' => $registrationId,
                    'd' => $date,
                    's' => $statusValue,
                    'm' => $selfCheckIn ? 'self_check_in' : 'roll_call',
                    'v' => $selfCheckIn && $chance(0.6) ? 'pending' : 'verified',
                    'by' => $selfCheckIn ? null : $staffIds[$trainers[0]],
                    'vb' => $selfCheckIn ? null : $staffIds[$trainers[0]],
                    'va' => $selfCheckIn ? null : $date . ' 08:20:00',
                    'ci' => $date . ' 08:' . sprintf('%02d', mt_rand(0, 40)) . ':00',
                ]
            );
            $attendedDays += $present ? 1 : 0;
        }

        // Post-test & evaluations only once the final day has been reached.
        if ($finalDay > $todayStr || $attendedDays / $dayCount < 0.8) {
            continue;
        }

        if ($finalDay === $todayStr && $chance(0.5)) {
            continue; // final day in progress: half the class has not sat the post-test yet
        }

        $skillPost = min(0.98, $skillPre + 0.3 + mt_rand(0, 25) / 100);
        $passed = false;

        for ($attempt = 1; $attempt <= 2 && ! $passed; $attempt++) {
            $answers = $answerTest($postQuestions, $attempt === 1 ? $skillPost : min(0.98, $skillPost + 0.15));
            $attemptId = $insertAttempt([
                'template_id' => $postTemplate, 'stage' => 'post', 'participant_id' => $participantId, 'training_event_id' => $cohortId,
                'training_registration_id' => $registrationId, 'attempt_number' => $attempt, 'province_id' => $province['id'],
                'submitted_at' => $finalDay . ' ' . (14 + $attempt) . ':' . sprintf('%02d', mt_rand(0, 59)) . ':00',
                'duration_seconds' => mt_rand(700, 1750),
            ]);
            $score = $storeAnswers($attemptId, $postQuestions, $answers);
            $passed = $score['pct'] >= 75;
            $db->prepare('UPDATE assessment_attempts SET total_score = :t, percentage_score = :p, outcome = :o WHERE id = :id')
                ->execute(['t' => $score['total'], 'p' => $score['pct'], 'o' => $passed ? 'passed' : 'failed', 'id' => $attemptId]);

            if (! $passed && $chance(0.3)) {
                break; // some learners do not retake
            }
        }

        if (! $passed || ($finalDay === $todayStr && $chance(0.5)) || $chance(0.05)) {
            continue; // evaluations outstanding
        }

        // Anonymous evaluations (no participant / registration reference on the response).
        $evalDate = $finalDay;

        foreach ($trainers as $username) {
            $answers = [];
            $textIndex = 0;

            foreach ($trainerEvalQuestions as $id => $question) {
                if ($question['question_type'] === 'text') {
                    // Text question 1 = "did well", text question 2 = "could do better".
                    $pool = $textIndex === 0 ? 'well' : 'better';
                    $textIndex++;
                    $answers[$id] = $chance(0.6) ? $pick($comments[$pool]) : null;
                    continue;
                }

                $answers[$id] = in_array($question['question_type'], ['likert', 'stars'], true) ? (string) $pick([3, 4, 4, 4, 5, 5, 5]) : null;
            }

            $attemptId = $insertAttempt([
                'template_id' => $trainerEvalTemplate, 'stage' => 'trainer_eval', 'training_event_id' => $cohortId,
                'trainer_user_id' => $staffIds[$username], 'attempt_number' => 1, 'province_id' => $province['id'], 'submitted_at' => $evalDate . ' 00:00:00',
            ]);
            $storeAnswers($attemptId, $trainerEvalQuestions, $answers);
            $run("INSERT INTO evaluation_receipts (training_registration_id, evaluation_type, subject_user_id, submitted_on) VALUES (:r, 'trainer', :u, :d)",
                ['r' => $registrationId, 'u' => $staffIds[$username], 'd' => $evalDate]);
        }

        $answers = [];
        $seq = 0;

        foreach ($trainingEvalQuestions as $id => $question) {
            $seq++;
            $answers[$id] = match ($question['question_type']) {
                'likert', 'stars' => (string) $pick([3, 4, 4, 5, 5]),
                'single_choice' => $pick(['yes', 'yes', 'yes', 'maybe']),
                'multi_choice' => array_values(array_unique([$pick(['wash', 'first_aid', 'screening']), $pick(['nutrition', 'deworming', 'mhm', 'disease_prevention'])])),
                'text' => $question['is_required'] ? $pick($comments['implement']) : ($chance(0.5) ? $pick($comments['suggest']) : null),
                default => null,
            };
        }

        $attemptId = $insertAttempt([
            'template_id' => $trainingEvalTemplate, 'stage' => 'training_eval', 'training_event_id' => $cohortId,
            'attempt_number' => 1, 'province_id' => $province['id'], 'submitted_at' => $evalDate . ' 00:00:00',
        ]);
        $storeAnswers($attemptId, $trainingEvalQuestions, $answers);
        $run("INSERT INTO evaluation_receipts (training_registration_id, evaluation_type, subject_user_id, submitted_on) VALUES (:r, 'training', 0, :d)",
            ['r' => $registrationId, 'd' => $evalDate]);
        $db->prepare('UPDATE training_registrations SET trainer_eval_completed_at = :d, training_eval_completed_at = :d WHERE id = :id')
            ->execute(['d' => $evalDate . ' 17:00:00', 'id' => $registrationId]);
    }

    // Pre-issue a check-in PIN for the session running today.
    if (in_array($todayStr, $dates, true) && $status === 'scheduled') {
        $db->prepare('UPDATE cohort_days SET checkin_pin = :pin, pin_expires_at = :exp WHERE training_event_id = :c AND session_date = :d')
            ->execute(['pin' => '246810', 'exp' => $todayStr . ' 23:59:59', 'c' => $cohortId, 'd' => $todayStr]);
    }

    $cohortIdsByProvince[$provinceName] = $cohortId;
    $say(sprintf('  %s  %-58s %-9s %2d learners', $code, $title, $status, $size));
}

// ---------------------------------------------------------------------------
// 2b. Self-registrations awaiting facilitator confirmation (upcoming Western cohort)
// ---------------------------------------------------------------------------
if (isset($cohortIdsByProvince['Western'])) {
    $westernSchools = $all(
        "SELECT f.id, f.district_id, d.province_id FROM facilities f INNER JOIN districts d ON d.id = f.district_id
         INNER JOIN provinces p ON p.id = d.province_id WHERE p.name = 'Western' AND f.deleted_at IS NULL"
    );

    foreach ([['Lubasi', 'Inonge', 'female'], ['Mubita', 'Kalaluka', 'male'], ['Namakau', 'Mwiya', 'female'], ['Sitali', 'Nyambe', 'male'], ['Mutinta', 'Sikota', 'female']] as $index => [$first, $last, $sex]) {
        $school = $westernSchools[$index % max(1, count($westernSchools))];
        $run(
            "INSERT INTO registration_requests (reference_code, training_event_id, first_name, last_name, sex, nrc, phone, email, job_title,
                highest_education, experience_band, school_id, district_id, province_id, registration_details, status, consent_given_at, created_at)
             VALUES (:ref, :cohort, :first, :last, :sex, :nrc, :phone, :email, 'School Health Focal Point Teacher', 'Diploma', '2 - 5 years',
                :school, :district, :province, :details, 'pending', NOW(), :created)",
            [
                'ref' => sprintf('HL-REG-DEMO%02d', $index + 1),
                'cohort' => $cohortIdsByProvince['Western'],
                'first' => $first,
                'last' => $last,
                'sex' => $sex,
                'nrc' => sprintf('DEMO-%06d/%02d/1', 900000 + $index, mt_rand(10, 99)),
                'phone' => '097' . mt_rand(1000000, 9999999),
                'email' => $index % 2 === 0 ? strtolower($first . '.' . $last) . '@example.org' : null,
                'school' => $school['id'],
                'district' => $school['district_id'],
                'province' => $school['province_id'],
                'details' => json_encode(['previous_shn_training' => 'no', 'school_has_health_club' => $index % 2 ? 'yes' : 'no', 'school_feeding_programme' => 'yes', 'grades_taught' => 'Grades 5-7']),
                'created' => date('Y-m-d H:i:s', strtotime('-' . (5 - $index) . ' hours')),
            ]
        );
    }

    $say('  5 self-registrations awaiting confirmation for the Western cohort');
}

// ---------------------------------------------------------------------------
// 3. Statuses & certificates via the completion engine
// ---------------------------------------------------------------------------
$say('Computing completion status and issuing certificates...');
(new CompletionEngine($db))->refreshMany();
$db->exec(
    "UPDATE certificates c
     INNER JOIN training_registrations tr ON tr.id = c.training_registration_id
     INNER JOIN training_events te ON te.id = tr.training_event_id
     SET c.issued_at = CONCAT(te.end_date, ' 17:30:00'), tr.completed_at = CONCAT(te.end_date, ' 17:30:00')
     WHERE te.end_date < CURRENT_DATE AND tr.participant_id IN (SELECT id FROM participants WHERE nrc LIKE 'DEMO-%')"
);

$db->commit();

$summary = $all("SELECT completion_status, COUNT(*) AS n FROM training_registrations tr
                 INNER JOIN participants p ON p.id = tr.participant_id WHERE p.nrc LIKE 'DEMO-%' GROUP BY completion_status");
$say('Done. Enrolment status: ' . implode(', ', array_map(static fn ($r) => $r['completion_status'] . '=' . $r['n'], $summary)));
$say('Certificates issued: ' . $one("SELECT COUNT(*) FROM certificates WHERE learner_code IS NOT NULL"));
$sample = $all("SELECT p.learner_code, p.nrc, te.cohort_code FROM training_registrations tr INNER JOIN participants p ON p.id = tr.participant_id
                INNER JOIN training_events te ON te.id = tr.training_event_id WHERE p.nrc LIKE 'DEMO-%' AND te.start_date <= CURRENT_DATE
                AND te.end_date >= CURRENT_DATE ORDER BY tr.id LIMIT 1");

if ($sample !== []) {
    $say(sprintf('Sample learner sign-in: Learner ID %s / NRC %s (cohort %s, check-in PIN 246810)', $sample[0]['learner_code'], $sample[0]['nrc'], $sample[0]['cohort_code']));
}

$say('Staff sign-in (password Demo1234!): coordinator@demo.healthylearners.local, chanda.mulenga@demo.healthylearners.local, ...');
