START TRANSACTION;

DELETE option_rows
FROM assessment_question_options option_rows
INNER JOIN assessment_questions questions
    ON questions.id = option_rows.question_id
INNER JOIN assessment_templates templates
    ON templates.id = questions.template_id
WHERE templates.code = 'competence_assessment';

DELETE questions
FROM assessment_questions questions
INNER JOIN assessment_templates templates
    ON templates.id = questions.template_id
WHERE templates.code = 'competence_assessment';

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
    SELECT
        'competence_assessment' AS template_code,
        1 AS sequence_no,
        'What module is being assessed in this session?' AS question_text,
        'single_choice' AS question_type,
        NULL AS max_score,
        JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'assessment', 'field', 'module') AS metadata
    UNION ALL
    SELECT
        'competence_assessment',
        2,
        'Select the trainee competence outcome for this assessment.',
        'single_choice',
        NULL,
        JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'assessment', 'field', 'grade')
) AS seeded
INNER JOIN assessment_templates templates
    ON templates.code = seeded.template_code;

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
    seeded.option_value,
    seeded.option_label,
    seeded.score_value,
    seeded.is_correct,
    seeded.sort_order
FROM (
    SELECT 'competence_assessment' AS template_code, 1 AS sequence_no, 'Antenatal_Care_ANC_Module' AS option_value, 'Antenatal Care (ANC Module)' AS option_label, NULL AS score_value, 0 AS is_correct, 1 AS sort_order
    UNION ALL SELECT 'competence_assessment', 1, 'OPD', 'OPD', NULL, 0, 2
    UNION ALL SELECT 'competence_assessment', 1, 'Labour_and_Delivery', 'Labour and Delivery', NULL, 0, 3
    UNION ALL SELECT 'competence_assessment', 1, 'Post_Delivery_Discharge', 'Post Delivery Discharge', NULL, 0, 4
    UNION ALL SELECT 'competence_assessment', 1, 'Post_Natal_Care', 'Post Natal Care', NULL, 0, 5
    UNION ALL SELECT 'competence_assessment', 1, 'Family_Planning', 'Family Planning', NULL, 0, 6
    UNION ALL SELECT 'competence_assessment', 1, 'Search_Registration', 'Search/Registration', NULL, 0, 7
    UNION ALL SELECT 'competence_assessment', 1, 'Pharmacy', 'Pharmacy', NULL, 0, 8
    UNION ALL SELECT 'competence_assessment', 1, 'Laboratory', 'Laboratory', NULL, 0, 9
    UNION ALL SELECT 'competence_assessment', 1, 'ART', 'ART', NULL, 0, 10
    UNION ALL SELECT 'competence_assessment', 2, '1', 'Completed', NULL, 0, 1
    UNION ALL SELECT 'competence_assessment', 2, '2', 'Completed with assistance - PTS toolkit', NULL, 0, 2
    UNION ALL SELECT 'competence_assessment', 2, '3', 'Completed with assistance - HelpDesk', NULL, 0, 3
    UNION ALL SELECT 'competence_assessment', 2, '4', 'Completed with assistance - facilitator/trainer', NULL, 0, 4
    UNION ALL SELECT 'competence_assessment', 2, '5', 'Needs training', NULL, 0, 5
) AS seeded
INNER JOIN assessment_templates templates
    ON templates.code = seeded.template_code
INNER JOIN assessment_questions questions
    ON questions.template_id = templates.id
   AND questions.sequence_no = seeded.sequence_no;

COMMIT;
