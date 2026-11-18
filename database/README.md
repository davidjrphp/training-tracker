# Database: Healthy Learners TTS

MySQL 8 (InnoDB, `utf8mb4_0900_ai_ci`). Apply every file in `migrations/` in numeric order:

```bash
for f in database/migrations/0*.sql; do mysql -u <user> -p <database> < "$f"; done
```

| Migration | Purpose |
|---|---|
| 001–005, 007–015 | Platform schema inherited from the v2 tracker: users and roles, provinces (10) and districts (116), assessment engine, registrations, attendance, audit log |
| 017 | Healthy Learners domain and cohort engine (schools, learners, cohorts, days, pre-reading, evaluation receipts, certificates, integration outbox, roles) |
| 018 | 40 **sample** schools (`SAMPLE-` EMIS codes). Replace with the official list |
| 019 | **Sample** School Health & Nutrition programme, pre/post tests and evaluation forms |

`legacy-schiss/` holds health-sector data imports (facilities, question banks, legacy user migration). They are
kept for reference only and must **not** be applied to a Healthy Learners database.

Demonstration data: `php backend/bin/seed-demo.php` (refuses to run with `APP_ENV=production`).
