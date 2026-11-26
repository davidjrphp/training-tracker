/*
Healthy Learners TTS - Migration 021: certificates are awarded in conjunction with the
Ministry of Education, so the default signatories include a Ministry official.

Only replaces the setting while it still holds the original placeholder values from
migration 017; customised signatories are left untouched. Edit names/titles in
app_settings.certificate.signatories (up to three are printed).
*/

SET NAMES utf8mb4;

UPDATE app_settings
SET setting_value = JSON_ARRAY(
        JSON_OBJECT('name', 'Authorised Signatory', 'title', 'Country Director, Healthy Learners'),
        JSON_OBJECT('name', 'Authorised Signatory', 'title', 'Ministry of Education, Republic of Zambia')
    )
WHERE setting_key = 'certificate.signatories'
  AND JSON_EXTRACT(setting_value, '$[1].title') = 'Head of Training & Capacity Building';
