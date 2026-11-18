START TRANSACTION;

SET @column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'participants'
      AND column_name = 'age_range'
);

SET @column_sql := IF(
    @column_exists > 0,
    'SELECT 1',
    'ALTER TABLE participants ADD COLUMN age_range VARCHAR(50) DEFAULT NULL AFTER sex'
);

PREPARE column_stmt FROM @column_sql;
EXECUTE column_stmt;
DEALLOCATE PREPARE column_stmt;

SET @column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'participants'
      AND column_name = 'experience_band'
);

SET @column_sql := IF(
    @column_exists > 0,
    'SELECT 1',
    'ALTER TABLE participants ADD COLUMN experience_band VARCHAR(50) DEFAULT NULL AFTER years_of_experience'
);

PREPARE column_stmt FROM @column_sql;
EXECUTE column_stmt;
DEALLOCATE PREPARE column_stmt;

SET @column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'training_registrations'
      AND column_name = 'specific_facility_name'
);

SET @column_sql := IF(
    @column_exists > 0,
    'SELECT 1',
    'ALTER TABLE training_registrations ADD COLUMN specific_facility_name VARCHAR(180) DEFAULT NULL AFTER nominated_facility_id'
);

PREPARE column_stmt FROM @column_sql;
EXECUTE column_stmt;
DEALLOCATE PREPARE column_stmt;

SET @column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'training_registrations'
      AND column_name = 'registration_date'
);

SET @column_sql := IF(
    @column_exists > 0,
    'SELECT 1',
    'ALTER TABLE training_registrations ADD COLUMN registration_date DATE DEFAULT NULL AFTER special_place'
);

PREPARE column_stmt FROM @column_sql;
EXECUTE column_stmt;
DEALLOCATE PREPARE column_stmt;

SET @column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'training_registrations'
      AND column_name = 'public_reference_code'
);

SET @column_sql := IF(
    @column_exists > 0,
    'SELECT 1',
    'ALTER TABLE training_registrations ADD COLUMN public_reference_code VARCHAR(64) DEFAULT NULL AFTER registered_by'
);

PREPARE column_stmt FROM @column_sql;
EXECUTE column_stmt;
DEALLOCATE PREPARE column_stmt;

UPDATE training_registrations
SET registration_date = DATE(created_at)
WHERE registration_date IS NULL;

UPDATE training_registrations
SET public_reference_code = CONCAT('TRN-', LPAD(id, 8, '0'))
WHERE public_reference_code IS NULL;

ALTER TABLE training_registrations
    MODIFY COLUMN registration_date DATE NOT NULL,
    MODIFY COLUMN public_reference_code VARCHAR(64) NOT NULL;

SET @public_reference_index_exists := (
    SELECT COUNT(*)
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'training_registrations'
      AND index_name = 'ux_training_registrations_public_reference_code'
);

SET @public_reference_index_sql := IF(
    @public_reference_index_exists > 0,
    'SELECT 1',
    'ALTER TABLE training_registrations ADD UNIQUE KEY ux_training_registrations_public_reference_code (public_reference_code)'
);

PREPARE public_reference_index_stmt FROM @public_reference_index_sql;
EXECUTE public_reference_index_stmt;
DEALLOCATE PREPARE public_reference_index_stmt;

DELETE option_rows
FROM assessment_question_options option_rows
INNER JOIN assessment_questions questions
    ON questions.id = option_rows.question_id
INNER JOIN assessment_templates templates
    ON templates.id = questions.template_id
WHERE templates.code IN (
    'pre_test',
    'post_test',
    'manager_pre_test',
    'manager_post_test',
    'training_evaluation'
);

INSERT INTO assessment_questions (
    template_id,
    sequence_no,
    question_text,
    question_type,
    max_score,
    is_required,
    is_active,
    metadata
)
SELECT
    templates.id,
    seeded.sequence_no,
    seeded.question_text,
    seeded.question_type,
    seeded.max_score,
    1,
    1,
    seeded.metadata
