-- Step 61. Select the same database as backend/.env in phpMyAdmin first.
-- The existing users.user_id is a signed INT. No existing rows are modified.
CREATE TABLE IF NOT EXISTS shelters (
    shelter_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    shelter_name VARCHAR(100) NOT NULL,
    address VARCHAR(255) NOT NULL,
    latitude DECIMAL(10,8) NOT NULL,
    longitude DECIMAL(11,8) NOT NULL,
    capacity INT NOT NULL,
    occupied INT NOT NULL DEFAULT 0,
    is_open TINYINT(1) NOT NULL DEFAULT 0,
    evacuation_info VARCHAR(1000) NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    created_by INT NOT NULL,
    updated_by INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_shelter_name_address UNIQUE (shelter_name, address),
    CONSTRAINT fk_shelter_creator FOREIGN KEY (created_by) REFERENCES users(user_id),
    CONSTRAINT fk_shelter_editor FOREIGN KEY (updated_by) REFERENCES users(user_id),
    CONSTRAINT chk_shelter_latitude CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT chk_shelter_longitude CHECK (longitude BETWEEN -180 AND 180),
    CONSTRAINT chk_shelter_capacity CHECK (capacity > 0),
    CONSTRAINT chk_shelter_occupied CHECK (occupied >= 0 AND occupied <= capacity),
    CONSTRAINT chk_shelter_open CHECK (is_open IN (0, 1)),
    CONSTRAINT chk_shelter_revision CHECK (revision > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
