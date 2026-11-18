START TRANSACTION;

SET @snapshot_columns := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'training_registrations'
      AND column_name IN (
        'participant_first_name',
        'participant_last_name',
        'participant_nrc',
        'participant_email',
        'participant_phone',
        'participant_sex',
        'participant_staff_category',
        'participant_role_name',
        'participant_specific_role_name',
        'participant_organization_name'
      )
);

SET @snapshot_columns_sql := IF(
    @snapshot_columns = 10,
    'SELECT 1',
    'ALTER TABLE training_registrations
        ADD COLUMN participant_first_name VARCHAR(120) DEFAULT NULL AFTER nominated_facility_id,
        ADD COLUMN participant_last_name VARCHAR(120) DEFAULT NULL AFTER participant_first_name,
        ADD COLUMN participant_nrc VARCHAR(30) DEFAULT NULL AFTER participant_last_name,
        ADD COLUMN participant_email VARCHAR(160) DEFAULT NULL AFTER participant_nrc,
        ADD COLUMN participant_phone VARCHAR(30) DEFAULT NULL AFTER participant_email,
        ADD COLUMN participant_sex VARCHAR(20) DEFAULT NULL AFTER participant_phone,
        ADD COLUMN participant_staff_category VARCHAR(120) DEFAULT NULL AFTER participant_sex,
        ADD COLUMN participant_role_name VARCHAR(120) DEFAULT NULL AFTER participant_staff_category,
        ADD COLUMN participant_specific_role_name VARCHAR(180) DEFAULT NULL AFTER participant_role_name,
        ADD COLUMN participant_organization_name VARCHAR(180) DEFAULT NULL AFTER participant_specific_role_name'
);

PREPARE snapshot_columns_stmt FROM @snapshot_columns_sql;
EXECUTE snapshot_columns_stmt;
DEALLOCATE PREPARE snapshot_columns_stmt;

UPDATE training_registrations tr
INNER JOIN participants p
    ON p.id = tr.participant_id
LEFT JOIN organizations o
    ON o.id = p.organization_id
SET tr.participant_first_name = COALESCE(tr.participant_first_name, p.first_name),
    tr.participant_last_name = COALESCE(tr.participant_last_name, p.last_name),
    tr.participant_nrc = COALESCE(tr.participant_nrc, p.nrc),
    tr.participant_email = COALESCE(tr.participant_email, p.email),
    tr.participant_phone = COALESCE(tr.participant_phone, p.phone),
    tr.participant_sex = COALESCE(tr.participant_sex, p.sex),
    tr.participant_staff_category = COALESCE(tr.participant_staff_category, p.staff_category),
    tr.participant_role_name = COALESCE(tr.participant_role_name, p.role_name),
    tr.participant_specific_role_name = COALESCE(tr.participant_specific_role_name, p.specific_role_name),
    tr.participant_organization_name = COALESCE(tr.participant_organization_name, o.name)
WHERE tr.deleted_at IS NULL;

COMMIT;