FROM (
    SELECT 'pre_test' AS template_code, 1 AS sequence_no, 'Three of the following are important patient demographics recorded during a client Registration interaction except.' AS question_text, 'single_choice' AS question_type, 1.00 AS max_score, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test') AS metadata
    UNION ALL SELECT 'pre_test', 2, 'What is the primary objective of security measures implemented in an EHR system?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 3, 'What is the primary purpose of reporting functionalities in an EHR?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 4, 'In an EHR system, what does the term "interoperability" primarily refer to?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 5, 'Which of the following features aims to enhance Clinical Decision Making?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 6, 'Which of the following EHR functionalities aims to enhance Patient Care Coordination?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 7, 'The term "Medical Encounter" refers to:', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 8, 'SmartCare Pro EHR supports customisable prescriptions.', 'boolean', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 9, 'SmartCare Pro can only be used in OPD.', 'boolean', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'pre_test', 10, 'Which of the following is NOT a benefit of a service desk for EHRs?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'pre_test')
    UNION ALL SELECT 'post_test', 1, 'Three of the following are important patient demographics recorded during a client Registration interaction except.', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 2, 'What is the primary objective of security measures implemented in an EHR system?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 3, 'What is the primary purpose of reporting functionalities in an EHR?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 4, 'In an EHR system, what does the term "interoperability" primarily refer to?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 5, 'Which of the following features aims to enhance Clinical Decision Making?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 6, 'Which of the following EHR functionalities aims to enhance Patient Care Coordination?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 7, 'The term "Medical Encounter" refers to:', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 8, 'SmartCare Pro EHR supports customisable prescriptions.', 'boolean', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 9, 'SmartCare Pro can only be used in OPD.', 'boolean', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'post_test', 10, 'Which of the following is NOT a benefit of a service desk for EHRs?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'carepro', 'step', 'post_test')
    UNION ALL SELECT 'manager_pre_test', 1, 'What is the overall goal of digital health technologies?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 2, 'Three of the following are part of the 4 Ps of digital health except which one?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 3, 'What is the difference between Digital Health and Electronic Health Records?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 4, 'As a result of having SmartCare Pro at the facility, three of the following are practical uses of it except which one?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 5, 'SmartCare Pro features follow clinical workflows in order to enhance which of the following?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 6, 'The role of the facility champions at the facility is to do which of the following?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 7, 'In addition to troubleshooting technical issues, which of the following is NOT a key responsibility of the service desk in supporting SmartCare Pro use?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_pre_test', 8, 'What is one key benefit of the digital health ecosystem?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'pre_test')
    UNION ALL SELECT 'manager_post_test', 1, 'What is the overall goal of digital health technologies?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 2, 'Three of the following are part of the 4 Ps of digital health except which one?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 3, 'What is the difference between Digital Health and Electronic Health Records?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 4, 'As a result of having SmartCare Pro at the facility, three of the following are practical uses of it except which one?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 5, 'SmartCare Pro features follow clinical workflows in order to enhance which of the following?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 6, 'The role of the facility champions at the facility is to do which of the following?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 7, 'In addition to troubleshooting technical issues, which of the following is NOT a key responsibility of the service desk in supporting SmartCare Pro use?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'manager_post_test', 8, 'What is one key benefit of the digital health ecosystem?', 'single_choice', 1.00, JSON_OBJECT('source', 'legacy_training_forms', 'question_bank', 'manager', 'step', 'post_test')
    UNION ALL SELECT 'training_evaluation', 1, 'The training objectives were clear and well communicated.', 'rating', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 2, 'The trainer explained the modules in a way that was easy to follow.', 'rating', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 3, 'The practical sessions helped me understand SmartCare Pro better.', 'rating', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 4, 'The pace of the training was appropriate for me.', 'rating', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 5, 'The venue and training setup supported learning effectively.', 'rating', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 6, 'Would you recommend this training to another health worker?', 'boolean', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 7, 'Which SmartCare Pro module do you feel most confident using after this training?', 'text', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
    UNION ALL SELECT 'training_evaluation', 8, 'What should be improved in future training sessions?', 'text', NULL, JSON_OBJECT('source', 'v2_public_training', 'section', 'evaluation')
) AS seeded
INNER JOIN assessment_templates templates
    ON templates.code = seeded.template_code
