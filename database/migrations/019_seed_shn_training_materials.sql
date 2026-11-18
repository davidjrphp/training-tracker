/*
Healthy Learners TTS - Migration 019: SAMPLE training materials.

Programme : School Health & Nutrition (SHN) - Focal Point Teacher Training (5 days)
Templates : shn_pre_test            - 15-item baseline knowledge test (auto-graded)
            shn_post_test           - 15-item parallel summative test (auto-graded)
            hl_trainer_evaluation   - per-facilitator evaluation (Likert, stars, open text)
            hl_training_evaluation  - programme evaluation (Likert, stars, choice, open text)

These materials are illustrative placeholders written for the MVP. Replace or edit them
through the Assessment Builder once the official Healthy Learners curriculum is available.
A human-readable answer key lives in docs/training-materials/.

Idempotent: rows are upserted on their natural keys.
*/

SET NAMES utf8mb4;

START TRANSACTION;

INSERT INTO training_programs (code, name, category, description, default_days, default_contact_hours, is_active) VALUES
    ('shn_focal_point', 'School Health & Nutrition: Focal Point Teacher Training', 'School Health & Nutrition',
     'Equips School Health Focal Point Teachers to plan and run school health and nutrition activities: WASH and personal hygiene, nutrition, deworming, health screening and referral, first aid, menstrual health and disease prevention.',
     5, 30.0, 1),
    ('shn_head_teacher_orientation', 'SHN Orientation for School Leaders', 'School Health & Nutrition',
     'One-day orientation for head teachers and deputies on leading and resourcing the school health and nutrition programme.',
     1, 6.0, 1)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    category = VALUES(category),
    description = VALUES(description),
    default_days = VALUES(default_days),
    default_contact_hours = VALUES(default_contact_hours),
    is_active = 1;

INSERT INTO assessment_templates (code, name, category, kind, program_id, description, instructions, scoring_method, randomize_questions, is_active)
SELECT seeded.code, seeded.name, seeded.category, seeded.kind, tp.id, seeded.description, seeded.instructions, seeded.scoring_method, seeded.randomize_questions, 1
FROM (
    SELECT 'shn_pre_test' AS code, 'SHN Focal Point Teacher - Pre-Test' AS name, 'test' AS category, 'knowledge_test' AS kind,
           'Baseline knowledge test taken before Day 1 instruction begins.' AS description,
           'Answer every question on your own. This test measures what you already know - it does not affect your certificate.' AS instructions,
           'auto' AS scoring_method, 1 AS randomize_questions
    UNION ALL SELECT 'shn_post_test', 'SHN Focal Point Teacher - Post-Test', 'test', 'knowledge_test',
           'Summative knowledge test taken on the final day of training.',
           'Answer every question on your own. You need the pass mark set for your cohort to unlock the evaluations and your certificate.',
           'auto', 1
    UNION ALL SELECT 'hl_trainer_evaluation', 'Trainer Evaluation', 'evaluation', 'trainer_evaluation',
           'Rates an individual facilitator on communication, subject mastery, time management and learner engagement.',
           'Your answers are anonymous. Facilitators only ever see combined results from the whole cohort.',
           'none', 0
    UNION ALL SELECT 'hl_training_evaluation', 'Training Evaluation', 'evaluation', 'training_evaluation',
           'Rates curriculum clarity, relevance to school duties, materials, venue/logistics and overall satisfaction.',
           'Your answers are anonymous and help Healthy Learners improve future trainings.',
           'none', 0
) AS seeded
LEFT JOIN training_programs tp ON tp.code = 'shn_focal_point'
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    category = VALUES(category),
    kind = VALUES(kind),
    program_id = VALUES(program_id),
    description = VALUES(description),
    instructions = VALUES(instructions),
    scoring_method = VALUES(scoring_method),
    randomize_questions = VALUES(randomize_questions),
    is_active = 1;

