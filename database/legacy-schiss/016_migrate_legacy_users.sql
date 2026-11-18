/*
Consolidate legacy SCHISS user accounts into the v2 users table.

Assumptions:
- Run this while connected to the target database: schiss_training_v2.
- The legacy database exists on the same MySQL server as: schiss_training.
- Legacy login tables are: schiss_training.users, schiss_training.trainers, schiss_training.itsm_users.
- Legacy passwords were created with PHP password_hash(), so the hashes can be preserved.

The migration is intentionally traceable:
- legacy_user_migration_map records every imported source row and its new v2 users.id.
- legacy_user_migration_issues records generated fallback emails/usernames and unresolved references.
*/

START TRANSACTION;

SET @legacy_schema := 'schiss_training';
SET @target_schema := DATABASE();
SET @disabled_password_hash := '$2y$12$8Me2iGSSgw6FHIfWSMKZSOads4z7ODfA87W74yph4Bj9AJCrsdT1G';

SET @users_trainer_type_column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'users'
      AND column_name = 'trainer_type'
);

SET @users_trainer_type_column_sql := IF(
    @users_trainer_type_column_exists > 0,
    'SELECT 1',
    'ALTER TABLE users ADD COLUMN trainer_type ENUM(''champion'', ''facility_trainer'') DEFAULT NULL AFTER phone'
);

PREPARE users_trainer_type_column_stmt FROM @users_trainer_type_column_sql;
EXECUTE users_trainer_type_column_stmt;
DEALLOCATE PREPARE users_trainer_type_column_stmt;

CREATE TABLE IF NOT EXISTS legacy_user_migration_map (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    legacy_schema_name VARCHAR(80) NOT NULL,
    legacy_table_name VARCHAR(80) NOT NULL,
    legacy_id BIGINT UNSIGNED NOT NULL,
    new_user_id BIGINT UNSIGNED NOT NULL,
    migrated_role_code VARCHAR(50) NOT NULL,
    legacy_username VARCHAR(150) DEFAULT NULL,
    migrated_username VARCHAR(150) NOT NULL,
    migrated_email VARCHAR(180) NOT NULL,
    legacy_supervisor_id BIGINT UNSIGNED DEFAULT NULL,
    migrated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_legacy_user_migration_source (legacy_schema_name, legacy_table_name, legacy_id),
    UNIQUE KEY ux_legacy_user_migration_user (new_user_id),
    KEY idx_legacy_user_migration_role (migrated_role_code),
    CONSTRAINT fk_legacy_user_migration_user
        FOREIGN KEY (new_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS legacy_user_migration_issues (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    legacy_schema_name VARCHAR(80) NOT NULL,
    legacy_table_name VARCHAR(80) NOT NULL,
    legacy_id BIGINT UNSIGNED NOT NULL,
    issue_code VARCHAR(80) NOT NULL,
    issue_detail VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_legacy_user_migration_issue (legacy_schema_name, legacy_table_name, legacy_id, issue_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

DROP TEMPORARY TABLE IF EXISTS legacy_user_import_stage;
CREATE TEMPORARY TABLE legacy_user_import_stage (
    source_table VARCHAR(80) NOT NULL,
    legacy_id BIGINT UNSIGNED NOT NULL,
    role_code VARCHAR(50) NOT NULL,
    first_name VARCHAR(120) DEFAULT NULL,
    last_name VARCHAR(120) DEFAULT NULL,
    username VARCHAR(150) DEFAULT NULL,
    email VARCHAR(180) DEFAULT NULL,
    phone VARCHAR(50) DEFAULT NULL,
    password_hash VARCHAR(255) DEFAULT NULL,
    account_status VARCHAR(30) NOT NULL DEFAULT 'disabled',
    legacy_job_title_id BIGINT UNSIGNED DEFAULT NULL,
    legacy_organization_id BIGINT UNSIGNED DEFAULT NULL,
    legacy_province_id BIGINT UNSIGNED DEFAULT NULL,
    legacy_district_id BIGINT UNSIGNED DEFAULT NULL,
    legacy_facility_id BIGINT UNSIGNED DEFAULT NULL,
    legacy_supervisor_id BIGINT UNSIGNED DEFAULT NULL,
    trainer_type VARCHAR(80) DEFAULT NULL,
    legacy_type INT DEFAULT NULL,
    legacy_status INT DEFAULT NULL,
    legacy_created_at DATETIME DEFAULT NULL,
    PRIMARY KEY (source_table, legacy_id)
) ENGINE=InnoDB;

SET @legacy_users_exists := (
    SELECT COUNT(*)
    FROM information_schema.tables
    WHERE table_schema = @legacy_schema
      AND table_name = 'users'
);

SET @legacy_trainers_exists := (
    SELECT COUNT(*)
    FROM information_schema.tables
    WHERE table_schema = @legacy_schema
      AND table_name = 'trainers'
);

SET @legacy_itsm_exists := (
    SELECT COUNT(*)
    FROM information_schema.tables
    WHERE table_schema = @legacy_schema
      AND table_name = 'itsm_users'
);

SET @users_email_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'users' AND column_name = 'email'),
    'NULLIF(TRIM(u.email), '''')',
    'NULL'
);
SET @users_phone_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'users' AND column_name = 'phone'),
    'NULLIF(TRIM(u.phone), '''')',
    'NULL'
);
SET @users_job_title_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'users' AND column_name = 'j_title_id'),
    'NULLIF(u.j_title_id, 0)',
    'NULL'
);
SET @users_type_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'users' AND column_name = 'type'),
    'u.type',
    'NULL'
);
SET @users_status_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'users' AND column_name = 'status'),
    'u.status',
    'NULL'
);
SET @users_created_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'users' AND column_name = 'date_created'),
    'u.date_created',
    'NULL'
);

