START TRANSACTION;

DELETE option_rows
FROM assessment_question_options option_rows
INNER JOIN assessment_questions questions
    ON questions.id = option_rows.question_id
INNER JOIN assessment_templates templates
    ON templates.id = questions.template_id
WHERE templates.code = 'ojt_checklist';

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
    SELECT 'ojt_checklist' AS template_code, 4 AS sequence_no, '1' AS option_value, '1 - Very poor' AS option_label, NULL AS score_value, 0 AS is_correct, 1 AS sort_order
    UNION ALL SELECT 'ojt_checklist', 4, '2', '2 - Poor', NULL, 0, 2
    UNION ALL SELECT 'ojt_checklist', 4, '3', '3 - Fair', NULL, 0, 3
    UNION ALL SELECT 'ojt_checklist', 4, '4', '4 - Good', NULL, 0, 4
    UNION ALL SELECT 'ojt_checklist', 4, '5', '5 - Excellent', NULL, 0, 5
    UNION ALL SELECT 'ojt_checklist', 5, 'yes', 'Yes', NULL, 0, 1
    UNION ALL SELECT 'ojt_checklist', 5, 'no', 'No', NULL, 0, 2
    UNION ALL SELECT 'ojt_checklist', 6, '1', '1 - Very poor', NULL, 0, 1
    UNION ALL SELECT 'ojt_checklist', 6, '2', '2 - Poor', NULL, 0, 2
    UNION ALL SELECT 'ojt_checklist', 6, '3', '3 - Fair', NULL, 0, 3
    UNION ALL SELECT 'ojt_checklist', 6, '4', '4 - Good', NULL, 0, 4
    UNION ALL SELECT 'ojt_checklist', 6, '5', '5 - Excellent', NULL, 0, 5
    UNION ALL SELECT 'ojt_checklist', 7, 'yes', 'Yes', NULL, 0, 1
    UNION ALL SELECT 'ojt_checklist', 7, 'no', 'No', NULL, 0, 2
) AS seeded
INNER JOIN assessment_templates templates
    ON templates.code = seeded.template_code
INNER JOIN assessment_questions questions
    ON questions.template_id = templates.id
   AND questions.sequence_no = seeded.sequence_no;

COMMIT;
