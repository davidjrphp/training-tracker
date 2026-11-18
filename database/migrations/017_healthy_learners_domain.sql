/*
Healthy Learners - Training Tracking System (TTS)
Migration 017: education domain + cohort engine schema.

Re-purposes the health-sector schema for school-based training:
  facilities            -> schools (EMIS code, zone/cluster, ownership)
  participants          -> learners (persistent HL-LRN-xxxxx identifier, job title)
  training_events       -> training cohorts (multi-day schedule + completion rules)
  training_registrations-> cohort enrolments (pre-reading, evaluation flags, completion state)

Adds the SRS building blocks: cohort_days, cohort_resources, resource_access_logs,
evaluation_receipts (anonymous evaluation completion flags), certificates and an
integration_events outbox for future LMS sync (webhooks / xAPI).

Idempotent: every structural change is guarded through helper procedures.
*/

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS hl_add_column;
DROP PROCEDURE IF EXISTS hl_add_index;
DROP PROCEDURE IF EXISTS hl_add_fk;

DELIMITER $$

CREATE PROCEDURE hl_add_column(IN p_table VARCHAR(64), IN p_column VARCHAR(64), IN p_definition TEXT)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = p_table AND column_name = p_column
    ) THEN
        SET @hl_sql = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
        PREPARE hl_stmt FROM @hl_sql;
        EXECUTE hl_stmt;
        DEALLOCATE PREPARE hl_stmt;
    END IF;
END$$

CREATE PROCEDURE hl_add_index(IN p_table VARCHAR(64), IN p_index VARCHAR(64), IN p_definition TEXT)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = p_table AND index_name = p_index
    ) THEN
        SET @hl_sql = CONCAT('ALTER TABLE `', p_table, '` ADD ', p_definition);
        PREPARE hl_stmt FROM @hl_sql;
        EXECUTE hl_stmt;
        DEALLOCATE PREPARE hl_stmt;
    END IF;
END$$

CREATE PROCEDURE hl_add_fk(IN p_table VARCHAR(64), IN p_constraint VARCHAR(64), IN p_definition TEXT)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.referential_constraints
        WHERE constraint_schema = DATABASE() AND table_name = p_table AND constraint_name = p_constraint
    ) THEN
        SET @hl_sql = CONCAT('ALTER TABLE `', p_table, '` ADD CONSTRAINT `', p_constraint, '` ', p_definition);
        PREPARE hl_stmt FROM @hl_sql;
        EXECUTE hl_stmt;
        DEALLOCATE PREPARE hl_stmt;
    END IF;
END$$

DELIMITER ;

-- ---------------------------------------------------------------------------
-- Roles (SRS section 2). Legacy roles stay in the table but are not assignable.
-- ---------------------------------------------------------------------------
INSERT INTO roles (code, name, description) VALUES
    ('admin', 'System Administrator', 'Full configuration, user provisioning, master data and audit access'),
    ('coordinator', 'Training Coordinator / M&E Officer', 'Creates cohorts, configures assessments, monitors M&E dashboards and exports reports'),
    ('trainer', 'Trainer / Facilitator', 'Runs assigned cohorts: rosters, daily attendance and aggregated results')
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description);

-- ---------------------------------------------------------------------------
-- Schools (facilities table)
-- ---------------------------------------------------------------------------
CALL hl_add_column('facilities', 'emis_code', 'VARCHAR(32) DEFAULT NULL AFTER mfl_code');
CALL hl_add_column('facilities', 'zone_name', 'VARCHAR(120) DEFAULT NULL AFTER facility_type');
CALL hl_add_column('facilities', 'ownership', 'VARCHAR(40) DEFAULT NULL AFTER zone_name');
CALL hl_add_column('facilities', 'head_teacher_name', 'VARCHAR(120) DEFAULT NULL AFTER ownership');
CALL hl_add_column('facilities', 'contact_phone', 'VARCHAR(30) DEFAULT NULL AFTER head_teacher_name');
CALL hl_add_index('facilities', 'ux_facilities_emis_code', 'UNIQUE KEY ux_facilities_emis_code (emis_code)');
CALL hl_add_index('facilities', 'idx_facilities_zone', 'KEY idx_facilities_zone (district_id, zone_name)');

