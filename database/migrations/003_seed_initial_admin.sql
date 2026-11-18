/*
Initial test admin credentials
username: admin
email: admin@schiss.local
password: Admin1234!

Change this password immediately outside local testing.
*/

INSERT INTO users (
    role_id,
    first_name,
    last_name,
    username,
    email,
    phone,
    password_hash,
    account_status,
    email_verified_at
)
SELECT
    r.id,
    'System',
    'Administrator',
    'admin',
    'admin@schiss.local',
    '+260000000000',
    '$2y$12$8Me2iGSSgw6FHIfWSMKZSOads4z7ODfA87W74yph4Bj9AJCrsdT1G',
    'active',
    CURRENT_TIMESTAMP
FROM roles r
WHERE r.code = 'admin'
  AND NOT EXISTS (
      SELECT 1
      FROM users u
      WHERE u.username = 'admin'
         OR u.email = 'admin@schiss.local'
  );

UPDATE users u
INNER JOIN (
    SELECT id
    FROM roles
    WHERE code = 'admin'
    LIMIT 1
) admin_role
    ON 1 = 1
SET u.role_id = admin_role.id,
    u.first_name = 'System',
    u.last_name = 'Administrator',
    u.email = 'admin@schiss.local',
    u.phone = '+260000000000',
    u.password_hash = '$2y$12$8Me2iGSSgw6FHIfWSMKZSOads4z7ODfA87W74yph4Bj9AJCrsdT1G',
    u.account_status = 'active',
    u.email_verified_at = COALESCE(u.email_verified_at, CURRENT_TIMESTAMP),
    u.deleted_at = NULL
WHERE u.username = 'admin'
   OR u.email = 'admin@schiss.local';
