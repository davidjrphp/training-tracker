SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS training_validation_visits;
DROP TABLE IF EXISTS facility_deployments;
DROP TABLE IF EXISTS provincial_targets;
DROP TABLE IF EXISTS deployment_phases;
DROP TABLE IF EXISTS assessment_attempt_sections;
DROP TABLE IF EXISTS assessment_attempt_answers;
DROP TABLE IF EXISTS assessment_attempts;
DROP TABLE IF EXISTS assessment_question_options;
DROP TABLE IF EXISTS assessment_questions;
DROP TABLE IF EXISTS assessment_templates;
DROP TABLE IF EXISTS attendance_records;
DROP TABLE IF EXISTS training_registrations;
DROP TABLE IF EXISTS participants;
DROP TABLE IF EXISTS training_event_trainers;
DROP TABLE IF EXISTS training_events;
DROP TABLE IF EXISTS training_programs;
DROP TABLE IF EXISTS app_settings;
DROP TABLE IF EXISTS user_remember_tokens;
DROP TABLE IF EXISTS user_password_resets;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS facility_aliases;
DROP TABLE IF EXISTS facilities;
DROP TABLE IF EXISTS districts;
DROP TABLE IF EXISTS provinces;
DROP TABLE IF EXISTS job_titles;
DROP TABLE IF EXISTS organizations;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS roles;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE roles (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_roles_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE departments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_departments_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE organizations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(100) DEFAULT NULL,
    impact TEXT DEFAULT NULL,
    importance TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_organizations_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE job_titles (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(150) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_job_titles_title (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE provinces (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    iso_code VARCHAR(20) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_provinces_name (name),
    UNIQUE KEY ux_provinces_iso_code (iso_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE districts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    province_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_districts_province_name (province_id, name),
    CONSTRAINT fk_districts_province
        FOREIGN KEY (province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE facilities (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    district_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(180) NOT NULL,
    mfl_code VARCHAR(32) DEFAULT NULL,
    facility_type VARCHAR(80) DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY ux_facilities_district_name (district_id, name),
    UNIQUE KEY ux_facilities_mfl_code (mfl_code),
    KEY idx_facilities_name (name),
    CONSTRAINT fk_facilities_district
        FOREIGN KEY (district_id) REFERENCES districts (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE facility_aliases (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    facility_id BIGINT UNSIGNED NOT NULL,
    alias_name VARCHAR(180) NOT NULL,
    normalized_name VARCHAR(180) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_facility_aliases_facility_alias (facility_id, alias_name),
    KEY idx_facility_aliases_normalized_name (normalized_name),
    CONSTRAINT fk_facility_aliases_facility
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    role_id BIGINT UNSIGNED NOT NULL,
    department_id BIGINT UNSIGNED DEFAULT NULL,
    organization_id BIGINT UNSIGNED DEFAULT NULL,
    job_title_id BIGINT UNSIGNED DEFAULT NULL,
    supervisor_user_id BIGINT UNSIGNED DEFAULT NULL,
    province_id BIGINT UNSIGNED DEFAULT NULL,
    district_id BIGINT UNSIGNED DEFAULT NULL,
    facility_id BIGINT UNSIGNED DEFAULT NULL,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(30) DEFAULT NULL,
    trainer_type ENUM('champion', 'facility_trainer') DEFAULT NULL,
    password_hash VARCHAR(255) NOT NULL,
    account_status ENUM('pending', 'active', 'suspended', 'disabled') NOT NULL DEFAULT 'pending',
    email_verified_at TIMESTAMP NULL DEFAULT NULL,
    last_login_at TIMESTAMP NULL DEFAULT NULL,
    password_changed_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY ux_users_username (username),
    UNIQUE KEY ux_users_email (email),
    KEY idx_users_role (role_id),
    KEY idx_users_organization (organization_id),
    KEY idx_users_facility (facility_id),
    CONSTRAINT fk_users_role
        FOREIGN KEY (role_id) REFERENCES roles (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_users_department
        FOREIGN KEY (department_id) REFERENCES departments (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_users_organization
        FOREIGN KEY (organization_id) REFERENCES organizations (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_users_job_title
        FOREIGN KEY (job_title_id) REFERENCES job_titles (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_users_supervisor
        FOREIGN KEY (supervisor_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_users_province
        FOREIGN KEY (province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_users_district
        FOREIGN KEY (district_id) REFERENCES districts (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_users_facility
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE user_password_resets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_user_password_resets_token_hash (token_hash),
    KEY idx_user_password_resets_user (user_id),
    CONSTRAINT fk_user_password_resets_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE user_remember_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    user_agent VARCHAR(255) DEFAULT NULL,
    ip_address VARCHAR(45) DEFAULT NULL,
    last_used_at TIMESTAMP NULL DEFAULT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_user_remember_tokens_token_hash (token_hash),
    KEY idx_user_remember_tokens_user (user_id),
    CONSTRAINT fk_user_remember_tokens_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE app_settings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    setting_key VARCHAR(100) NOT NULL,
    setting_value JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_app_settings_key (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE training_programs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_training_programs_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE training_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    program_id BIGINT UNSIGNED NOT NULL,
    province_id BIGINT UNSIGNED DEFAULT NULL,
    district_id BIGINT UNSIGNED DEFAULT NULL,
    facility_id BIGINT UNSIGNED DEFAULT NULL,
    specific_facility_id BIGINT UNSIGNED DEFAULT NULL,
    title VARCHAR(180) NOT NULL,
    training_level ENUM('level_1', 'level_2', 'manager', 'ojt', 'assessment', 'other') NOT NULL DEFAULT 'other',
    venue_type ENUM('facility', 'specific_facility', 'special_place') NOT NULL DEFAULT 'facility',
    special_place VARCHAR(180) DEFAULT NULL,
    start_date DATE NOT NULL,
    end_date DATE DEFAULT NULL,
    status ENUM('draft', 'scheduled', 'ongoing', 'completed', 'cancelled') NOT NULL DEFAULT 'draft',
    created_by BIGINT UNSIGNED DEFAULT NULL,
    updated_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_training_events_program (program_id),
    KEY idx_training_events_location (province_id, district_id, facility_id),
    CONSTRAINT fk_training_events_program
        FOREIGN KEY (program_id) REFERENCES training_programs (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_training_events_province
        FOREIGN KEY (province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_training_events_district
        FOREIGN KEY (district_id) REFERENCES districts (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_training_events_facility
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_training_events_specific_facility
        FOREIGN KEY (specific_facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_training_events_created_by
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_training_events_updated_by
        FOREIGN KEY (updated_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT chk_training_events_dates
        CHECK (end_date IS NULL OR start_date <= end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE training_event_trainers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_event_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    is_lead TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_training_event_trainers (training_event_id, user_id),
    CONSTRAINT fk_training_event_trainers_event
        FOREIGN KEY (training_event_id) REFERENCES training_events (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT fk_training_event_trainers_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE participants (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED DEFAULT NULL,
    home_province_id BIGINT UNSIGNED DEFAULT NULL,
    home_district_id BIGINT UNSIGNED DEFAULT NULL,
    home_facility_id BIGINT UNSIGNED DEFAULT NULL,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    nrc VARCHAR(32) NOT NULL,
    email VARCHAR(150) DEFAULT NULL,
    phone VARCHAR(30) DEFAULT NULL,
    sex ENUM('male', 'female', 'other', 'unknown') NOT NULL DEFAULT 'unknown',
    age_years TINYINT UNSIGNED DEFAULT NULL,
    years_of_experience TINYINT UNSIGNED DEFAULT NULL,
    highest_education VARCHAR(120) DEFAULT NULL,
    staff_category VARCHAR(80) DEFAULT NULL,
    role_name VARCHAR(120) DEFAULT NULL,
    specific_role_name VARCHAR(120) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY ux_participants_nrc (nrc),
    KEY idx_participants_home_facility (home_facility_id),
    CONSTRAINT fk_participants_organization
        FOREIGN KEY (organization_id) REFERENCES organizations (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_participants_home_province
        FOREIGN KEY (home_province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_participants_home_district
        FOREIGN KEY (home_district_id) REFERENCES districts (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_participants_home_facility
        FOREIGN KEY (home_facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE training_registrations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_event_id BIGINT UNSIGNED NOT NULL,
    participant_id BIGINT UNSIGNED NOT NULL,
    decision ENUM('facility', 'specific_facility', 'special_place') DEFAULT NULL,
    nominated_facility_id BIGINT UNSIGNED DEFAULT NULL,
    special_place VARCHAR(180) DEFAULT NULL,
    registration_reason VARCHAR(180) DEFAULT NULL,
    used_smartcare TINYINT(1) NOT NULL DEFAULT 0,
    currently_using_smartcare TINYINT(1) DEFAULT NULL,
    smartcare_oriented TINYINT(1) DEFAULT NULL,
    registration_status ENUM('registered', 'attended', 'completed', 'cancelled') NOT NULL DEFAULT 'registered',
    registered_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY ux_training_registrations_event_participant (training_event_id, participant_id),
    KEY idx_training_registrations_participant (participant_id),
    CONSTRAINT fk_training_registrations_event
        FOREIGN KEY (training_event_id) REFERENCES training_events (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT fk_training_registrations_participant
        FOREIGN KEY (participant_id) REFERENCES participants (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_training_registrations_nominated_facility
        FOREIGN KEY (nominated_facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_training_registrations_registered_by
        FOREIGN KEY (registered_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE attendance_records (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    training_registration_id BIGINT UNSIGNED NOT NULL,
    attendance_date DATE NOT NULL,
    attendance_status ENUM('present', 'absent', 'late', 'excused') NOT NULL DEFAULT 'present',
    captured_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_attendance_registration_date (training_registration_id, attendance_date),
    CONSTRAINT fk_attendance_records_registration
        FOREIGN KEY (training_registration_id) REFERENCES training_registrations (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT fk_attendance_records_captured_by
        FOREIGN KEY (captured_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE assessment_templates (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(60) NOT NULL,
    name VARCHAR(160) NOT NULL,
    category ENUM('test', 'evaluation', 'satisfaction', 'competency', 'ojt', 'validation') NOT NULL,
    description TEXT DEFAULT NULL,
    scoring_method ENUM('auto', 'manual', 'mixed', 'none') NOT NULL DEFAULT 'none',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_assessment_templates_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE assessment_questions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    template_id BIGINT UNSIGNED NOT NULL,
    sequence_no SMALLINT UNSIGNED NOT NULL,
    question_text TEXT NOT NULL,
    question_type ENUM('single_choice', 'multi_choice', 'boolean', 'rating', 'text', 'number', 'date', 'json') NOT NULL,
    max_score DECIMAL(8,2) DEFAULT NULL,
    is_required TINYINT(1) NOT NULL DEFAULT 1,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    metadata JSON DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_assessment_questions_template_sequence (template_id, sequence_no),
    CONSTRAINT fk_assessment_questions_template
        FOREIGN KEY (template_id) REFERENCES assessment_templates (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE assessment_question_options (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    question_id BIGINT UNSIGNED NOT NULL,
    option_value VARCHAR(120) NOT NULL,
    option_label VARCHAR(255) NOT NULL,
    score_value DECIMAL(8,2) DEFAULT NULL,
    is_correct TINYINT(1) NOT NULL DEFAULT 0,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_assessment_question_options_question_value (question_id, option_value),
    CONSTRAINT fk_assessment_question_options_question
        FOREIGN KEY (question_id) REFERENCES assessment_questions (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE assessment_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    template_id BIGINT UNSIGNED NOT NULL,
    participant_id BIGINT UNSIGNED DEFAULT NULL,
    training_event_id BIGINT UNSIGNED DEFAULT NULL,
    training_registration_id BIGINT UNSIGNED DEFAULT NULL,
    assessor_user_id BIGINT UNSIGNED DEFAULT NULL,
    trainer_user_id BIGINT UNSIGNED DEFAULT NULL,
    province_id BIGINT UNSIGNED DEFAULT NULL,
    district_id BIGINT UNSIGNED DEFAULT NULL,
    facility_id BIGINT UNSIGNED DEFAULT NULL,
    status ENUM('draft', 'submitted', 'reviewed', 'approved', 'rejected') NOT NULL DEFAULT 'submitted',
    submitted_at TIMESTAMP NULL DEFAULT NULL,
    reviewed_at TIMESTAMP NULL DEFAULT NULL,
    total_score DECIMAL(8,2) DEFAULT NULL,
    percentage_score DECIMAL(5,2) DEFAULT NULL,
    outcome VARCHAR(80) DEFAULT NULL,
    reference_code VARCHAR(64) DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    created_by BIGINT UNSIGNED DEFAULT NULL,
    updated_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_assessment_attempts_template (template_id),
    KEY idx_assessment_attempts_participant (participant_id),
    KEY idx_assessment_attempts_event (training_event_id),
    KEY idx_assessment_attempts_registration (training_registration_id),
    CONSTRAINT fk_assessment_attempts_template
        FOREIGN KEY (template_id) REFERENCES assessment_templates (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_assessment_attempts_participant
        FOREIGN KEY (participant_id) REFERENCES participants (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_training_event
        FOREIGN KEY (training_event_id) REFERENCES training_events (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_registration
        FOREIGN KEY (training_registration_id) REFERENCES training_registrations (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_assessor
        FOREIGN KEY (assessor_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_trainer
        FOREIGN KEY (trainer_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_province
        FOREIGN KEY (province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_district
        FOREIGN KEY (district_id) REFERENCES districts (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_facility
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_created_by
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_assessment_attempts_updated_by
        FOREIGN KEY (updated_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE assessment_attempt_answers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    attempt_id BIGINT UNSIGNED NOT NULL,
    question_id BIGINT UNSIGNED NOT NULL,
    option_id BIGINT UNSIGNED DEFAULT NULL,
    answer_text TEXT DEFAULT NULL,
    answer_number DECIMAL(10,2) DEFAULT NULL,
    answer_boolean TINYINT(1) DEFAULT NULL,
    answer_json JSON DEFAULT NULL,
    score_awarded DECIMAL(8,2) DEFAULT NULL,
    is_correct TINYINT(1) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_assessment_attempt_answers_attempt_question (attempt_id, question_id),
    CONSTRAINT fk_assessment_attempt_answers_attempt
        FOREIGN KEY (attempt_id) REFERENCES assessment_attempts (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT fk_assessment_attempt_answers_question
        FOREIGN KEY (question_id) REFERENCES assessment_questions (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_assessment_attempt_answers_option
        FOREIGN KEY (option_id) REFERENCES assessment_question_options (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE assessment_attempt_sections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    attempt_id BIGINT UNSIGNED NOT NULL,
    section_code VARCHAR(60) NOT NULL,
    section_label VARCHAR(120) DEFAULT NULL,
    payload_json JSON NOT NULL,
    is_complete TINYINT(1) NOT NULL DEFAULT 0,
    saved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_assessment_attempt_sections_attempt_section (attempt_id, section_code),
    CONSTRAINT fk_assessment_attempt_sections_attempt
        FOREIGN KEY (attempt_id) REFERENCES assessment_attempts (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE deployment_phases (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(255) DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_deployment_phases_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE provincial_targets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    province_id BIGINT UNSIGNED NOT NULL,
    deployment_phase_id BIGINT UNSIGNED NOT NULL,
    target INT UNSIGNED NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    created_by BIGINT UNSIGNED DEFAULT NULL,
    updated_by BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_provincial_targets_province_phase (province_id, deployment_phase_id),
    KEY idx_provincial_targets_dates (province_id, start_date, end_date),
    CONSTRAINT fk_provincial_targets_province
        FOREIGN KEY (province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_provincial_targets_phase
        FOREIGN KEY (deployment_phase_id) REFERENCES deployment_phases (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_provincial_targets_created_by
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_provincial_targets_updated_by
        FOREIGN KEY (updated_by) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT chk_provincial_targets_target
        CHECK (target >= 0),
    CONSTRAINT chk_provincial_targets_dates
        CHECK (start_date <= end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE facility_deployments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    facility_id BIGINT UNSIGNED NOT NULL,
    deployment_phase_id BIGINT UNSIGNED DEFAULT NULL,
    activated_at DATE DEFAULT NULL,
    latest_tx_cur INT UNSIGNED NOT NULL DEFAULT 0,
    latest_tx_new INT UNSIGNED NOT NULL DEFAULT 0,
    network_type VARCHAR(50) NOT NULL,
    antenna_installed TINYINT(1) DEFAULT NULL,
    latency_ms INT UNSIGNED DEFAULT NULL,
    rssi_before DECIMAL(6,2) DEFAULT NULL,
    rssi_after DECIMAL(6,2) DEFAULT NULL,
    primary_ip_address VARCHAR(45) DEFAULT NULL,
    secondary_ip_address VARCHAR(45) DEFAULT NULL,
    primary_network VARCHAR(50) DEFAULT NULL,
    secondary_network VARCHAR(50) DEFAULT NULL,
    primary_phone_number VARCHAR(20) DEFAULT NULL,
    has_power_backup TINYINT(1) NOT NULL DEFAULT 0,
    carepro_accessible TINYINT(1) NOT NULL DEFAULT 0,
    legacy_searchable TINYINT(1) NOT NULL DEFAULT 0,
    legacy_uninstalled TINYINT(1) NOT NULL DEFAULT 0,
    boosting_required TINYINT(1) NOT NULL DEFAULT 0,
    status ENUM('pending', 'activated', 'completed', 'on_hold', 'cancelled') NOT NULL DEFAULT 'pending',
    submitted_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    verified_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_facility_deployments_facility (facility_id),
    KEY idx_facility_deployments_status (status),
    KEY idx_facility_deployments_activated_at (activated_at),
    CONSTRAINT fk_facility_deployments_facility
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_facility_deployments_phase
        FOREIGN KEY (deployment_phase_id) REFERENCES deployment_phases (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_facility_deployments_submitted_by
        FOREIGN KEY (submitted_by_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT fk_facility_deployments_verified_by
        FOREIGN KEY (verified_by_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT chk_facility_deployments_rssi_before
        CHECK (rssi_before IS NULL OR (rssi_before BETWEEN -150.00 AND 0.00)),
    CONSTRAINT chk_facility_deployments_rssi_after
        CHECK (rssi_after IS NULL OR (rssi_after BETWEEN -150.00 AND 0.00))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE training_validation_visits (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    province_id BIGINT UNSIGNED NOT NULL,
    district_id BIGINT UNSIGNED NOT NULL,
    facility_id BIGINT UNSIGNED NOT NULL,
    visit_date DATE NOT NULL,
    incharge_name VARCHAR(120) NOT NULL,
    incharge_contact VARCHAR(30) NOT NULL,
    incharge_email VARCHAR(150) DEFAULT NULL,
    biometrics_training TINYINT(1) NOT NULL DEFAULT 0,
    classroom_training TINYINT(1) NOT NULL DEFAULT 0,
    ojt_training TINYINT(1) NOT NULL DEFAULT 0,
    last_training_date DATE DEFAULT NULL,
    submitted_incharge_name VARCHAR(120) DEFAULT NULL,
    submitted_facility_name VARCHAR(180) DEFAULT NULL,
    total_staff INT UNSIGNED NOT NULL DEFAULT 0,
    trained_staff INT UNSIGNED NOT NULL DEFAULT 0,
    submitted_by_user_id BIGINT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_training_validation_visits_facility_date (facility_id, visit_date),
    CONSTRAINT fk_training_validation_visits_province
        FOREIGN KEY (province_id) REFERENCES provinces (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_training_validation_visits_district
        FOREIGN KEY (district_id) REFERENCES districts (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_training_validation_visits_facility
        FOREIGN KEY (facility_id) REFERENCES facilities (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_training_validation_visits_submitted_by
        FOREIGN KEY (submitted_by_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL,
    CONSTRAINT chk_training_validation_visits_counts
        CHECK (trained_staff <= total_staff)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE audit_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_user_id BIGINT UNSIGNED DEFAULT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id BIGINT UNSIGNED DEFAULT NULL,
    action VARCHAR(60) NOT NULL,
    old_values JSON DEFAULT NULL,
    new_values JSON DEFAULT NULL,
    ip_address VARCHAR(45) DEFAULT NULL,
    user_agent VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_audit_logs_entity (entity_type, entity_id),
    KEY idx_audit_logs_actor (actor_user_id),
    CONSTRAINT fk_audit_logs_actor
        FOREIGN KEY (actor_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
