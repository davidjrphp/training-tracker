<?php

declare(strict_types=1);

namespace App\Modules\PublicTraining;

use PDO;

final class PublicTrainingRepository
{
    public function __construct(
        private readonly PDO $db,
    ) {
    }

    public function listOrganizations(): array
    {
        $statement = $this->db->query(
            'SELECT id, name
             FROM organizations
             ORDER BY name ASC'
        );

        return $statement->fetchAll() ?: [];
    }

    public function listProvinces(): array
    {
        $statement = $this->db->query(
            'SELECT id, name
             FROM provinces
             ORDER BY name ASC'
        );

        return $statement->fetchAll() ?: [];
    }

    public function listDistrictsByProvince(int $provinceId): array
    {
        $statement = $this->db->prepare(
            'SELECT id, name
             FROM districts
             WHERE province_id = :province_id
             ORDER BY name ASC'
        );
        $statement->execute(['province_id' => $provinceId]);

        return $statement->fetchAll() ?: [];
    }

    public function listFacilitiesByDistrict(int $districtId): array
    {
        $statement = $this->db->prepare(
            'SELECT id, name
             FROM facilities
             WHERE district_id = :district_id
               AND deleted_at IS NULL
               AND is_active = 1
             ORDER BY name ASC'
        );
        $statement->execute(['district_id' => $districtId]);

        return $statement->fetchAll() ?: [];
    }

    public function organizationExists(int $id): bool
    {
        return $this->recordExists('organizations', $id);
    }

    public function findOrganizationNameById(int $id): ?string
    {
        $statement = $this->db->prepare(
            'SELECT name
             FROM organizations
             WHERE id = :id
             LIMIT 1'
        );
        $statement->execute(['id' => $id]);
        $name = $statement->fetchColumn();

        return is_string($name) ? $name : null;
    }

    public function provinceExists(int $id): bool
    {
        return $this->recordExists('provinces', $id);
    }

