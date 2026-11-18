START TRANSACTION;

DELETE option_rows
FROM assessment_question_options option_rows
INNER JOIN assessment_questions questions
    ON questions.id = option_rows.question_id
INNER JOIN assessment_templates templates
    ON templates.id = questions.template_id
WHERE templates.code = 'end_user_satisfaction';

DELETE questions
FROM assessment_questions questions
INNER JOIN assessment_templates templates
    ON templates.id = questions.template_id
WHERE templates.code = 'end_user_satisfaction';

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
    SELECT 'end_user_satisfaction' AS template_code, 1 AS sequence_no, 'How long have you been using SmartCare Pro?' AS question_text, 'single_choice' AS question_type, NULL AS max_score, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'usability_period') AS metadata
    UNION ALL SELECT 'end_user_satisfaction', 2, 'I can document care easily and efficiently.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_1')
    UNION ALL SELECT 'end_user_satisfaction', 3, 'I can find information easily and efficiently.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_2')
    UNION ALL SELECT 'end_user_satisfaction', 4, 'SmartCare Pro clearly displays information without clutter.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_3')
    UNION ALL SELECT 'end_user_satisfaction', 5, 'SmartCare Pro helps me avoid making mistakes.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_4')
    UNION ALL SELECT 'end_user_satisfaction', 6, 'SmartCare Pro helps promote better patient care.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_5')
    UNION ALL SELECT 'end_user_satisfaction', 7, 'I can complete tasks efficiently.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_6')
    UNION ALL SELECT 'end_user_satisfaction', 8, 'SmartCare Pro alerts are concise, appropriate, and helpful.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_7')
    UNION ALL SELECT 'end_user_satisfaction', 9, 'SmartCare Pro helps me provide better patient care.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_8')
    UNION ALL SELECT 'end_user_satisfaction', 10, 'Learning to use SmartCare Pro is easy.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_9')
    UNION ALL SELECT 'end_user_satisfaction', 11, 'I receive technical support whenever I need it when using SmartCare Pro.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_10')
    UNION ALL SELECT 'end_user_satisfaction', 12, 'I can see more patients because of SmartCare Pro.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_11')
    UNION ALL SELECT 'end_user_satisfaction', 13, 'I enjoy using SmartCare Pro.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_12')
    UNION ALL SELECT 'end_user_satisfaction', 14, 'I am highly satisfied with the reports I get from SmartCare Pro.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_13')
    UNION ALL SELECT 'end_user_satisfaction', 15, 'Overall, I am highly satisfied with SmartCare Pro.', 'rating', NULL, JSON_OBJECT('source', 'legacy_schiss_training', 'page', 'end_user_satisfaction', 'field', 'feedback_14')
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
    SELECT 'end_user_satisfaction' AS template_code, 1 AS sequence_no, 'less_than_1_month' AS option_value, 'Less than 1 month' AS option_label, NULL AS score_value, 0 AS is_correct, 1 AS sort_order
    UNION ALL SELECT 'end_user_satisfaction', 1, 'one_to_two_months', '1 to 2 months', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 1, 'three_to_four_months', '3 to 4 months', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 1, 'five_to_six_months', '5 to 6 months', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 1, 'more_than_6_months', 'More than 6 months', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 2, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 2, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 2, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 2, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 2, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 3, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 3, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 3, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 3, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 3, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 4, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 4, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 4, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 4, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 4, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 5, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 5, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 5, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 5, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 5, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 6, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 6, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 6, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 6, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 6, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 7, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 7, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 7, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 7, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 7, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 8, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 8, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 8, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 8, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 8, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 9, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 9, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 9, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 9, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 9, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 10, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 10, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 10, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 10, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 10, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 11, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 11, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 11, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 11, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 11, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 12, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 12, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 12, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 12, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 12, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 13, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 13, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 13, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 13, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 13, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 14, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 14, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 14, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 14, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 14, 'strongly_agree', 'Strongly Agree', NULL, 0, 5

    UNION ALL SELECT 'end_user_satisfaction', 15, 'strongly_disagree', 'Strongly Disagree', NULL, 0, 1
    UNION ALL SELECT 'end_user_satisfaction', 15, 'disagree', 'Disagree', NULL, 0, 2
    UNION ALL SELECT 'end_user_satisfaction', 15, 'neutral', 'Neither Agree nor Disagree', NULL, 0, 3
    UNION ALL SELECT 'end_user_satisfaction', 15, 'agree', 'Agree', NULL, 0, 4
    UNION ALL SELECT 'end_user_satisfaction', 15, 'strongly_agree', 'Strongly Agree', NULL, 0, 5
) AS seeded
INNER JOIN assessment_templates templates
    ON templates.code = seeded.template_code
INNER JOIN assessment_questions questions
    ON questions.template_id = templates.id
   AND questions.sequence_no = seeded.sequence_no;

COMMIT;