ON DUPLICATE KEY UPDATE
    question_text = VALUES(question_text),
    question_type = VALUES(question_type),
    max_score = VALUES(max_score),
    is_required = VALUES(is_required),
    is_active = VALUES(is_active),
    metadata = VALUES(metadata),
    updated_at = CURRENT_TIMESTAMP;

INSERT INTO assessment_question_options (
    question_id,
    option_value,
    option_label,
    score_value,
    is_correct,
    sort_order
)
SELECT
    questions.id,
    options.option_value,
    options.option_label,
    options.score_value,
    options.is_correct,
    options.sort_order
FROM (
    SELECT 'pre_test' AS template_code, 1 AS sequence_no, 'a' AS option_value, 'A) Marital status' AS option_label, 0.00 AS score_value, 0 AS is_correct, 1 AS sort_order
    UNION ALL SELECT 'pre_test', 1, 'b', 'B) National Registration Number', 0.00, 0, 2
    UNION ALL SELECT 'pre_test', 1, 'c', 'C) Blood pressure readings', 1.00, 1, 3
    UNION ALL SELECT 'pre_test', 1, 'd', 'D) Next of kin contact details', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 2, 'a', 'A) Monitoring patient vital signs', 0.00, 0, 1
    UNION ALL SELECT 'pre_test', 2, 'b', 'B) Ensuring access to patient data', 0.00, 0, 2
    UNION ALL SELECT 'pre_test', 2, 'c', 'C) Maintaining client confidentiality and integrity', 1.00, 1, 3
    UNION ALL SELECT 'pre_test', 2, 'd', 'D) Coordinating patient referrals', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 3, 'a', 'A) Generating patient summaries and aggregates', 1.00, 1, 1
    UNION ALL SELECT 'pre_test', 3, 'b', 'B) Coordinating medication lists', 0.00, 0, 2
    UNION ALL SELECT 'pre_test', 3, 'c', 'C) Scheduling follow-up appointments', 0.00, 0, 3
    UNION ALL SELECT 'pre_test', 3, 'd', 'D) Tracking patient demographics', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 4, 'a', 'A) Using the system in different departments', 0.00, 0, 1
    UNION ALL SELECT 'pre_test', 4, 'b', 'B) Exchanging data between different systems', 1.00, 1, 2
    UNION ALL SELECT 'pre_test', 4, 'c', 'C) Documenting clinical encounters', 0.00, 0, 3
    UNION ALL SELECT 'pre_test', 4, 'd', 'D) Ensuring data security', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 5, 'a', 'A) Patient care charts and prompts', 1.00, 1, 1
    UNION ALL SELECT 'pre_test', 5, 'b', 'B) Reports', 0.00, 0, 2
    UNION ALL SELECT 'pre_test', 5, 'c', 'C) Medical encounters', 0.00, 0, 3
    UNION ALL SELECT 'pre_test', 5, 'd', 'D) Next appointment date', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 6, 'a', 'A) Registration of a client', 0.00, 0, 1
    UNION ALL SELECT 'pre_test', 6, 'b', 'B) Referral module', 1.00, 1, 2
    UNION ALL SELECT 'pre_test', 6, 'c', 'C) Lab orders', 0.00, 0, 3
    UNION ALL SELECT 'pre_test', 6, 'd', 'D) Client medical history', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 7, 'a', 'A) A record of the patient''s medical history', 0.00, 0, 1
    UNION ALL SELECT 'pre_test', 7, 'b', 'B) An interaction between a clinician and a patient', 1.00, 1, 2
    UNION ALL SELECT 'pre_test', 7, 'c', 'C) The list of the client''s allergies', 0.00, 0, 3
    UNION ALL SELECT 'pre_test', 7, 'd', 'D) The summary of patient identification information', 0.00, 0, 4
    UNION ALL SELECT 'pre_test', 8, 'true', 'A) True', 1.00, 1, 1
    UNION ALL SELECT 'pre_test', 8, 'false', 'B) False', 0.00, 0, 2
    UNION ALL SELECT 'pre_test', 9, 'true', 'A) True', 0.00, 0, 1
    UNION ALL SELECT 'pre_test', 9, 'false', 'B) False', 1.00, 1, 2
    UNION ALL SELECT 'pre_test', 10, 'a', 'A) Issues/system challenges are fixed faster', 0.00, 0, 1
    UNION ALL SELECT 'pre_test', 10, 'b', 'B) Users are satisfied with the system', 0.00, 0, 2
    UNION ALL SELECT 'pre_test', 10, 'c', 'C) There is less system downtime', 0.00, 0, 3
    UNION ALL SELECT 'pre_test', 10, 'd', 'D) There is increased security risk', 1.00, 1, 4
    UNION ALL SELECT 'post_test', 1, 'a', 'A) Marital status', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 1, 'b', 'B) National Registration Number', 0.00, 0, 2
    UNION ALL SELECT 'post_test', 1, 'c', 'C) Blood pressure readings', 1.00, 1, 3
    UNION ALL SELECT 'post_test', 1, 'd', 'D) Next of kin contact details', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 2, 'a', 'A) Monitoring patient vital signs', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 2, 'b', 'B) Ensuring access to patient data', 0.00, 0, 2
    UNION ALL SELECT 'post_test', 2, 'c', 'C) Maintaining client confidentiality and integrity', 1.00, 1, 3
    UNION ALL SELECT 'post_test', 2, 'd', 'D) Coordinating patient referrals', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 3, 'a', 'A) Generating patient summaries and aggregates', 1.00, 1, 1
    UNION ALL SELECT 'post_test', 3, 'b', 'B) Coordinating medication lists', 0.00, 0, 2
    UNION ALL SELECT 'post_test', 3, 'c', 'C) Scheduling follow-up appointments', 0.00, 0, 3
    UNION ALL SELECT 'post_test', 3, 'd', 'D) Tracking patient demographics', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 4, 'a', 'A) Using the system in different departments', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 4, 'b', 'B) Exchanging data between different systems', 1.00, 1, 2
    UNION ALL SELECT 'post_test', 4, 'c', 'C) Documenting clinical encounters', 0.00, 0, 3
    UNION ALL SELECT 'post_test', 4, 'd', 'D) Ensuring data security', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 5, 'a', 'A) Patient care charts and prompts', 1.00, 1, 1
    UNION ALL SELECT 'post_test', 5, 'b', 'B) Reports', 0.00, 0, 2
    UNION ALL SELECT 'post_test', 5, 'c', 'C) Medical encounters', 0.00, 0, 3
    UNION ALL SELECT 'post_test', 5, 'd', 'D) Next appointment date', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 6, 'a', 'A) Registration of a client', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 6, 'b', 'B) Referral module', 1.00, 1, 2
    UNION ALL SELECT 'post_test', 6, 'c', 'C) Lab orders', 0.00, 0, 3
    UNION ALL SELECT 'post_test', 6, 'd', 'D) Client medical history', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 7, 'a', 'A) A record of the patient''s medical history', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 7, 'b', 'B) An interaction between a clinician and a patient', 1.00, 1, 2
    UNION ALL SELECT 'post_test', 7, 'c', 'C) The list of the client''s allergies', 0.00, 0, 3
    UNION ALL SELECT 'post_test', 7, 'd', 'D) The summary of patient identification information', 0.00, 0, 4
    UNION ALL SELECT 'post_test', 8, 'true', 'A) True', 1.00, 1, 1
    UNION ALL SELECT 'post_test', 8, 'false', 'B) False', 0.00, 0, 2
    UNION ALL SELECT 'post_test', 9, 'true', 'A) True', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 9, 'false', 'B) False', 1.00, 1, 2
    UNION ALL SELECT 'post_test', 10, 'a', 'A) Issues/system challenges are fixed faster', 0.00, 0, 1
    UNION ALL SELECT 'post_test', 10, 'b', 'B) Users are satisfied with the system', 0.00, 0, 2
    UNION ALL SELECT 'post_test', 10, 'c', 'C) There is less system downtime', 0.00, 0, 3
    UNION ALL SELECT 'post_test', 10, 'd', 'D) There is increased security risk', 1.00, 1, 4
    UNION ALL SELECT 'manager_pre_test', 1, 'a', 'a. To reduce the amount of paper forms used at the facility', 0.00, 0, 1
    UNION ALL SELECT 'manager_pre_test', 1, 'b', 'b. To improve the use of digital tools at facility level', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 1, 'c', 'c. To ensure that reporting is done from EHR systems', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 1, 'd', 'd. To improve patient outcomes', 1.00, 1, 4
    UNION ALL SELECT 'manager_pre_test', 2, 'a', 'a. Protective', 1.00, 1, 1
    UNION ALL SELECT 'manager_pre_test', 2, 'b', 'b. Participative', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 2, 'c', 'c. Predictive', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 2, 'd', 'd. Preventative', 0.00, 0, 4
    UNION ALL SELECT 'manager_pre_test', 3, 'a', 'a. Digital health focuses on consumer-facing tools, while EHRs are used by healthcare professionals.', 0.00, 0, 1
    UNION ALL SELECT 'manager_pre_test', 3, 'b', 'b. Electronic health records are a type of digital health specifically for HIV related health data.', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 3, 'c', 'c. Digital health is a broader term encompassing EHRs and other technologies used in healthcare.', 1.00, 1, 3
    UNION ALL SELECT 'manager_pre_test', 3, 'd', 'd. There is no difference; digital health and EHRs are synonymous terms.', 0.00, 0, 4
    UNION ALL SELECT 'manager_pre_test', 4, 'a', 'a. Action Planning', 0.00, 0, 1
    UNION ALL SELECT 'manager_pre_test', 4, 'b', 'b. Disease Surveillance', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 4, 'c', 'c. Staff Performance Assessment', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 4, 'd', 'd. Paperless Data Entry', 1.00, 1, 4
    UNION ALL SELECT 'manager_pre_test', 5, 'a', 'a. Allow clients to provide their medical history.', 0.00, 0, 1
    UNION ALL SELECT 'manager_pre_test', 5, 'b', 'b. Make work seamless for clinicians while providing the Ministry with data', 1.00, 1, 2
    UNION ALL SELECT 'manager_pre_test', 5, 'c', 'c. Enable clinicians to use facility computers.', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 5, 'd', 'd. Enable prescriptions and lab results to be entered in the system', 0.00, 0, 4
    UNION ALL SELECT 'manager_pre_test', 6, 'a', 'a. Tell all facility staff to use SmartCare Pro', 0.00, 0, 1
    UNION ALL SELECT 'manager_pre_test', 6, 'b', 'b. Ensure that the system is in use at all times', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 6, 'c', 'c. Report all system issues to the district.', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 6, 'd', 'd. Provide first line support to the facility and improve system adoption.', 1.00, 1, 4
    UNION ALL SELECT 'manager_pre_test', 7, 'a', 'a. Developing and implementing new features and functionalities for the EHR system', 1.00, 1, 1
    UNION ALL SELECT 'manager_pre_test', 7, 'b', 'b. Providing training and education support on SmartCare Pro functionalities for end users', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 7, 'c', 'c. Enhancing communication and collaboration between users and technical teams', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 7, 'd', 'd. Troubleshooting and support for technical issues', 0.00, 0, 4
    UNION ALL SELECT 'manager_pre_test', 8, 'a', 'a. Its ability to provide system updates to facilities in near-real time', 0.00, 0, 1
    UNION ALL SELECT 'manager_pre_test', 8, 'b', 'b. Its ability to simplify billing and administrative processes for hospitals.', 0.00, 0, 2
    UNION ALL SELECT 'manager_pre_test', 8, 'c', 'c. Its ability to help reduce the cost of healthcare for patients.', 0.00, 0, 3
    UNION ALL SELECT 'manager_pre_test', 8, 'd', 'd. Its ability to provide personalised health management tools', 1.00, 1, 4
    UNION ALL SELECT 'manager_post_test', 1, 'a', 'a. To reduce the amount of paper forms used at the facility', 0.00, 0, 1
    UNION ALL SELECT 'manager_post_test', 1, 'b', 'b. To improve the use of digital tools at facility level', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 1, 'c', 'c. To ensure that reporting is done from EHR systems', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 1, 'd', 'd. To improve patient outcomes', 1.00, 1, 4
    UNION ALL SELECT 'manager_post_test', 2, 'a', 'a. Protective', 1.00, 1, 1
    UNION ALL SELECT 'manager_post_test', 2, 'b', 'b. Participative', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 2, 'c', 'c. Predictive', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 2, 'd', 'd. Preventative', 0.00, 0, 4
    UNION ALL SELECT 'manager_post_test', 3, 'a', 'a. Digital health focuses on consumer-facing tools, while EHRs are used by healthcare professionals.', 0.00, 0, 1
    UNION ALL SELECT 'manager_post_test', 3, 'b', 'b. Electronic health records are a type of digital health specifically for HIV related health data.', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 3, 'c', 'c. Digital health is a broader term encompassing EHRs and other technologies used in healthcare.', 1.00, 1, 3
    UNION ALL SELECT 'manager_post_test', 3, 'd', 'd. There is no difference; digital health and EHRs are synonymous terms.', 0.00, 0, 4
    UNION ALL SELECT 'manager_post_test', 4, 'a', 'a. Action Planning', 0.00, 0, 1
    UNION ALL SELECT 'manager_post_test', 4, 'b', 'b. Disease Surveillance', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 4, 'c', 'c. Staff Performance Assessment', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 4, 'd', 'd. Paperless Data Entry', 1.00, 1, 4
    UNION ALL SELECT 'manager_post_test', 5, 'a', 'a. Allow clients to provide their medical history.', 0.00, 0, 1
    UNION ALL SELECT 'manager_post_test', 5, 'b', 'b. Make work seamless for clinicians while providing the Ministry with data', 1.00, 1, 2
    UNION ALL SELECT 'manager_post_test', 5, 'c', 'c. Enable clinicians to use facility computers.', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 5, 'd', 'd. Enable prescriptions and lab results to be entered in the system', 0.00, 0, 4
    UNION ALL SELECT 'manager_post_test', 6, 'a', 'a. Tell all facility staff to use SmartCare Pro', 0.00, 0, 1
    UNION ALL SELECT 'manager_post_test', 6, 'b', 'b. Ensure that the system is in use at all times', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 6, 'c', 'c. Report all system issues to the district.', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 6, 'd', 'd. Provide first line support to the facility and improve system adoption.', 1.00, 1, 4
    UNION ALL SELECT 'manager_post_test', 7, 'a', 'a. Developing and implementing new features and functionalities for the EHR system', 1.00, 1, 1
    UNION ALL SELECT 'manager_post_test', 7, 'b', 'b. Providing training and education support on SmartCare Pro functionalities for end users', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 7, 'c', 'c. Enhancing communication and collaboration between users and technical teams', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 7, 'd', 'd. Troubleshooting and support for technical issues', 0.00, 0, 4
    UNION ALL SELECT 'manager_post_test', 8, 'a', 'a. Its ability to provide system updates to facilities in near-real time', 0.00, 0, 1
    UNION ALL SELECT 'manager_post_test', 8, 'b', 'b. Its ability to simplify billing and administrative processes for hospitals.', 0.00, 0, 2
    UNION ALL SELECT 'manager_post_test', 8, 'c', 'c. Its ability to help reduce the cost of healthcare for patients.', 0.00, 0, 3
    UNION ALL SELECT 'manager_post_test', 8, 'd', 'd. Its ability to provide personalised health management tools', 1.00, 1, 4
    UNION ALL SELECT 'training_evaluation', 1, '1', '1 - Strongly disagree', NULL, 0, 1
    UNION ALL SELECT 'training_evaluation', 1, '2', '2 - Disagree', NULL, 0, 2
    UNION ALL SELECT 'training_evaluation', 1, '3', '3 - Neutral', NULL, 0, 3
    UNION ALL SELECT 'training_evaluation', 1, '4', '4 - Agree', NULL, 0, 4
    UNION ALL SELECT 'training_evaluation', 1, '5', '5 - Strongly agree', NULL, 0, 5
    UNION ALL SELECT 'training_evaluation', 2, '1', '1 - Strongly disagree', NULL, 0, 1
    UNION ALL SELECT 'training_evaluation', 2, '2', '2 - Disagree', NULL, 0, 2
    UNION ALL SELECT 'training_evaluation', 2, '3', '3 - Neutral', NULL, 0, 3
    UNION ALL SELECT 'training_evaluation', 2, '4', '4 - Agree', NULL, 0, 4
    UNION ALL SELECT 'training_evaluation', 2, '5', '5 - Strongly agree', NULL, 0, 5
    UNION ALL SELECT 'training_evaluation', 3, '1', '1 - Strongly disagree', NULL, 0, 1
    UNION ALL SELECT 'training_evaluation', 3, '2', '2 - Disagree', NULL, 0, 2
    UNION ALL SELECT 'training_evaluation', 3, '3', '3 - Neutral', NULL, 0, 3
    UNION ALL SELECT 'training_evaluation', 3, '4', '4 - Agree', NULL, 0, 4
    UNION ALL SELECT 'training_evaluation', 3, '5', '5 - Strongly agree', NULL, 0, 5
    UNION ALL SELECT 'training_evaluation', 4, '1', '1 - Strongly disagree', NULL, 0, 1
    UNION ALL SELECT 'training_evaluation', 4, '2', '2 - Disagree', NULL, 0, 2
    UNION ALL SELECT 'training_evaluation', 4, '3', '3 - Neutral', NULL, 0, 3
    UNION ALL SELECT 'training_evaluation', 4, '4', '4 - Agree', NULL, 0, 4
    UNION ALL SELECT 'training_evaluation', 4, '5', '5 - Strongly agree', NULL, 0, 5
    UNION ALL SELECT 'training_evaluation', 5, '1', '1 - Strongly disagree', NULL, 0, 1
    UNION ALL SELECT 'training_evaluation', 5, '2', '2 - Disagree', NULL, 0, 2
    UNION ALL SELECT 'training_evaluation', 5, '3', '3 - Neutral', NULL, 0, 3
    UNION ALL SELECT 'training_evaluation', 5, '4', '4 - Agree', NULL, 0, 4
    UNION ALL SELECT 'training_evaluation', 5, '5', '5 - Strongly agree', NULL, 0, 5
    UNION ALL SELECT 'training_evaluation', 6, 'yes', 'Yes', NULL, 0, 1
    UNION ALL SELECT 'training_evaluation', 6, 'no', 'No', NULL, 0, 2
) AS options
INNER JOIN assessment_templates templates
    ON templates.code = options.template_code
INNER JOIN assessment_questions questions
    ON questions.template_id = templates.id
   AND questions.sequence_no = options.sequence_no
ON DUPLICATE KEY UPDATE
    option_label = VALUES(option_label),
    score_value = VALUES(score_value),
    is_correct = VALUES(is_correct),
    sort_order = VALUES(sort_order);

COMMIT;
