-- Smart Campus - AI Powered Event & Placement Management System
-- MySQL 8.0+ Schema

CREATE DATABASE IF NOT EXISTS smart_campus_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_campus_db;

-- 1. Users (Admin, Placement Coordinator, Student)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'coordinator', 'student') NOT NULL DEFAULT 'student',
  reset_token_hash VARCHAR(255) NULL,
  reset_token_expires_at DATETIME NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  INDEX idx_users_role (role)
) ENGINE=InnoDB;

-- 2. Students Profile
CREATE TABLE IF NOT EXISTS students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  roll_number VARCHAR(40) NOT NULL,
  department VARCHAR(100) NOT NULL,
  year_of_study TINYINT UNSIGNED NOT NULL DEFAULT 4,
  cgpa DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  skills TEXT NULL,
  phone VARCHAR(25) NULL,
  graduation_year YEAR NULL,
  face_descriptor JSON NULL,
  face_enrolled_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_students_user (user_id),
  UNIQUE KEY uq_students_roll (roll_number),
  INDEX idx_students_dept_cgpa (department, cgpa),
  CONSTRAINT fk_students_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. College Events
CREATE TABLE IF NOT EXISTS events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'Workshop',
  event_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  venue VARCHAR(180) NOT NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  radius_meters INT UNSIGNED NOT NULL DEFAULT 150,
  eligible_departments TEXT NULL,
  min_cgpa DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  absent_rule ENUM('ABSENT', 'PENDING_REVIEW') NOT NULL DEFAULT 'ABSENT',
  status ENUM('UPCOMING', 'ACTIVE', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'UPCOMING',
  reminders_processed TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_events_date_status (event_date, status),
  CONSTRAINT fk_events_creator
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

-- 4. Placement Drives
CREATE TABLE IF NOT EXISTS placements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(160) NOT NULL,
  job_role VARCHAR(160) NOT NULL,
  package_lpa VARCHAR(60) NULL,
  description TEXT NULL,
  eligibility_criteria TEXT NULL,
  required_cgpa DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  required_skills TEXT NULL,
  eligible_departments TEXT NULL,
  placement_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  venue VARCHAR(180) NOT NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  radius_meters INT UNSIGNED NOT NULL DEFAULT 150,
  absent_rule ENUM('ABSENT', 'PENDING_REVIEW') NOT NULL DEFAULT 'ABSENT',
  status ENUM('UPCOMING', 'ACTIVE', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'UPCOMING',
  reminders_processed TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_placements_date_status (placement_date, status),
  INDEX idx_placements_cgpa (required_cgpa),
  CONSTRAINT fk_placements_creator
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

-- 5. Event Registrations & Eligibility Assignment
CREATE TABLE IF NOT EXISTS event_registrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_id INT NOT NULL,
  student_id INT NOT NULL,
  is_eligible TINYINT(1) NOT NULL DEFAULT 1,
  registration_status ENUM('ASSIGNED', 'REGISTERED', 'CANCELLED') NOT NULL DEFAULT 'REGISTERED',
  registered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_event_student (event_id, student_id),
  INDEX idx_event_reg_student (student_id),
  CONSTRAINT fk_event_reg_event
    FOREIGN KEY (event_id) REFERENCES events(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_event_reg_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Placement Registrations & Eligibility Assignment
CREATE TABLE IF NOT EXISTS placement_registrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  placement_id INT NOT NULL,
  student_id INT NOT NULL,
  is_eligible TINYINT(1) NOT NULL DEFAULT 1,
  registration_status ENUM('ASSIGNED', 'REGISTERED', 'SHORTLISTED', 'SELECTED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'REGISTERED',
  registered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_placement_student (placement_id, student_id),
  INDEX idx_placement_reg_student (student_id),
  CONSTRAINT fk_placement_reg_placement
    FOREIGN KEY (placement_id) REFERENCES placements(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_placement_reg_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Signed, Time-Limited QR Tokens
CREATE TABLE IF NOT EXISTS qr_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token_id VARCHAR(64) NOT NULL,
  target_type ENUM('event', 'placement') NOT NULL,
  event_id INT NULL,
  placement_id INT NULL,
  signed_token TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  is_revoked TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_qr_token_id (token_id),
  INDEX idx_qr_target_expires (target_type, expires_at),
  CONSTRAINT fk_qr_event
    FOREIGN KEY (event_id) REFERENCES events(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_qr_placement
    FOREIGN KEY (placement_id) REFERENCES placements(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_qr_creator
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

-- 8. Attendance Records
CREATE TABLE IF NOT EXISTS attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  target_type ENUM('event', 'placement') NOT NULL,
  event_id INT NULL,
  placement_id INT NULL,
  status ENUM('PRESENT', 'ABSENT', 'PENDING_REVIEW') NOT NULL,
  marked_by ENUM('QR_GPS', 'CRON_AUTO', 'ADMIN_MANUAL') NOT NULL DEFAULT 'QR_GPS',
  qr_token_id INT NULL,
  student_latitude DECIMAL(10,7) NULL,
  student_longitude DECIMAL(10,7) NULL,
  distance_meters DECIMAL(10,2) NULL,
  face_verified TINYINT(1) NOT NULL DEFAULT 0,
  face_distance DECIMAL(6,4) NULL,
  remarks VARCHAR(255) NULL,
  marked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attendance_event (student_id, event_id),
  UNIQUE KEY uq_attendance_placement (student_id, placement_id),
  INDEX idx_attendance_status (status, target_type),
  CONSTRAINT fk_att_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_att_event
    FOREIGN KEY (event_id) REFERENCES events(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_att_placement
    FOREIGN KEY (placement_id) REFERENCES placements(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_att_qr
    FOREIGN KEY (qr_token_id) REFERENCES qr_tokens(id)
    ON DELETE SET NULL,
  CONSTRAINT fk_att_updater
    FOREIGN KEY (updated_by) REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

-- 9. Notifications (Dashboard & Email History)
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  type ENUM('REMINDER', 'ALERT', 'INFO', 'ABSENT_WARNING') NOT NULL DEFAULT 'INFO',
  reference_key VARCHAR(120) NULL,
  email_sent TINYINT(1) NOT NULL DEFAULT 0,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_notif_reference (reference_key),
  INDEX idx_notif_user_read (user_id, is_read, created_at),
  CONSTRAINT fk_notif_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- 10. Audit Logs (Security, Attendance Attempts, Admin Corrections)
CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor_user_id INT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id INT NULL,
  status ENUM('SUCCESS', 'REJECTED', 'ERROR') NOT NULL DEFAULT 'SUCCESS',
  details JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_action_date (action, created_at),
  INDEX idx_audit_entity (entity_type, entity_id),
  CONSTRAINT fk_audit_actor
    FOREIGN KEY (actor_user_id) REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB;