-- ---------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------
INSERT INTO assessment_questions (template_id, sequence_no, section_label, question_text, question_type, max_score, is_required, is_active, metadata)
SELECT t.id, q.seq, q.section_label, q.question_text, q.question_type, q.max_score, q.is_required, 1, q.metadata
FROM (
    -- ===================== PRE-TEST =====================
    SELECT 'shn_pre_test' AS code, 1 AS seq, 'Role of the focal point teacher' AS section_label,
           'What is the main role of a School Health Focal Point Teacher?' AS question_text,
           'single_choice' AS question_type, 1.00 AS max_score, 1 AS is_required, NULL AS metadata
    UNION ALL SELECT 'shn_pre_test', 2, 'WASH & personal hygiene',
           'Which of the following are critical times for learners to wash their hands with soap? (Select all that apply)',
           'multi_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 3, 'WASH & personal hygiene',
           'Washing hands with water alone removes germs as effectively as washing with soap.',
           'boolean', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 4, 'Nutrition',
           'A balanced school meal should include:',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 5, 'Nutrition',
           'A lack of which nutrient is the most common cause of anaemia in school-age children?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 6, 'Deworming',
           'Which medicine is most commonly used in school deworming programmes for intestinal worms?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 7, 'Deworming',
           'Deworming tablets should only be given to learners who already show signs of having worms.',
           'boolean', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 8, 'First aid',
           'A learner has a nosebleed. What is the correct first aid?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 9, 'First aid',
           'What is the correct first aid for a minor burn?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 10, 'Health screening & referral',
           'Which of the following classroom observations may indicate that a learner has a vision problem? (Select all that apply)',
           'multi_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 11, 'Health screening & referral',
           'A health problem is identified during school health screening. What should the focal point teacher do?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 12, 'Menstrual health & hygiene',
           'Menstruation is a normal biological process, and girls should be supported to stay in school during their periods.',
           'boolean', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 13, 'Disease prevention',
           'What is the most effective way for learners to prevent malaria?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 14, 'Disease prevention',
           'Oral Rehydration Solution (ORS) is mainly used to:',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_pre_test', 15, 'WASH & personal hygiene',
           'What does the abbreviation "WASH" stand for?',
           'short_answer', 1.00, 1,
           JSON_OBJECT('accepted_answers', JSON_ARRAY('water sanitation and hygiene', 'water sanitation hygiene', 'water and sanitation and hygiene'))

    -- ===================== POST-TEST =====================
    UNION ALL SELECT 'shn_post_test', 1, 'Role of the focal point teacher',
           'Which of the following is a responsibility of the School Health Focal Point Teacher?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 2, 'WASH & personal hygiene',
           'Which of the following help prevent diarrhoeal diseases at school? (Select all that apply)',
           'multi_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 3, 'WASH & personal hygiene',
           'A "tippy-tap" is a low-cost handwashing station that a school can build from locally available materials.',
           'boolean', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 4, 'Nutrition',
           'Which food group mainly helps the body to grow and repair tissues?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 5, 'Nutrition',
           'Which of the following is a common sign of anaemia in a learner?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 6, 'Deworming',
           'Why are school-age children dewormed regularly?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 7, 'Deworming',
           'Learners can get bilharzia (schistosomiasis) by swimming or bathing in infected rivers, streams or dams.',
           'boolean', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 8, 'First aid',
           'A learner faints during assembly. What should you do first?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 9, 'First aid',
           'A learner is choking and cannot speak, cough or breathe. What should you do?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 10, 'Health screening & referral',
           'Which of the following may indicate that a learner has a hearing problem? (Select all that apply)',
           'multi_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 11, 'Health screening & referral',
           'Which sequence correctly describes the school referral process?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 12, 'Menstrual health & hygiene',
           'Providing private, clean toilets with water and a way to dispose of sanitary materials helps girls manage menstruation at school.',
           'boolean', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 13, 'Disease prevention',
           'Which of the following are common symptoms of malaria in a learner?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 14, 'Disease prevention',
           'How should ORS be prepared?',
           'single_choice', 1.00, 1, NULL
    UNION ALL SELECT 'shn_post_test', 15, 'Deworming',
           'Name the medicine given to learners to treat bilharzia (schistosomiasis) during school deworming.',
           'short_answer', 1.00, 1,
           JSON_OBJECT('accepted_answers', JSON_ARRAY('praziquantel', 'praziquantal', 'praziquantel tablets'))

    -- ===================== TRAINER EVALUATION =====================
    UNION ALL SELECT 'hl_trainer_evaluation', 1, 'Communication', 'The facilitator explained concepts clearly.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 2, 'Communication', 'The facilitator used language and examples relevant to my school context.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 3, 'Subject mastery', 'The facilitator demonstrated strong knowledge of school health and nutrition topics.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 4, 'Subject mastery', 'The facilitator answered questions accurately and confidently.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 5, 'Time management', 'Sessions started and ended on time.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 6, 'Time management', 'Enough time was given for practice and discussion.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 7, 'Learner engagement', 'The facilitator encouraged every participant to take part.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 8, 'Learner engagement', 'Practical demonstrations and role plays were used effectively.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 9, 'Overall', 'Overall, how would you rate this facilitator?', 'stars', NULL, 1, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 10, 'Comments', 'What did this facilitator do especially well?', 'text', NULL, 0, NULL
    UNION ALL SELECT 'hl_trainer_evaluation', 11, 'Comments', 'What could this facilitator do better?', 'text', NULL, 0, NULL

    -- ===================== TRAINING EVALUATION =====================
    UNION ALL SELECT 'hl_training_evaluation', 1, 'Curriculum clarity', 'The training objectives were clearly explained.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 2, 'Curriculum clarity', 'The content was well organised and easy to follow.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 3, 'Relevance to field duties', 'The training is relevant to my duties at school.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 4, 'Relevance to field duties', 'I feel confident to apply what I learnt in my school.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 5, 'Training materials', 'The training materials (manual, handouts, pre-reading) were useful.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 6, 'Venue & logistics', 'The venue was comfortable and suitable for learning.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 7, 'Venue & logistics', 'Logistics (communication, transport, meals) were well organised.', 'likert', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 8, 'Overall satisfaction', 'Overall, how satisfied are you with this training?', 'stars', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 9, 'Overall satisfaction', 'Would you recommend this training to a colleague?', 'single_choice', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 10, 'Overall satisfaction', 'Which modules were most useful to you? (Select all that apply)', 'multi_choice', NULL, 0, NULL
    UNION ALL SELECT 'hl_training_evaluation', 11, 'Open feedback', 'Name one thing you will put into practice at your school in the next 30 days.', 'text', NULL, 1, NULL
    UNION ALL SELECT 'hl_training_evaluation', 12, 'Open feedback', 'Any other suggestions to improve this training?', 'text', NULL, 0, NULL
) AS q
INNER JOIN assessment_templates t ON t.code = q.code
ON DUPLICATE KEY UPDATE
    section_label = VALUES(section_label),
    question_text = VALUES(question_text),
    question_type = VALUES(question_type),
    max_score = VALUES(max_score),
    is_required = VALUES(is_required),
    is_active = 1,
    metadata = VALUES(metadata);

