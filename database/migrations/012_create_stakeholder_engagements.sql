START TRANSACTION;

CREATE TABLE stakeholder_engagements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_reference_code VARCHAR(64) NOT NULL,
    engagement_date DATE NOT NULL,
    stakeholder_name VARCHAR(180) NOT NULL,
    stakeholder_organization VARCHAR(180) NOT NULL,
    meeting_title VARCHAR(180) NOT NULL,
    technical_lane VARCHAR(80) NOT NULL,
    engagement_frequencies JSON NOT NULL,
    engagement_frequency_other VARCHAR(180) DEFAULT NULL,
    meeting_type VARCHAR(80) NOT NULL,
    meeting_type_other VARCHAR(180) DEFAULT NULL,
    technical_lead_name VARCHAR(180) NOT NULL,
    key_outcomes TEXT NOT NULL,
    next_steps TEXT NOT NULL,
    invitation_direction ENUM('invited_by_stakeholder', 'inviting_stakeholder') NOT NULL,
    created_by_user_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ux_stakeholder_engagements_public_reference_code (public_reference_code),
    KEY idx_stakeholder_engagements_engagement_date (engagement_date),
    KEY idx_stakeholder_engagements_lane (technical_lane),
    KEY idx_stakeholder_engagements_meeting_type (meeting_type),
    CONSTRAINT fk_stakeholder_engagements_created_by
        FOREIGN KEY (created_by_user_id) REFERENCES users (id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE stakeholder_engagement_attachments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    stakeholder_engagement_id BIGINT UNSIGNED NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    storage_path VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) DEFAULT NULL,
    file_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_stakeholder_engagement_attachments_engagement (stakeholder_engagement_id),
    CONSTRAINT fk_stakeholder_engagement_attachments_engagement
        FOREIGN KEY (stakeholder_engagement_id) REFERENCES stakeholder_engagements (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

COMMIT;
