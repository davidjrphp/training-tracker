START TRANSACTION;

SET @validation_reference_column_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'training_validation_visits'
      AND column_name = 'public_reference_code'
);

SET @validation_reference_column_sql := IF(
    @validation_reference_column_exists > 0,
    'SELECT 1',
    'ALTER TABLE training_validation_visits ADD COLUMN public_reference_code VARCHAR(64) DEFAULT NULL AFTER submitted_by_user_id'
);

PREPARE validation_reference_column_stmt FROM @validation_reference_column_sql;
EXECUTE validation_reference_column_stmt;
DEALLOCATE PREPARE validation_reference_column_stmt;

UPDATE training_validation_visits
SET public_reference_code = CONCAT('TVL-', LPAD(id, 8, '0'))
WHERE public_reference_code IS NULL;

ALTER TABLE training_validation_visits
    MODIFY COLUMN public_reference_code VARCHAR(64) NOT NULL;

SET @validation_reference_index_exists := (
    SELECT COUNT(*)
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'training_validation_visits'
      AND index_name = 'ux_training_validation_visits_public_reference_code'
);

SET @validation_reference_index_sql := IF(
    @validation_reference_index_exists > 0,
    'SELECT 1',
    'ALTER TABLE training_validation_visits ADD UNIQUE KEY ux_training_validation_visits_public_reference_code (public_reference_code)'
);

PREPARE validation_reference_index_stmt FROM @validation_reference_index_sql;
EXECUTE validation_reference_index_stmt;
DEALLOCATE PREPARE validation_reference_index_stmt;

COMMIT;
