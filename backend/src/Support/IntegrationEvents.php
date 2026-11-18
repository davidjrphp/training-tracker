<?php

declare(strict_types=1);

namespace App\Support;

use PDO;
use Throwable;

/**
 * Transactional outbox for lifecycle events (SRS IR-2 / IR-3).
 *
 * Events are written to integration_events in the same database as the change that
 * produced them. A future dispatcher can sign and POST them to webhook subscribers or
 * translate them into xAPI statements for an LRS. Recording never blocks the main action.
 *
 * Event types: learner.created, attendance.recorded, assessment.submitted,
 * training.completed, certificate.issued
 */
final class IntegrationEvents
{
    public function __construct(
        private readonly PDO $db,
    ) {
    }

    public function record(string $eventType, string $entityType, ?int $entityId, array $payload): void
    {
        try {
            $statement = $this->db->prepare(
                'INSERT INTO integration_events (event_type, entity_type, entity_id, payload)
                 VALUES (:event_type, :entity_type, :entity_id, :payload)'
            );
            $statement->execute([
                'event_type' => $eventType,
                'entity_type' => $entityType,
                'entity_id' => $entityId,
                'payload' => json_encode(
                    ['event' => $eventType, 'occurred_at' => gmdate('c')] + $payload,
                    JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
                ),
            ]);
        } catch (Throwable) {
            // Integration hooks must never break the learner or staff workflow.
        }
    }
}