SET @users_import_sql := IF(
    @legacy_users_exists = 0,
    'SELECT 1',
    CONCAT(
        'INSERT IGNORE INTO legacy_user_import_stage (
            source_table, legacy_id, role_code, first_name, last_name, username, email, phone,
            password_hash, account_status, legacy_job_title_id, legacy_type, legacy_status, legacy_created_at
        )
        SELECT
            ''users'',
            u.id,
            CASE
                WHEN LOWER(COALESCE(NULLIF(TRIM(u.username), ''''), '''')) IN (''admin'', ''administrator'', ''systemadmin'', ''system_administrator'') THEN ''admin''
                ELSE ''supervisor''
            END,
            NULLIF(TRIM(u.first_name), ''''),
            NULLIF(TRIM(u.last_name), ''''),
            NULLIF(TRIM(u.username), ''''),
            ', @users_email_expr, ',
            ', @users_phone_expr, ',
            NULLIF(TRIM(u.password), ''''),
            CASE WHEN COALESCE(', @users_status_expr, ', 0) = 1 THEN ''active'' ELSE ''disabled'' END,
            ', @users_job_title_expr, ',
            ', @users_type_expr, ',
            ', @users_status_expr, ',
            ', @users_created_expr, '
        FROM `', @legacy_schema, '`.users u
        WHERE NOT EXISTS (
            SELECT 1
            FROM legacy_user_migration_map mapped
            WHERE mapped.legacy_schema_name = ''', @legacy_schema, '''
              AND mapped.legacy_table_name = ''users''
              AND mapped.legacy_id = u.id
        )'
    )
);
PREPARE users_import_stmt FROM @users_import_sql;
EXECUTE users_import_stmt;
DEALLOCATE PREPARE users_import_stmt;

SET @trainers_email_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'email'),
    'NULLIF(TRIM(t.email), '''')',
    'NULL'
);
SET @trainers_phone_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'phone'),
    'NULLIF(TRIM(t.phone), '''')',
    'NULL'
);
SET @trainers_job_title_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'j_title_id'),
    'NULLIF(t.j_title_id, 0)',
    'NULL'
);
SET @trainers_org_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'stakeholder_id'),
    'NULLIF(t.stakeholder_id, 0)',
    'NULL'
);
SET @trainers_province_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'province_id'),
    'NULLIF(t.province_id, 0)',
    'NULL'
);
SET @trainers_district_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'district_id'),
    'NULLIF(t.district_id, 0)',
    'NULL'
);
SET @trainers_facility_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'facility_id'),
    'NULLIF(t.facility_id, 0)',
    'NULL'
);
SET @trainers_supervisor_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'supervisor_id'),
    'NULLIF(t.supervisor_id, 0)',
    'NULL'
);
SET @trainers_type_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'type'),
    't.type',
    'NULL'
);
SET @trainers_status_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'status'),
    't.status',
    'NULL'
);
SET @trainers_created_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'date_created'),
    't.date_created',
    'NULL'
);
SET @trainers_trainer_type_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'trainers' AND column_name = 'trainer_type'),
    'CASE
        WHEN LOWER(TRIM(t.trainer_type)) IN (''champion'') THEN ''champion''
        WHEN LOWER(TRIM(t.trainer_type)) IN (''facility trainer'', ''facility_trainer'', ''facility-trainer'') THEN ''facility_trainer''
        ELSE NULL
     END',
    'NULL'
);

