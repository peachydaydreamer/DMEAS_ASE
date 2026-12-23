CREATE DATABASE IF NOT EXISTS dmeas_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE dmeas_db;

-- User roles
CREATE TABLE IF NOT EXISTS roles (
    role_id INT AUTO_INCREMENT PRIMARY KEY,
    role_name VARCHAR(50) NOT NULL UNIQUE
);

-- Default system roles
INSERT IGNORE INTO roles (role_name)
VALUES
    ('civilian'),
    ('authority'),
    ('admin');

-- User accounts
CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    phone_number VARCHAR(20),
    role_id INT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (role_id)
        REFERENCES roles(role_id)
);

-- Disaster Reports Table

CREATE TABLE IF NOT EXISTS disaster_reports (
    report_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category_id INT NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    severity ENUM('low', 'medium', 'high', 'critical') NOT NULL,
    location VARCHAR(255) NOT NULL,
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    media_url VARCHAR(500),
    status ENUM(
        'pending',
        'verified',
        'rejected',
        'in_progress',
        'resolved'
    ) DEFAULT 'pending',
    verified_by INT DEFAULT NULL,
    verified_at DATETIME DEFAULT NULL,
    verification_remarks TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (category_id) REFERENCES disaster_categories(category_id),
    FOREIGN KEY (verified_by) REFERENCES users(user_id)
);

-- Disaster Verification History Table

CREATE TABLE IF NOT EXISTS disaster_verification_history (
    verification_id INT AUTO_INCREMENT PRIMARY KEY,
    report_id INT NOT NULL,
    reviewed_by INT NOT NULL,
    decision ENUM('verified', 'rejected') NOT NULL,
    remarks TEXT NOT NULL,
    reviewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (report_id)
        REFERENCES disaster_reports(report_id),

    FOREIGN KEY (reviewed_by)
        REFERENCES users(user_id)
);