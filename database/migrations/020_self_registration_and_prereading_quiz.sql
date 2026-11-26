/*
Healthy Learners TTS - Migration 020: learner self-registration, uploaded pre-reading
and the pre-reading quiz.

  registration_requests        learners register themselves for an open cohort that matches their
                               location; a facilitator/coordinator confirms or rejects. Confirming
                               creates the real enrolment and issues the Learner ID.
  cohort_resources             can now hold an uploaded file (url becomes optional).
  training_events              prereading_quiz_template_id + self_registration_open.
  assessment_templates.kind    new 'prereading_quiz' kind (short quiz confirming pre-reading).

Seeds a SAMPLE 5-question SHN pre-reading quiz (shn_prereading_quiz).
Idempotent: structural changes are guarded.
*/

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS hl_add_column;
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
-- Pre-reading quiz template kind
-- ---------------------------------------------------------------------------
ALTER TABLE assessment_templates
    MODIFY COLUMN kind ENUM('knowledge_test', 'trainer_evaluation', 'training_evaluation', 'prereading_quiz', 'legacy')
        NOT NULL DEFAULT 'legacy';

-- ---------------------------------------------------------------------------
-- Cohort settings
-- ---------------------------------------------------------------------------
CALL hl_add_column('training_events', 'prereading_quiz_template_id', 'BIGINT UNSIGNED DEFAULT NULL AFTER training_eval_template_id');
CALL hl_add_column('training_events', 'self_registration_open', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER self_checkin_enabled');
CALL hl_add_column('training_events', 'published_at', 'TIMESTAMP NULL DEFAULT NULL AFTER status');
CALL hl_add_fk('training_events', 'fk_training_events_prereading_quiz', 'FOREIGN KEY (prereading_quiz_template_id) REFERENCES assessment_templates (id) ON UPDATE CASCADE ON DELETE SET NULL');

-- ---------------------------------------------------------------------------
-- Uploaded pre-reading files
-- ---------------------------------------------------------------------------
ALTER TABLE cohort_resources MODIFY COLUMN url VARCHAR(1000) DEFAULT NULL;
CALL hl_add_column('cohort_resources', 'storage_path', 'VARCHAR(255) DEFAULT NULL AFTER url');
CALL hl_add_column('cohort_resources', 'original_name', 'VARCHAR(255) DEFAULT NULL AFTER storage_path');
CALL hl_add_column('cohort_resources', 'mime_type', 'VARCHAR(120) DEFAULT NULL AFTER original_name');
CALL hl_add_column('cohort_resources', 'file_size', 'BIGINT UNSIGNED DEFAULT NULL AFTER mime_type');

-- ---------------------------------------------------------------------------
-- Self-registration requests (confirmed / rejected by facilitators)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS registration_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    reference_code VARCHAR(24) NOT NULL,
    training_event_id BIGINT UNSIGNED NOT NULL,
    existing_participant_id BIGINT UNSIGNED DEFAULT NULL,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    sex ENUM('male', 'female') NOT NULL,
    nrc VARCHAR(32) NOT NULL,
    employee_number VARCHAR(40) DEFAULT NULL,
    phone VARCHAR(30) DEFAULT NULL,
    email VARCHAR(150) DEFAULT NULL,
    job_title VARCHAR(120) NOT NULL,
    highest_education VARCHAR(120) DEFAULT NULL,
    experience_band VARCHAR(50) DEFAULT NULL,
    school_id BIGINT UNSIGNED NOT NULL,
    district_id BIGINT UNSIGNED NOT NULL,
    province_id BIGINT UNSIGNED NOT NULL,
    registration_details JSON DEFAULT NULL,
    status ENUM('pending', 'confirmed', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
    reviewed_by BIGINT UNSIGNED DEFAULT NULL,
    reviewed_at TIMESTAMP NULL DEFAULT NULL,
    review_note VARCHAR(255) DEFAULT NULL,
    training_registration_id BIGINT UNSIGNED DEFAULT NULL,
    consent_given_at TIMESTAMP NULL DEFAULT NULL,
    ip_address VARCHAR(45) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_registration_requests_reference (reference_code),
    KEY idx_registration_requests_cohort_status (training_event_id, status),
    KEY idx_registration_requests_nrc (nrc),
    CONSTRAINT fk_registration_requests_event
        FOREIGN KEY (training_event_id) REFERENCES training_events (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_registration_requests_participant
        FOREIGN KEY (existing_participant_id) REFERENCES participants (id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_registration_requests_school
        FOREIGN KEY (school_id) REFERENCES facilities (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_registration_requests_reviewed_by
        FOREIGN KEY (reviewed_by) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_registration_requests_registration
        FOREIGN KEY (training_registration_id) REFERENCES training_registrations (id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- SAMPLE pre-reading quiz (5 questions, auto-graded; completion confirms pre-reading)
-- ---------------------------------------------------------------------------
START TRANSACTION;

INSERT INTO assessment_templates (code, name, category, kind, program_id, description, instructions, scoring_method, randomize_questions, is_active)
SELECT 'shn_prereading_quiz', 'SHN Pre-Reading Quiz', 'test', 'prereading_quiz', tp.id,
       'Five short questions confirming the learner has downloaded and read the pre-reading materials.',
       'Answer these five questions about the pre-reading materials. Submitting the quiz confirms your pre-reading.',
       'auto', 0, 1
FROM training_programs tp WHERE tp.code = 'shn_focal_point'
ON DUPLICATE KEY UPDATE
    name = VALUES(name), kind = VALUES(kind), program_id = VALUES(program_id), description = VALUES(description),
    instructions = VALUES(instructions), scoring_method = VALUES(scoring_method), is_active = 1;

INSERT INTO assessment_questions (template_id, sequence_no, section_label, question_text, question_type, max_score, is_required, is_active, metadata)
SELECT t.id, q.seq, q.section_label, q.question_text, q.question_type, 1.00, 1, 1, NULL
FROM (
    SELECT 1 AS seq, 'Health-promoting schools' AS section_label,
           'According to the pre-reading, what is a "health-promoting school"?' AS question_text, 'single_choice' AS question_type
    UNION ALL SELECT 2, 'WASH in schools',
           'Which of the following are part of WASH in schools? (Select all that apply)', 'multi_choice'
    UNION ALL SELECT 3, 'WASH in schools',
           'Handwashing with soap at critical times is one of the most effective ways to prevent diarrhoea and other infections.', 'boolean'
    UNION ALL SELECT 4, 'Deworming',
           'Why do schools take part in regular deworming of learners?', 'single_choice'
    UNION ALL SELECT 5, 'Role of the focal point teacher',
           'Who coordinates school health and nutrition activities at school level?', 'single_choice'
) AS q
INNER JOIN assessment_templates t ON t.code = 'shn_prereading_quiz'
ON DUPLICATE KEY UPDATE
    section_label = VALUES(section_label), question_text = VALUES(question_text),
    question_type = VALUES(question_type), is_active = 1;

INSERT INTO assessment_question_options (question_id, option_value, option_label, score_value, is_correct, sort_order)
SELECT aq.id, o.val, o.label, NULL, o.correct, o.sort_order
FROM (
    SELECT 1 AS seq, 'a' AS val, 'A school that constantly strengthens its capacity as a healthy setting for living, learning and working' AS label, 1 AS correct, 1 AS sort_order
    UNION ALL SELECT 1, 'b', 'A school that is built next to a hospital', 0, 2
    UNION ALL SELECT 1, 'c', 'A school that only teaches health as a subject', 0, 3
    UNION ALL SELECT 1, 'd', 'A school where nurses replace teachers', 0, 4
    UNION ALL SELECT 2, 'a', 'Safe drinking water', 1, 1
    UNION ALL SELECT 2, 'b', 'Clean, separate toilets/latrines for girls and boys', 1, 2
    UNION ALL SELECT 2, 'c', 'Hygiene education and handwashing with soap', 1, 3
    UNION ALL SELECT 2, 'd', 'Paying school fees on time', 0, 4
    UNION ALL SELECT 3, 'true', 'True', 1, 1
    UNION ALL SELECT 3, 'false', 'False', 0, 2
    UNION ALL SELECT 4, 'a', 'Worm infections cause anaemia, poor growth and poor concentration, which affect learning', 1, 1
    UNION ALL SELECT 4, 'b', 'Deworming prevents malaria', 0, 2
    UNION ALL SELECT 4, 'c', 'Deworming replaces school meals', 0, 3
    UNION ALL SELECT 4, 'd', 'It is only needed for learners who are visibly sick', 0, 4
    UNION ALL SELECT 5, 'a', 'The School Health Focal Point Teacher, working with the school health club and the nearest health facility', 1, 1
    UNION ALL SELECT 5, 'b', 'Only the district hospital', 0, 2
    UNION ALL SELECT 5, 'c', 'Parents, without involving the school', 0, 3
    UNION ALL SELECT 5, 'd', 'Nobody - health is not a school responsibility', 0, 4
) AS o
INNER JOIN assessment_templates t ON t.code = 'shn_prereading_quiz'
INNER JOIN assessment_questions aq ON aq.template_id = t.id AND aq.sequence_no = o.seq
ON DUPLICATE KEY UPDATE option_label = VALUES(option_label), is_correct = VALUES(is_correct), sort_order = VALUES(sort_order);

-- Existing SHN cohorts get the quiz by default.
UPDATE training_events te
INNER JOIN training_programs tp ON tp.id = te.program_id AND tp.code = 'shn_focal_point'
INNER JOIN assessment_templates t ON t.code = 'shn_prereading_quiz'
SET te.prereading_quiz_template_id = t.id
WHERE te.prereading_quiz_template_id IS NULL;

COMMIT;

DROP PROCEDURE IF EXISTS hl_add_column;
DROP PROCEDURE IF EXISTS hl_add_fk;