SET @trainers_import_sql := IF(
    @legacy_trainers_exists = 0,
    'SELECT 1',
    CONCAT(
        'INSERT IGNORE INTO legacy_user_import_stage (
            source_table, legacy_id, role_code, first_name, last_name, username, email, phone,
            password_hash, account_status, legacy_job_title_id, legacy_organization_id,
            legacy_province_id, legacy_district_id, legacy_facility_id, legacy_supervisor_id,
            trainer_type, legacy_type, legacy_status, legacy_created_at
        )
        SELECT
            ''trainers'',
            t.id,
            ''trainer'',
            NULLIF(TRIM(t.first_name), ''''),
            NULLIF(TRIM(t.last_name), ''''),
            NULLIF(TRIM(t.username), ''''),
            ', @trainers_email_expr, ',
            ', @trainers_phone_expr, ',
            NULLIF(TRIM(t.password), ''''),
            CASE WHEN COALESCE(', @trainers_status_expr, ', 0) = 1 THEN ''active'' ELSE ''disabled'' END,
            ', @trainers_job_title_expr, ',
            ', @trainers_org_expr, ',
            ', @trainers_province_expr, ',
            ', @trainers_district_expr, ',
            ', @trainers_facility_expr, ',
            ', @trainers_supervisor_expr, ',
            ', @trainers_trainer_type_expr, ',
            ', @trainers_type_expr, ',
            ', @trainers_status_expr, ',
            ', @trainers_created_expr, '
        FROM `', @legacy_schema, '`.trainers t
        WHERE NOT EXISTS (
            SELECT 1
            FROM legacy_user_migration_map mapped
            WHERE mapped.legacy_schema_name = ''', @legacy_schema, '''
              AND mapped.legacy_table_name = ''trainers''
              AND mapped.legacy_id = t.id
        )'
    )
);
PREPARE trainers_import_stmt FROM @trainers_import_sql;
EXECUTE trainers_import_stmt;
DEALLOCATE PREPARE trainers_import_stmt;

SET @itsm_email_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'email'),
    'NULLIF(TRIM(i.email), '''')',
    'NULL'
);
SET @itsm_phone_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'phone'),
    'NULLIF(TRIM(i.phone), '''')',
    'NULL'
);
SET @itsm_job_title_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'j_title_id'),
    'NULLIF(i.j_title_id, 0)',
    'NULL'
);
SET @itsm_province_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'province_id'),
    'NULLIF(i.province_id, 0)',
    'NULL'
);
SET @itsm_district_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'district_id'),
    'NULLIF(i.district_id, 0)',
    'NULL'
);
SET @itsm_facility_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'facility_id'),
    'NULLIF(i.facility_id, 0)',
    'NULL'
);
SET @itsm_type_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'type'),
    'i.type',
    'NULL'
);
SET @itsm_status_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'status'),
    'i.status',
    'NULL'
);
SET @itsm_created_expr := IF(
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @legacy_schema AND table_name = 'itsm_users' AND column_name = 'date_created'),
    'i.date_created',
    'NULL'
);

