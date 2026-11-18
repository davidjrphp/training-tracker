START TRANSACTION;

INSERT INTO provinces (id, name, iso_code) VALUES
(1, 'Lusaka', NULL),
(2, 'Southern', NULL),
(3, 'Eastern', NULL),
(4, 'Northern', NULL),
(5, 'Western', NULL),
(6, 'North-Western', NULL),
(7, 'Muchinga', NULL),
(8, 'Central', NULL),
(9, 'Copperbelt', NULL),
(10, 'Luapula', NULL)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    iso_code = VALUES(iso_code),
    updated_at = CURRENT_TIMESTAMP;

INSERT INTO districts (id, province_id, name) VALUES
(1, 1, 'Lusaka'),
(2, 1, 'Rufunsa'),
(3, 1, 'Chongwe'),
(4, 1, 'Chilanga'),
(5, 1, 'Kafue'),
(6, 1, 'Luangwa'),
(7, 8, 'Kabwe'),
(8, 8, 'Chisamba'),
(9, 8, 'Mumbwa'),
(10, 8, 'Luano'),
(11, 8, 'Shibuyunji'),
(12, 8, 'Mkushi'),
(13, 8, 'Chitambo'),
(14, 8, 'Kapiri-Mposhi'),
(15, 8, 'Serenje'),
(16, 8, 'Chibombo'),
(17, 8, 'Ngabwe'),
(18, 9, 'Lufwanyama'),
(19, 9, 'Luanshya'),
(20, 9, 'Mpongwe'),
(21, 9, 'Chingola'),
(22, 9, 'Chililabombwe'),
(23, 9, 'Mufulira'),
(24, 9, 'Ndola'),
(25, 9, 'Masaiti'),
(26, 9, 'Kitwe'),
(27, 9, 'Kalulushi'),
(28, 3, 'Chipangali'),
(29, 3, 'Chipata'),
(30, 3, 'Sinda'),
(31, 3, 'Nyimba'),
(32, 3, 'Chama'),
(33, 3, 'Mambwe'),
(34, 3, 'Petauke'),
(35, 3, 'Katete'),
(36, 3, 'Lusangazi'),
(37, 3, 'Chasefu'),
(38, 3, 'Chadiza'),
(39, 3, 'Lumezi'),
(40, 3, 'Lundazi'),
(41, 3, 'Vubwi'),
(42, 3, 'Kasenengwa'),
(43, 10, 'Lunga'),
(44, 10, 'Chienge'),
(45, 10, 'Mansa'),
(46, 10, 'Mwense'),
(47, 10, 'Samfya'),
(48, 10, 'Milenge'),
(49, 10, 'Chipili'),
(50, 10, 'Nchelenge'),
(51, 10, 'Chembe'),
(52, 10, 'Mwansabombwe'),
(53, 10, 'Kawambwa'),
(54, 10, 'Chifunabuli'),
(55, 7, 'Isoka'),
(56, 7, 'Chinsali'),
(57, 7, 'Mafinga'),
(58, 7, 'Kanchibiya'),
(59, 7, 'Lavushi Manda'),
(60, 7, 'Nakonde'),
(61, 7, 'Mpika'),
(62, 7, 'Shiwang''andu'),
(63, 6, 'Kalumbila'),
(64, 6, 'Zambezi'),
(65, 6, 'Solwezi'),
(66, 6, 'Mwinilunga'),
(67, 6, 'Kasempa'),
(68, 6, 'Manyinga'),
(69, 6, 'Ikelenge'),
(70, 6, 'Mushindano'),
(71, 6, 'Mufumbwe'),
(72, 6, 'Kabompo'),
(73, 6, 'Chavuma'),
(74, 4, 'Mbala'),
(75, 4, 'Kasama'),
(76, 4, 'Luwingu'),
(77, 4, 'Nsama'),
(78, 4, 'Mpulungu'),
(79, 4, 'Lupososhi'),
(80, 4, 'Kaputa'),
(81, 4, 'Mungwi'),
(82, 4, 'Senga Hill'),
(83, 4, 'Mporokoso'),
(84, 4, 'Lunte'),
(85, 4, 'Chilubi'),
(86, 2, 'Kalomo'),
(87, 2, 'Pemba'),
(88, 2, 'Gwembe'),
(89, 2, 'Chirundu'),
(90, 2, 'Mazabuka'),
(91, 2, 'Monze'),
(92, 2, 'Livingstone'),
(93, 2, 'Sinazongwe'),
(94, 2, 'Itezhi-Tezhi'),
(95, 2, 'Namwala'),
(96, 2, 'Chikankata'),
(97, 2, 'Choma'),
(98, 2, 'Kazungula'),
(99, 2, 'Zimba'),
(100, 5, 'Nalolo'),
(101, 5, 'Luampa'),
(102, 5, 'Lukulu'),
(103, 5, 'Kalabo'),
(104, 5, 'Senanga'),
(105, 5, 'Sesheke'),
(106, 5, 'Mwandi'),
(107, 5, 'Sioma'),
(108, 5, 'Mitete'),
(109, 5, 'Kaoma'),
(110, 5, 'Shang''ombo'),
(111, 5, 'Mulobezi'),
(112, 5, 'Mongu'),
(113, 5, 'Sikongo'),
(114, 5, 'Nkeyema'),
(115, 5, 'Limulunga'),
(116, 2, 'Siavonga')
ON DUPLICATE KEY UPDATE
    province_id = VALUES(province_id),
    name = VALUES(name),
    updated_at = CURRENT_TIMESTAMP;