-- ---------------------------------------------------------------------------
-- Options (is_correct = 1 marks the answer key)
-- ---------------------------------------------------------------------------
INSERT INTO assessment_question_options (question_id, option_value, option_label, score_value, is_correct, sort_order)
SELECT aq.id, o.val, o.label, NULL, o.correct, o.sort_order
FROM (
    -- PRE-TEST
    SELECT 'shn_pre_test' AS code, 1 AS seq, 'a' AS val, 'Treat sick learners at school with prescription medicines' AS label, 0 AS correct, 1 AS sort_order
    UNION ALL SELECT 'shn_pre_test', 1, 'b', 'Coordinate school health and nutrition activities and link the school with the nearest health facility', 1, 2
    UNION ALL SELECT 'shn_pre_test', 1, 'c', 'Replace the nurse at the local health centre', 0, 3
    UNION ALL SELECT 'shn_pre_test', 1, 'd', 'Collect money from parents for health activities', 0, 4

    UNION ALL SELECT 'shn_pre_test', 2, 'a', 'After using the toilet', 1, 1
    UNION ALL SELECT 'shn_pre_test', 2, 'b', 'Before eating', 1, 2
    UNION ALL SELECT 'shn_pre_test', 2, 'c', 'Before preparing or serving food', 1, 3
    UNION ALL SELECT 'shn_pre_test', 2, 'd', 'After reading a library book', 0, 4

    UNION ALL SELECT 'shn_pre_test', 3, 'true', 'True', 0, 1
    UNION ALL SELECT 'shn_pre_test', 3, 'false', 'False', 1, 2

    UNION ALL SELECT 'shn_pre_test', 4, 'a', 'Only nshima, because it gives the most energy', 0, 1
    UNION ALL SELECT 'shn_pre_test', 4, 'b', 'Foods from several food groups: energy-giving, body-building and protective foods', 1, 2
    UNION ALL SELECT 'shn_pre_test', 4, 'c', 'Sweets and soft drinks to keep learners active', 0, 3
    UNION ALL SELECT 'shn_pre_test', 4, 'd', 'Fruit only', 0, 4

    UNION ALL SELECT 'shn_pre_test', 5, 'a', 'Iron', 1, 1
    UNION ALL SELECT 'shn_pre_test', 5, 'b', 'Calcium', 0, 2
    UNION ALL SELECT 'shn_pre_test', 5, 'c', 'Vitamin D', 0, 3
    UNION ALL SELECT 'shn_pre_test', 5, 'd', 'Fibre', 0, 4

    UNION ALL SELECT 'shn_pre_test', 6, 'a', 'Paracetamol', 0, 1
    UNION ALL SELECT 'shn_pre_test', 6, 'b', 'Albendazole', 1, 2
    UNION ALL SELECT 'shn_pre_test', 6, 'c', 'Amoxicillin', 0, 3
    UNION ALL SELECT 'shn_pre_test', 6, 'd', 'Oral Rehydration Solution (ORS)', 0, 4

    UNION ALL SELECT 'shn_pre_test', 7, 'true', 'True', 0, 1
    UNION ALL SELECT 'shn_pre_test', 7, 'false', 'False', 1, 2

    UNION ALL SELECT 'shn_pre_test', 8, 'a', 'Tilt the head backwards so the blood does not drip', 0, 1
    UNION ALL SELECT 'shn_pre_test', 8, 'b', 'Sit the learner up, lean them slightly forward and pinch the soft part of the nose for about 10 minutes', 1, 2
    UNION ALL SELECT 'shn_pre_test', 8, 'c', 'Make the learner lie flat on their back', 0, 3
    UNION ALL SELECT 'shn_pre_test', 8, 'd', 'Push cotton wool deep into the nostril', 0, 4

    UNION ALL SELECT 'shn_pre_test', 9, 'a', 'Cool the burn under clean running water for about 20 minutes', 1, 1
    UNION ALL SELECT 'shn_pre_test', 9, 'b', 'Apply butter, cooking oil or toothpaste', 0, 2
    UNION ALL SELECT 'shn_pre_test', 9, 'c', 'Burst any blisters to release the heat', 0, 3
    UNION ALL SELECT 'shn_pre_test', 9, 'd', 'Cover it tightly with a cotton cloth', 0, 4

    UNION ALL SELECT 'shn_pre_test', 10, 'a', 'Holds books very close to the face', 1, 1
    UNION ALL SELECT 'shn_pre_test', 10, 'b', 'Squints when reading from the chalkboard', 1, 2
    UNION ALL SELECT 'shn_pre_test', 10, 'c', 'Often rubs the eyes or complains of headaches', 1, 3
    UNION ALL SELECT 'shn_pre_test', 10, 'd', 'Finishes class work before others', 0, 4

    UNION ALL SELECT 'shn_pre_test', 11, 'a', 'Diagnose the problem and give medicine from the school first aid box', 0, 1
    UNION ALL SELECT 'shn_pre_test', 11, 'b', 'Record it, inform the parent or guardian and refer the learner to the nearest health facility', 1, 2
    UNION ALL SELECT 'shn_pre_test', 11, 'c', 'Do nothing unless the learner complains', 0, 3
    UNION ALL SELECT 'shn_pre_test', 11, 'd', 'Send the learner home until they are better', 0, 4

    UNION ALL SELECT 'shn_pre_test', 12, 'true', 'True', 1, 1
    UNION ALL SELECT 'shn_pre_test', 12, 'false', 'False', 0, 2

    UNION ALL SELECT 'shn_pre_test', 13, 'a', 'Sleeping under an insecticide-treated mosquito net every night', 1, 1
    UNION ALL SELECT 'shn_pre_test', 13, 'b', 'Drinking boiled water', 0, 2
    UNION ALL SELECT 'shn_pre_test', 13, 'c', 'Washing hands with soap', 0, 3
    UNION ALL SELECT 'shn_pre_test', 13, 'd', 'Eating more fruit', 0, 4

    UNION ALL SELECT 'shn_pre_test', 14, 'a', 'Treat dehydration caused by diarrhoea', 1, 1
    UNION ALL SELECT 'shn_pre_test', 14, 'b', 'Cure malaria', 0, 2
    UNION ALL SELECT 'shn_pre_test', 14, 'c', 'Relieve headaches', 0, 3
    UNION ALL SELECT 'shn_pre_test', 14, 'd', 'Prevent intestinal worms', 0, 4

    -- POST-TEST
    UNION ALL SELECT 'shn_post_test', 1, 'a', 'Prescribing antibiotics to learners', 0, 1
    UNION ALL SELECT 'shn_post_test', 1, 'b', 'Planning SHN activities with the school health club and keeping school health records', 1, 2
    UNION ALL SELECT 'shn_post_test', 1, 'c', 'Giving vaccinations without health workers', 0, 3
    UNION ALL SELECT 'shn_post_test', 1, 'd', 'Running the school tuck shop', 0, 4

    UNION ALL SELECT 'shn_post_test', 2, 'a', 'Providing safe drinking water', 1, 1
    UNION ALL SELECT 'shn_post_test', 2, 'b', 'Handwashing stations with soap next to the toilets', 1, 2
    UNION ALL SELECT 'shn_post_test', 2, 'c', 'Clean, well-maintained latrines', 1, 3
    UNION ALL SELECT 'shn_post_test', 2, 'd', 'Learners sharing one drinking cup', 0, 4

    UNION ALL SELECT 'shn_post_test', 3, 'true', 'True', 1, 1
    UNION ALL SELECT 'shn_post_test', 3, 'false', 'False', 0, 2

    UNION ALL SELECT 'shn_post_test', 4, 'a', 'Body-building foods such as beans, kapenta, eggs and groundnuts', 1, 1
    UNION ALL SELECT 'shn_post_test', 4, 'b', 'Energy-giving foods such as nshima and cassava', 0, 2
    UNION ALL SELECT 'shn_post_test', 4, 'c', 'Fats and oils', 0, 3
    UNION ALL SELECT 'shn_post_test', 4, 'd', 'Sugary drinks', 0, 4

    UNION ALL SELECT 'shn_post_test', 5, 'a', 'Pale palms and inner eyelids, tiredness and poor concentration', 1, 1
    UNION ALL SELECT 'shn_post_test', 5, 'b', 'A runny nose and sneezing', 0, 2
    UNION ALL SELECT 'shn_post_test', 5, 'c', 'An itchy skin rash', 0, 3
    UNION ALL SELECT 'shn_post_test', 5, 'd', 'Toothache', 0, 4

    UNION ALL SELECT 'shn_post_test', 6, 'a', 'Worm infections can cause anaemia, poor growth and poor concentration in class', 1, 1
    UNION ALL SELECT 'shn_post_test', 6, 'b', 'Deworming prevents malaria', 0, 2
    UNION ALL SELECT 'shn_post_test', 6, 'c', 'Deworming cures colds and flu', 0, 3
    UNION ALL SELECT 'shn_post_test', 6, 'd', 'Deworming replaces the need for school meals', 0, 4

    UNION ALL SELECT 'shn_post_test', 7, 'true', 'True', 1, 1
    UNION ALL SELECT 'shn_post_test', 7, 'false', 'False', 0, 2

    UNION ALL SELECT 'shn_post_test', 8, 'a', 'Lay the learner down, raise their legs and make sure they get fresh air', 1, 1
    UNION ALL SELECT 'shn_post_test', 8, 'b', 'Pour water into their mouth while they are unconscious', 0, 2
    UNION ALL SELECT 'shn_post_test', 8, 'c', 'Shake the learner hard to wake them', 0, 3
    UNION ALL SELECT 'shn_post_test', 8, 'd', 'Ask other learners to crowd around and fan them', 0, 4

    UNION ALL SELECT 'shn_post_test', 9, 'a', 'Give up to five firm back blows, then up to five abdominal thrusts, and repeat while calling for help', 1, 1
    UNION ALL SELECT 'shn_post_test', 9, 'b', 'Give the learner a glass of water', 0, 2
    UNION ALL SELECT 'shn_post_test', 9, 'c', 'Wait for the object to pass on its own', 0, 3
    UNION ALL SELECT 'shn_post_test', 9, 'd', 'Lie the learner on their back and leave them to rest', 0, 4

    UNION ALL SELECT 'shn_post_test', 10, 'a', 'Often asks for instructions to be repeated', 1, 1
    UNION ALL SELECT 'shn_post_test', 10, 'b', 'Turns one ear towards the speaker', 1, 2
    UNION ALL SELECT 'shn_post_test', 10, 'c', 'Speaks unusually loudly', 1, 3
    UNION ALL SELECT 'shn_post_test', 10, 'd', 'Has very neat handwriting', 0, 4

    UNION ALL SELECT 'shn_post_test', 11, 'a', 'Identify -> record in the school health register -> inform the parent/guardian and refer with a referral note -> follow up on the outcome', 1, 1
    UNION ALL SELECT 'shn_post_test', 11, 'b', 'Refer -> identify -> follow up -> record', 0, 2
    UNION ALL SELECT 'shn_post_test', 11, 'c', 'Identify -> treat at school -> record', 0, 3
    UNION ALL SELECT 'shn_post_test', 11, 'd', 'Inform parents -> wait until the end of term -> record', 0, 4

    UNION ALL SELECT 'shn_post_test', 12, 'true', 'True', 1, 1
    UNION ALL SELECT 'shn_post_test', 12, 'false', 'False', 0, 2

    UNION ALL SELECT 'shn_post_test', 13, 'a', 'Fever, chills, headache and body pains', 1, 1
    UNION ALL SELECT 'shn_post_test', 13, 'b', 'An itchy rash only', 0, 2
    UNION ALL SELECT 'shn_post_test', 13, 'c', 'Itchy, watery eyes', 0, 3
    UNION ALL SELECT 'shn_post_test', 13, 'd', 'Toothache', 0, 4

    UNION ALL SELECT 'shn_post_test', 14, 'a', 'Mix one sachet with the amount of clean, safe water stated on the packet (usually 1 litre)', 1, 1
    UNION ALL SELECT 'shn_post_test', 14, 'b', 'Mix the sachet with a soft drink to improve the taste', 0, 2
    UNION ALL SELECT 'shn_post_test', 14, 'c', 'Use half the water so the solution is stronger', 0, 3
    UNION ALL SELECT 'shn_post_test', 14, 'd', 'Add extra sugar and salt to the sachet', 0, 4

    -- TRAINING EVALUATION choice questions
    UNION ALL SELECT 'hl_training_evaluation', 9, 'yes', 'Yes', 0, 1
    UNION ALL SELECT 'hl_training_evaluation', 9, 'maybe', 'Maybe', 0, 2
    UNION ALL SELECT 'hl_training_evaluation', 9, 'no', 'No', 0, 3
    UNION ALL SELECT 'hl_training_evaluation', 10, 'wash', 'WASH & personal hygiene', 0, 1
    UNION ALL SELECT 'hl_training_evaluation', 10, 'nutrition', 'Nutrition & school feeding', 0, 2
    UNION ALL SELECT 'hl_training_evaluation', 10, 'deworming', 'Deworming', 0, 3
    UNION ALL SELECT 'hl_training_evaluation', 10, 'screening', 'Health screening & referral', 0, 4
    UNION ALL SELECT 'hl_training_evaluation', 10, 'first_aid', 'First aid', 0, 5
    UNION ALL SELECT 'hl_training_evaluation', 10, 'mhm', 'Menstrual health & hygiene', 0, 6
    UNION ALL SELECT 'hl_training_evaluation', 10, 'disease_prevention', 'Disease prevention (malaria, diarrhoea)', 0, 7
) AS o
INNER JOIN assessment_templates t ON t.code = o.code
INNER JOIN assessment_questions aq ON aq.template_id = t.id AND aq.sequence_no = o.seq
ON DUPLICATE KEY UPDATE
    option_label = VALUES(option_label),
    is_correct = VALUES(is_correct),
    sort_order = VALUES(sort_order);

