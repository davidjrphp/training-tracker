-- Adds users.trainer_type when missing. Written with information_schema guards so it
-- runs on MySQL 8 (which does not support ADD COLUMN IF NOT EXISTS).
SET @trainer_type_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'users'
      AND column_name = 'trainer_type'
);

SET @trainer_type_sql := IF(
    @trainer_type_exists > 0,
    'SELECT 1',
    'ALTER TABLE users ADD COLUMN trainer_type ENUM(''champion'', ''facility_trainer'') DEFAULT NULL AFTER phone'
);

PREPARE trainer_type_stmt FROM @trainer_type_sql;
EXECUTE trainer_type_stmt;
DEALLOCATE PREPARE trainer_type_stmt;
