<?php

declare(strict_types=1);

namespace App\Modules\PublicTraining;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use App\Support\EmailService;
use PDO;
use Throwable;

final class PublicTrainingService
{
    private const POST_TEST_WAIT_MINUTES = 15;

    private const TRAINING_TYPE_CONFIG = [
        'level_1' => [
            'program_code' => 'smartcare_level_1',
            'training_level' => 'level_1',
            'label' => 'Level 1 Training',
            'pre_template' => 'pre_test',
            'post_template' => 'post_test',
        ],
        'level_2' => [
            'program_code' => 'manager_training',
            'training_level' => 'manager',
            'label' => 'Level 2 Training',
            'pre_template' => 'manager_pre_test',
            'post_template' => 'manager_post_test',
        ],
    ];

    private const STAFF_TYPE_OPTIONS = [
        'level_1' => ['Facility staff'],
        'level_2' => [
            'District staff',
            'Provincial staff',
            'National staff',
            'Implementing partner / Funding Agency',
        ],
    ];

    private const ROLE_OPTIONS = [
        'Doctor',
        'Nurse',
        'Laboratory',
        'Pharmacy',
        'Radiology',
        'Physiotherapy',
        'Environmental Health',
        'Nutritionist',
        'MOH Support Staff',
        'Clinical Officers',
        'Non-clinical Staff',
        'Other',
    ];

    private const EDUCATION_OPTIONS = [
        'High School',
        'Certificate/Diploma',
        'Undergraduate',
        'Post graduate',
        'Masters',
        'Doctoral',
    ];

    private const AGE_RANGE_OPTIONS = [
        'Under 25 years',
        '25 to 34 years',
        '35 to 44 years',
        '45 to 54 years',
        '55 to 64 years',
        '65 or older',
    ];

    private const EXPERIENCE_OPTIONS = [
        'Less than 1',
        '1-5',
        '6-10',
        'Over 10',
        'Student',
    ];

    private const OJT_SECTION_LABELS = [
        'section_1' => 'Section 1 – Instructions & Trainee Details',
        'section_2' => 'Section 2 – Module 1: Foundational Concepts',
        'section_3' => 'Section 3 – Module 2 & 3',
        'section_4' => 'Section 4 – Module 4 & Sign-off',
    ];

