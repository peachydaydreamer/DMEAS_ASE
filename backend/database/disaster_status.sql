-- Step 63. Import into your existing DMEAS database after Steps 59 to 62.
-- One public milestone per stage, with the officer and time retained for audit.
CREATE TABLE IF NOT EXISTS disaster_status_history (
    status_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    report_id INT NOT NULL,
    stage VARCHAR(32) NOT NULL,
    public_message VARCHAR(500) NOT NULL,
    updated_by INT NOT NULL,
    recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_disaster_public_stage UNIQUE (report_id, stage),
    CONSTRAINT fk_disaster_stage_report FOREIGN KEY (report_id) REFERENCES disaster_reports(report_id),
    CONSTRAINT fk_disaster_stage_officer FOREIGN KEY (updated_by) REFERENCES users(user_id),
    CONSTRAINT chk_disaster_public_stage CHECK
        (stage IN ('under_investigation','area_evacuated','under_control','resolved'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