-- ---------------------------------------------------------------------------
-- Learners (participants table) - FR-1.1 / FR-1.4
-- ---------------------------------------------------------------------------
CALL hl_add_column('participants', 'learner_code', 'VARCHAR(20) DEFAULT NULL AFTER id');
CALL hl_add_column('participants', 'employee_number', 'VARCHAR(40) DEFAULT NULL AFTER nrc');
CALL hl_add_column('participants', 'job_title', 'VARCHAR(120) DEFAULT NULL AFTER specific_role_name');
CALL hl_add_column('participants', 'last_portal_login_at', 'TIMESTAMP NULL DEFAULT NULL AFTER job_title');
CALL hl_add_index('participants', 'ux_participants_learner_code', 'UNIQUE KEY ux_participants_learner_code (learner_code)');

UPDATE participants
SET learner_code = CONCAT('HL-LRN-', LPAD(id, 5, '0'))
WHERE learner_code IS NULL;

-- ---------------------------------------------------------------------------
-- Training programmes (curricula)
-- ---------------------------------------------------------------------------
CALL hl_add_column('training_programs', 'category', 'VARCHAR(80) DEFAULT NULL AFTER name');
CALL hl_add_column('training_programs', 'default_days', 'SMALLINT UNSIGNED DEFAULT NULL AFTER description');
CALL hl_add_column('training_programs', 'default_contact_hours', 'DECIMAL(6,1) DEFAULT NULL AFTER default_days');

UPDATE training_programs
SET is_active = 0
WHERE code IN ('smartcare_level_1', 'smartcare_level_2', 'manager_training', 'ojt', 'deployment');