SET @itsm_import_sql := IF(
    @legacy_itsm_exists = 0,
    'SELECT 1',
    CONCAT(
        'INSERT IGNORE INTO legacy_user_import_stage (
            source_table, legacy_id, role_code, first_name, last_name, username, email, phone,
            password_hash, account_status, legacy_job_title_id, legacy_province_id,
            legacy_district_id, legacy_facility_id, legacy_type, legacy_status, legacy_created_at
        )
        SELECT
            ''itsm_users'',
            i.id,
            ''itsm'',
            NULLIF(TRIM(i.first_name), ''''),
            NULLIF(TRIM(i.last_name), ''''),
            NULLIF(TRIM(i.username), ''''),
            ', @itsm_email_expr, ',
            ', @itsm_phone_expr, ',
            NULLIF(TRIM(i.password), ''''),
            CASE WHEN COALESCE(', @itsm_status_expr, ', 0) = 1 THEN ''active'' ELSE ''disabled'' END,
            ', @itsm_job_title_expr, ',
            ', @itsm_province_expr, ',
            ', @itsm_district_expr, ',
            ', @itsm_facility_expr, ',
            ', @itsm_type_expr, ',
            ', @itsm_status_expr, ',
            ', @itsm_created_expr, '
        FROM `', @legacy_schema, '`.itsm_users i
        WHERE NOT EXISTS (
            SELECT 1
            FROM legacy_user_migration_map mapped
            WHERE mapped.legacy_schema_name = ''', @legacy_schema, '''
              AND mapped.legacy_table_name = ''itsm_users''
              AND mapped.legacy_id = i.id
        )'
    )
);
PREPARE itsm_import_stmt FROM @itsm_import_sql;
EXECUTE itsm_import_stmt;
DEALLOCATE PREPARE itsm_import_stmt;

DROP TEMPORARY TABLE IF EXISTS legacy_user_import_resolved;
CREATE TEMPORARY TABLE legacy_user_import_resolved AS
WITH normalized AS (
    SELECT
        stage.*,
        LOWER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(stage.username), ''), CONCAT(stage.source_table, '_', stage.legacy_id)), '[^a-zA-Z0-9_.-]+', '_')) AS base_username,
        LOWER(NULLIF(TRIM(stage.email), '')) AS base_email,
        COUNT(*) OVER (
            PARTITION BY LOWER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(stage.username), ''), CONCAT(stage.source_table, '_', stage.legacy_id)), '[^a-zA-Z0-9_.-]+', '_'))
        ) AS username_duplicate_count,
        COUNT(*) OVER (
            PARTITION BY LOWER(NULLIF(TRIM(stage.email), ''))
        ) AS email_duplicate_count
    FROM legacy_user_import_stage stage
),
resolved AS (
    SELECT
        normalized.*,
        LEFT(
            CASE
                WHEN normalized.username_duplicate_count > 1
                  OR EXISTS (
                      SELECT 1
                      FROM users target_users
                      WHERE target_users.username = normalized.base_username
                  )
                THEN CONCAT('legacy_', normalized.source_table, '_', normalized.legacy_id, '_', normalized.base_username)
                ELSE normalized.base_username
            END,
            100
        ) AS final_username,
        LEFT(
            CASE
                WHEN normalized.base_email IS NULL
                  OR normalized.email_duplicate_count > 1
                  OR EXISTS (
                      SELECT 1
                      FROM users target_email_users
                      WHERE target_email_users.email = normalized.base_email
                  )
                THEN CONCAT('legacy_', normalized.source_table, '_', normalized.legacy_id, '@migration.local')
                ELSE normalized.base_email
            END,
            150
        ) AS final_email
    FROM normalized
)
SELECT * FROM resolved;

INSERT INTO legacy_user_migration_issues (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    issue_code,
    issue_detail
)
SELECT
    @legacy_schema,
    source_table,
    legacy_id,
    'generated_email',
    CONCAT('Generated fallback email: ', final_email)
FROM legacy_user_import_resolved
WHERE base_email IS NULL
   OR email_duplicate_count > 1
   OR final_email LIKE '%@migration.local'
ON DUPLICATE KEY UPDATE
    issue_detail = VALUES(issue_detail);

INSERT INTO legacy_user_migration_issues (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    issue_code,
    issue_detail
)
SELECT
    @legacy_schema,
    source_table,
    legacy_id,
    'generated_username',
    CONCAT('Generated fallback username: ', final_username)
FROM legacy_user_import_resolved
WHERE final_username <> base_username
ON DUPLICATE KEY UPDATE
    issue_detail = VALUES(issue_detail);

