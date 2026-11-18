<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Modules\Auth\AuthService;
use App\Modules\Auth\UserRepository;
use App\Support\AuditLogger;
use App\Support\Database;
use App\Support\EmailService;
use PDO;
use Throwable;

final class StakeholderEngagementService
{
    private const PROJECT_ENGAGEMENT_TYPES = [
        'schiss',
        'adhiss',
    ];

    private const ENGAGEMENT_FREQUENCIES = [
        'weekly',
        'monthly',
        'quarterly',
        'ad_hoc',
        'other',
    ];

    private const MEETING_TYPES = [
        'demo',
        'issue_resolution',
        'update',
        'training_orientation',
        'other',
    ];

    private const INVITATION_DIRECTIONS = [
        'invited_by_stakeholder',
        'inviting_stakeholder',
    ];

    private const ALLOWED_EXTENSIONS = [
        'pdf',
        'doc',
        'docx',
        'xls',
        'xlsx',
        'csv',
    ];

    private const MAX_FILE_BYTES = 10485760;
    private const MAX_ATTACHMENTS = 5;

    public function __construct(
        private readonly PDO $db,
        private readonly UserRepository $users,
        private readonly AuthService $auth,
        private readonly AuditLogger $audit,
        private readonly EmailService $mail,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, new UserRepository($db), AuthService::make(), new AuditLogger($db), new EmailService());
    }

    public function list(Request $request): void
    {
        $this->requireAuthenticatedUser($request);

        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(500, max(1, (int) $request->input('per_page', 10)));
        $offset = ($page - 1) * $perPage;

        if (! $this->schemaReady()) {
            Response::json([
                'success' => true,
                'message' => 'Stakeholder engagement storage is not ready yet. Run migration 012_create_stakeholder_engagements.sql.',
                'data' => [
                    'items' => [],
                    'schema_ready' => false,
                    'pagination' => [
                        'page' => $page,
                        'per_page' => $perPage,
                        'total' => 0,
                        'total_pages' => 0,
                    ],
                ],
            ]);

            return;
        }

        $countStatement = $this->db->query('SELECT COUNT(*) FROM stakeholder_engagements');
        $total = (int) ($countStatement->fetchColumn() ?: 0);
        $totalPages = $total > 0 ? (int) ceil($total / $perPage) : 1;

        $statement = $this->db->prepare(
            'SELECT
                se.id,
                se.public_reference_code,
                se.project_engagement_type,
                se.engagement_date,
                se.stakeholder_name,
                se.stakeholder_organization,
                se.meeting_title,
                se.technical_lane,
                se.engagement_frequencies,
                se.meeting_type,
                se.technical_lead_name,
                se.invitation_direction,
                se.created_at,
                creator.first_name AS creator_first_name,
                creator.last_name AS creator_last_name,
                COUNT(sea.id) AS attachment_count
             FROM stakeholder_engagements se
             INNER JOIN users creator ON creator.id = se.created_by_user_id
             LEFT JOIN stakeholder_engagement_attachments sea
                ON sea.stakeholder_engagement_id = se.id
             GROUP BY
                se.id,
                se.public_reference_code,
                se.project_engagement_type,
                se.engagement_date,
                se.stakeholder_name,
                se.stakeholder_organization,
                se.meeting_title,
                se.technical_lane,
                se.engagement_frequencies,
                se.meeting_type,
                se.technical_lead_name,
                se.invitation_direction,
                se.created_at,
                creator.first_name,
                creator.last_name
             ORDER BY se.created_at DESC
             LIMIT :limit OFFSET :offset'
        );
        $statement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $statement->bindValue(':offset', $offset, PDO::PARAM_INT);
        $statement->execute();

        Response::json([
            'success' => true,
            'message' => 'Stakeholder engagements loaded successfully.',
            'data' => [
                'items' => array_map(fn (array $row): array => $this->transformEngagementRow($row), $statement->fetchAll() ?: []),
                'schema_ready' => true,
                'lookups' => [
                    'organizations' => $this->listOrganizations(),
                    'technical_lanes' => $this->listTechnicalLanes(),
                ],
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total' => $total,
                    'total_pages' => $totalPages,
                ],
            ],
        ]);
    }

    public function details(Request $request): void
    {
        $this->requireAuthenticatedUser($request);

        $engagementId = (int) $request->input('engagement_id', 0);

        if ($engagementId < 1) {
            throw new ValidationException('A valid stakeholder engagement is required.', [
                'engagement_id' => 'Select a valid stakeholder engagement record.',
            ]);
        }

        if (! $this->schemaReady()) {
            throw new HttpException(
                'Stakeholder engagement storage is not ready yet. Run migration 012_create_stakeholder_engagements.sql.',
                409
            );
        }

        $engagement = $this->findEngagementRow($engagementId);

        if ($engagement === null) {
            throw new HttpException('Stakeholder engagement record not found.', 404);
        }

        Response::json([
            'success' => true,
            'message' => 'Stakeholder engagement details loaded successfully.',
            'data' => [
                'engagement' => $this->buildEngagementResponse($engagementId, $engagement),
            ],
        ]);
    }

    public function downloadAttachment(Request $request): void
    {
        $this->requireAuthenticatedUser($request);

        $attachmentId = (int) $request->input('attachment_id', 0);
        $disposition = strtolower($request->string('disposition', 'attachment'));
        $disposition = $disposition === 'inline' ? 'inline' : 'attachment';

        if ($attachmentId < 1) {
            throw new ValidationException('A valid attachment is required.', [
                'attachment_id' => 'Select a valid attachment.',
            ]);
        }

        if (! $this->schemaReady()) {
            throw new HttpException(
                'Stakeholder engagement storage is not ready yet. Run migration 012_create_stakeholder_engagements.sql.',
                409
            );
        }

        $statement = $this->db->prepare(
            'SELECT
                sea.id,
                sea.original_name,
                sea.stored_name,
                sea.storage_path,
                sea.mime_type,
                sea.file_size,
                sea.created_at,
                se.id AS engagement_id,
                se.public_reference_code
             FROM stakeholder_engagement_attachments sea
             INNER JOIN stakeholder_engagements se
                ON se.id = sea.stakeholder_engagement_id
             WHERE sea.id = :id
             LIMIT 1'
        );
        $statement->execute(['id' => $attachmentId]);
        $attachment = $statement->fetch();

        if (! is_array($attachment)) {
            throw new HttpException('Attachment not found.', 404);
        }

        $absolutePath = dirname(__DIR__, 3) . '/' . ltrim((string) $attachment['storage_path'], '/');

        if (! is_file($absolutePath)) {
            throw new HttpException('The requested attachment file is no longer available.', 404);
        }

        $mimeType = trim((string) ($attachment['mime_type'] ?? ''));
        if ($mimeType === '') {
            $detectedMime = function_exists('mime_content_type') ? mime_content_type($absolutePath) : false;
            $mimeType = is_string($detectedMime) && trim($detectedMime) !== ''
                ? trim($detectedMime)
                : 'application/octet-stream';
        }

        $fileSize = (int) (filesize($absolutePath) ?: 0);
        $originalName = (string) $attachment['original_name'];
        $safeAsciiName = preg_replace('/[^A-Za-z0-9._-]/', '_', $originalName) ?: 'attachment';
        $encodedName = rawurlencode($originalName);

        http_response_code(200);
        header('Content-Type: ' . $mimeType);
        header('Content-Length: ' . (string) $fileSize);
        header('Cache-Control: private, max-age=0, must-revalidate');
        header('X-Content-Type-Options: nosniff');
        header(sprintf(
            'Content-Disposition: %s; filename="%s"; filename*=UTF-8\'\'%s',
            $disposition,
            $safeAsciiName,
            $encodedName
        ));

        readfile($absolutePath);
    }

    public function create(Request $request): void
    {
        $user = $this->requireAuthenticatedUser($request);

        if (! $this->schemaReady()) {
            throw new HttpException(
                'Stakeholder engagement storage is not ready yet. Run migration 012_create_stakeholder_engagements.sql.',
                409
            );
        }

        $frequencies = $request->body()['engagement_frequencies'] ?? [];
        if (is_string($frequencies) && $frequencies !== '') {
            $decoded = json_decode($frequencies, true);
            $frequencies = is_array($decoded) ? $decoded : [$frequencies];
        }
        if (! is_array($frequencies)) {
            $frequencies = [];
        }

        $attachments = $request->files('attachments');

        $payload = [
            'project_engagement_type' => $request->string('project_engagement_type'),
            'engagement_date' => $request->string('engagement_date'),
            'stakeholder_name' => $request->string('stakeholder_name'),
            'stakeholder_organization_id' => (int) $request->input('stakeholder_organization_id', 0),
            'stakeholder_organization_other' => trim($request->string('stakeholder_organization_other')),
            'meeting_title' => $request->string('meeting_title'),
            'engagement_frequencies' => array_values(array_unique(array_map(
                static fn (mixed $value): string => trim((string) $value),
                $frequencies
            ))),
            'engagement_frequency_other' => $request->string('engagement_frequency_other'),
            'meeting_type' => $request->string('meeting_type'),
            'meeting_type_other' => $request->string('meeting_type_other'),
            'key_outcomes' => $request->string('key_outcomes'),
            'next_steps' => $request->string('next_steps'),
            'invitation_direction' => $request->string('invitation_direction'),
        ];

        $payload['technical_lead_name'] = trim((string) (($user['first_name'] ?? '') . ' ' . ($user['last_name'] ?? '')));
        $payload['technical_lane'] = trim((string) ($user['technical_lane_code'] ?? ''));

        if ($payload['stakeholder_organization_id'] >= 1) {
            $payload['stakeholder_organization'] = $this->findOrganizationName($payload['stakeholder_organization_id']) ?? '';
        } else {
            $payload['stakeholder_organization'] = $payload['stakeholder_organization_other'];
        }

        $errors = [];

        if (! in_array($payload['project_engagement_type'], self::PROJECT_ENGAGEMENT_TYPES, true)) {
            $errors['project_engagement_type'] = 'Select a valid project/engagement type.';
        }

        if (! $this->isValidDate($payload['engagement_date'])) {
            $errors['engagement_date'] = 'Enter a valid engagement date.';
        }

        foreach ([
            'meeting_title' => 180,
            'technical_lead_name' => 180,
            'engagement_frequency_other' => 180,
            'meeting_type_other' => 180,
        ] as $field => $maxLength) {
            if (in_array($field, ['engagement_frequency_other', 'meeting_type_other'], true)) {
                if ($payload[$field] !== '' && mb_strlen($payload[$field]) > $maxLength) {
                    $errors[$field] = 'Keep this response within ' . $maxLength . ' characters.';
                }
                continue;
            }

            if ($payload[$field] === '') {
                $errors[$field] = 'This field is required.';
            } elseif (mb_strlen($payload[$field]) > $maxLength) {
                $errors[$field] = 'Keep this response within ' . $maxLength . ' characters.';
            }
        }

        if ($payload['stakeholder_name'] !== '' && mb_strlen($payload['stakeholder_name']) > 180) {
            $errors['stakeholder_name'] = 'Keep this response within 180 characters.';
        }

        if ($payload['stakeholder_organization'] === '') {
            $errors['stakeholder_organization_id'] = 'Select a stakeholder organization or type one manually.';
        } elseif (mb_strlen($payload['stakeholder_organization']) > 180) {
            $errors['stakeholder_organization_id'] = 'Keep the organization name within 180 characters.';
        } elseif ($payload['stakeholder_organization_id'] >= 1 && $this->findOrganizationName($payload['stakeholder_organization_id']) === null) {
            $errors['stakeholder_organization_id'] = 'Select a valid stakeholder organization.';
        }

        if ($payload['technical_lead_name'] === '') {
            $errors['technical_lead_name'] = 'You must be signed in with a valid technical lead account.';
        }

        if ($payload['technical_lane'] === '') {
            $errors['technical_lane'] = 'Assign a technical lane to this technical lead account before submitting engagements.';
        } elseif (! in_array($payload['technical_lane'], array_column($this->listTechnicalLanes(), 'code'), true)) {
            $errors['technical_lane'] = 'Select a valid technical lane.';
        }

        if ($payload['engagement_frequencies'] === []) {
            $errors['engagement_frequencies'] = 'Select at least one engagement frequency.';
        } else {
            foreach ($payload['engagement_frequencies'] as $frequency) {
                if (! in_array($frequency, self::ENGAGEMENT_FREQUENCIES, true)) {
                    $errors['engagement_frequencies'] = 'Select valid engagement frequencies.';
                    break;
                }
            }
        }

        if (
            in_array('other', $payload['engagement_frequencies'], true) &&
            $payload['engagement_frequency_other'] === ''
        ) {
            $errors['engagement_frequency_other'] = 'Describe the other engagement frequency.';
        }

        if (! in_array($payload['meeting_type'], self::MEETING_TYPES, true)) {
            $errors['meeting_type'] = 'Select a valid meeting type.';
        }

        if ($payload['meeting_type'] === 'other' && $payload['meeting_type_other'] === '') {
            $errors['meeting_type_other'] = 'Describe the other meeting type.';
        }

        if ($payload['key_outcomes'] === '') {
            $errors['key_outcomes'] = 'Summarize the key outcomes.';
        }

        if ($payload['next_steps'] === '') {
            $errors['next_steps'] = 'Capture the agreed next steps.';
        }

        if (! in_array($payload['invitation_direction'], self::INVITATION_DIRECTIONS, true)) {
            $errors['invitation_direction'] = 'Select who initiated the engagement.';
        }

        $attachmentErrors = $this->validateAttachments($attachments);
        if ($attachmentErrors !== []) {
            $errors = array_merge($errors, $attachmentErrors);
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        $referenceCode = $this->generateReferenceCode();
        $storedAttachments = [];

        $this->db->beginTransaction();

        try {
            $insertEngagement = $this->db->prepare(
                'INSERT INTO stakeholder_engagements (
                    public_reference_code,
                    project_engagement_type,
                    engagement_date,
                    stakeholder_name,
                    stakeholder_organization,
                    meeting_title,
                    technical_lane,
                    engagement_frequencies,
                    engagement_frequency_other,
                    meeting_type,
                    meeting_type_other,
                    technical_lead_name,
                    key_outcomes,
                    next_steps,
                    invitation_direction,
                    created_by_user_id
                 ) VALUES (
                    :public_reference_code,
                    :project_engagement_type,
                    :engagement_date,
                    :stakeholder_name,
                    :stakeholder_organization,
                    :meeting_title,
                    :technical_lane,
                    :engagement_frequencies,
                    :engagement_frequency_other,
                    :meeting_type,
                    :meeting_type_other,
                    :technical_lead_name,
                    :key_outcomes,
                    :next_steps,
                    :invitation_direction,
                    :created_by_user_id
                 )'
            );

            $insertEngagement->execute([
                'public_reference_code' => $referenceCode,
                'project_engagement_type' => $payload['project_engagement_type'],
                'engagement_date' => $payload['engagement_date'],
                'stakeholder_name' => $payload['stakeholder_name'] !== '' ? $payload['stakeholder_name'] : null,
                'stakeholder_organization' => $payload['stakeholder_organization'],
                'meeting_title' => $payload['meeting_title'],
                'technical_lane' => $payload['technical_lane'],
                'engagement_frequencies' => json_encode($payload['engagement_frequencies'], JSON_UNESCAPED_UNICODE),
                'engagement_frequency_other' => $payload['engagement_frequency_other'] !== '' ? $payload['engagement_frequency_other'] : null,
                'meeting_type' => $payload['meeting_type'],
                'meeting_type_other' => $payload['meeting_type_other'] !== '' ? $payload['meeting_type_other'] : null,
                'technical_lead_name' => $payload['technical_lead_name'],
                'key_outcomes' => $payload['key_outcomes'],
                'next_steps' => $payload['next_steps'],
                'invitation_direction' => $payload['invitation_direction'],
                'created_by_user_id' => (int) $user['id'],
            ]);

            $engagementId = (int) $this->db->lastInsertId();

            if ($attachments !== []) {
                $insertAttachment = $this->db->prepare(
                    'INSERT INTO stakeholder_engagement_attachments (
                        stakeholder_engagement_id,
                        original_name,
                        stored_name,
                        storage_path,
                        mime_type,
                        file_size
                     ) VALUES (
                        :stakeholder_engagement_id,
                        :original_name,
                        :stored_name,
                        :storage_path,
                        :mime_type,
                        :file_size
                     )'
                );

                foreach ($attachments as $attachment) {
                    if (($attachment['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
                        continue;
                    }

                    $stored = $this->storeAttachment($referenceCode, $attachment);
                    $storedAttachments[] = $stored['absolute_path'];

                    $insertAttachment->execute([
                        'stakeholder_engagement_id' => $engagementId,
                        'original_name' => $stored['original_name'],
                        'stored_name' => $stored['stored_name'],
                        'storage_path' => $stored['storage_path'],
                        'mime_type' => $stored['mime_type'],
                        'file_size' => $stored['file_size'],
                    ]);
                }
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            foreach ($storedAttachments as $filePath) {
                if (is_file($filePath)) {
                    @unlink($filePath);
                }
            }

            throw new HttpException('Unable to save the stakeholder engagement at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $engagement = $this->findEngagementRow($engagementId);
        $engagementResponse = $engagement !== null
            ? $this->buildEngagementResponse($engagementId, $engagement)
            : null;

        $this->audit->log(
            $request,
            (int) $user['id'],
            'stakeholder_engagement',
            $engagementId,
            'create',
            null,
            $engagementResponse
        );

        $this->notifySupervisorsOfSubmission($engagementResponse);

        Response::json([
            'success' => true,
            'message' => 'Stakeholder engagement submitted successfully.',
            'data' => [
                'engagement' => $engagementResponse,
            ],
        ], 201);
    }

    private function transformEngagementRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'reference_code' => $row['public_reference_code'],
            'project_engagement_type' => $row['project_engagement_type'] ?? null,
            'project_engagement_type_label' => strtoupper((string) ($row['project_engagement_type'] ?? '')),
            'engagement_date' => $row['engagement_date'],
            'stakeholder_name' => $row['stakeholder_name'],
            'stakeholder_organization' => $row['stakeholder_organization'],
            'meeting_title' => $row['meeting_title'],
            'technical_lane' => $row['technical_lane'],
            'technical_lane_label' => $this->technicalLaneLabel($row['technical_lane']),
            'engagement_frequencies' => $this->decodeJsonArray($row['engagement_frequencies'] ?? '[]'),
            'meeting_type' => $row['meeting_type'],
            'meeting_type_label' => $this->meetingTypeLabel($row['meeting_type']),
            'technical_lead_name' => $row['technical_lead_name'],
            'invitation_direction' => $row['invitation_direction'],
            'invitation_direction_label' => $this->invitationLabel($row['invitation_direction']),
            'created_at' => $row['created_at'],
            'created_by_name' => trim(($row['creator_first_name'] ?? '') . ' ' . ($row['creator_last_name'] ?? '')),
            'attachment_count' => isset($row['attachment_count']) ? (int) $row['attachment_count'] : 0,
        ];
    }

    private function findEngagementRow(int $engagementId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT
                se.id,
                se.public_reference_code,
                se.project_engagement_type,
                se.engagement_date,
                se.stakeholder_name,
                se.stakeholder_organization,
                se.meeting_title,
                se.technical_lane,
                se.engagement_frequencies,
                se.engagement_frequency_other,
                se.meeting_type,
                se.meeting_type_other,
                se.technical_lead_name,
                se.key_outcomes,
                se.next_steps,
                se.invitation_direction,
                se.created_at,
                creator.first_name AS creator_first_name,
                creator.last_name AS creator_last_name,
                (
                    SELECT COUNT(*)
                    FROM stakeholder_engagement_attachments sea
                    WHERE sea.stakeholder_engagement_id = se.id
                ) AS attachment_count
             FROM stakeholder_engagements se
             INNER JOIN users creator ON creator.id = se.created_by_user_id
             WHERE se.id = :id
             LIMIT 1'
        );
        $statement->execute(['id' => $engagementId]);
        $row = $statement->fetch();

        return is_array($row) ? $row : null;
    }

    private function buildEngagementResponse(int $engagementId, array $engagement): array
    {
        $attachmentStatement = $this->db->prepare(
            'SELECT id, original_name, mime_type, file_size, created_at
             FROM stakeholder_engagement_attachments
             WHERE stakeholder_engagement_id = :id
             ORDER BY created_at ASC'
        );
        $attachmentStatement->execute(['id' => $engagementId]);

        return array_merge(
            $this->transformEngagementRow($engagement),
            [
                'engagement_frequency_other' => $engagement['engagement_frequency_other'],
                'meeting_type_other' => $engagement['meeting_type_other'],
                'key_outcomes' => $engagement['key_outcomes'],
                'next_steps' => $engagement['next_steps'],
                'attachments' => array_map(
                    fn (array $row): array => $this->transformAttachmentRow($row),
                    $attachmentStatement->fetchAll() ?: []
                ),
            ]
        );
    }

    private function transformAttachmentRow(array $row): array
    {
        $mimeType = trim((string) ($row['mime_type'] ?? ''));
        $name = strtolower((string) ($row['original_name'] ?? ''));
        $extension = pathinfo($name, PATHINFO_EXTENSION);
        $isPreviewable = str_starts_with($mimeType, 'image/')
            || str_contains($mimeType, 'pdf')
            || str_starts_with($mimeType, 'text/')
            || in_array($extension, ['pdf', 'csv', 'txt'], true);

        return [
            'id' => (int) $row['id'],
            'original_name' => $row['original_name'],
            'mime_type' => $mimeType,
            'file_size' => (int) ($row['file_size'] ?? 0),
            'created_at' => $row['created_at'],
            'is_previewable' => $isPreviewable,
        ];
    }

    private function listOrganizations(): array
    {
        $statement = $this->db->query(
            'SELECT id, name AS label
             FROM organizations
             ORDER BY name ASC'
        );

        return $statement->fetchAll() ?: [];
    }

    private function findOrganizationName(int $organizationId): ?string
    {
        if ($organizationId < 1) {
            return null;
        }

        $statement = $this->db->prepare(
            'SELECT name
             FROM organizations
             WHERE id = :id
             LIMIT 1'
        );
        $statement->execute(['id' => $organizationId]);
        $value = $statement->fetchColumn();

        return is_string($value) ? $value : null;
    }

    private function listTechnicalLanes(): array
    {
        if (! $this->users->tableExists('technical_lanes')) {
            return [
                ['code' => 'capacity_building_adoption', 'label' => 'Capacity Building & Adoption'],
                ['code' => 'health_informatics', 'label' => 'Health Informatics'],
                ['code' => 'software_development', 'label' => 'Software Development'],
                ['code' => 'itsm', 'label' => 'ITSM'],
                ['code' => 'business_analysis', 'label' => 'Business Analysis'],
            ];
        }

        $statement = $this->db->query(
            'SELECT code, name AS label
             FROM technical_lanes
             WHERE is_active = 1
             ORDER BY name ASC'
        );

        return $statement->fetchAll() ?: [];
    }

    private function validateAttachments(array $attachments): array
    {
        $errors = [];
        $activeFiles = array_values(array_filter(
            $attachments,
            static fn (array $file): bool => ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE
        ));

        if (count($activeFiles) > self::MAX_ATTACHMENTS) {
            $errors['attachments'] = 'Upload no more than ' . self::MAX_ATTACHMENTS . ' attachment files.';
            return $errors;
        }

        foreach ($activeFiles as $index => $attachment) {
            $fieldKey = 'attachments';
            $errorCode = (int) ($attachment['error'] ?? UPLOAD_ERR_NO_FILE);

            if ($errorCode !== UPLOAD_ERR_OK) {
                $errors[$fieldKey] = 'One or more attachments could not be uploaded.';
                break;
            }

            $fileSize = (int) ($attachment['size'] ?? 0);
            if ($fileSize > self::MAX_FILE_BYTES) {
                $errors[$fieldKey] = 'Each attachment must be 10 MB or smaller.';
                break;
            }

            $extension = strtolower(pathinfo((string) ($attachment['name'] ?? ''), PATHINFO_EXTENSION));
            if (! in_array($extension, self::ALLOWED_EXTENSIONS, true)) {
                $errors[$fieldKey] = 'Attachments must be PDF, Word, Excel, or CSV files.';
                break;
            }

            if (! is_uploaded_file((string) ($attachment['tmp_name'] ?? ''))) {
                $errors[$fieldKey] = 'One or more attachments could not be verified.';
                break;
            }

            if ($index >= self::MAX_ATTACHMENTS) {
                break;
            }
        }

        return $errors;
    }

    private function storeAttachment(string $referenceCode, array $attachment): array
    {
        $extension = strtolower(pathinfo((string) ($attachment['name'] ?? ''), PATHINFO_EXTENSION));
        $storedName = strtolower($referenceCode) . '-' . bin2hex(random_bytes(8)) . '.' . $extension;
        $relativeDirectory = 'storage/stakeholder-engagements/' . date('Y') . '/' . date('m');
        $absoluteDirectory = dirname(__DIR__, 3) . '/' . $relativeDirectory;

        if (! is_dir($absoluteDirectory) && ! mkdir($absoluteDirectory, 0775, true) && ! is_dir($absoluteDirectory)) {
            throw new HttpException('Unable to prepare attachment storage.', 500);
        }

        $absolutePath = $absoluteDirectory . '/' . $storedName;

        if (! move_uploaded_file((string) $attachment['tmp_name'], $absolutePath)) {
            throw new HttpException('Unable to store one of the attachments.', 500);
        }

        return [
            'original_name' => (string) $attachment['name'],
            'stored_name' => $storedName,
            'storage_path' => $relativeDirectory . '/' . $storedName,
            'absolute_path' => $absolutePath,
            'mime_type' => (string) ($attachment['type'] ?? ''),
            'file_size' => (int) ($attachment['size'] ?? 0),
        ];
    }

    private function generateReferenceCode(): string
    {
        return 'SEG-' . strtoupper(bin2hex(random_bytes(4)));
    }

    private function decodeJsonArray(string $value): array
    {
        $decoded = json_decode($value, true);

        return is_array($decoded) ? array_values($decoded) : [];
    }

    private function technicalLaneLabel(string $value): string
    {
        return match ($value) {
            'capacity_building_adoption' => 'Capacity Building & Adoption',
            'health_informatics' => 'Health Informatics',
            'software_development' => 'Software Development',
            'itsm' => 'ITSM',
            'business_analysis' => 'Business Analysis',
            default => $value,
        };
    }

    private function meetingTypeLabel(string $value): string
    {
        return match ($value) {
            'demo' => 'Demo',
            'issue_resolution' => 'Issue Resolution',
            'update' => 'Update',
            'training_orientation' => 'Training/Orientation',
            'other' => 'Other',
            default => $value,
        };
    }

    private function invitationLabel(string $value): string
    {
        return match ($value) {
            'invited_by_stakeholder' => 'We were invited by the stakeholder',
            'inviting_stakeholder' => 'We are inviting the stakeholder',
            default => $value,
        };
    }

    private function schemaReady(): bool
    {
        $statement = $this->db->prepare(
            'SELECT COUNT(*)
             FROM information_schema.tables
             WHERE table_schema = DATABASE()
               AND table_name IN (\'stakeholder_engagements\', \'stakeholder_engagement_attachments\')'
        );
        $statement->execute();

        return (int) $statement->fetchColumn() === 2;
    }

    private function isValidDate(string $value): bool
    {
        if ($value === '') {
            return false;
        }

        $date = \DateTimeImmutable::createFromFormat('Y-m-d', $value);

        return $date !== false && $date->format('Y-m-d') === $value;
    }

    private function requireAuthenticatedUser(Request $request): array
    {
        $user = $this->auth->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        if (! in_array($user['role_code'] ?? null, ['admin', 'supervisor'], true)) {
            throw new HttpException('You are not authorized to access this resource.', 403);
        }

        return $user;
    }

    private function notifySupervisorsOfSubmission(?array $engagement): void
    {
        if ($engagement === null) {
            return;
        }

        $supervisors = $this->users->listActiveUsersByRoles(['supervisor']);

        foreach ($supervisors as $supervisor) {
            $email = trim((string) ($supervisor['email'] ?? ''));

            if ($email === '') {
                continue;
            }

            $name = trim((string) (($supervisor['first_name'] ?? '') . ' ' . ($supervisor['last_name'] ?? '')));

            try {
                $this->mail->sendStakeholderEngagementReviewNotification(
                    $email,
                    $name,
                    (string) ($engagement['technical_lead_name'] ?? 'Technical lead'),
                    (string) (($engagement['technical_lane_label'] ?? '') !== '' ? $engagement['technical_lane_label'] : ($engagement['technical_lane'] ?? '')),
                    (string) ($engagement['stakeholder_organization'] ?? ''),
                    (string) ($engagement['engagement_date'] ?? ''),
                    (string) ($engagement['reference_code'] ?? ''),
                );
            } catch (Throwable $exception) {
                error_log('[mail.error] stakeholder_engagement_review_notification ' . $exception->getMessage());
            }
        }
    }
}

