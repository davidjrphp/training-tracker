<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Modules\Auth\AuthService;
use App\Support\AuditLogger;
use App\Support\Database;
use DateTimeImmutable;
use PDO;

final class DeploymentService
{
    private const NETWORK_TYPES = ['None', 'Starlink', 'APN'];
    private const MOBILE_NETWORKS = ['Starlink', 'Zamtel', 'Airtel', 'MTN', 'GWAN'];
    private const STATUS_VALUES = ['pending', 'activated', 'completed', 'on_hold', 'cancelled'];

    public function __construct(
        private readonly PDO $db,
        private readonly AuthService $auth,
        private readonly AuditLogger $audit,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, AuthService::make(), new AuditLogger($db));
    }

    public function lookups(Request $request): void
    {
        $this->requireAdmin($request);

        $provinceId = (int) $request->input('province_id', 0);

        if ($provinceId > 0) {
            $statement = $this->db->prepare(
                'SELECT
                    dp.id,
                    dp.code,
                    dp.name,
                    dp.description,
                    dp.is_active,
                    pt.target,
                    pt.start_date,
                    pt.end_date
                 FROM deployment_phases dp
                 LEFT JOIN provincial_targets pt
                    ON pt.deployment_phase_id = dp.id
                   AND pt.province_id = :province_id
                 ORDER BY dp.name ASC'
            );
            $statement->execute(['province_id' => $provinceId]);
        } else {
            $statement = $this->db->query(
                'SELECT
                    dp.id,
                    dp.code,
                    dp.name,
                    dp.description,
                    dp.is_active,
                    NULL AS target,
                    NULL AS start_date,
                    NULL AS end_date
                 FROM deployment_phases dp
                 ORDER BY dp.name ASC'
            );
        }

        Response::json([
            'success' => true,
            'message' => 'Deployment lookups loaded successfully.',
            'data' => [
                'phases' => array_map(
                    fn (array $row): array => [
                        'id' => (int) $row['id'],
                        'code' => $row['code'],
                        'name' => $row['name'],
                        'description' => $row['description'],
                        'is_active' => (bool) $row['is_active'],
                        'target' => $row['target'] !== null ? (int) $row['target'] : null,
                        'start_date' => $row['start_date'],
                        'end_date' => $row['end_date'],
                    ],
                    $statement->fetchAll() ?: []
                ),
            ],
        ]);
    }

    public function create(Request $request): void
    {
        $user = $this->requireAdmin($request);
        $payload = $this->validatePayload($request);

        $statement = $this->db->prepare(
            'INSERT INTO facility_deployments (
                facility_id,
                deployment_phase_id,
                activated_at,
                latest_tx_cur,
                latest_tx_new,
                network_type,
                antenna_installed,
                latency_ms,
                rssi_before,
                rssi_after,
                primary_ip_address,
                secondary_ip_address,
                primary_network,
                secondary_network,
                primary_phone_number,
                has_power_backup,
                carepro_accessible,
                legacy_searchable,
                legacy_uninstalled,
                boosting_required,
                status,
                submitted_by_user_id,
                notes
            ) VALUES (
                :facility_id,
                :deployment_phase_id,
                :activated_at,
                :latest_tx_cur,
                :latest_tx_new,
                :network_type,
                :antenna_installed,
                :latency_ms,
                :rssi_before,
                :rssi_after,
                :primary_ip_address,
                :secondary_ip_address,
                :primary_network,
                :secondary_network,
                :primary_phone_number,
                :has_power_backup,
                :carepro_accessible,
                :legacy_searchable,
                :legacy_uninstalled,
                :boosting_required,
                :status,
                :submitted_by_user_id,
                :notes
            )'
        );

        $statement->execute([
            'facility_id' => $payload['facility_id'],
            'deployment_phase_id' => $payload['deployment_phase_id'],
            'activated_at' => $payload['activated_at'],
            'latest_tx_cur' => $payload['latest_tx_cur'] ?? 0,
            'latest_tx_new' => $payload['latest_tx_new'] ?? 0,
            'network_type' => $payload['network_type'],
            'antenna_installed' => $this->toDatabaseBoolean($payload['antenna_installed']),
            'latency_ms' => $payload['latency_ms'],
            'rssi_before' => $payload['rssi_before'],
            'rssi_after' => $payload['rssi_after'],
            'primary_ip_address' => $payload['primary_ip_address'],
            'secondary_ip_address' => $payload['secondary_ip_address'],
            'primary_network' => $payload['primary_network'],
            'secondary_network' => $payload['secondary_network'],
            'primary_phone_number' => $payload['primary_phone_number'],
            'has_power_backup' => $this->toDatabaseBoolean($payload['has_power_backup']),
            'carepro_accessible' => $this->toDatabaseBoolean($payload['carepro_accessible']),
            'legacy_searchable' => $this->toDatabaseBoolean($payload['legacy_searchable']),
            'legacy_uninstalled' => $this->toDatabaseBoolean($payload['legacy_uninstalled']),
            'boosting_required' => $this->toDatabaseBoolean($payload['boosting_required']),
            'status' => $payload['status'],
            'submitted_by_user_id' => (int) $user['id'],
            'notes' => $payload['notes'],
        ]);

        $deploymentId = (int) $this->db->lastInsertId();

        $summaryStatement = $this->db->prepare(
            'SELECT
                fd.id,
                fd.activated_at,
                fd.status,
                fd.network_type,
                fd.created_at,
                fac.name AS facility_name,
                fac.mfl_code,
                dist.name AS district_name,
                prov.name AS province_name,
                dp.name AS phase_name
             FROM facility_deployments fd
             INNER JOIN facilities fac ON fac.id = fd.facility_id
             INNER JOIN districts dist ON dist.id = fac.district_id
             INNER JOIN provinces prov ON prov.id = dist.province_id
             LEFT JOIN deployment_phases dp ON dp.id = fd.deployment_phase_id
             WHERE fd.id = :id
             LIMIT 1'
        );
        $summaryStatement->execute(['id' => $deploymentId]);
        $deployment = $summaryStatement->fetch() ?: null;
        $deploymentRecord = $this->findDeploymentById($deploymentId);

        $this->audit->log(
            $request,
            (int) $user['id'],
            'facility_deployment',
            $deploymentId,
            'create',
            null,
            $deploymentRecord
        );

        Response::json([
            'success' => true,
            'message' => 'Deployment information submitted successfully.',
            'data' => [
                'deployment' => $deployment ? [
                    'id' => (int) $deployment['id'],
                    'activated_at' => $deployment['activated_at'],
                    'status' => $deployment['status'],
                    'network_type' => $deployment['network_type'],
                    'created_at' => $deployment['created_at'],
                    'facility_name' => $deployment['facility_name'],
                    'mfl_code' => $deployment['mfl_code'],
                    'district_name' => $deployment['district_name'],
                    'province_name' => $deployment['province_name'],
                    'phase_name' => $deployment['phase_name'],
                ] : null,
            ],
        ]);
    }

    public function list(Request $request): void
    {
        $this->requireAdmin($request);

        $page = max(1, (int) $request->input('page', 1));
        $perPage = max(1, min(100, (int) $request->input('per_page', 10)));
        $offset = ($page - 1) * $perPage;
        $search = $request->string('search');
        $status = strtolower($request->string('status'));
        $provinceId = (int) $request->input('province_id', 0);
        $districtId = (int) $request->input('district_id', 0);
        $facilityId = (int) $request->input('facility_id', 0);

        $bindings = [];
        $conditions = ['fd.deleted_at IS NULL'];

        if ($search !== '') {
            $conditions[] = '(fac.name LIKE :search OR fac.mfl_code LIKE :search OR dist.name LIKE :search OR prov.name LIKE :search OR fd.network_type LIKE :search OR fd.primary_phone_number LIKE :search OR CONCAT(COALESCE(submitter.first_name, \'\'), \' \', COALESCE(submitter.last_name, \'\')) LIKE :search)';
            $bindings['search'] = '%' . $search . '%';
        }

        if (in_array($status, self::STATUS_VALUES, true)) {
            $conditions[] = 'fd.status = :status';
            $bindings['status'] = $status;
        }

        if ($provinceId > 0) {
            $conditions[] = 'prov.id = :province_id';
            $bindings['province_id'] = $provinceId;
        }

        if ($districtId > 0) {
            $conditions[] = 'dist.id = :district_id';
            $bindings['district_id'] = $districtId;
        }

        if ($facilityId > 0) {
            $conditions[] = 'fac.id = :facility_id';
            $bindings['facility_id'] = $facilityId;
        }

        $whereSql = 'WHERE ' . implode(' AND ', $conditions);

        $fromSql = ' FROM facility_deployments fd
            INNER JOIN facilities fac ON fac.id = fd.facility_id
            INNER JOIN districts dist ON dist.id = fac.district_id
            INNER JOIN provinces prov ON prov.id = dist.province_id
            LEFT JOIN deployment_phases dp ON dp.id = fd.deployment_phase_id
            LEFT JOIN users submitter ON submitter.id = fd.submitted_by_user_id ';

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*)' . $fromSql . $whereSql
        );
        $countStatement->execute($bindings);
        $total = (int) $countStatement->fetchColumn();

        $summaryStatement = $this->db->prepare(
            'SELECT
                COUNT(*) AS total_deployments,
                SUM(fd.status = \'pending\') AS pending_count,
                SUM(fd.status = \'activated\') AS activated_count,
                SUM(fd.status = \'completed\') AS completed_count
             ' . $fromSql . $whereSql
        );
        $summaryStatement->execute($bindings);
        $summary = $summaryStatement->fetch() ?: [];

        $itemsStatement = $this->db->prepare(
            'SELECT
                fd.id,
                fd.facility_id,
                fd.deployment_phase_id,
                fd.activated_at,
                fd.latest_tx_cur,
                fd.latest_tx_new,
                fd.network_type,
                fd.antenna_installed,
                fd.latency_ms,
                fd.rssi_before,
                fd.rssi_after,
                fd.primary_ip_address,
                fd.secondary_ip_address,
                fd.primary_network,
                fd.secondary_network,
                fd.primary_phone_number,
                fd.has_power_backup,
                fd.carepro_accessible,
                fd.legacy_searchable,
                fd.legacy_uninstalled,
                fd.boosting_required,
                fd.status,
                fd.notes,
                fd.created_at,
                fd.updated_at,
                fac.name AS facility_name,
                fac.mfl_code,
                dist.id AS district_id,
                dist.name AS district_name,
                prov.id AS province_id,
                prov.name AS province_name,
                dp.name AS phase_name,
                CONCAT(COALESCE(submitter.first_name, \'\'), \' \', COALESCE(submitter.last_name, \'\')) AS submitted_by_name
             ' . $fromSql . $whereSql . '
             ORDER BY fd.activated_at DESC, fd.created_at DESC
             LIMIT ' . $perPage . ' OFFSET ' . $offset
        );
        $itemsStatement->execute($bindings);

        Response::json([
            'success' => true,
            'message' => 'Deployment results loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $row): array => $this->transformDeployment($row),
                    $itemsStatement->fetchAll() ?: []
                ),
                'summary' => [
                    'total_deployments' => (int) ($summary['total_deployments'] ?? 0),
                    'pending_count' => (int) ($summary['pending_count'] ?? 0),
                    'activated_count' => (int) ($summary['activated_count'] ?? 0),
                    'completed_count' => (int) ($summary['completed_count'] ?? 0),
                ],
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total' => $total,
                    'total_pages' => max(1, (int) ceil($total / $perPage)),
                ],
            ],
        ]);
    }

    public function update(Request $request): void
    {
        $user = $this->requireAdmin($request);

        $deploymentId = (int) $request->input('deployment_id', 0);
        if ($deploymentId < 1) {
            throw new ValidationException('A valid deployment is required.', [
                'deployment_id' => 'Select a valid deployment record.',
            ]);
        }

        $existing = $this->findDeploymentRecord($deploymentId);
        if ($existing === null) {
            throw new HttpException('Deployment record not found.', 404);
        }

        $before = $this->findDeploymentById($deploymentId);
        $payload = $this->validatePayload($request, $existing);

        $statement = $this->db->prepare(
            'UPDATE facility_deployments
             SET
                latest_tx_cur = :latest_tx_cur,
                latest_tx_new = :latest_tx_new,
                network_type = :network_type,
                antenna_installed = :antenna_installed,
                latency_ms = :latency_ms,
                rssi_before = :rssi_before,
                rssi_after = :rssi_after,
                primary_ip_address = :primary_ip_address,
                secondary_ip_address = :secondary_ip_address,
                primary_network = :primary_network,
                secondary_network = :secondary_network,
                primary_phone_number = :primary_phone_number,
                has_power_backup = :has_power_backup,
                carepro_accessible = :carepro_accessible,
                legacy_searchable = :legacy_searchable,
                legacy_uninstalled = :legacy_uninstalled,
                boosting_required = :boosting_required,
                status = :status,
                notes = :notes,
                updated_at = CURRENT_TIMESTAMP
             WHERE id = :id
             LIMIT 1'
        );

        $statement->execute([
            'id' => $deploymentId,
            'latest_tx_cur' => $payload['latest_tx_cur'] ?? 0,
            'latest_tx_new' => $payload['latest_tx_new'] ?? 0,
            'network_type' => $payload['network_type'],
            'antenna_installed' => $this->toDatabaseBoolean($payload['antenna_installed']),
            'latency_ms' => $payload['latency_ms'],
            'rssi_before' => $payload['rssi_before'],
            'rssi_after' => $payload['rssi_after'],
            'primary_ip_address' => $payload['primary_ip_address'],
            'secondary_ip_address' => $payload['secondary_ip_address'],
            'primary_network' => $payload['primary_network'],
            'secondary_network' => $payload['secondary_network'],
            'primary_phone_number' => $payload['primary_phone_number'],
            'has_power_backup' => $this->toDatabaseBoolean($payload['has_power_backup']),
            'carepro_accessible' => $this->toDatabaseBoolean($payload['carepro_accessible']),
            'legacy_searchable' => $this->toDatabaseBoolean($payload['legacy_searchable']),
            'legacy_uninstalled' => $this->toDatabaseBoolean($payload['legacy_uninstalled']),
            'boosting_required' => $this->toDatabaseBoolean($payload['boosting_required']),
            'status' => $payload['status'],
            'notes' => $payload['notes'],
        ]);

        Response::json([
            'success' => true,
            'message' => 'Deployment record updated successfully.',
            'data' => [
                'deployment' => $this->afterDeploymentUpdate($request, (int) $user['id'], $deploymentId, $before),
            ],
        ]);
    }

    private function afterDeploymentUpdate(Request $request, int $actorUserId, int $deploymentId, ?array $before): ?array
    {
        $deployment = $this->findDeploymentById($deploymentId);

        $this->audit->log(
            $request,
            $actorUserId,
            'facility_deployment',
            $deploymentId,
            'update',
            $before,
            $deployment
        );

        return $deployment;
    }

    private function requireAdmin(Request $request): array
    {
        $user = $this->auth->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        if (! in_array($user['role_code'] ?? null, ['admin', 'supervisor', 'itsm'], true)) {
            throw new HttpException('You are not authorized to access this resource.', 403);
        }

        return $user;
    }

    private function validatePayload(Request $request, ?array $existing = null): array
    {
        $payload = [
            'facility_id' => $existing !== null ? (int) $existing['facility_id'] : (int) $request->input('facility_id', 0),
            'deployment_phase_id' => $existing !== null ? (int) $existing['deployment_phase_id'] : (int) $request->input('deployment_phase_id', 0),
            'activated_at' => $existing !== null ? (string) $existing['activated_at'] : $request->string('activated_at'),
            'latest_tx_cur' => $this->normalizeNullableInteger($request->input('latest_tx_cur')),
            'latest_tx_new' => $this->normalizeNullableInteger($request->input('latest_tx_new')),
            'network_type' => $request->string('network_type'),
            'antenna_installed' => $this->normalizeNullableBoolean($request->input('antenna_installed')),
            'latency_ms' => $this->normalizeNullableInteger($request->input('latency_ms')),
            'rssi_before' => $this->normalizeNullableFloat($request->input('rssi_before')),
            'rssi_after' => $this->normalizeNullableFloat($request->input('rssi_after')),
            'primary_ip_address' => $this->normalizeNullableString($request->input('primary_ip_address')),
            'secondary_ip_address' => $this->normalizeNullableString($request->input('secondary_ip_address')),
            'primary_network' => $request->string('primary_network'),
            'secondary_network' => $this->normalizeNullableString($request->input('secondary_network')),
            'primary_phone_number' => $this->normalizeNullableString($request->input('primary_phone_number')),
            'has_power_backup' => $this->normalizeNullableBoolean($request->input('has_power_backup')),
            'carepro_accessible' => $this->normalizeNullableBoolean($request->input('carepro_accessible')),
            'legacy_searchable' => $this->normalizeNullableBoolean($request->input('legacy_searchable')),
            'legacy_uninstalled' => $this->normalizeNullableBoolean($request->input('legacy_uninstalled')),
            'boosting_required' => $this->normalizeNullableBoolean($request->input('boosting_required')),
            'status' => strtolower($request->string('status', 'pending')),
            'notes' => $this->normalizeNullableString($request->input('notes')),
        ];

        $errors = [];

        if ($payload['facility_id'] < 1 || ! $this->idExists('facilities', $payload['facility_id'], 'deleted_at IS NULL')) {
            $errors['facility_id'] = 'Select a valid facility.';
        }

        $phaseWhere = $existing === null ? 'is_active = 1' : '1 = 1';
        if ($payload['deployment_phase_id'] < 1 || ! $this->idExists('deployment_phases', $payload['deployment_phase_id'], $phaseWhere)) {
            $errors['deployment_phase_id'] = 'Select a valid deployment phase.';
        }

        if ($payload['activated_at'] === '' || ! $this->isValidDate($payload['activated_at'])) {
            $errors['activated_at'] = 'Provide a valid activation date.';
        }

        if (! in_array($payload['network_type'], self::NETWORK_TYPES, true)) {
            $errors['network_type'] = 'Select the network type installed.';
        }

        if (! in_array($payload['primary_network'], self::MOBILE_NETWORKS, true)) {
            $errors['primary_network'] = 'Select the primary mobile network assigned.';
        }

        if (
            $payload['secondary_network'] !== null
            && ! in_array($payload['secondary_network'], self::MOBILE_NETWORKS, true)
        ) {
            $errors['secondary_network'] = 'Select a valid secondary mobile network.';
        }

        foreach (['latest_tx_cur', 'latest_tx_new', 'latency_ms'] as $key) {
            if ($payload[$key] !== null && $payload[$key] < 0) {
                $errors[$key] = 'This value cannot be negative.';
            }
        }

        foreach (['has_power_backup', 'carepro_accessible', 'legacy_searchable', 'legacy_uninstalled', 'boosting_required'] as $key) {
            if (! is_bool($payload[$key])) {
                $errors[$key] = 'Select Yes or No.';
            }
        }

        if (! in_array($payload['status'], self::STATUS_VALUES, true)) {
            $errors['status'] = 'Select a valid activation status.';
        }

        if ($payload['network_type'] === 'APN') {
            if ($payload['primary_ip_address'] === null) {
                $errors['primary_ip_address'] = 'Primary IP address is required for APN installations.';
            } elseif (! filter_var($payload['primary_ip_address'], FILTER_VALIDATE_IP)) {
                $errors['primary_ip_address'] = 'Provide a valid primary IP address.';
            }

            if ($payload['primary_phone_number'] === null) {
                $errors['primary_phone_number'] = 'Primary phone number is required for APN installations.';
            } elseif (! preg_match('/^[0-9+\\-\\s]{7,20}$/', $payload['primary_phone_number'])) {
                $errors['primary_phone_number'] = 'Provide a valid primary phone number.';
            }
        } elseif ($payload['primary_ip_address'] !== null && ! filter_var($payload['primary_ip_address'], FILTER_VALIDATE_IP)) {
            $errors['primary_ip_address'] = 'Provide a valid primary IP address.';
        }

        if ($payload['secondary_ip_address'] !== null && ! filter_var($payload['secondary_ip_address'], FILTER_VALIDATE_IP)) {
            $errors['secondary_ip_address'] = 'Provide a valid secondary IP address.';
        }

        if ($payload['network_type'] === 'Starlink') {
            $payload['antenna_installed'] = null;
            $payload['rssi_before'] = null;
            $payload['rssi_after'] = null;
        } elseif ($payload['antenna_installed'] === true) {
            if ($payload['rssi_before'] === null || ! $this->isValidRssi($payload['rssi_before'])) {
                $errors['rssi_before'] = 'RSSI before boosting must be between -150 and 0.';
            }

            if ($payload['rssi_after'] === null || ! $this->isValidRssi($payload['rssi_after'])) {
                $errors['rssi_after'] = 'RSSI after boosting must be between -150 and 0.';
            }
        } else {
            $payload['rssi_before'] = null;
            $payload['rssi_after'] = null;
        }

        if ($existing === null && $payload['deployment_phase_id'] > 0 && $payload['facility_id'] > 0) {
            $facilityProvinceId = $this->facilityProvinceId($payload['facility_id']);

            if ($facilityProvinceId === null) {
                $errors['facility_id'] = 'The selected facility could not be resolved.';
            } elseif (! $this->provincialTargetExists($facilityProvinceId, $payload['deployment_phase_id'])) {
                $errors['deployment_phase_id'] = 'No provincial target is configured for the selected province and phase.';
            }
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted deployment fields.', $errors);
        }

        return [
            ...$payload,
            'latest_tx_cur' => $payload['latest_tx_cur'] ?? 0,
            'latest_tx_new' => $payload['latest_tx_new'] ?? 0,
        ];
    }

    private function normalizeNullableString(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    private function normalizeNullableInteger(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (is_int($value)) {
            return $value;
        }

        if (is_string($value) && preg_match('/^-?\d+$/', trim($value))) {
            return (int) trim($value);
        }

        return null;
    }

    private function normalizeNullableFloat(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (is_float($value) || is_int($value)) {
            return (float) $value;
        }

        if (is_string($value) && is_numeric(trim($value))) {
            return (float) trim($value);
        }

        return null;
    }

    private function normalizeNullableBoolean(mixed $value): ?bool
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (is_bool($value)) {
            return $value;
        }

        if (is_int($value)) {
            return $value === 1;
        }

        if (! is_string($value)) {
            return null;
        }

        $normalized = strtolower(trim($value));

        return match ($normalized) {
            '1', 'true', 'yes', 'on' => true,
            '0', 'false', 'no', 'off' => false,
            default => null,
        };
    }

    private function isValidDate(string $value): bool
    {
        return DateTimeImmutable::createFromFormat('Y-m-d', $value) !== false;
    }

    private function isValidRssi(float $value): bool
    {
        return $value >= -150.0 && $value <= 0.0;
    }

    private function idExists(string $table, int $id, string $extraWhere = '1 = 1'): bool
    {
        $statement = $this->db->prepare(
            sprintf('SELECT id FROM %s WHERE id = :id AND %s LIMIT 1', $table, $extraWhere)
        );
        $statement->execute(['id' => $id]);

        return (bool) $statement->fetchColumn();
    }

    private function facilityProvinceId(int $facilityId): ?int
    {
        $statement = $this->db->prepare(
            'SELECT dist.province_id
             FROM facilities fac
             INNER JOIN districts dist ON dist.id = fac.district_id
             WHERE fac.id = :facility_id
             LIMIT 1'
        );
        $statement->execute(['facility_id' => $facilityId]);
        $value = $statement->fetchColumn();

        return $value !== false ? (int) $value : null;
    }

    private function provincialTargetExists(int $provinceId, int $phaseId): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM provincial_targets
             WHERE province_id = :province_id
               AND deployment_phase_id = :phase_id
             LIMIT 1'
        );
        $statement->execute([
            'province_id' => $provinceId,
            'phase_id' => $phaseId,
        ]);

        return (bool) $statement->fetchColumn();
    }

    private function findDeploymentRecord(int $deploymentId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT id, facility_id, deployment_phase_id, activated_at
             FROM facility_deployments
             WHERE id = :id
               AND deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['id' => $deploymentId]);
        $record = $statement->fetch();

        return is_array($record) ? $record : null;
    }

    private function findDeploymentById(int $deploymentId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT
                fd.id,
                fd.facility_id,
                fd.deployment_phase_id,
                fd.activated_at,
                fd.latest_tx_cur,
                fd.latest_tx_new,
                fd.network_type,
                fd.antenna_installed,
                fd.latency_ms,
                fd.rssi_before,
                fd.rssi_after,
                fd.primary_ip_address,
                fd.secondary_ip_address,
                fd.primary_network,
                fd.secondary_network,
                fd.primary_phone_number,
                fd.has_power_backup,
                fd.carepro_accessible,
                fd.legacy_searchable,
                fd.legacy_uninstalled,
                fd.boosting_required,
                fd.status,
                fd.notes,
                fd.created_at,
                fd.updated_at,
                fac.name AS facility_name,
                fac.mfl_code,
                dist.id AS district_id,
                dist.name AS district_name,
                prov.id AS province_id,
                prov.name AS province_name,
                dp.name AS phase_name,
                CONCAT(COALESCE(submitter.first_name, \'\'), \' \', COALESCE(submitter.last_name, \'\')) AS submitted_by_name
             FROM facility_deployments fd
             INNER JOIN facilities fac ON fac.id = fd.facility_id
             INNER JOIN districts dist ON dist.id = fac.district_id
             INNER JOIN provinces prov ON prov.id = dist.province_id
             LEFT JOIN deployment_phases dp ON dp.id = fd.deployment_phase_id
             LEFT JOIN users submitter ON submitter.id = fd.submitted_by_user_id
             WHERE fd.id = :id
               AND fd.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['id' => $deploymentId]);
        $row = $statement->fetch();

        return is_array($row) ? $this->transformDeployment($row) : null;
    }

    private function transformDeployment(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'activated_at' => $row['activated_at'],
            'latest_tx_cur' => (int) $row['latest_tx_cur'],
            'latest_tx_new' => (int) $row['latest_tx_new'],
            'network_type' => $row['network_type'],
            'antenna_installed' => $row['antenna_installed'] !== null ? (bool) $row['antenna_installed'] : null,
            'latency_ms' => $row['latency_ms'] !== null ? (int) $row['latency_ms'] : null,
            'rssi_before' => $row['rssi_before'] !== null ? (float) $row['rssi_before'] : null,
            'rssi_after' => $row['rssi_after'] !== null ? (float) $row['rssi_after'] : null,
            'primary_ip_address' => $row['primary_ip_address'],
            'secondary_ip_address' => $row['secondary_ip_address'],
            'primary_network' => $row['primary_network'],
            'secondary_network' => $row['secondary_network'],
            'primary_phone_number' => $row['primary_phone_number'],
            'has_power_backup' => (bool) $row['has_power_backup'],
            'carepro_accessible' => (bool) $row['carepro_accessible'],
            'legacy_searchable' => (bool) $row['legacy_searchable'],
            'legacy_uninstalled' => (bool) $row['legacy_uninstalled'],
            'boosting_required' => (bool) $row['boosting_required'],
            'status' => $row['status'],
            'notes' => $row['notes'],
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
            'submitted_by_name' => trim((string) ($row['submitted_by_name'] ?? '')) ?: null,
            'phase_name' => $row['phase_name'],
            'facility' => [
                'id' => (int) $row['facility_id'],
                'name' => $row['facility_name'],
                'mfl_code' => $row['mfl_code'],
            ],
            'district' => [
                'id' => (int) $row['district_id'],
                'name' => $row['district_name'],
            ],
            'province' => [
                'id' => (int) $row['province_id'],
                'name' => $row['province_name'],
            ],
        ];
    }

    private function toDatabaseBoolean(?bool $value): ?int
    {
        if ($value === null) {
            return null;
        }

        return $value ? 1 : 0;
    }
}