INSERT INTO legacy_user_migration_issues (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    issue_code,
    issue_detail
)
SELECT
    @legacy_schema,
    source_table,
    legacy_id,
    'missing_password_hash',
    'Legacy row had no password hash; account imported as disabled.'
FROM legacy_user_import_resolved
WHERE password_hash IS NULL
   OR password_hash = ''
ON DUPLICATE KEY UPDATE
    issue_detail = VALUES(issue_detail);

INSERT INTO legacy_user_migration_issues (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    issue_code,
    issue_detail
)
SELECT
    @legacy_schema,
    source_table,
    legacy_id,
    'truncated_phone',
    CONCAT('Legacy phone value exceeded 30 characters and was truncated: ', LEFT(phone, 120))
FROM legacy_user_import_resolved
WHERE phone IS NOT NULL
  AND CHAR_LENGTH(phone) > 30
ON DUPLICATE KEY UPDATE
    issue_detail = VALUES(issue_detail);

INSERT INTO users (
    role_id,
    organization_id,
    job_title_id,
    supervisor_user_id,
    province_id,
    district_id,
    facility_id,
    first_name,
    last_name,
    username,
    email,
    phone,
    trainer_type,
    password_hash,
    account_status,
    email_verified_at,
    password_changed_at,
    created_at,
    updated_at
)
SELECT
    roles.id,
    CASE
        WHEN resolved.legacy_organization_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM organizations org WHERE org.id = resolved.legacy_organization_id)
        THEN resolved.legacy_organization_id
        ELSE NULL
    END,
    CASE
        WHEN resolved.legacy_job_title_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM job_titles titles WHERE titles.id = resolved.legacy_job_title_id)
        THEN resolved.legacy_job_title_id
        ELSE NULL
    END,
    NULL,
    CASE
        WHEN resolved.legacy_province_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM provinces provinces_check WHERE provinces_check.id = resolved.legacy_province_id)
        THEN resolved.legacy_province_id
        ELSE NULL
    END,
    CASE
        WHEN resolved.legacy_district_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM districts districts_check WHERE districts_check.id = resolved.legacy_district_id)
        THEN resolved.legacy_district_id
        ELSE NULL
    END,
    CASE
        WHEN resolved.legacy_facility_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM facilities facilities_check WHERE facilities_check.id = resolved.legacy_facility_id)
        THEN resolved.legacy_facility_id
        ELSE NULL
    END,
    LEFT(COALESCE(resolved.first_name, 'Legacy'), 80),
    LEFT(COALESCE(resolved.last_name, CONCAT(UCASE(LEFT(resolved.source_table, 1)), SUBSTRING(resolved.source_table, 2), ' ', resolved.legacy_id)), 80),
    resolved.final_username,
    resolved.final_email,
    LEFT(NULLIF(resolved.phone, ''), 30),
    CASE WHEN resolved.role_code = 'trainer' THEN resolved.trainer_type ELSE NULL END,
    COALESCE(NULLIF(resolved.password_hash, ''), @disabled_password_hash),
    CASE
        WHEN resolved.password_hash IS NULL OR resolved.password_hash = '' THEN 'disabled'
        ELSE resolved.account_status
    END,
    CASE
        WHEN resolved.account_status = 'active' AND resolved.final_email NOT LIKE '%@migration.local' THEN CURRENT_TIMESTAMP
        ELSE NULL
    END,
    NULL,
    COALESCE(resolved.legacy_created_at, CURRENT_TIMESTAMP),
    CURRENT_TIMESTAMP
FROM legacy_user_import_resolved resolved
INNER JOIN roles
    ON roles.code = resolved.role_code
WHERE NOT EXISTS (
    SELECT 1
    FROM legacy_user_migration_map mapped
    WHERE mapped.legacy_schema_name = @legacy_schema
      AND mapped.legacy_table_name = resolved.source_table
      AND mapped.legacy_id = resolved.legacy_id
)
  AND NOT EXISTS (
      SELECT 1
      FROM users existing
      WHERE existing.username = resolved.final_username
         OR existing.email = resolved.final_email
  );