INSERT INTO job_titles (id, title) VALUES
(1, 'Director'),
(2, 'Startegic Information Officer'),
(3, 'Data Analyst'),
(4, 'Monitoring & Evaluation Specialist'),
(5, 'Project Manager'),
(6, 'Doctor'),
(7, 'Nurse'),
(8, 'Laboratory'),
(9, 'Pharmacy'),
(10, 'Radiology'),
(11, 'Physiotherapy'),
(12, 'Environment Health'),
(13, 'Nutritionist'),
(14, 'MOH Support Staff'),
(15, 'Clinical Officers'),
(16, 'Non-clinical Officers')
ON DUPLICATE KEY UPDATE
    title = VALUES(title),
    updated_at = CURRENT_TIMESTAMP;

INSERT INTO organizations (id, name, category, impact, importance) VALUES
(1, 'Centers for Disease Control (CDC)', 'stakeholder', 'High', 'Project sponsor. It is important that project deliverables are met'),
(2, 'MOH- Ndeke House', 'stakeholder', 'High', 'To have a comprehensive patient-based information system that can be used to collect, store, report on the aggregate data from the large patient population and provide health data reports in a timely manner at any level at facility, district, provincial and national level aimed at accurately forming health decisions and thereby positively impacting the lives of Zambia people.'),
(3, 'Development Aid from People to People (DAPP)', 'stakeholder', 'Medium', 'Working with communities to leverage Zambia''s Ministry of Health and support select facilties in promoting health interventions and services.'),
(4, 'Department of Defense (DoD)', 'stakeholder', 'High', 'Working  as part of the U.S. Government''s effort to save lives, prevent HIV infections, and accelerate progress toward achieving HIV/AIDS epidemic control'),
(5, 'USAID', 'stakeholder', 'HIGH', 'Through PEPFAR funding the project seeks to  improve the quality and reach of clinical HIV services at public health facilities across Zambia in order to reduce HIV-related deaths, illness, and transmission. The partner mostly supports facilties in the Copperbelt, Central, Northern, Muchinga, Luapula and North-western Provinces. It is very important to the partner that reports generated by SmartCare are accurate and reflective of numbers on the ground. '),
(6, 'Association of Public Health Laboratories (APHL)', 'stakeholder', 'Medium', 'Strengthening laboratory systems at government facilties'),
(7, 'Churches Health Association of Zambia (CHAZ)', 'stakeholder', 'Medium', 'Supporting Church Health Institutions to improve health service delivery and  contribute to the attainment of the national health objectives and MDGs'),
(8, 'CIDRZ Lab Innovation For Excellence (LIFE)', 'stakeholder', 'Medium', 'Improving lab hubs in Eastern, Lusaka, Southern and Western Provinces by building a strong and sustainable health system for the delivery of quality healthcare to Zambians and control of the HIV epidemic.'),
(9, 'CIDRZ PROUD Z', 'stakeholder', 'High', 'To provide Technical Assistance to the Ministry of Health by working closely with the Lusaka Provincial Health Office (LPHO) to ensure that 75% of HIV-positives are found through Index testing.'),
(10, 'CIDRZ - Department of Defense', 'stakeholder', '', ''),
(11, 'Historically Black Colleges and Universities (HBCU)', 'stakeholder', '', ''),
(12, 'ACTION HIV/RTC', 'stakeholder', 'High', 'Control the HIV epidemic in Zambia by providing biomedical prevention packages of care to those at risk, ensuring early identification of new infections, prioritising early initiation of highly effective treatment regimens, providing continuity treatment, or retaining those on treatment in care, where and building monitoring and evaluation (M&E) capacity at facility, district, hub and provincial levels'),
(13, 'Catholic Relief Services (CRS)', 'stakeholder', 'High', 'To strengthen the capacity of Faith-Based Organizations in accelerating a comprehensive and integrated approach to providing HIV/AIDS/TB/STI Care, Treatment and Prevention Services in Zambia under the President''s Emergency Plan for AIDS Relief (PEPFAR)'),
(14, 'Family Health Interantional (FHI)360', 'stakeholder', 'Medium]', ''),
(15, 'ICAP', 'stakeholder', 'Medium', 'Providing technical assistance to SPHO & WPHO in HIV/TB programs '),
(16, 'JHPIEGO', 'stakeholder', 'Medium', 'Supporting HIV services at Defense sites by 1) increasing access to and uptake of evidence-based HIV prevention interventions to prevent new infections; 2) increasing access to and uptake of high-quality HIV testing services and linkage using targeted case finding; 3) increasing access to and retention in client-centered HIV care and treatment services; '),
(17, 'Zambia Accessible Markets for Health (ZAM-Health)', 'stakeholder', 'Medium', 'To sustainably expand the availability and accessibility of high-quality health products and services in the private sector, improve health knowledge, and increase the adoption of healthy and health-seeking behaviors '),
(18, 'JSI DISCOVER', 'stakeholder', 'Medium', ''),
(19, 'JSI Supporting an AIDS Free Era', 'stakeholder', 'High', 'To reduce HIV mortality, morbidity, and transmission, while improving nutrition outcomes and family planning integration, in Central, Copperbelt, and North-Western Provinces.'),
(20, 'University of Maryland (ADVANCE Project)', 'stakeholder', 'Low', 'To help build Zambia''s capacity to assess and treat HIV/AIDS in all four CDC-supported provinces.'),
(21, 'Zambia National Public Health Institute', 'stakeholder', 'Low', 'Providing public health security through coordination of surveillance, preparedness and response by utilizing strong laboratory systems and strategic information underpinned with viable workforce in a multi-sectoral manner.'),
(22, 'Copperbelt PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(23, 'Central PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(24, 'Eastern PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(25, 'Lusaka PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(26, 'Luapula PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(27, 'Muchinga PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(28, 'Northern PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(29, 'North-Western PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(30, 'Southern PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(31, 'Western PHO', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(32, 'Smart Zambia Institute', 'stakeholder', 'Medium', 'Coordinating  and implementing information and Communication Technology(ICT) infrastructure and develop systems for the provision of electronic services to facilitate Government (G2G), Government to Business(G2B) and Government to Citizens(G2C) services in a secure and robust environment as provided in the Government Act No. 41 of 2021'),
(33, 'PACT (Zambia Integrated Health Project)', 'stakeholder', 'High', 'A patient-centric EHR with accurate reports that simplify decision making for the province '),
(34, 'IHM Southern Africa', 'stakeholder', '', '')
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    category = VALUES(category),
    impact = VALUES(impact),
    importance = VALUES(importance),
    updated_at = CURRENT_TIMESTAMP;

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
    t.id,
    q.sequence_no,
    q.question_text,
    'single_choice',
    1.00,
    1,
    1,
    JSON_OBJECT(
        'legacy_question_id', q.legacy_question_id,
        'source_table', 'questions'
    )
FROM (
    SELECT 1 AS legacy_question_id, 1 AS sequence_no, 'Which of the following is NOT found on the Search Page?' AS question_text
    UNION ALL SELECT 2, 2, 'Which of the following is NOT required to be entered when using Fullname Search?'
    UNION ALL SELECT 3, 3, 'Which task can you NOT perform on a client after searching or Registration?'
    UNION ALL SELECT 4, 4, 'I can register a client using the search page'
    UNION ALL SELECT 5, 5, 'I cannot search for a client file using their NRC Number'
    UNION ALL SELECT 6, 6, 'You can search for a client file using only 3 numbers except'
    UNION ALL SELECT 7, 7, 'Which of the following is NOT found on the Search Client Page?'
    UNION ALL SELECT 8, 8, 'It is possible to capture a client''s photo as part of client registration'
    UNION ALL SELECT 9, 9, 'The NUPN can automatically be generated?'
    UNION ALL SELECT 10, 10, 'It is not possible to customise or create service queues?'
) AS q
INNER JOIN assessment_templates t
    ON t.code = 'pre_test'
ON DUPLICATE KEY UPDATE
    question_text = VALUES(question_text),
    question_type = VALUES(question_type),
    max_score = VALUES(max_score),
    is_required = VALUES(is_required),
    is_active = VALUES(is_active),
    metadata = VALUES(metadata),
    updated_at = CURRENT_TIMESTAMP;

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
    t.id,
    q.sequence_no,
    q.question_text,
    'single_choice',
    1.00,
    1,
    1,
    JSON_OBJECT(
        'legacy_question_id', q.legacy_question_id,
        'source_table', 'questions'
    )
FROM (
    SELECT 11 AS legacy_question_id, 1 AS sequence_no, 'Which of the following is NOT found on the Search Page?' AS question_text
    UNION ALL SELECT 12, 2, 'It is not possible to customise or create service queues?'
    UNION ALL SELECT 13, 3, 'Which task can you NOT perform on a client after searching or Registration?'
    UNION ALL SELECT 14, 4, 'Which of the following is NOT required to be entered when using Full Name Search?'
    UNION ALL SELECT 15, 5, 'Which of the following is NOT found on the Search Client Page?'
    UNION ALL SELECT 16, 6, 'It is possible to capture a client''s photo as part of client registration'
    UNION ALL SELECT 17, 7, 'I can register a client using the search page'
    UNION ALL SELECT 18, 8, 'The NUPN can automatically be generated?'
    UNION ALL SELECT 19, 9, 'I cannot search for a client file using their NRC Number'
    UNION ALL SELECT 20, 10, 'You can search for a client file using only 3 numbers except'
) AS q
INNER JOIN assessment_templates t
    ON t.code = 'post_test'
ON DUPLICATE KEY UPDATE
    question_text = VALUES(question_text),
    question_type = VALUES(question_type),
    max_score = VALUES(max_score),
    is_required = VALUES(is_required),
    is_active = VALUES(is_active),
    metadata = VALUES(metadata),
    updated_at = CURRENT_TIMESTAMP;

COMMIT;
