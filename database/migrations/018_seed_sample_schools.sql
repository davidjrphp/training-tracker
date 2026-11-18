/*
Healthy Learners TTS - Migration 018: sample schools.

40 SAMPLE schools (4 per province) so the platform can be demonstrated end to end.
EMIS codes are prefixed with "SAMPLE-" so they are never mistaken for official
Ministry of Education EMIS numbers. Replace them with the real school master list
(System Administrator > Schools, or a bulk import) before go-live.
*/

SET NAMES utf8mb4;

INSERT INTO facilities (district_id, name, emis_code, facility_type, zone_name, ownership, is_active)
SELECT d.id, s.school_name, s.emis_code, s.school_type, s.zone_name, s.ownership, 1
FROM (
    SELECT 'Lusaka' AS province_name, 'Lusaka' AS district_name, 'Kabulonga Hill Primary School' AS school_name, 'SAMPLE-LSK-001' AS emis_code, 'Primary School' AS school_type, 'Kabulonga Zone' AS zone_name, 'Government' AS ownership
    UNION ALL SELECT 'Lusaka', 'Lusaka', 'Chawama Community Secondary School', 'SAMPLE-LSK-002', 'Secondary School', 'Chawama Zone', 'Government'
    UNION ALL SELECT 'Lusaka', 'Chongwe', 'Chongwe Riverside Primary School', 'SAMPLE-LSK-003', 'Primary School', 'Chongwe Central Zone', 'Government'
    UNION ALL SELECT 'Lusaka', 'Kafue', 'Kafue Estates Combined School', 'SAMPLE-LSK-004', 'Combined School', 'Kafue Town Zone', 'Grant-Aided'

    UNION ALL SELECT 'Southern', 'Choma', 'Choma Hilltop Primary School', 'SAMPLE-STH-001', 'Primary School', 'Choma Central Zone', 'Government'
    UNION ALL SELECT 'Southern', 'Choma', 'Mapanza Day Secondary School', 'SAMPLE-STH-002', 'Secondary School', 'Mapanza Zone', 'Grant-Aided'
    UNION ALL SELECT 'Southern', 'Livingstone', 'Maramba Valley Primary School', 'SAMPLE-STH-003', 'Primary School', 'Maramba Zone', 'Government'
    UNION ALL SELECT 'Southern', 'Monze', 'Monze Plains Community School', 'SAMPLE-STH-004', 'Community School', 'Monze East Zone', 'Community'

    UNION ALL SELECT 'Eastern', 'Chipata', 'Chipata Hills Primary School', 'SAMPLE-EST-001', 'Primary School', 'Chipata Central Zone', 'Government'
    UNION ALL SELECT 'Eastern', 'Chipata', 'Kapata Day Secondary School', 'SAMPLE-EST-002', 'Secondary School', 'Kapata Zone', 'Government'
    UNION ALL SELECT 'Eastern', 'Petauke', 'Petauke Boma Primary School', 'SAMPLE-EST-003', 'Primary School', 'Petauke Central Zone', 'Government'
    UNION ALL SELECT 'Eastern', 'Katete', 'Katete Mission Combined School', 'SAMPLE-EST-004', 'Combined School', 'Katete North Zone', 'Grant-Aided'

    UNION ALL SELECT 'Northern', 'Kasama', 'Kasama Lukashya Primary School', 'SAMPLE-NTH-001', 'Primary School', 'Lukashya Zone', 'Government'
    UNION ALL SELECT 'Northern', 'Kasama', 'Chilubula Day Secondary School', 'SAMPLE-NTH-002', 'Secondary School', 'Chilubula Zone', 'Grant-Aided'
    UNION ALL SELECT 'Northern', 'Mbala', 'Mbala Plateau Primary School', 'SAMPLE-NTH-003', 'Primary School', 'Mbala Central Zone', 'Government'
    UNION ALL SELECT 'Northern', 'Mpulungu', 'Mpulungu Lakeshore Community School', 'SAMPLE-NTH-004', 'Community School', 'Mpulungu Harbour Zone', 'Community'

    UNION ALL SELECT 'Western', 'Mongu', 'Mongu Barotse Primary School', 'SAMPLE-WST-001', 'Primary School', 'Mongu Central Zone', 'Government'
    UNION ALL SELECT 'Western', 'Mongu', 'Lealui Plains Secondary School', 'SAMPLE-WST-002', 'Secondary School', 'Lealui Zone', 'Government'
    UNION ALL SELECT 'Western', 'Kaoma', 'Kaoma Luena Primary School', 'SAMPLE-WST-003', 'Primary School', 'Kaoma Central Zone', 'Government'
    UNION ALL SELECT 'Western', 'Senanga', 'Senanga Riverbank Combined School', 'SAMPLE-WST-004', 'Combined School', 'Senanga South Zone', 'Grant-Aided'

    UNION ALL SELECT 'North-Western', 'Solwezi', 'Solwezi Kansanshi Primary School', 'SAMPLE-NWT-001', 'Primary School', 'Kansanshi Zone', 'Government'
    UNION ALL SELECT 'North-Western', 'Solwezi', 'Solwezi Day Secondary School', 'SAMPLE-NWT-002', 'Secondary School', 'Solwezi Central Zone', 'Government'
    UNION ALL SELECT 'North-Western', 'Kabompo', 'Kabompo Riverside Primary School', 'SAMPLE-NWT-003', 'Primary School', 'Kabompo Central Zone', 'Government'
    UNION ALL SELECT 'North-Western', 'Mwinilunga', 'Mwinilunga Source Community School', 'SAMPLE-NWT-004', 'Community School', 'Mwinilunga West Zone', 'Community'

    UNION ALL SELECT 'Muchinga', 'Chinsali', 'Chinsali Boma Primary School', 'SAMPLE-MCH-001', 'Primary School', 'Chinsali Central Zone', 'Government'
    UNION ALL SELECT 'Muchinga', 'Chinsali', 'Chinsali Girls Day Secondary School', 'SAMPLE-MCH-002', 'Secondary School', 'Chinsali North Zone', 'Grant-Aided'
    UNION ALL SELECT 'Muchinga', 'Mpika', 'Mpika Escarpment Primary School', 'SAMPLE-MCH-003', 'Primary School', 'Mpika Central Zone', 'Government'
    UNION ALL SELECT 'Muchinga', 'Nakonde', 'Nakonde Border Combined School', 'SAMPLE-MCH-004', 'Combined School', 'Nakonde Town Zone', 'Government'

    UNION ALL SELECT 'Central', 'Kabwe', 'Kabwe Bwacha Primary School', 'SAMPLE-CEN-001', 'Primary School', 'Bwacha Zone', 'Government'
    UNION ALL SELECT 'Central', 'Kabwe', 'Kabwe Makandanyama Secondary School', 'SAMPLE-CEN-002', 'Secondary School', 'Makandanyama Zone', 'Government'
    UNION ALL SELECT 'Central', 'Mkushi', 'Mkushi Farm Block Primary School', 'SAMPLE-CEN-003', 'Primary School', 'Mkushi Central Zone', 'Government'
    UNION ALL SELECT 'Central', 'Serenje', 'Serenje Muchinga Community School', 'SAMPLE-CEN-004', 'Community School', 'Serenje East Zone', 'Community'

    UNION ALL SELECT 'Copperbelt', 'Ndola', 'Ndola Kansenshi Primary School', 'SAMPLE-CPB-001', 'Primary School', 'Kansenshi Zone', 'Government'
    UNION ALL SELECT 'Copperbelt', 'Ndola', 'Ndola Twapia Secondary School', 'SAMPLE-CPB-002', 'Secondary School', 'Twapia Zone', 'Government'
    UNION ALL SELECT 'Copperbelt', 'Kitwe', 'Kitwe Nkana East Primary School', 'SAMPLE-CPB-003', 'Primary School', 'Nkana East Zone', 'Government'
    UNION ALL SELECT 'Copperbelt', 'Chingola', 'Chingola Nchanga Combined School', 'SAMPLE-CPB-004', 'Combined School', 'Nchanga Zone', 'Grant-Aided'

    UNION ALL SELECT 'Luapula', 'Mansa', 'Mansa Chembe Primary School', 'SAMPLE-LPL-001', 'Primary School', 'Mansa Central Zone', 'Government'
    UNION ALL SELECT 'Luapula', 'Mansa', 'Mansa Day Secondary School', 'SAMPLE-LPL-002', 'Secondary School', 'Mansa East Zone', 'Government'
    UNION ALL SELECT 'Luapula', 'Samfya', 'Samfya Bangweulu Primary School', 'SAMPLE-LPL-003', 'Primary School', 'Samfya Lakeside Zone', 'Government'
    UNION ALL SELECT 'Luapula', 'Kawambwa', 'Kawambwa Falls Community School', 'SAMPLE-LPL-004', 'Community School', 'Kawambwa North Zone', 'Community'
) AS s
INNER JOIN provinces p ON p.name = s.province_name
INNER JOIN districts d ON d.province_id = p.id AND d.name = s.district_name
ON DUPLICATE KEY UPDATE
    facility_type = VALUES(facility_type),
    zone_name = VALUES(zone_name),
    ownership = VALUES(ownership),
    is_active = 1;
