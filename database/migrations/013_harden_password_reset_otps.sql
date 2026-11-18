START TRANSACTION;

SET @attempt_count_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'user_password_resets'
      AND column_name = 'attempt_count'
);

SET @attempt_count_sql := IF(
    @attempt_count_exists > 0,
    'SELECT 1',
    'ALTER TABLE user_password_resets ADD COLUMN attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER token_hash'
);

PREPARE attempt_count_stmt FROM @attempt_count_sql;
EXECUTE attempt_count_stmt;
DEALLOCATE PREPARE attempt_count_stmt;

SET @last_attempt_at_exists := (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'user_password_resets'
      AND column_name = 'last_attempt_at'
);

SET @last_attempt_at_sql := IF(
    @last_attempt_at_exists > 0,
    'SELECT 1',
    'ALTER TABLE user_password_resets ADD COLUMN last_attempt_at TIMESTAMP NULL DEFAULT NULL AFTER used_at'
);

PREPARE last_attempt_at_stmt FROM @last_attempt_at_sql;
EXECUTE last_attempt_at_stmt;
DEALLOCATE PREPARE last_attempt_at_stmt;

COMMIT;
