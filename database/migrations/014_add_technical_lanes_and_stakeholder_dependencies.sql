START TRANSACTION;

CREATE TABLE IF NOT EXISTS technical_lanes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(80) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(255) DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_technical_lanes_code (code),
    UNIQUE KEY ux_technical_lanes_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO technical_lanes (code, name, description, is_active)
VALUES
    ('capacity_building_adoption', 'Capacity Building & Adoption', 'Capacity building, training adoption, and change management.', 1),
    ('health_informatics', 'Health Informatics', 'Health informatics and information architecture support.', 1),
    ('software_development', 'Software Development', 'Software engineering and product development support.', 1),
    ('itsm', 'ITSM', 'IT service management and support operations.', 1),
    ('business_analysis', 'Business Analysis', 'Business process analysis, requirements, and workflow design.', 1)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    is_active = VALUES(is_active),
    updated_at = CURRENT_TIMESTAMP;

SET @users_technical_lane_column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'users'
      AND column_name = 'technical_lane_id'
);

SET @users_technical_lane_column_sql := IF(
    @users_technical_lane_column_exists > 0,
    'SELECT 1',
    'ALTER TABLE users ADD COLUMN technical_lane_id BIGINT UNSIGNED DEFAULT NULL AFTER job_title_id'
);

PREPARE users_technical_lane_column_stmt FROM @users_technical_lane_column_sql;
EXECUTE users_technical_lane_column_stmt;
DEALLOCATE PREPARE users_technical_lane_column_stmt;

SET @users_technical_lane_index_exists := (
    SELECT COUNT(*)
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'users'
      AND index_name = 'idx_users_technical_lane'
);

SET @users_technical_lane_index_sql := IF(
    @users_technical_lane_index_exists > 0,
    'SELECT 1',
    'ALTER TABLE users ADD KEY idx_users_technical_lane (technical_lane_id)'
);

PREPARE users_technical_lane_index_stmt FROM @users_technical_lane_index_sql;
EXECUTE users_technical_lane_index_stmt;
DEALLOCATE PREPARE users_technical_lane_index_stmt;

SET @users_technical_lane_fk_exists := (
    SELECT COUNT(*)
    FROM information_schema.referential_constraints
    WHERE constraint_schema = DATABASE()
      AND table_name = 'users'
      AND constraint_name = 'fk_users_technical_lane'
);

SET @users_technical_lane_fk_sql := IF(
    @users_technical_lane_fk_exists > 0,
    'SELECT 1',
    'ALTER TABLE users ADD CONSTRAINT fk_users_technical_lane FOREIGN KEY (technical_lane_id) REFERENCES technical_lanes (id) ON UPDATE CASCADE ON DELETE SET NULL'
);

PREPARE users_technical_lane_fk_stmt FROM @users_technical_lane_fk_sql;
EXECUTE users_technical_lane_fk_stmt;
DEALLOCATE PREPARE users_technical_lane_fk_stmt;

SET @stakeholder_name_nullable := (
    SELECT CASE WHEN IS_NULLABLE = 'YES' THEN 1 ELSE 0 END
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'stakeholder_engagements'
      AND column_name = 'stakeholder_name'
    LIMIT 1
);

SET @stakeholder_name_sql := IF(
    COALESCE(@stakeholder_name_nullable, 0) = 1,
    'SELECT 1',
    'ALTER TABLE stakeholder_engagements MODIFY COLUMN stakeholder_name VARCHAR(180) DEFAULT NULL'
);

PREPARE stakeholder_name_stmt FROM @stakeholder_name_sql;
EXECUTE stakeholder_name_stmt;
DEALLOCATE PREPARE stakeholder_name_stmt;

COMMIT;