    public function __construct(
        private readonly PDO $db,
        private readonly PublicTrainingRepository $repository,
        private readonly AuthService $auth,
        private readonly EmailService $mail,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, new PublicTrainingRepository($db), AuthService::make(), new EmailService());
    }

    public function lookups(): void
    {
        Response::json([
            'success' => true,
            'message' => 'Public training lookups loaded successfully.',
            'data' => [
                'organizations' => $this->repository->listOrganizations(),
                'provinces' => $this->repository->listProvinces(),
                'training_types' => [
                    ['value' => 'level_1', 'label' => 'Level 1 training (Facility Staff)'],
                    ['value' => 'level_2', 'label' => 'Level 2 training (Program Managers)'],
                ],
                'staff_types' => self::STAFF_TYPE_OPTIONS,
                'roles' => self::ROLE_OPTIONS,
                'education_levels' => self::EDUCATION_OPTIONS,
                'age_ranges' => self::AGE_RANGE_OPTIONS,
                'experience_bands' => self::EXPERIENCE_OPTIONS,
            ],
        ]);
    }

    public function submitValidation(Request $request): void
    {
        $payload = [
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
            'visit_date' => $request->string('visit_date'),
            'incharge_name' => $request->string('incharge_name'),
            'incharge_contact' => $request->string('incharge_contact'),
            'incharge_email' => strtolower($request->string('incharge_email')),
            'total_staff' => $request->input('total_staff'),
            'trained_staff' => $request->input('trained_staff'),
            'biometrics_training' => $request->input('biometrics_training'),
            'classroom_training' => $request->input('classroom_training'),
            'ojt_training' => $request->input('ojt_training'),
            'last_training_date' => $request->string('last_training_date'),
        ];

        $errors = $this->validateValidationPayload($payload);

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted training validation fields.', $errors);
        }

        try {
            $this->db->beginTransaction();

            $reference = $this->generateUniqueValidationReference();
            $facility = $this->repository->listFacilitiesByDistrict($payload['district_id']);
            $facilityName = null;

            foreach ($facility as $item) {
                if ((int) ($item['id'] ?? 0) === $payload['facility_id']) {
                    $facilityName = (string) ($item['name'] ?? '');
                    break;
                }
            }

            $visitId = $this->repository->createTrainingValidationVisit([
                'province_id' => $payload['province_id'],
                'district_id' => $payload['district_id'],
                'facility_id' => $payload['facility_id'],
                'visit_date' => $payload['visit_date'],
                'incharge_name' => $payload['incharge_name'],
                'incharge_contact' => preg_replace('/\D+/', '', (string) $payload['incharge_contact']),
                'incharge_email' => $payload['incharge_email'] !== '' ? $payload['incharge_email'] : null,
                'biometrics_training' => $this->normalizeBoolean($payload['biometrics_training']) ? 1 : 0,
                'classroom_training' => $this->normalizeBoolean($payload['classroom_training']) ? 1 : 0,
                'ojt_training' => $this->normalizeBoolean($payload['ojt_training']) ? 1 : 0,
                'last_training_date' => $payload['last_training_date'],
                'submitted_incharge_name' => $payload['incharge_name'],
                'submitted_facility_name' => $facilityName,
                'total_staff' => (int) $payload['total_staff'],
                'trained_staff' => (int) $payload['trained_staff'],
                'submitted_by_user_id' => null,
                'public_reference_code' => $reference,
            ]);

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            if ($exception instanceof ValidationException) {
                throw $exception;
            }

            throw new HttpException('Unable to save the training validation form at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        Response::json([
            'success' => true,
            'message' => 'Training validation form submitted successfully.',
            'data' => [
                'validation_visit_id' => $visitId,
                'reference' => $reference,
            ],
        ], 201);
    }

    public function validationSummary(Request $request): void
    {
        $visit = $this->resolveValidationVisit($request->string('reference'));

        Response::json([
            'success' => true,
            'message' => 'Training validation summary loaded successfully.',
            'data' => [
                'visit' => $this->transformValidationVisit($visit),
            ],
        ]);
    }

    public function register(Request $request): void
    {
        $payload = [
            'registration_date' => $request->string('registration_date'),
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
            'decision' => $request->string('decision'),
            'specific_facility_name' => $request->string('specific_facility_name'),
            'special_place' => $request->string('special_place'),
            'training_type' => $request->string('training_type'),
            'staff_type' => $request->string('staff_type'),
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'nrc' => strtoupper($request->string('nrc')),
            'sex' => $request->string('sex'),
            'phone' => $request->string('phone'),
            'email' => strtolower($request->string('email')),
            'organization_id' => (int) $request->input('organization_id', 0),
            'role_name' => $request->string('role_name'),
            'specific_role_name' => $request->string('specific_role_name'),
            'age_range' => $request->string('age_range'),
            'experience_band' => $request->string('experience_band'),
            'highest_education' => $request->string('highest_education'),
            'used_smartcare' => $request->input('used_smartcare'),
            'currently_using_smartcare' => $request->input('currently_using_smartcare'),
            'smartcare_oriented' => $request->input('smartcare_oriented'),
        ];

        $errors = $this->validateRegistrationPayload($payload);

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted trainee fields.', $errors);
        }

        $config = self::TRAINING_TYPE_CONFIG[$payload['training_type']];
        $program = $this->repository->findProgramByCode($config['program_code']);

        if ($program === null) {
            throw new HttpException('Training program configuration is missing.', 500);
        }

        $participantData = $this->buildParticipantPayload($payload);
        $eventData = $this->buildEventPayload($payload, $program, $config);

        try {
            $this->db->beginTransaction();

            $participant = $this->repository->findParticipantByNrc($payload['nrc']);

            if ($participant === null) {
                $participantId = $this->repository->createParticipant($participantData);
            } else {
                if (! $this->participantIdentityMatches($participant, $payload)) {
                    throw new ValidationException('This NRC already belongs to another participant profile.', [
                        'nrc' => 'The submitted NRC already exists under a different participant record. Review the NRC or use the original participant details.',
                    ]);
                }

                $participantId = (int) $participant['id'];
                $this->repository->updateParticipant($participantId, $participantData);
            }

            $event = $this->repository->findMatchingTrainingEvent([
                'program_id' => (int) $program['id'],
                'training_level' => $config['training_level'],
                'province_id' => $payload['province_id'],
                'district_id' => $payload['district_id'],
                'facility_id' => $payload['facility_id'],
                'start_date' => $payload['registration_date'],
                'special_place' => $payload['special_place'] !== '' ? $payload['special_place'] : null,
            ]);

            $trainingEventId = $event !== null
                ? (int) $event['id']
                : $this->repository->createTrainingEvent($eventData);

            $existingRegistration = $this->repository->findRegistrationForParticipantEvent(
                $participantId,
                $trainingEventId
            );

            if ($existingRegistration !== null) {
                throw new ValidationException('You are already registered for this training event.', [
                    'nrc' => 'This NRC is already registered for the selected training event.',
                ]);
            }

            $reference = $this->generateUniqueRegistrationReference();

            $registrationId = $this->repository->createTrainingRegistration([
                'training_event_id' => $trainingEventId,
                'participant_id' => $participantId,
                'decision' => $payload['decision'],
                'nominated_facility_id' => $payload['decision'] === 'facility' ? $payload['facility_id'] : null,
                'participant_first_name' => $participantData['first_name'],
                'participant_last_name' => $participantData['last_name'],
                'participant_nrc' => $participantData['nrc'],
                'participant_email' => $participantData['email'],
                'participant_phone' => $participantData['phone'],
                'participant_sex' => $participantData['sex'],
                'participant_staff_category' => $participantData['staff_category'],
                'participant_role_name' => $participantData['role_name'],
                'participant_specific_role_name' => $participantData['specific_role_name'],
                'participant_organization_name' => $this->repository->findOrganizationNameById($payload['organization_id']),
                'specific_facility_name' => $payload['decision'] === 'specific_facility' ? $payload['specific_facility_name'] : null,
                'special_place' => $payload['special_place'] !== '' ? $payload['special_place'] : null,
                'registration_date' => $payload['registration_date'],
                'used_smartcare' => $this->normalizeBoolean($payload['used_smartcare']) ? 1 : 0,
                'currently_using_smartcare' => $this->nullableBooleanInt($payload['currently_using_smartcare']),
                'smartcare_oriented' => $this->nullableBooleanInt($payload['smartcare_oriented']),
                'registration_status' => 'registered',
                'public_reference_code' => $reference,
            ]);

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            if ($exception instanceof ValidationException) {
                throw $exception;
            }

            throw new HttpException('Unable to save the trainee registration at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        Response::json([
            'success' => true,
            'message' => 'Training registration submitted successfully.',
            'data' => [
                'registration_id' => $registrationId,
                'reference' => $reference,
                'next_step' => 'pre_test',
            ],
        ], 201);
    }

    public function registrationSummary(Request $request): void
    {
        $registration = $this->resolveRegistration($request->string('reference'));
        $steps = $this->buildStepMap($registration);

        Response::json([
            'success' => true,
            'message' => 'Training registration loaded successfully.',
            'data' => [
                'registration' => $this->transformRegistration($registration),
                'steps' => $steps,
            ],
        ]);
    }

    public function assessmentForm(Request $request): void
    {
        $step = $request->string('step');

        if ($step === 'ojt') {
            $this->ojtForm($request);

            return;
        }

        $registration = $this->resolveRegistration($request->string('reference'));
        $templateCode = $this->resolveTemplateCode($registration, $step);
        $template = $this->repository->findTemplateByCode($templateCode);

        if ($template === null) {
            throw new HttpException('Assessment template is not configured.', 500);
        }

        $existingAttempt = $this->repository->findAssessmentAttemptForRegistration(
            (int) $registration['id'],
            (int) $template['id']
        );

        if ($existingAttempt !== null) {
            throw new ValidationException('This step has already been completed for the selected registration.', [
                'step' => 'This step has already been submitted.',
            ]);
        }

        $this->assertStepAvailable($registration, $step);
        $questions = $this->groupQuestions(
            $this->repository->listQuestionsWithOptions((int) $template['id'])
        );

        Response::json([
            'success' => true,
            'message' => 'Assessment form loaded successfully.',
            'data' => [
                'step' => $step,
                'template' => [
                    'code' => $template['code'],
                    'name' => $template['name'],
                    'category' => $template['category'],
                ],
                'registration' => $this->transformRegistration($registration),
                'questions' => $questions,
            ],
        ]);
    }

    public function submitAssessment(Request $request): void
    {
        $step = $request->string('step');

        if ($step === 'ojt') {
            $this->submitOjt($request);

            return;
        }

        $reference = $request->string('reference');
        $answers = $request->input('answers', []);

        if (! is_array($answers)) {
            throw new ValidationException('Please correct the highlighted fields.', [
                'answers' => 'A valid set of answers is required.',
            ]);
        }

        $registration = $this->resolveRegistration($reference);
        $templateCode = $this->resolveTemplateCode($registration, $step);
        $template = $this->repository->findTemplateByCode($templateCode);
        $authenticatedUser = $this->auth->resolveAuthenticatedUser($request);

        if ($template === null) {
            throw new HttpException('Assessment template is not configured.', 500);
        }

        $this->assertStepAvailable($registration, $step);

        $existingAttempt = $this->repository->findAssessmentAttemptForRegistration(
            (int) $registration['id'],
            (int) $template['id']
        );

        if ($existingAttempt !== null) {
            throw new ValidationException('This step has already been submitted.', [
                'step' => 'A submitted attempt already exists for this step.',
            ]);
        }

        $questions = $this->groupQuestions(
            $this->repository->listQuestionsWithOptions((int) $template['id'])
        );
        $validatedAnswers = $this->validateAssessmentAnswers($questions, $answers);

        try {
            $this->db->beginTransaction();

            $scoreSummary = $this->calculateScoreSummary($questions, $validatedAnswers, $step);
            $attemptId = $this->repository->createAssessmentAttempt([
                'template_id' => (int) $template['id'],
                'participant_id' => (int) $registration['participant_id'],
                'training_event_id' => (int) $registration['training_event_id'],
                'training_registration_id' => (int) $registration['id'],
                'assessor_user_id' => $step === 'competence' && $authenticatedUser !== null
                    ? (int) $authenticatedUser['id']
                    : null,
                'province_id' => (int) $registration['province_id'],
                'district_id' => (int) $registration['district_id'],
                'facility_id' => (int) $registration['facility_id'],
                'status' => 'submitted',
                'submitted_at' => date('Y-m-d H:i:s'),
                'total_score' => $scoreSummary['total_score'],
                'percentage_score' => $scoreSummary['percentage_score'],
                'outcome' => $scoreSummary['outcome'],
                'reference_code' => $this->generateAttemptReference(),
                'notes' => null,
                'created_by' => $authenticatedUser !== null ? (int) $authenticatedUser['id'] : null,
                'updated_by' => $authenticatedUser !== null ? (int) $authenticatedUser['id'] : null,
            ]);

            foreach ($validatedAnswers as $answer) {
                $this->repository->insertAssessmentAnswer([
                    'attempt_id' => $attemptId,
                    'question_id' => $answer['question_id'],
                    'option_id' => $answer['option_id'],
                    'answer_text' => $answer['answer_text'],
                    'answer_number' => $answer['answer_number'],
                    'answer_boolean' => $answer['answer_boolean'],
                    'score_awarded' => $answer['score_awarded'],
                    'is_correct' => $answer['is_correct'],
                ]);
            }

            if ($step === 'post_test') {
                $this->repository->updateRegistrationStatus((int) $registration['id'], 'attended');
            }

            if ($step === 'evaluation') {
                $this->repository->updateRegistrationStatus((int) $registration['id'], 'completed');
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to save the submitted assessment at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        if ($step === 'evaluation') {
            $this->sendTrainingCompletionEmail($registration);
        }

        Response::json([
            'success' => true,
            'message' => match ($step) {
                'evaluation' => 'Training evaluation submitted successfully.',
                'competence' => 'Competence assessment submitted successfully.',
                'ojt' => 'OJT checklist submitted successfully.',
                'satisfaction' => 'End user satisfaction submitted successfully.',
                default => 'Assessment submitted successfully.',
            },
            'data' => [
                'reference' => $reference,
                'step' => $step,
                'next_step' => match ($step) {
                    'pre_test' => 'post_test',
                    'post_test' => 'evaluation',
                    'competence' => 'satisfaction',
                    'ojt' => 'complete',
                    default => 'complete',
                },
            ],
        ], 201);
    }

    public function ojtForm(Request $request): void
    {
        $registration = $this->resolveRegistration($request->string('reference'));
        $this->assertStepAvailable($registration, 'ojt');

        $authenticatedUser = $this->auth->resolveAuthenticatedUser($request);
        $attempt = $this->getOrCreateOjtAttempt($registration, $authenticatedUser);

        Response::json([
            'success' => true,
            'message' => 'OJT checklist loaded successfully.',
            'data' => $this->buildOjtPayload($registration, $attempt, $authenticatedUser),
        ]);
    }

    public function submitOjt(Request $request): void
    {
        $reference = $request->string('reference');
        $action = $request->string('action');
        $registration = $this->resolveRegistration($reference);
        $this->assertStepAvailable($registration, 'ojt');
        $authenticatedUser = $this->auth->resolveAuthenticatedUser($request);
        $attempt = $this->getOrCreateOjtAttempt($registration, $authenticatedUser);

        if ($action === 'save_section') {
            $sectionCode = $request->string('section_code');
            $payload = $request->input('payload', []);

            if (! isset(self::OJT_SECTION_LABELS[$sectionCode])) {
                throw new ValidationException('Select a valid OJT section.', [
                    'section_code' => 'Select a valid OJT section.',
                ]);
            }

            if (! is_array($payload)) {
                throw new ValidationException('Please correct the highlighted section fields.', [
                    'payload' => 'A valid section payload is required.',
                ]);
            }

            $errors = $this->validateOjtSectionPayload($sectionCode, $payload);
            if ($errors !== []) {
                throw new ValidationException('Please correct the highlighted OJT section fields.', $errors);
            }

            try {
                $this->db->beginTransaction();

                $this->repository->upsertAssessmentAttemptSection([
                    'attempt_id' => (int) $attempt['id'],
                    'section_code' => $sectionCode,
                    'section_label' => self::OJT_SECTION_LABELS[$sectionCode],
                    'payload_json' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    'is_complete' => 1,
                ]);

                $this->db->commit();
            } catch (Throwable $exception) {
                if ($this->db->inTransaction()) {
                    $this->db->rollBack();
                }

                throw new HttpException('Unable to save the OJT section at the moment.', 500, [
                    'details' => $exception->getMessage(),
                ]);
            }

            $attempt = $this->repository->findDraftAssessmentAttemptForRegistration(
                (int) $registration['id'],
                (int) $attempt['template_id']
            ) ?? $attempt;

            Response::json([
                'success' => true,
                'message' => 'OJT section saved successfully.',
                'data' => $this->buildOjtPayload($registration, $attempt, $authenticatedUser),
            ]);

            return;
        }

        if ($action !== 'submit') {
            throw new ValidationException('Select a valid OJT action.', [
                'action' => 'Use save_section or submit.',
            ]);
        }

        $completedCount = $this->repository->countCompletedAssessmentAttemptSections((int) $attempt['id']);

        if ($completedCount < 4) {
            throw new ValidationException('All four OJT sections must be saved before submission.', [
                'sections' => 'Save each section before submitting the checklist.',
            ]);
        }

        try {
            $this->db->beginTransaction();

            $this->repository->markAssessmentAttemptSubmitted(
                (int) $attempt['id'],
                $authenticatedUser !== null ? (int) $authenticatedUser['id'] : null
            );

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to submit the OJT checklist at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        Response::json([
            'success' => true,
            'message' => 'OJT checklist submitted successfully.',
            'data' => [
                'reference' => $reference,
                'step' => 'ojt',
                'next_step' => 'complete',
            ],
        ], 201);
    }

    public function score(Request $request): void
    {
        $step = $request->string('step');
        $registration = $this->resolveRegistration($request->string('reference'));

        if (! in_array($step, ['pre_test', 'post_test'], true)) {
            throw new ValidationException('Unsupported score step.', [
                'step' => 'Only pre-test and post-test scores are available.',
            ]);
        }

        $templateCode = $this->resolveTemplateCode($registration, $step);
        $template = $this->repository->findTemplateByCode($templateCode);

        if ($template === null) {
            throw new HttpException('Assessment template is not configured.', 500);
        }

        $attempt = $this->repository->findAssessmentAttemptForRegistration(
            (int) $registration['id'],
            (int) $template['id']
        );

        if ($attempt === null) {
            throw new HttpException('No submitted score was found for this step.', 404);
        }

        Response::json([
            'success' => true,
            'message' => 'Assessment score loaded successfully.',
            'data' => [
                'registration' => $this->transformRegistration($registration),
                'score' => [
                    'step' => $step,
                    'total_score' => $attempt['total_score'] !== null ? (float) $attempt['total_score'] : null,
                    'percentage_score' => $attempt['percentage_score'] !== null ? (float) $attempt['percentage_score'] : null,
                    'outcome' => $attempt['outcome'],
                    'submitted_at' => $attempt['submitted_at'],
                ],
                'next_step' => $step === 'pre_test' ? 'post_test' : 'evaluation',
            ],
        ]);
    }

    private function validateRegistrationPayload(array &$payload): array
    {
        $errors = [];

        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $payload['registration_date'])) {
            $errors['registration_date'] = 'Select a valid registration date.';
        }

        if (
            $payload['province_id'] < 1 ||
            ! $this->repository->provinceExists($payload['province_id'])
        ) {
            $errors['province_id'] = 'Select a valid training province.';
        }

        if (
            $payload['district_id'] < 1 ||
            ! $this->repository->districtBelongsToProvince($payload['district_id'], $payload['province_id'])
        ) {
            $errors['district_id'] = 'Select a valid training district.';
        }

        if (
            $payload['facility_id'] < 1 ||
            ! $this->repository->facilityBelongsToDistrict($payload['facility_id'], $payload['district_id'])
        ) {
            $errors['facility_id'] = 'Select a valid training facility.';
        }

        if (! isset(self::TRAINING_TYPE_CONFIG[$payload['training_type']])) {
            $errors['training_type'] = 'Select the type of training.';
        }

        if (
            ! isset(self::STAFF_TYPE_OPTIONS[$payload['training_type']]) ||
            ! in_array($payload['staff_type'], self::STAFF_TYPE_OPTIONS[$payload['training_type']], true)
        ) {
            $errors['staff_type'] = 'Select a valid type of staff for the chosen training.';
        }

        if (! in_array($payload['decision'], ['facility', 'specific_facility'], true)) {
            $errors['decision'] = 'Select whether you are from the chosen training facility.';
        }

        if ($payload['decision'] === 'specific_facility' && $payload['specific_facility_name'] === '') {
            $errors['specific_facility_name'] = 'Enter the name of your home facility.';
        }

        if ($payload['first_name'] === '' || mb_strlen($payload['first_name']) < 2) {
            $errors['first_name'] = 'First name is required.';
        }

        if ($payload['last_name'] === '' || mb_strlen($payload['last_name']) < 2) {
            $errors['last_name'] = 'Last name is required.';
        }

        if (! preg_match('/^\d{6}\/\d{2}\/\d$/', $payload['nrc'])) {
            $errors['nrc'] = 'Enter a valid NRC in the format 123456/34/1.';
        }

        if (! in_array($payload['sex'], ['male', 'female'], true)) {
            $errors['sex'] = 'Select sex.';
        }

        if (! preg_match('/^\d{9,15}$/', preg_replace('/\D+/', '', $payload['phone']))) {
            $errors['phone'] = 'Enter a valid cell number.';
        }

        if ($payload['email'] === '') {
            $errors['email'] = 'Email address is required.';
        } elseif (filter_var($payload['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        }

        if (
            $payload['organization_id'] < 1 ||
            ! $this->repository->organizationExists($payload['organization_id'])
        ) {
            $errors['organization_id'] = 'Select a valid organization.';
        }

        if (! in_array($payload['role_name'], self::ROLE_OPTIONS, true)) {
            $errors['role_name'] = 'Select the role that best matches yours.';
        }

        if ($payload['role_name'] === 'Other' && $payload['specific_role_name'] === '') {
            $errors['specific_role_name'] = 'Specify your role.';
        }

        if (! in_array($payload['age_range'], self::AGE_RANGE_OPTIONS, true)) {
            $errors['age_range'] = 'Select an age range.';
        }

        if (! in_array($payload['experience_band'], self::EXPERIENCE_OPTIONS, true)) {
            $errors['experience_band'] = 'Select years of experience.';
        }

        if (! in_array($payload['highest_education'], self::EDUCATION_OPTIONS, true)) {
            $errors['highest_education'] = 'Select the highest level of education.';
        }

        if (! $this->isBooleanLike($payload['used_smartcare'])) {
            $errors['used_smartcare'] = 'Select whether you have used SmartCare before.';
        }

        if ($this->normalizeBoolean($payload['used_smartcare'])) {
            if (! $this->isBooleanLike($payload['currently_using_smartcare'])) {
                $errors['currently_using_smartcare'] = 'Select whether you are currently using SmartCare.';
            }

            if (! $this->isBooleanLike($payload['smartcare_oriented'])) {
                $errors['smartcare_oriented'] = 'Select whether you have been oriented in SmartCare before.';
            }
        } else {
            $payload['currently_using_smartcare'] = null;
            $payload['smartcare_oriented'] = null;
        }

        return $errors;
    }

    private function validateValidationPayload(array &$payload): array
    {
        $errors = [];

        if (
            $payload['province_id'] < 1 ||
            ! $this->repository->provinceExists($payload['province_id'])
        ) {
            $errors['province_id'] = 'Select a valid province.';
        }

        if (
            $payload['district_id'] < 1 ||
            ! $this->repository->districtBelongsToProvince($payload['district_id'], $payload['province_id'])
        ) {
            $errors['district_id'] = 'Select a valid district.';
        }

        if (
            $payload['facility_id'] < 1 ||
            ! $this->repository->facilityBelongsToDistrict($payload['facility_id'], $payload['district_id'])
        ) {
            $errors['facility_id'] = 'Select a valid facility.';
        }

        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $payload['visit_date'])) {
            $errors['visit_date'] = 'Select a valid activity date.';
        }

        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $payload['last_training_date'])) {
            $errors['last_training_date'] = 'Select the last training date.';
        }

        if (
            ! isset($errors['visit_date']) &&
            ! isset($errors['last_training_date']) &&
            $payload['last_training_date'] > $payload['visit_date']
        ) {
            $errors['last_training_date'] = 'The last training date cannot be later than the activity date.';
        }

        if ($payload['incharge_name'] === '' || mb_strlen($payload['incharge_name']) < 5) {
            $errors['incharge_name'] = 'Enter the full name of the facility in-charge.';
        }

        if (! preg_match('/^\d{9,15}$/', preg_replace('/\D+/', '', (string) $payload['incharge_contact']))) {
            $errors['incharge_contact'] = 'Enter a valid contact number.';
        }

        if ($payload['incharge_email'] !== '' && filter_var($payload['incharge_email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['incharge_email'] = 'Enter a valid email address.';
        }

        if (
            ! is_scalar($payload['total_staff']) ||
            ! preg_match('/^\d+$/', trim((string) $payload['total_staff']))
        ) {
            $errors['total_staff'] = 'Enter the total number of staff.';
        }

        if (
            ! is_scalar($payload['trained_staff']) ||
            ! preg_match('/^\d+$/', trim((string) $payload['trained_staff']))
        ) {
            $errors['trained_staff'] = 'Enter the total number of trained staff.';
        }

        $totalStaff = isset($errors['total_staff']) ? null : (int) $payload['total_staff'];
        $trainedStaff = isset($errors['trained_staff']) ? null : (int) $payload['trained_staff'];

        if ($trainedStaff !== null && $totalStaff !== null && $trainedStaff > $totalStaff) {
            $errors['trained_staff'] = 'Trained staff cannot be greater than total staff.';
        }

        foreach (['biometrics_training', 'classroom_training', 'ojt_training'] as $field) {
            if (! $this->isBooleanLike($payload[$field])) {
                $errors[$field] = 'Select Yes or No.';
            }
        }

        if (
            ! isset($errors['biometrics_training']) &&
            ! isset($errors['classroom_training']) &&
            ! isset($errors['ojt_training']) &&
            ! $this->normalizeBoolean($payload['biometrics_training']) &&
            ! $this->normalizeBoolean($payload['classroom_training']) &&
            ! $this->normalizeBoolean($payload['ojt_training'])
        ) {
            $errors['classroom_training'] = 'At least one completed training activity should be marked Yes.';
        }

        return $errors;
    }

    private function resolveRegistration(string $reference): array
    {
        if ($reference === '') {
            throw new ValidationException('A registration reference is required.', [
                'reference' => 'A registration reference is required.',
            ]);
        }

        $registration = $this->repository->findRegistrationByReference($reference);

        if ($registration === null) {
            throw new HttpException('Training registration not found.', 404);
        }

        return $registration;
    }

    private function resolveValidationVisit(string $reference): array
    {
        if ($reference === '') {
            throw new ValidationException('A validation reference is required.', [
                'reference' => 'A validation reference is required.',
            ]);
        }

        $visit = $this->repository->findTrainingValidationVisitByReference($reference);

        if ($visit === null) {
            throw new HttpException('Training validation visit not found.', 404);
        }

        return $visit;
    }

    private function resolveTemplateCode(array $registration, string $step): string
    {
        if ($step === 'competence') {
            return 'competence_assessment';
        }

        if ($step === 'ojt') {
            return 'ojt_checklist';
        }

        if ($step === 'satisfaction') {
            return 'end_user_satisfaction';
        }

        $trainingType = $this->resolveTrainingType($registration);

        if ($step === 'evaluation') {
            return 'training_evaluation';
        }

        $config = self::TRAINING_TYPE_CONFIG[$trainingType] ?? null;

        if ($config === null) {
            throw new HttpException('Unsupported training type for this registration.', 400);
        }

        return match ($step) {
            'pre_test' => $config['pre_template'],
            'post_test' => $config['post_template'],
            default => throw new ValidationException('Unsupported assessment step.', [
                'step' => 'Select a valid assessment step.',
            ]),
        };
    }

    private function resolveTrainingType(array $registration): string
    {
        return match ($registration['training_level'] ?? null) {
            'level_1' => 'level_1',
            'manager', 'level_2' => 'level_2',
            default => throw new HttpException('Unsupported training registration type.', 400),
        };
    }

    private function assertStepAvailable(array $registration, string $step): void
    {
        if (in_array($step, ['pre_test', 'competence', 'ojt'], true)) {
            return;
        }

        if ($step === 'satisfaction') {
            $competenceTemplate = $this->repository->findTemplateByCode('competence_assessment');

            if ($competenceTemplate === null) {
                throw new HttpException('Competence assessment template is not configured.', 500);
            }

            $competenceAttempt = $this->repository->findAssessmentAttemptForRegistration(
                (int) $registration['id'],
                (int) $competenceTemplate['id']
            );

            if ($competenceAttempt === null) {
                throw new ValidationException('Complete the competence assessment before continuing.', [
                    'step' => 'The competence assessment must be completed first.',
                ]);
            }

            return;
        }

        $trainingType = $this->resolveTrainingType($registration);
        $config = self::TRAINING_TYPE_CONFIG[$trainingType];
        $preTemplate = $this->repository->findTemplateByCode($config['pre_template']);

        if ($preTemplate === null) {
            throw new HttpException('Pre-test template is not configured.', 500);
        }

        $preAttempt = $this->repository->findAssessmentAttemptForRegistration(
            (int) $registration['id'],
            (int) $preTemplate['id']
        );

        if ($preAttempt === null) {
            throw new ValidationException('Complete the pre-test before continuing.', [
                'step' => 'The pre-test must be completed first.',
            ]);
        }

        if ($step === 'evaluation') {
            $postTemplate = $this->repository->findTemplateByCode($config['post_template']);

            if ($postTemplate === null) {
                throw new HttpException('Post-test template is not configured.', 500);
            }

            $postAttempt = $this->repository->findAssessmentAttemptForRegistration(
                (int) $registration['id'],
                (int) $postTemplate['id']
            );

            if ($postAttempt === null) {
                throw new ValidationException('Complete the post-test before continuing.', [
                    'step' => 'The post-test must be completed first.',
                ]);
            }

            return;
        }

        if ($step === 'post_test') {
            $availability = $this->resolvePostTestAvailability($preAttempt);

            if (! $availability['available']) {
                throw new ValidationException('The post-test is not available yet.', [
                    'step' => $availability['message'],
                ]);
            }
        }
    }

    private function groupQuestions(array $rows): array
    {
        $grouped = [];

        foreach ($rows as $row) {
            $questionId = (int) $row['question_id'];

            if (! isset($grouped[$questionId])) {
                $grouped[$questionId] = [
                    'id' => $questionId,
                    'sequence_no' => (int) $row['sequence_no'],
                    'question_text' => $row['question_text'],
                    'question_type' => $row['question_type'],
                    'max_score' => $row['max_score'] !== null ? (float) $row['max_score'] : null,
                    'is_required' => (bool) $row['is_required'],
                    'options' => [],
                ];
            }

            if ($row['option_id'] !== null) {
                $grouped[$questionId]['options'][] = [
                    'id' => (int) $row['option_id'],
                    'value' => $row['option_value'],
                    'label' => $row['option_label'],
                    'score_value' => $row['score_value'] !== null ? (float) $row['score_value'] : null,
                    'is_correct' => isset($row['is_correct']) ? (bool) $row['is_correct'] : false,
                ];
            }
        }

        return array_values($grouped);
    }

    private function validateAssessmentAnswers(array $questions, array $answers): array
    {
        $errors = [];
        $normalized = [];

        $answersByQuestion = [];
        foreach ($answers as $answer) {
            if (! is_array($answer) || ! isset($answer['question_id'])) {
                continue;
            }

            $answersByQuestion[(int) $answer['question_id']] = $answer;
        }

        foreach ($questions as $question) {
            $questionId = (int) $question['id'];
            $answer = $answersByQuestion[$questionId] ?? null;

            if ($answer === null) {
                if ($question['is_required']) {
                    $errors['question_' . $questionId] = 'Answer all required questions.';
                }
                continue;
            }

            $normalizedAnswer = [
                'question_id' => $questionId,
                'option_id' => null,
                'answer_text' => null,
                'answer_number' => null,
                'answer_boolean' => null,
                'score_awarded' => null,
                'is_correct' => null,
            ];

            switch ($question['question_type']) {
                case 'single_choice':
                case 'boolean':
                case 'rating':
                    $optionId = (int) ($answer['option_id'] ?? 0);
                    $selectedOption = null;

                    foreach ($question['options'] as $option) {
                        if ((int) $option['id'] === $optionId) {
                            $selectedOption = $option;
                            break;
                        }
                    }

                    if ($selectedOption === null) {
                        $errors['question_' . $questionId] = 'Select one option.';
                        break;
                    }

                    $normalizedAnswer['option_id'] = $optionId;
                    $normalizedAnswer['answer_boolean'] = $question['question_type'] === 'boolean'
                        ? (($selectedOption['value'] ?? '') === 'yes' || ($selectedOption['value'] ?? '') === 'true' ? 1 : 0)
                        : null;
                    break;

                case 'text':
                    $answerText = trim((string) ($answer['answer_text'] ?? ''));

                    if ($answerText === '') {
                        $errors['question_' . $questionId] = 'This response is required.';
                        break;
                    }

                    $normalizedAnswer['answer_text'] = $answerText;
                    break;

                default:
                    $errors['question_' . $questionId] = 'Unsupported question type.';
                    break;
            }

            $normalized[] = $normalizedAnswer;
        }

        if ($errors !== []) {
            throw new ValidationException('Please answer all required assessment questions.', $errors);
        }

        return $normalized;
    }

    private function calculateScoreSummary(array $questions, array &$answers, string $step): array
    {
        if ($step === 'competence') {
            return $this->calculateCompetenceSummary($questions, $answers);
        }

        $isScored = in_array($step, ['pre_test', 'post_test'], true);
        $questionMap = [];

        foreach ($questions as $question) {
            $questionMap[(int) $question['id']] = $question;
        }

        $totalPossible = 0.0;
        $totalScore = 0.0;

        foreach ($answers as &$answer) {
            $question = $questionMap[$answer['question_id']];

            if (! $isScored) {
                continue;
            }

            $maxScore = $question['max_score'] !== null ? (float) $question['max_score'] : 0.0;
            $totalPossible += $maxScore;

            if ($answer['option_id'] === null) {
                continue;
            }

            $selectedOption = null;
            foreach ($question['options'] as $option) {
                if ((int) $option['id'] === (int) $answer['option_id']) {
                    $selectedOption = $option;
                    break;
                }
            }

            if ($selectedOption === null) {
                continue;
            }

            $scoreAwarded = (float) ($selectedOption['score_value'] ?? 0.0);
            $answer['score_awarded'] = $scoreAwarded;
            $answer['is_correct'] = ! empty($selectedOption['is_correct']) ? 1 : 0;
            $totalScore += $scoreAwarded;
        }
        unset($answer);

        if (! $isScored || $totalPossible <= 0) {
            return [
                'total_score' => null,
                'percentage_score' => null,
                'outcome' => null,
            ];
        }

        $percentageScore = round(($totalScore / $totalPossible) * 100, 2);

        return [
            'total_score' => $totalScore,
            'percentage_score' => $percentageScore,
            'outcome' => $percentageScore >= 50 ? 'pass' : 'fail',
        ];
    }

    private function calculateCompetenceSummary(array $questions, array &$answers): array
    {
        $gradeQuestionId = null;
        $gradeOptions = [];

        foreach ($questions as $question) {
            if ((int) ($question['sequence_no'] ?? 0) !== 2) {
                continue;
            }

            $gradeQuestionId = (int) $question['id'];
            foreach ($question['options'] as $option) {
                $gradeOptions[(int) $option['id']] = $option;
            }
            break;
        }

        $outcome = 'assessment_submitted';

        foreach ($answers as &$answer) {
            if ($gradeQuestionId === null || (int) $answer['question_id'] !== $gradeQuestionId) {
                continue;
            }

            $selectedOption = $gradeOptions[(int) ($answer['option_id'] ?? 0)] ?? null;
            $gradeValue = (string) ($selectedOption['value'] ?? '');

            $outcome = match ($gradeValue) {
                '1' => 'completed',
                '2', '3', '4' => 'completed_with_assistance',
                '5' => 'needs_training',
                default => 'assessment_submitted',
            };

            break;
        }
        unset($answer);

        return [
            'total_score' => null,
            'percentage_score' => null,
            'outcome' => $outcome,
        ];
    }

    private function buildParticipantPayload(array $payload): array
    {
        $homeFacility = $payload['decision'] === 'facility' ? $payload['facility_id'] : null;
        $homeDistrict = $payload['decision'] === 'facility' ? $payload['district_id'] : null;
        $homeProvince = $payload['decision'] === 'facility' ? $payload['province_id'] : null;

        return [
            'organization_id' => $payload['organization_id'],
            'home_province_id' => $homeProvince,
            'home_district_id' => $homeDistrict,
            'home_facility_id' => $homeFacility,
            'first_name' => $payload['first_name'],
            'last_name' => $payload['last_name'],
            'nrc' => $payload['nrc'],
            'email' => $payload['email'] !== '' ? $payload['email'] : null,
            'phone' => preg_replace('/\D+/', '', $payload['phone']),
            'sex' => $payload['sex'],
            'age_range' => $payload['age_range'],
            'age_years' => $this->mapAgeRangeToYears($payload['age_range']),
            'years_of_experience' => $this->mapExperienceBandToYears($payload['experience_band']),
            'experience_band' => $payload['experience_band'],
            'highest_education' => $payload['highest_education'],
            'staff_category' => $payload['staff_type'],
            'role_name' => $payload['role_name'],
            'specific_role_name' => $payload['role_name'] === 'Other'
                ? $payload['specific_role_name']
                : null,
        ];
    }

    private function participantIdentityMatches(array $participant, array $payload): bool
    {
        $submittedEmail = strtolower(trim((string) ($payload['email'] ?? '')));
        $existingEmail = strtolower(trim((string) ($participant['email'] ?? '')));
        $submittedPhone = preg_replace('/\D+/', '', (string) ($payload['phone'] ?? ''));
        $existingPhone = preg_replace('/\D+/', '', (string) ($participant['phone'] ?? ''));

        return mb_strtolower(trim((string) ($participant['first_name'] ?? ''))) === mb_strtolower(trim((string) ($payload['first_name'] ?? '')))
            && mb_strtolower(trim((string) ($participant['last_name'] ?? ''))) === mb_strtolower(trim((string) ($payload['last_name'] ?? '')))
            && mb_strtolower(trim((string) ($participant['sex'] ?? ''))) === mb_strtolower(trim((string) ($payload['sex'] ?? '')))
            && $submittedPhone === $existingPhone
            && $submittedEmail === $existingEmail;
    }

    private function buildEventPayload(array $payload, array $program, array $config): array
    {
        $specialPlace = $payload['special_place'] !== '' ? $payload['special_place'] : null;
        $title = $config['label'] . ' - ' . $payload['registration_date'];

        return [
            'program_id' => (int) $program['id'],
            'province_id' => $payload['province_id'],
            'district_id' => $payload['district_id'],
            'facility_id' => $payload['facility_id'],
            'title' => $title,
            'training_level' => $config['training_level'],
            'venue_type' => $specialPlace !== null ? 'special_place' : 'facility',
            'special_place' => $specialPlace,
            'start_date' => $payload['registration_date'],
            'end_date' => $payload['registration_date'],
            'status' => 'ongoing',
        ];
    }

    private function getOrCreateOjtAttempt(array $registration, ?array $authenticatedUser): array
    {
        $template = $this->repository->findTemplateByCode('ojt_checklist');

        if ($template === null) {
            throw new HttpException('OJT checklist template is not configured.', 500);
        }

        $draftAttempt = $this->repository->findDraftAssessmentAttemptForRegistration(
            (int) $registration['id'],
            (int) $template['id']
        );

        if ($draftAttempt !== null) {
            return $draftAttempt;
        }

        try {
            $this->db->beginTransaction();

            $attemptId = $this->repository->createAssessmentAttempt([
                'template_id' => (int) $template['id'],
                'participant_id' => (int) $registration['participant_id'],
                'training_event_id' => (int) $registration['training_event_id'],
                'training_registration_id' => (int) $registration['id'],
                'assessor_user_id' => null,
                'province_id' => (int) $registration['province_id'],
                'district_id' => (int) $registration['district_id'],
                'facility_id' => (int) $registration['facility_id'],
                'status' => 'draft',
                'submitted_at' => null,
                'total_score' => null,
                'percentage_score' => null,
                'outcome' => null,
                'reference_code' => $this->generateAttemptReference(),
                'notes' => null,
                'created_by' => $authenticatedUser !== null ? (int) $authenticatedUser['id'] : null,
                'updated_by' => $authenticatedUser !== null ? (int) $authenticatedUser['id'] : null,
            ]);

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to start the OJT checklist at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $attempt = $this->repository->findDraftAssessmentAttemptForRegistration(
            (int) $registration['id'],
            (int) $template['id']
        );

        if ($attempt === null) {
            throw new HttpException('Unable to load the OJT checklist draft.', 500);
        }

        return $attempt;
    }

    private function buildOjtPayload(array $registration, array $attempt, ?array $authenticatedUser): array
    {
        $savedSections = [];
        $completedSections = [];

        foreach ($this->repository->listAssessmentAttemptSections((int) $attempt['id']) as $section) {
            $sectionCode = (string) ($section['section_code'] ?? '');
            $decoded = json_decode((string) ($section['payload_json'] ?? '{}'), true);

            if ($sectionCode === '') {
                continue;
            }

            $savedSections[$sectionCode] = is_array($decoded) ? $decoded : [];

            if ((int) ($section['is_complete'] ?? 0) === 1) {
                $completedSections[] = $sectionCode;
            }
        }

        $trainerName = null;
        if ($authenticatedUser !== null) {
            $trainerName = trim(
                implode(' ', array_filter([
                    (string) ($authenticatedUser['first_name'] ?? ''),
                    (string) ($authenticatedUser['last_name'] ?? ''),
                ]))
            );

            if ($trainerName === '') {
                $trainerName = (string) ($authenticatedUser['username'] ?? '');
            }
        }

        return [
            'step' => 'ojt',
            'registration' => $this->transformRegistration($registration),
            'attempt' => [
                'id' => (int) $attempt['id'],
                'reference' => (string) ($attempt['reference_code'] ?? ''),
                'status' => (string) ($attempt['status'] ?? 'draft'),
                'completed_sections' => $completedSections,
            ],
            'trainer' => [
                'id' => $authenticatedUser !== null ? (int) $authenticatedUser['id'] : null,
                'name' => $trainerName,
            ],
            'sections' => array_map(
                static fn (string $code, string $label): array => [
                    'code' => $code,
                    'label' => $label,
                    'payload' => $savedSections[$code] ?? [],
                    'is_complete' => in_array($code, $completedSections, true),
                ],
                array_keys(self::OJT_SECTION_LABELS),
                array_values(self::OJT_SECTION_LABELS)
            ),
        ];
    }

    private function validateOjtSectionPayload(string $sectionCode, array $payload): array
    {
        $errors = [];

        if ($sectionCode === 'section_1') {
            if (isset($payload['ojt_start_date']) && $payload['ojt_start_date'] !== '') {
                if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $payload['ojt_start_date'])) {
                    $errors['ojt_start_date'] = 'Select a valid OJT start date.';
                }
            }

            if (isset($payload['ojt_end_date']) && $payload['ojt_end_date'] !== '') {
                if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $payload['ojt_end_date'])) {
                    $errors['ojt_end_date'] = 'Select a valid OJT end date.';
                }
            }
        }

        $rows = $payload['rows'] ?? null;
        if (is_array($rows)) {
            foreach ($rows as $rowKey => $row) {
                if (! is_array($row)) {
                    continue;
                }

                $rating = $row['rating'] ?? '';
                if ($rating === '' || $rating === null) {
                    continue;
                }

                if (! preg_match('/^[1-4]$/', (string) $rating)) {
                    $errors['rows.' . $rowKey . '.rating'] = 'Ratings must be between 1 and 4.';
                }

                $date = $row['date'] ?? '';
                if ($date !== '' && ! preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $date)) {
                    $errors['rows.' . $rowKey . '.date'] = 'Select a valid assessment date.';
                }
            }
        }

        return $errors;
    }

    private function buildStepMap(array $registration): array
    {
        $trainingType = $this->resolveTrainingType($registration);
        $config = self::TRAINING_TYPE_CONFIG[$trainingType];
        $preTemplate = $this->repository->findTemplateByCode($config['pre_template']);
        $postTemplate = $this->repository->findTemplateByCode($config['post_template']);
        $evaluationTemplate = $this->repository->findTemplateByCode('training_evaluation');

        $preAttempt = $preTemplate !== null
            ? $this->repository->findAssessmentAttemptForRegistration((int) $registration['id'], (int) $preTemplate['id'])
            : null;
        $postAttempt = $postTemplate !== null
            ? $this->repository->findAssessmentAttemptForRegistration((int) $registration['id'], (int) $postTemplate['id'])
            : null;
        $evaluationAttempt = $evaluationTemplate !== null
            ? $this->repository->findAssessmentAttemptForRegistration((int) $registration['id'], (int) $evaluationTemplate['id'])
            : null;
        $postTestAvailability = $this->resolvePostTestAvailability($preAttempt);

        return [
            'pre_test' => [
                'completed' => $preAttempt !== null,
                'available' => true,
            ],
            'post_test' => [
                'completed' => $postAttempt !== null,
                'available' => $postTestAvailability['available'],
                'available_at' => $postTestAvailability['available_at'],
                'message' => $postTestAvailability['message'],
                'wait_minutes' => $postTestAvailability['wait_minutes'],
            ],
            'evaluation' => [
                'completed' => $evaluationAttempt !== null,
                'available' => $postAttempt !== null,
            ],
        ];
    }

    private function transformRegistration(array $registration): array
    {
        return [
            'id' => (int) $registration['id'],
            'reference' => $registration['public_reference_code'],
            'registration_date' => $registration['registration_date'],
            'participant' => [
                'first_name' => $registration['first_name'],
                'last_name' => $registration['last_name'],
                'full_name' => trim(($registration['first_name'] ?? '') . ' ' . ($registration['last_name'] ?? '')),
                'nrc' => $registration['nrc'],
                'email' => $registration['email'],
                'phone' => $registration['phone'],
                'sex' => $registration['sex'],
                'age_range' => $registration['age_range'],
                'experience_band' => $registration['experience_band'],
                'highest_education' => $registration['highest_education'],
                'staff_type' => $registration['staff_category'],
                'role_name' => $registration['role_name'],
                'specific_role_name' => $registration['specific_role_name'],
                'organization_name' => $registration['organization_name'],
            ],
            'training' => [
                'event_title' => $registration['event_title'],
                'training_type' => $this->resolveTrainingType($registration),
                'training_label' => $this->resolveTrainingType($registration) === 'level_1'
                    ? 'Level 1 training'
                    : 'Level 2 training',
                'province' => [
                    'id' => (int) $registration['province_id'],
                    'name' => $registration['province_name'],
                ],
                'district' => [
                    'id' => (int) $registration['district_id'],
                    'name' => $registration['district_name'],
                ],
                'facility' => [
                    'id' => (int) $registration['facility_id'],
                    'name' => $registration['facility_name'],
                ],
                'special_place' => $registration['special_place'],
            ],
            'decision' => $registration['decision'],
            'specific_facility_name' => $registration['specific_facility_name'],
            'status' => $registration['registration_status'],
        ];
    }

    private function resolvePostTestAvailability(?array $preAttempt): array
    {
        if ($preAttempt === null || empty($preAttempt['submitted_at'])) {
            return [
                'available' => false,
                'available_at' => null,
                'message' => 'Complete the pre-test first.',
                'wait_minutes' => null,
            ];
        }

        $submittedAt = strtotime((string) $preAttempt['submitted_at']);

        if ($submittedAt === false) {
            return [
                'available' => false,
                'available_at' => null,
                'message' => 'The post-test will automatically be enabled 15 minutes after the physical training.',
                'wait_minutes' => self::POST_TEST_WAIT_MINUTES,
            ];
        }

        $availableAt = $submittedAt + (self::POST_TEST_WAIT_MINUTES * 60);
        $remainingSeconds = $availableAt - time();

        if ($remainingSeconds <= 0) {
            return [
                'available' => true,
                'available_at' => date(DATE_ATOM, $availableAt),
                'message' => null,
                'wait_minutes' => 0,
            ];
        }

        return [
            'available' => false,
            'available_at' => date(DATE_ATOM, $availableAt),
            'message' => 'The post-test will automatically be enabled 15 minutes after the physical training.',
            'wait_minutes' => (int) ceil($remainingSeconds / 60),
        ];
    }

    private function sendTrainingCompletionEmail(array $registration): void
    {
        $email = trim((string) ($registration['email'] ?? ''));

        if ($email === '') {
            return;
        }

        try {
            $trainingType = $this->resolveTrainingType($registration);
            $config = self::TRAINING_TYPE_CONFIG[$trainingType];
            $preTemplate = $this->repository->findTemplateByCode($config['pre_template']);
            $postTemplate = $this->repository->findTemplateByCode($config['post_template']);

            $preAttempt = $preTemplate !== null
                ? $this->repository->findAssessmentAttemptForRegistration((int) $registration['id'], (int) $preTemplate['id'])
                : null;
            $postAttempt = $postTemplate !== null
                ? $this->repository->findAssessmentAttemptForRegistration((int) $registration['id'], (int) $postTemplate['id'])
                : null;

            $this->mail->sendTrainingCompletionConfirmation(
                $email,
                trim((string) (($registration['first_name'] ?? '') . ' ' . ($registration['last_name'] ?? ''))),
                (string) ($registration['public_reference_code'] ?? ''),
                $trainingType === 'level_1' ? 'Level 1 training' : 'Level 2 training',
                (string) ($registration['facility_name'] ?? ''),
                (string) ($registration['registration_date'] ?? ''),
                isset($preAttempt['percentage_score']) ? (float) $preAttempt['percentage_score'] : null,
                isset($postAttempt['percentage_score']) ? (float) $postAttempt['percentage_score'] : null
            );
        } catch (Throwable $exception) {
            error_log('[mail.training_completion] ' . $exception->getMessage());
        }
    }

    private function transformValidationVisit(array $visit): array
    {
        return [
            'id' => (int) $visit['id'],
            'reference' => $visit['public_reference_code'],
            'visit_date' => $visit['visit_date'],
            'last_training_date' => $visit['last_training_date'],
            'incharge' => [
                'name' => $visit['incharge_name'],
                'contact' => $visit['incharge_contact'],
                'email' => $visit['incharge_email'],
            ],
            'location' => [
                'province' => [
                    'id' => (int) $visit['province_id'],
                    'name' => $visit['province_name'],
                ],
                'district' => [
                    'id' => (int) $visit['district_id'],
                    'name' => $visit['district_name'],
                ],
                'facility' => [
                    'id' => (int) $visit['facility_id'],
                    'name' => $visit['facility_name'],
                ],
            ],
            'staffing' => [
                'total_staff' => (int) $visit['total_staff'],
                'trained_staff' => (int) $visit['trained_staff'],
            ],
            'training_confirmation' => [
                'biometrics_training' => (bool) $visit['biometrics_training'],
                'classroom_training' => (bool) $visit['classroom_training'],
                'ojt_training' => (bool) $visit['ojt_training'],
            ],
            'submitted_incharge_name' => $visit['submitted_incharge_name'],
            'submitted_facility_name' => $visit['submitted_facility_name'],
            'created_at' => $visit['created_at'],
        ];
    }

    private function generateUniqueRegistrationReference(): string
    {
        do {
            $reference = 'TRN-' . strtoupper(bin2hex(random_bytes(4)));
        } while ($this->repository->registrationReferenceExists($reference));

        return $reference;
    }

    private function generateUniqueValidationReference(): string
    {
        do {
            $reference = 'TVL-' . strtoupper(bin2hex(random_bytes(4)));
        } while ($this->repository->validationReferenceExists($reference));

        return $reference;
    }

    private function generateAttemptReference(): string
    {
        return 'ASM-' . strtoupper(bin2hex(random_bytes(4)));
    }

    private function normalizeBoolean(mixed $value): bool
    {
        if (is_bool($value)) {
            return $value;
        }

        if (is_int($value)) {
            return $value === 1;
        }

        if (! is_string($value)) {
            return false;
        }

        return in_array(strtolower(trim($value)), ['1', 'true', 'yes', 'on'], true);
    }

    private function nullableBooleanInt(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }

        return $this->normalizeBoolean($value) ? 1 : 0;
    }

    private function isBooleanLike(mixed $value): bool
    {
        if (is_bool($value) || is_int($value)) {
            return true;
        }

        if (! is_string($value)) {
            return false;
        }

        return in_array(strtolower(trim($value)), ['1', '0', 'true', 'false', 'yes', 'no', 'on', 'off'], true);
    }

    private function mapAgeRangeToYears(string $ageRange): ?int
    {
        return match ($ageRange) {
            'Under 25 years' => 24,
            '25 to 34 years' => 30,
            '35 to 44 years' => 40,
            '45 to 54 years' => 50,
            '55 to 64 years' => 60,
            '65 or older' => 65,
            default => null,
        };
    }

    private function mapExperienceBandToYears(string $experienceBand): ?int
    {
        return match ($experienceBand) {
            'Less than 1' => 0,
            '1-5' => 3,
            '6-10' => 8,
            'Over 10' => 11,
            'Student' => 0,
            default => null,
        };
    }
}