-- ---------------------------------------------------------------------------
-- Assessment engine extensions - FR-4.1 / FR-5.2
-- ---------------------------------------------------------------------------
CALL hl_add_column('assessment_templates', 'kind', 'ENUM(''knowledge_test'', ''trainer_evaluation'', ''training_evaluation'', ''legacy'') NOT NULL DEFAULT ''legacy'' AFTER category');
CALL hl_add_column('assessment_templates', 'program_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER kind');
CALL hl_add_column('assessment_templates', 'instructions', 'TEXT DEFAULT NULL AFTER description');
CALL hl_add_column('assessment_templates', 'randomize_questions', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER scoring_method');
CALL hl_add_column('assessment_templates', 'created_by', 'BIGINT UNSIGNED DEFAULT NULL AFTER is_active');
CALL hl_add_fk('assessment_templates', 'fk_assessment_templates_program', 'FOREIGN KEY (program_id) REFERENCES training_programs (id) ON UPDATE CASCADE ON DELETE SET NULL');
CALL hl_add_fk('assessment_templates', 'fk_assessment_templates_created_by', 'FOREIGN KEY (created_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL');

-- Health-sector templates are retained for history but retired.
UPDATE assessment_templates
SET kind = 'legacy', is_active = 0
WHERE code IN (
    'pre_test', 'post_test', 'manager_pre_test', 'manager_post_test', 'competence_assessment',
    'training_evaluation', 'end_user_satisfaction', 'ojt_checklist', 'training_validation'
);

ALTER TABLE assessment_questions
    MODIFY COLUMN question_type ENUM(
        'single_choice', 'multi_choice', 'boolean', 'rating', 'text', 'number', 'date', 'json',
        'short_answer', 'likert', 'stars'
    ) NOT NULL;

CALL hl_add_column('assessment_questions', 'section_label', 'VARCHAR(120) DEFAULT NULL AFTER sequence_no');

CALL hl_add_column('assessment_attempts', 'stage', 'VARCHAR(20) DEFAULT NULL AFTER template_id');
CALL hl_add_index('assessment_attempts', 'idx_assessment_attempts_registration_stage', 'KEY idx_assessment_attempts_registration_stage (training_registration_id, stage)');
CALL hl_add_column('assessment_attempts', 'attempt_number', 'TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER training_registration_id');
CALL hl_add_column('assessment_attempts', 'started_at', 'TIMESTAMP NULL DEFAULT NULL AFTER status');
CALL hl_add_column('assessment_attempts', 'duration_seconds', 'INT UNSIGNED DEFAULT NULL AFTER submitted_at');
CALL hl_add_column('assessment_attempts', 'client_submission_id', 'VARCHAR(64) DEFAULT NULL AFTER reference_code');
CALL hl_add_index('assessment_attempts', 'ux_assessment_attempts_client_submission', 'UNIQUE KEY ux_assessment_attempts_client_submission (client_submission_id)');

-- ---------------------------------------------------------------------------
-- Cohorts (training_events table) - FR-3.1, FR-3.3, FR-4.3, FR-4.4
-- ---------------------------------------------------------------------------
CALL hl_add_column('training_events', 'cohort_code', 'VARCHAR(30) DEFAULT NULL AFTER id');
CALL hl_add_column('training_events', 'description', 'TEXT DEFAULT NULL AFTER title');
CALL hl_add_column('training_events', 'venue_name', 'VARCHAR(180) DEFAULT NULL AFTER special_place');
CALL hl_add_column('training_events', 'daily_start_time', 'TIME NOT NULL DEFAULT ''08:00:00'' AFTER end_date');
CALL hl_add_column('training_events', 'contact_hours', 'DECIMAL(6,1) DEFAULT NULL AFTER daily_start_time');
CALL hl_add_column('training_events', 'pre_test_template_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER contact_hours');
CALL hl_add_column('training_events', 'post_test_template_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER pre_test_template_id');
CALL hl_add_column('training_events', 'trainer_eval_template_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER post_test_template_id');
CALL hl_add_column('training_events', 'training_eval_template_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER trainer_eval_template_id');
CALL hl_add_column('training_events', 'min_attendance_pct', 'TINYINT UNSIGNED NOT NULL DEFAULT 80 AFTER training_eval_template_id');
CALL hl_add_column('training_events', 'pass_mark_pct', 'TINYINT UNSIGNED NOT NULL DEFAULT 75 AFTER min_attendance_pct');
CALL hl_add_column('training_events', 'max_post_attempts', 'TINYINT UNSIGNED NOT NULL DEFAULT 2 AFTER pass_mark_pct');
CALL hl_add_column('training_events', 'test_time_limit_minutes', 'SMALLINT UNSIGNED DEFAULT NULL AFTER max_post_attempts');
CALL hl_add_column('training_events', 'lock_pretest_on_day1', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER test_time_limit_minutes');
CALL hl_add_column('training_events', 'require_prereading', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER lock_pretest_on_day1');
CALL hl_add_column('training_events', 'require_evaluations', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER require_prereading');
CALL hl_add_column('training_events', 'self_checkin_enabled', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER require_evaluations');
CALL hl_add_index('training_events', 'ux_training_events_cohort_code', 'UNIQUE KEY ux_training_events_cohort_code (cohort_code)');
CALL hl_add_index('training_events', 'idx_training_events_dates', 'KEY idx_training_events_dates (start_date, end_date)');
CALL hl_add_fk('training_events', 'fk_training_events_pre_template', 'FOREIGN KEY (pre_test_template_id) REFERENCES assessment_templates (id) ON UPDATE CASCADE ON DELETE SET NULL');
CALL hl_add_fk('training_events', 'fk_training_events_post_template', 'FOREIGN KEY (post_test_template_id) REFERENCES assessment_templates (id) ON UPDATE CASCADE ON DELETE SET NULL');
CALL hl_add_fk('training_events', 'fk_training_events_trainer_eval_template', 'FOREIGN KEY (trainer_eval_template_id) REFERENCES assessment_templates (id) ON UPDATE CASCADE ON DELETE SET NULL');
CALL hl_add_fk('training_events', 'fk_training_events_training_eval_template', 'FOREIGN KEY (training_eval_template_id) REFERENCES assessment_templates (id) ON UPDATE CASCADE ON DELETE SET NULL');

CREATE TABLE IF NOT EXISTS cohort_days (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_event_id BIGINT UNSIGNED NOT NULL,
    day_number SMALLINT UNSIGNED NOT NULL,
    session_date DATE NOT NULL,
    checkin_pin CHAR(6) DEFAULT NULL,
    pin_expires_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_cohort_days_event_day (training_event_id, day_number),
    UNIQUE KEY ux_cohort_days_event_date (training_event_id, session_date),
    CONSTRAINT fk_cohort_days_event
        FOREIGN KEY (training_event_id) REFERENCES training_events (id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Pre-reading resources - FR-2.1 / FR-2.2
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cohort_resources (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_event_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(180) NOT NULL,
    url VARCHAR(1000) NOT NULL,
    resource_type ENUM('document', 'pdf', 'folder', 'video', 'link') NOT NULL DEFAULT 'link',
    is_mandatory TINYINT(1) NOT NULL DEFAULT 1,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    created_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_cohort_resources_event (training_event_id, sort_order),
    CONSTRAINT fk_cohort_resources_event
        FOREIGN KEY (training_event_id) REFERENCES training_events (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_cohort_resources_created_by
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS resource_access_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    resource_id BIGINT UNSIGNED NOT NULL,
    training_registration_id BIGINT UNSIGNED NOT NULL,
    first_opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    open_count INT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY ux_resource_access_resource_registration (resource_id, training_registration_id),
    KEY idx_resource_access_registration (training_registration_id),
    CONSTRAINT fk_resource_access_resource
        FOREIGN KEY (resource_id) REFERENCES cohort_resources (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_resource_access_registration
        FOREIGN KEY (training_registration_id) REFERENCES training_registrations (id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Enrolments (training_registrations table) - FR-1.2 / FR-1.3 / FR-5.3
-- ---------------------------------------------------------------------------
CALL hl_add_column('training_registrations', 'registration_details', 'JSON DEFAULT NULL AFTER registration_reason');
CALL hl_add_column('training_registrations', 'prereading_acknowledged_at', 'TIMESTAMP NULL DEFAULT NULL AFTER registration_status');
CALL hl_add_column('training_registrations', 'trainer_eval_completed_at', 'TIMESTAMP NULL DEFAULT NULL AFTER prereading_acknowledged_at');
CALL hl_add_column('training_registrations', 'training_eval_completed_at', 'TIMESTAMP NULL DEFAULT NULL AFTER trainer_eval_completed_at');
CALL hl_add_column('training_registrations', 'completion_status', 'VARCHAR(30) NOT NULL DEFAULT ''not_started'' AFTER training_eval_completed_at');
CALL hl_add_column('training_registrations', 'completed_at', 'TIMESTAMP NULL DEFAULT NULL AFTER completion_status');
CALL hl_add_column('training_registrations', 'withdrawn_reason', 'VARCHAR(255) DEFAULT NULL AFTER completed_at');
CALL hl_add_index('training_registrations', 'idx_training_registrations_completion', 'KEY idx_training_registrations_completion (training_event_id, completion_status)');

-- ---------------------------------------------------------------------------
-- Daily attendance register - FR-3.2 / NFR-3
-- ---------------------------------------------------------------------------
CALL hl_add_column('attendance_records', 'check_in_method', 'ENUM(''roll_call'', ''self_check_in'') NOT NULL DEFAULT ''roll_call'' AFTER attendance_status');
CALL hl_add_column('attendance_records', 'verification_status', 'ENUM(''verified'', ''pending'', ''rejected'') NOT NULL DEFAULT ''verified'' AFTER check_in_method');
CALL hl_add_column('attendance_records', 'notes', 'VARCHAR(255) DEFAULT NULL AFTER verification_status');
CALL hl_add_column('attendance_records', 'checked_in_at', 'TIMESTAMP NULL DEFAULT NULL AFTER notes');
CALL hl_add_column('attendance_records', 'verified_by', 'BIGINT UNSIGNED DEFAULT NULL AFTER captured_by');
CALL hl_add_column('attendance_records', 'verified_at', 'TIMESTAMP NULL DEFAULT NULL AFTER verified_by');
CALL hl_add_column('attendance_records', 'updated_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at');
CALL hl_add_fk('attendance_records', 'fk_attendance_records_verified_by', 'FOREIGN KEY (verified_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL');

-- ---------------------------------------------------------------------------
-- Evaluation completion receipts - FR-5.3
-- Responses are stored as assessment_attempts WITHOUT participant/registration
-- references; this table only records THAT a learner completed an evaluation.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evaluation_receipts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_registration_id BIGINT UNSIGNED NOT NULL,
    evaluation_type ENUM('trainer', 'training') NOT NULL,
    subject_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    submitted_on DATE NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY ux_evaluation_receipts (training_registration_id, evaluation_type, subject_user_id),
    CONSTRAINT fk_evaluation_receipts_registration
        FOREIGN KEY (training_registration_id) REFERENCES training_registrations (id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Certificates - FR-6.1 / FR-6.2 / FR-6.3
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS certificates (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_registration_id BIGINT UNSIGNED NOT NULL,
    serial_number VARCHAR(24) NOT NULL,
    learner_name VARCHAR(180) NOT NULL,
    learner_code VARCHAR(20) DEFAULT NULL,
    training_title VARCHAR(180) NOT NULL,
    program_name VARCHAR(150) DEFAULT NULL,
    cohort_code VARCHAR(30) DEFAULT NULL,
    cohort_start_date DATE NOT NULL,
    cohort_end_date DATE NOT NULL,
    contact_hours DECIMAL(6,1) DEFAULT NULL,
    issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMP NULL DEFAULT NULL,
    revoked_reason VARCHAR(255) DEFAULT NULL,
    revoked_by BIGINT UNSIGNED DEFAULT NULL,
    verification_count INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY ux_certificates_registration (training_registration_id),
    UNIQUE KEY ux_certificates_serial (serial_number),
    CONSTRAINT fk_certificates_registration
        FOREIGN KEY (training_registration_id) REFERENCES training_registrations (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_certificates_revoked_by
        FOREIGN KEY (revoked_by) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Integration outbox - IR-2 / IR-3 groundwork
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS integration_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    event_type VARCHAR(60) NOT NULL,
    entity_type VARCHAR(60) NOT NULL,
    entity_id BIGINT UNSIGNED DEFAULT NULL,
    payload JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    delivered_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_integration_events_type (event_type, created_at),
    KEY idx_integration_events_pending (delivered_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Reference data: job titles and partner organisations for the education sector
-- ---------------------------------------------------------------------------
DELETE jt FROM job_titles jt
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.job_title_id = jt.id);

INSERT INTO job_titles (title) VALUES
    ('Programme Manager'),
    ('Training Coordinator'),
    ('Monitoring & Evaluation Officer'),
    ('Provincial Technical Support Manager'),
    ('District Programme Officer'),
    ('Master Trainer'),
    ('School Health Coordinator'),
    ('Data & Systems Officer')
ON DUPLICATE KEY UPDATE title = VALUES(title);

DELETE o FROM organizations o
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.organization_id = o.id)
  AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.organization_id = o.id);

INSERT INTO organizations (name, category) VALUES
    ('Healthy Learners', 'implementing_partner'),
    ('Ministry of Education', 'government'),
    ('Ministry of Health', 'government'),
    ('Provincial Education Office', 'government'),
    ('District Education Board Secretary (DEBS) Office', 'government'),
    ('Grant-Aided / Mission School Agency', 'school_agency'),
    ('Community School Association', 'school_agency')
ON DUPLICATE KEY UPDATE category = VALUES(category);

INSERT INTO app_settings (setting_key, setting_value) VALUES
    ('system.profile', JSON_OBJECT(
        'name', 'Healthy Learners Training Tracking System',
        'short_form', 'HL-TTS',
        'support_email', 'support@healthylearners.org',
        'contact', '+260 000 000 000'
    )),
    ('certificate.signatories', JSON_ARRAY(
        JSON_OBJECT('name', 'Authorised Signatory', 'title', 'Country Director, Healthy Learners'),
        JSON_OBJECT('name', 'Authorised Signatory', 'title', 'Head of Training & Capacity Building')
    ))
ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);

-- Rebrand the bootstrap administrator created in 003 (password unchanged: Admin1234!).
UPDATE users
SET email = 'admin@healthylearners.local'
WHERE username = 'admin'
  AND email = 'admin@schiss.local';

DROP PROCEDURE IF EXISTS hl_add_column;
DROP PROCEDURE IF EXISTS hl_add_index;
DROP PROCEDURE IF EXISTS hl_add_fk;
