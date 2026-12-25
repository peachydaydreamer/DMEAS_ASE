-- Run once in a fresh database. The launcher handles this automatically.
CREATE TABLE IF NOT EXISTS roles (
  role_id INT NOT NULL PRIMARY KEY, role_name VARCHAR(20) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO roles VALUES (1,'civilian'),(2,'authority'),(3,'admin')
ON DUPLICATE KEY UPDATE role_id=VALUES(role_id);

CREATE TABLE IF NOT EXISTS users (
  user_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL, phone_number VARCHAR(25), role_id INT NOT NULL DEFAULT 1,
  is_active TINYINT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY(role_id) REFERENCES roles(role_id), CHECK(is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS disaster_categories (
  category_id INT PRIMARY KEY, category_name VARCHAR(80) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO disaster_categories VALUES (1,'Flood'),(2,'Fire'),(3,'Medical emergency'),(4,'Landslide'),
 (5,'Road accident'),(6,'Storm'),(7,'Infrastructure damage'),(8,'Tsunami'),(9,'Earthquake'),(10,'Other')
 ON DUPLICATE KEY UPDATE category_id=VALUES(category_id);

CREATE TABLE IF NOT EXISTS disaster_reports (
  report_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, category_id INT NOT NULL,
  title VARCHAR(150) NOT NULL, description TEXT NOT NULL, severity VARCHAR(12) NOT NULL,
  location VARCHAR(220) NOT NULL, latitude DECIMAL(10,8) NOT NULL, longitude DECIMAL(11,8) NOT NULL,
  media_url VARCHAR(128), status VARCHAR(20) NOT NULL DEFAULT 'pending', verified_by INT,
  verification_remarks TEXT, verified_at DATETIME, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(user_id), FOREIGN KEY(category_id) REFERENCES disaster_categories(category_id),
  FOREIGN KEY(verified_by) REFERENCES users(user_id), CHECK(latitude BETWEEN -90 AND 90),
  CHECK(longitude BETWEEN -180 AND 180), CHECK(severity IN ('critical','high','medium','low')),
  CHECK(status IN ('pending','verified','rejected','in_progress','resolved'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS disaster_verification_history (
  review_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, report_id INT NOT NULL UNIQUE, reviewed_by INT NOT NULL,
  decision VARCHAR(20) NOT NULL, remarks TEXT NOT NULL, reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(report_id) REFERENCES disaster_reports(report_id), FOREIGN KEY(reviewed_by) REFERENCES users(user_id),
  CHECK(decision IN ('verified','rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS civilian_locations (
  location_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL UNIQUE,
  location_name VARCHAR(150) NOT NULL, latitude DECIMAL(10,8) NOT NULL, longitude DECIMAL(11,8) NOT NULL,
  location_source VARCHAR(10) NOT NULL, notifications_enabled TINYINT NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(user_id), CHECK(latitude BETWEEN -90 AND 90),
  CHECK(longitude BETWEEN -180 AND 180), CHECK(location_source IN ('gps','manual')), CHECK(notifications_enabled IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS emergency_alerts (
  alert_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, report_id INT NOT NULL, issued_by INT NOT NULL,
  title VARCHAR(150) NOT NULL, message TEXT NOT NULL, safety_instructions TEXT NOT NULL,
  severity VARCHAR(12) NOT NULL, location VARCHAR(220) NOT NULL,
  latitude DECIMAL(10,8) NOT NULL, longitude DECIMAL(11,8) NOT NULL, radius_km DECIMAL(6,2) NOT NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME NOT NULL,
  cancelled_at DATETIME, cancelled_by INT, cancellation_reason VARCHAR(500),
  FOREIGN KEY(report_id) REFERENCES disaster_reports(report_id), FOREIGN KEY(issued_by) REFERENCES users(user_id),
  FOREIGN KEY(cancelled_by) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notifications (
  notification_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, alert_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, read_at DATETIME,
  UNIQUE(user_id,alert_id), FOREIGN KEY(user_id) REFERENCES users(user_id), FOREIGN KEY(alert_id) REFERENCES emergency_alerts(alert_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS incident_messages (
  message_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, report_id INT NOT NULL, sender_id INT NOT NULL,
  body VARCHAR(1000) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(report_id) REFERENCES disaster_reports(report_id), FOREIGN KEY(sender_id) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
