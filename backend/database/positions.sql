-- One latest position per exercise assignment, visible only while deployed.
CREATE TABLE IF NOT EXISTS team_positions (
  dispatch_id INT NOT NULL PRIMARY KEY,
  latitude DECIMAL(10,8) NOT NULL,
  longitude DECIMAL(11,8) NOT NULL,
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT NOT NULL,
  FOREIGN KEY(dispatch_id) REFERENCES incident_dispatches(dispatch_id),
  FOREIGN KEY(updated_by) REFERENCES users(user_id),
  CHECK(latitude BETWEEN -90 AND 90),
  CHECK(longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS help_messages (
  message_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, report_id INT NOT NULL, sender_id INT NOT NULL,
  body VARCHAR(1000) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(report_id) REFERENCES disaster_reports(report_id), FOREIGN KEY(sender_id) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