    public function districtBelongsToProvince(int $districtId, int $provinceId): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM districts
             WHERE id = :district_id
               AND province_id = :province_id
             LIMIT 1'
        );
        $statement->execute([
            'district_id' => $districtId,
            'province_id' => $provinceId,
        ]);

        return (bool) $statement->fetch();
    }

    public function facilityBelongsToDistrict(int $facilityId, int $districtId): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM facilities
             WHERE id = :facility_id
               AND district_id = :district_id
               AND deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute([
            'facility_id' => $facilityId,
            'district_id' => $districtId,
        ]);

        return (bool) $statement->fetch();
    }

    public function findParticipantByNrc(string $nrc): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM participants
             WHERE nrc = :nrc
               AND deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['nrc' => $nrc]);
        $participant = $statement->fetch();

        return is_array($participant) ? $participant : null;
    }

    public function createParticipant(array $attributes): int
    {
        $statement = $this->db->prepare(
            'INSERT INTO participants (
                organization_id,
                home_province_id,
                home_district_id,
                home_facility_id,
                first_name,
                last_name,
                nrc,
                email,
                phone,
                sex,
                age_range,
                age_years,
                years_of_experience,
                experience_band,
                highest_education,
                staff_category,
                role_name,
                specific_role_name
            ) VALUES (
                :organization_id,
                :home_province_id,
                :home_district_id,
                :home_facility_id,
                :first_name,
                :last_name,
                :nrc,
                :email,
                :phone,
                :sex,
                :age_range,
                :age_years,
                :years_of_experience,
                :experience_band,
                :highest_education,
                :staff_category,
                :role_name,
                :specific_role_name
            )'
        );
        $statement->execute($attributes);

        return (int) $this->db->lastInsertId();
    }

    public function updateParticipant(int $participantId, array $attributes): void
    {
        $attributes['id'] = $participantId;

        $statement = $this->db->prepare(
            'UPDATE participants
             SET organization_id = :organization_id,
                 home_province_id = :home_province_id,
                 home_district_id = :home_district_id,
                 home_facility_id = :home_facility_id,
                 first_name = :first_name,
                 last_name = :last_name,
                 nrc = :nrc,
                 email = :email,
                 phone = :phone,
                 sex = :sex,
                 age_range = :age_range,
                 age_years = :age_years,
                 years_of_experience = :years_of_experience,
                 experience_band = :experience_band,
                 highest_education = :highest_education,
                 staff_category = :staff_category,
                 role_name = :role_name,
                 specific_role_name = :specific_role_name,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );
        $statement->execute($attributes);
    }

    public function findProgramByCode(string $code): ?array
    {
        $statement = $this->db->prepare(
            'SELECT id, code, name
             FROM training_programs
             WHERE code = :code
               AND is_active = 1
             LIMIT 1'
        );
        $statement->execute(['code' => $code]);
        $program = $statement->fetch();

        return is_array($program) ? $program : null;
    }

    public function findMatchingTrainingEvent(array $attributes): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM training_events
             WHERE program_id = :program_id
               AND training_level = :training_level
               AND province_id = :province_id
               AND district_id = :district_id
               AND facility_id = :facility_id
               AND start_date = :start_date
               AND COALESCE(special_place, "") = COALESCE(:special_place, "")
               AND deleted_at IS NULL
               AND status <> "cancelled"
             ORDER BY id DESC
             LIMIT 1'
        );
        $statement->execute($attributes);
        $event = $statement->fetch();

        return is_array($event) ? $event : null;
    }

    public function createTrainingEvent(array $attributes): int
    {
        $statement = $this->db->prepare(
            'INSERT INTO training_events (
                program_id,
                province_id,
                district_id,
                facility_id,
                title,
                training_level,
                venue_type,
                special_place,
                start_date,
                end_date,
                status
            ) VALUES (
                :program_id,
                :province_id,
                :district_id,
                :facility_id,
                :title,
                :training_level,
                :venue_type,
                :special_place,
                :start_date,
                :end_date,
                :status
            )'
        );
        $statement->execute($attributes);

        return (int) $this->db->lastInsertId();
    }

    public function findRegistrationForParticipantEvent(int $participantId, int $trainingEventId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM training_registrations
             WHERE participant_id = :participant_id
               AND training_event_id = :training_event_id
               AND deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute([
            'participant_id' => $participantId,
            'training_event_id' => $trainingEventId,
        ]);
        $registration = $statement->fetch();

        return is_array($registration) ? $registration : null;
    }

    public function registrationReferenceExists(string $reference): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM training_registrations
             WHERE public_reference_code = :reference
             LIMIT 1'
        );
        $statement->execute(['reference' => $reference]);

        return (bool) $statement->fetch();
    }

    public function validationReferenceExists(string $reference): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM training_validation_visits
             WHERE public_reference_code = :reference
             LIMIT 1'
        );
        $statement->execute(['reference' => $reference]);

        return (bool) $statement->fetch();
    }

    public function createTrainingRegistration(array $attributes): int
    {
        $statement = $this->db->prepare(
            'INSERT INTO training_registrations (
                training_event_id,
                participant_id,
                decision,
                nominated_facility_id,
                participant_first_name,
                participant_last_name,
                participant_nrc,
                participant_email,
                participant_phone,
                participant_sex,
                participant_staff_category,
                participant_role_name,
                participant_specific_role_name,
                participant_organization_name,
                specific_facility_name,
                special_place,
                registration_date,
                used_smartcare,
                currently_using_smartcare,
                smartcare_oriented,
                registration_status,
                public_reference_code
            ) VALUES (
                :training_event_id,
                :participant_id,
                :decision,
                :nominated_facility_id,
                :participant_first_name,
                :participant_last_name,
                :participant_nrc,
                :participant_email,
                :participant_phone,
                :participant_sex,
                :participant_staff_category,
                :participant_role_name,
                :participant_specific_role_name,
                :participant_organization_name,
                :specific_facility_name,
                :special_place,
                :registration_date,
                :used_smartcare,
                :currently_using_smartcare,
                :smartcare_oriented,
                :registration_status,
                :public_reference_code
            )'
        );
        $statement->execute($attributes);

        return (int) $this->db->lastInsertId();
    }

    public function findRegistrationByReference(string $reference): ?array
    {
        $statement = $this->db->prepare(
            'SELECT
                tr.*,
                p.first_name,
                p.last_name,
                p.nrc,
                p.email,
                p.phone,
                p.sex,
                p.age_range,
                p.experience_band,
                p.highest_education,
                p.staff_category,
                p.role_name,
                p.specific_role_name,
                o.name AS organization_name,
                te.title AS event_title,
                te.training_level,
                te.start_date AS event_start_date,
                prov.id AS province_id,
                prov.name AS province_name,
                dist.id AS district_id,
                dist.name AS district_name,
                fac.id AS facility_id,
                fac.name AS facility_name
             FROM training_registrations tr
             INNER JOIN participants p ON p.id = tr.participant_id
             INNER JOIN training_events te ON te.id = tr.training_event_id
             LEFT JOIN organizations o ON o.id = p.organization_id
             LEFT JOIN provinces prov ON prov.id = te.province_id
             LEFT JOIN districts dist ON dist.id = te.district_id
             LEFT JOIN facilities fac ON fac.id = te.facility_id
             WHERE tr.public_reference_code = :reference
               AND tr.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['reference' => $reference]);
        $registration = $statement->fetch();

        return is_array($registration) ? $registration : null;
    }

    public function createTrainingValidationVisit(array $attributes): int
    {
        $statement = $this->db->prepare(
            'INSERT INTO training_validation_visits (
                province_id,
                district_id,
                facility_id,
                visit_date,
                incharge_name,
                incharge_contact,
                incharge_email,
                biometrics_training,
                classroom_training,
                ojt_training,
                last_training_date,
                submitted_incharge_name,
                submitted_facility_name,
                total_staff,
                trained_staff,
                submitted_by_user_id,
                public_reference_code
            ) VALUES (
                :province_id,
                :district_id,
                :facility_id,
                :visit_date,
                :incharge_name,
                :incharge_contact,
                :incharge_email,
                :biometrics_training,
                :classroom_training,
                :ojt_training,
                :last_training_date,
                :submitted_incharge_name,
                :submitted_facility_name,
                :total_staff,
                :trained_staff,
                :submitted_by_user_id,
                :public_reference_code
            )'
        );
        $statement->execute($attributes);

        return (int) $this->db->lastInsertId();
    }

    public function findTrainingValidationVisitByReference(string $reference): ?array
    {
        $statement = $this->db->prepare(
            'SELECT
                tv.*,
                prov.name AS province_name,
                dist.name AS district_name,
                fac.name AS facility_name
             FROM training_validation_visits tv
             INNER JOIN provinces prov ON prov.id = tv.province_id
             INNER JOIN districts dist ON dist.id = tv.district_id
             INNER JOIN facilities fac ON fac.id = tv.facility_id
             WHERE tv.public_reference_code = :reference
             LIMIT 1'
        );
        $statement->execute(['reference' => $reference]);
        $visit = $statement->fetch();

        return is_array($visit) ? $visit : null;
    }

    public function findTemplateByCode(string $code): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM assessment_templates
             WHERE code = :code
               AND is_active = 1
             LIMIT 1'
        );
        $statement->execute(['code' => $code]);
        $template = $statement->fetch();

        return is_array($template) ? $template : null;
    }

    public function findAssessmentAttemptForRegistration(int $registrationId, int $templateId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM assessment_attempts
             WHERE training_registration_id = :registration_id
               AND template_id = :template_id
               AND deleted_at IS NULL
             ORDER BY id DESC
             LIMIT 1'
        );
        $statement->execute([
            'registration_id' => $registrationId,
            'template_id' => $templateId,
        ]);
        $attempt = $statement->fetch();

        return is_array($attempt) ? $attempt : null;
    }

    public function findDraftAssessmentAttemptForRegistration(int $registrationId, int $templateId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM assessment_attempts
             WHERE training_registration_id = :registration_id
               AND template_id = :template_id
               AND status = "draft"
               AND deleted_at IS NULL
             ORDER BY id DESC
             LIMIT 1'
        );
        $statement->execute([
            'registration_id' => $registrationId,
            'template_id' => $templateId,
        ]);
        $attempt = $statement->fetch();

        return is_array($attempt) ? $attempt : null;
    }

    public function listQuestionsWithOptions(int $templateId): array
    {
        $statement = $this->db->prepare(
            'SELECT
                q.id AS question_id,
                q.sequence_no,
                q.question_text,
                q.question_type,
                q.max_score,
                q.is_required,
                q.metadata,
                o.id AS option_id,
                o.option_value,
                o.option_label,
                o.score_value,
                o.is_correct,
                o.sort_order
             FROM assessment_questions q
             LEFT JOIN assessment_question_options o ON o.question_id = q.id
             WHERE q.template_id = :template_id
               AND q.is_active = 1
             ORDER BY q.sequence_no ASC, o.sort_order ASC, o.id ASC'
        );
        $statement->execute(['template_id' => $templateId]);

        return $statement->fetchAll() ?: [];
    }

    public function createAssessmentAttempt(array $attributes): int
    {
        $statement = $this->db->prepare(
            'INSERT INTO assessment_attempts (
                template_id,
                participant_id,
                training_event_id,
                training_registration_id,
                assessor_user_id,
                province_id,
                district_id,
                facility_id,
                status,
                submitted_at,
                total_score,
                percentage_score,
                outcome,
                reference_code,
                notes,
                created_by,
                updated_by
            ) VALUES (
                :template_id,
                :participant_id,
                :training_event_id,
                :training_registration_id,
                :assessor_user_id,
                :province_id,
                :district_id,
                :facility_id,
                :status,
                :submitted_at,
                :total_score,
                :percentage_score,
                :outcome,
                :reference_code,
                :notes,
                :created_by,
                :updated_by
            )'
        );
        $statement->execute($attributes);

        return (int) $this->db->lastInsertId();
    }

    public function listAssessmentAttemptSections(int $attemptId): array
    {
        $statement = $this->db->prepare(
            'SELECT
                section_code,
                section_label,
                payload_json,
                is_complete,
                saved_at
             FROM assessment_attempt_sections
             WHERE attempt_id = :attempt_id
             ORDER BY id ASC'
        );
        $statement->execute(['attempt_id' => $attemptId]);

        return $statement->fetchAll() ?: [];
    }

    public function upsertAssessmentAttemptSection(array $attributes): void
    {
        $statement = $this->db->prepare(
            'INSERT INTO assessment_attempt_sections (
                attempt_id,
                section_code,
                section_label,
                payload_json,
                is_complete
            ) VALUES (
                :attempt_id,
                :section_code,
                :section_label,
                :payload_json,
                :is_complete
            )
            ON DUPLICATE KEY UPDATE
                section_label = VALUES(section_label),
                payload_json = VALUES(payload_json),
                is_complete = VALUES(is_complete),
                saved_at = CURRENT_TIMESTAMP'
        );
        $statement->execute($attributes);
    }

    public function countCompletedAssessmentAttemptSections(int $attemptId): int
    {
        $statement = $this->db->prepare(
            'SELECT COUNT(*) AS aggregate
             FROM assessment_attempt_sections
             WHERE attempt_id = :attempt_id
               AND is_complete = 1'
        );
        $statement->execute(['attempt_id' => $attemptId]);
        $count = $statement->fetchColumn();

        return $count !== false ? (int) $count : 0;
    }

    public function markAssessmentAttemptSubmitted(int $attemptId, ?int $updatedBy = null): void
    {
        $statement = $this->db->prepare(
            'UPDATE assessment_attempts
             SET status = "submitted",
                 submitted_at = CURRENT_TIMESTAMP,
                 updated_by = :updated_by,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );
        $statement->execute([
            'id' => $attemptId,
            'updated_by' => $updatedBy,
        ]);
    }

    public function insertAssessmentAnswer(array $attributes): void
    {
        $statement = $this->db->prepare(
            'INSERT INTO assessment_attempt_answers (
                attempt_id,
                question_id,
                option_id,
                answer_text,
                answer_number,
                answer_boolean,
                score_awarded,
                is_correct
            ) VALUES (
                :attempt_id,
                :question_id,
                :option_id,
                :answer_text,
                :answer_number,
                :answer_boolean,
                :score_awarded,
                :is_correct
            )'
        );
        $statement->execute($attributes);
    }

    public function updateRegistrationStatus(int $registrationId, string $status): void
    {
        $statement = $this->db->prepare(
            'UPDATE training_registrations
             SET registration_status = :status,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );
        $statement->execute([
            'id' => $registrationId,
            'status' => $status,
        ]);
    }

    private function recordExists(string $table, int $id): bool
    {
        $statement = $this->db->prepare("SELECT id FROM {$table} WHERE id = :id LIMIT 1");
        $statement->execute(['id' => $id]);

        return (bool) $statement->fetch();
    }
}
