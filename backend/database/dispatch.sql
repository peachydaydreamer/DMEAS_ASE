-- Step 62. Select the existing coursework database before importing this file.
-- Preflight: disaster_categories must have category_id and category_name.
-- These are fictional routing rules and demo teams. No external service is contacted.

CREATE TABLE IF NOT EXISTS dispatch_departments (
    department_code VARCHAR(12) NOT NULL PRIMARY KEY,
    department_name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO dispatch_departments (department_code, department_name) VALUES
    ('DMC', 'Disaster Management Centre'),
    ('FIRE', 'Fire and Rescue Services'),
    ('POLICE', 'Police Department'),
    ('MEDICAL', 'Hospitals and Ambulance Services'),
    ('LOCAL', 'Local Government Authorities')
ON DUPLICATE KEY UPDATE department_code = VALUES(department_code);

CREATE TABLE IF NOT EXISTS response_teams (
    team_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    department_code VARCHAR(12) NOT NULL,
    team_name VARCHAR(100) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by INT DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_response_team UNIQUE (department_code, team_name),
    CONSTRAINT fk_dispatch_team_dept FOREIGN KEY (department_code)
        REFERENCES dispatch_departments(department_code),
    CONSTRAINT fk_dispatch_team_user FOREIGN KEY (created_by) REFERENCES users(user_id),
    CONSTRAINT chk_dispatch_team_active CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS incident_dispatches (
    dispatch_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    report_id INT NOT NULL,
    team_id INT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'dispatched',
    notes VARCHAR(500) DEFAULT NULL,
    dispatched_by INT NOT NULL,
    updated_by INT NOT NULL,
    dispatched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    en_route_at DATETIME DEFAULT NULL,
    on_scene_at DATETIME DEFAULT NULL,
    completed_at DATETIME DEFAULT NULL,
    cancelled_at DATETIME DEFAULT NULL,
    cancellation_reason VARCHAR(500) DEFAULT NULL,
    -- NULL slots permit multiple historical rows. A value of 1 reserves the slot.
    busy_slot TINYINT GENERATED ALWAYS AS
        (CASE WHEN status IN ('dispatched','en_route','on_scene') THEN 1 ELSE NULL END) STORED,
    report_slot TINYINT GENERATED ALWAYS AS
        (CASE WHEN status = 'cancelled' THEN NULL ELSE 1 END) STORED,
    CONSTRAINT uq_dispatch_busy UNIQUE (team_id, busy_slot),
    CONSTRAINT uq_dispatch_report UNIQUE (report_id, report_slot),
    CONSTRAINT fk_dispatch_report FOREIGN KEY (report_id) REFERENCES disaster_reports(report_id),
    CONSTRAINT fk_dispatch_team FOREIGN KEY (team_id) REFERENCES response_teams(team_id),
    CONSTRAINT fk_dispatch_issuer FOREIGN KEY (dispatched_by) REFERENCES users(user_id),
    CONSTRAINT fk_dispatch_editor FOREIGN KEY (updated_by) REFERENCES users(user_id),
    CONSTRAINT chk_dispatch_state CHECK (status IN
        ('dispatched','en_route','on_scene','completed','cancelled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The view puts existing and future reports into a queue using their category.
-- No trigger, scheduled task or changes to the existing report controller.
-- Only this Step 62 view is refreshed if the script is imported again.
CREATE OR REPLACE VIEW dmeas_dispatch_queue AS
SELECT r.report_id, r.title, r.severity, r.location, r.status AS report_status,
       c.category_name AS category_name,
       CASE
           WHEN LOWER(c.category_name) LIKE '%fire%'
             OR LOWER(c.category_name) LIKE '%explosion%'
             OR LOWER(c.category_name) LIKE '%industrial%' THEN 'FIRE'
           WHEN LOWER(c.category_name) LIKE '%road%'
             OR LOWER(c.category_name) LIKE '%traffic%'
             OR LOWER(c.category_name) LIKE '%crime%'
             OR LOWER(c.category_name) LIKE '%vehicle%' THEN 'POLICE'
           WHEN LOWER(c.category_name) LIKE '%medical%'
             OR LOWER(c.category_name) LIKE '%ambulance%'
             OR LOWER(c.category_name) LIKE '%health%'
             OR LOWER(c.category_name) LIKE '%hospital%' THEN 'MEDICAL'
           WHEN LOWER(c.category_name) LIKE '%infrastructure%'
             OR LOWER(c.category_name) LIKE '%power outage%'
             OR LOWER(c.category_name) LIKE '%utility%'
             OR LOWER(c.category_name) LIKE '%fallen tree%' THEN 'LOCAL'
           ELSE 'DMC'
       END AS department_code
FROM disaster_reports r
LEFT JOIN disaster_categories c ON c.category_id = r.category_id
WHERE r.status IN ('pending','verified','in_progress');