-- Likert (1-5) and star-rating (1-5) scales for every evaluation question of those types.
INSERT INTO assessment_question_options (question_id, option_value, option_label, score_value, is_correct, sort_order)
SELECT aq.id, scale.val,
       CASE aq.question_type WHEN 'likert' THEN scale.likert_label ELSE scale.star_label END,
       scale.score, 0, scale.sort_order
FROM assessment_questions aq
INNER JOIN assessment_templates t ON t.id = aq.template_id
CROSS JOIN (
    SELECT '1' AS val, 'Strongly disagree' AS likert_label, '1 star' AS star_label, 1.00 AS score, 1 AS sort_order
    UNION ALL SELECT '2', 'Disagree', '2 stars', 2.00, 2
    UNION ALL SELECT '3', 'Neutral', '3 stars', 3.00, 3
    UNION ALL SELECT '4', 'Agree', '4 stars', 4.00, 4
    UNION ALL SELECT '5', 'Strongly agree', '5 stars', 5.00, 5
) AS scale
WHERE t.code IN ('hl_trainer_evaluation', 'hl_training_evaluation')
  AND aq.question_type IN ('likert', 'stars')
ON DUPLICATE KEY UPDATE
    option_label = VALUES(option_label),
    score_value = VALUES(score_value),
    sort_order = VALUES(sort_order);

COMMIT;
