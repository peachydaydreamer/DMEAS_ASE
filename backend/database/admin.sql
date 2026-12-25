-- Step 64. Import in the same database as the existing users and roles tables.
-- No existing account, password or role is changed by the import.
CREATE TABLE IF NOT EXISTS admin_activity_logs (
    log_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    actor_id INT NOT NULL,
    action_name VARCHAR(50) NOT NULL,
    target_user_id INT DEFAULT NULL,
    resource_id INT DEFAULT NULL,
    old_value VARCHAR(50) DEFAULT NULL,
    new_value VARCHAR(50) DEFAULT NULL,
    reason VARCHAR(255) DEFAULT NULL,
    revoked_through BIGINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_admin_activity_actor FOREIGN KEY (actor_id) REFERENCES users(user_id),
    CONSTRAINT fk_admin_activity_target FOREIGN KEY (target_user_id) REFERENCES users(user_id),
    INDEX idx_activity_target_time (target_user_id, revoked_through),
    INDEX idx_activity_actor (actor_id, log_id),
    INDEX idx_activity_action (action_name, log_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