INSERT INTO legacy_user_migration_map (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    new_user_id,
    migrated_role_code,
    legacy_username,
    migrated_username,
    migrated_email,
    legacy_supervisor_id
)
SELECT
    @legacy_schema,
    resolved.source_table,
    resolved.legacy_id,
    users.id,
    resolved.role_code,
    resolved.username,
    resolved.final_username,
    resolved.final_email,
    resolved.legacy_supervisor_id
FROM legacy_user_import_resolved resolved
INNER JOIN users
    ON users.username = resolved.final_username
   AND users.email = resolved.final_email
WHERE NOT EXISTS (
    SELECT 1
    FROM legacy_user_migration_map mapped
    WHERE mapped.legacy_schema_name = @legacy_schema
      AND mapped.legacy_table_name = resolved.source_table
      AND mapped.legacy_id = resolved.legacy_id
);

UPDATE users trainer_users
INNER JOIN legacy_user_migration_map trainer_map
    ON trainer_map.new_user_id = trainer_users.id
   AND trainer_map.legacy_schema_name = @legacy_schema
   AND trainer_map.legacy_table_name = 'trainers'
INNER JOIN legacy_user_migration_map supervisor_map
    ON supervisor_map.legacy_schema_name = @legacy_schema
   AND supervisor_map.legacy_table_name = 'users'
   AND supervisor_map.legacy_id = trainer_map.legacy_supervisor_id
SET trainer_users.supervisor_user_id = supervisor_map.new_user_id,
    trainer_users.updated_at = CURRENT_TIMESTAMP
WHERE trainer_map.legacy_supervisor_id IS NOT NULL
  AND trainer_users.supervisor_user_id IS NULL;

INSERT INTO legacy_user_migration_issues (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    issue_code,
    issue_detail
)
SELECT
    @legacy_schema,
    trainer_map.legacy_table_name,
    trainer_map.legacy_id,
    'unresolved_supervisor',
    CONCAT('Legacy supervisor_id ', trainer_map.legacy_supervisor_id, ' was not found in migrated legacy users.')
FROM legacy_user_migration_map trainer_map
LEFT JOIN legacy_user_migration_map supervisor_map
    ON supervisor_map.legacy_schema_name = @legacy_schema
   AND supervisor_map.legacy_table_name = 'users'
   AND supervisor_map.legacy_id = trainer_map.legacy_supervisor_id
WHERE trainer_map.legacy_schema_name = @legacy_schema
  AND trainer_map.legacy_table_name = 'trainers'
  AND trainer_map.legacy_supervisor_id IS NOT NULL
  AND supervisor_map.id IS NULL
ON DUPLICATE KEY UPDATE
    issue_detail = VALUES(issue_detail);

INSERT INTO legacy_user_migration_issues (
    legacy_schema_name,
    legacy_table_name,
    legacy_id,
    issue_code,
    issue_detail
)
SELECT
    @legacy_schema,
    resolved.source_table,
    resolved.legacy_id,
    'unresolved_location_reference',
    CONCAT(
        'One or more legacy location references were not found in v2: province_id=',
        COALESCE(CAST(resolved.legacy_province_id AS CHAR), 'NULL'),
        ', district_id=',
        COALESCE(CAST(resolved.legacy_district_id AS CHAR), 'NULL'),
        ', facility_id=',
        COALESCE(CAST(resolved.legacy_facility_id AS CHAR), 'NULL')
    )
FROM legacy_user_import_resolved resolved
WHERE (resolved.legacy_province_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM provinces p WHERE p.id = resolved.legacy_province_id))
   OR (resolved.legacy_district_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM districts d WHERE d.id = resolved.legacy_district_id))
   OR (resolved.legacy_facility_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM facilities f WHERE f.id = resolved.legacy_facility_id))
ON DUPLICATE KEY UPDATE
    issue_detail = VALUES(issue_detail);

COMMIT;

SELECT
    migrated_role_code AS role_code,
    COUNT(*) AS migrated_accounts
FROM legacy_user_migration_map
WHERE legacy_schema_name = @legacy_schema
GROUP BY migrated_role_code
ORDER BY migrated_role_code;

SELECT
    issue_code,
    COUNT(*) AS issue_count
FROM legacy_user_migration_issues
WHERE legacy_schema_name = @legacy_schema
GROUP BY issue_code
ORDER BY issue_code;
