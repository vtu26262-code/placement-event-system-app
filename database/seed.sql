-- Smart Campus - Seed Data
-- Default password for all seeded accounts: Password@123

USE smart_campus_db;

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE audit_logs;
TRUNCATE TABLE notifications;
TRUNCATE TABLE attendance;
TRUNCATE TABLE qr_tokens;
TRUNCATE TABLE placement_registrations;
TRUNCATE TABLE event_registrations;
TRUNCATE TABLE placements;
TRUNCATE TABLE events;
TRUNCATE TABLE students;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Seed Users (bcrypt hash for "Password@123")
INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES
(1, 'Dr. Ananya Rao', 'admin@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'admin', 1),
(2, 'Prof. Vikram Mehta', 'coordinator@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'coordinator', 1),
(3, 'Aarav Sharma', 'aarav.sharma@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'student', 1),
(4, 'Priya Patel', 'priya.patel@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'student', 1),
(5, 'Rohan Verma', 'rohan.verma@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'student', 1),
(6, 'Sneha Iyer', 'sneha.iyer@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'student', 1),
(7, 'Kabir Nair', 'kabir.nair@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'student', 1),
(8, 'Meera Desai', 'meera.desai@smartcampus.edu', '$2a$10$Sb4NJDMXGx8j91tizyTPBezZJ3BXb.XEL8bD4VN1fmV88cgZn3k3C', 'student', 1);

-- 2. Seed Students
INSERT INTO students (id, user_id, roll_number, department, year_of_study, cgpa, skills, phone, graduation_year) VALUES
(1, 3, 'CSE2026001', 'CSE', 4, 8.92, 'React, Node.js, MySQL, Cloud, Python', '+91-9876543201', 2027),
(2, 4, 'CSE2026002', 'CSE', 4, 8.45, 'JavaScript, React, Express, Data Structures', '+91-9876543202', 2027),
(3, 5, 'ECE2026003', 'ECE', 4, 7.60, 'Python, Embedded Systems, SQL, IoT', '+91-9876543203', 2027),
(4, 6, 'IT2026004', 'IT', 3, 9.15, 'TypeScript, React, Cloud, Machine Learning', '+91-9876543204', 2028),
(5, 7, 'MECH2026005', 'MECH', 4, 6.85, 'CAD, Python, SQL, Analytics', '+91-9876543205', 2027),
(6, 8, 'CSE2026006', 'CSE', 3, 7.90, 'Java, Spring Boot, SQL, React', '+91-9876543206', 2028);

-- 3. Seed College Events
INSERT INTO events (
  id, title, description, category, event_date, start_time, end_time, venue,
  latitude, longitude, radius_meters, eligible_departments, min_cgpa, absent_rule, status, reminders_processed, created_by
) VALUES
(
  1,
  'AI & Cloud Career Readiness Summit',
  'Hands-on industry session covering generative AI architectures, cloud engineering interviews, and live Q&A with campus alumni.',
  'Career Seminar',
  CURDATE(),
  '09:00:00',
  '23:59:00',
  'Main Campus Auditorium',
  12.9716000,
  77.5946000,
  250,
  'ALL',
  0.00,
  'ABSENT',
  'ACTIVE',
  0,
  1
),
(
  2,
  'Full-Stack React & Node.js Bootcamp',
  'Practical workshop on building production REST APIs, JWT authentication, and responsive React dashboards.',
  'Technical Workshop',
  DATE_ADD(CURDATE(), INTERVAL 2 DAY),
  '10:00:00',
  '16:00:00',
  'Innovation Lab 302',
  12.9721000,
  77.5952000,
  200,
  'CSE,IT,ECE',
  6.50,
  'PENDING_REVIEW',
  'UPCOMING',
  0,
  1
),
(
  3,
  'Smart Campus Hackathon Briefing',
  'Mandatory briefing on problem statements, team formation rules, and judging criteria.',
  'Hackathon',
  DATE_SUB(CURDATE(), INTERVAL 1 DAY),
  '14:00:00',
  '17:00:00',
  'Seminar Hall B',
  12.9718000,
  77.5949000,
  150,
  'ALL',
  0.00,
  'ABSENT',
  'CLOSED',
  0,
  1
);

-- 4. Seed Placement Drives
INSERT INTO placements (
  id, company_name, job_role, package_lpa, description, eligibility_criteria,
  required_cgpa, required_skills, eligible_departments, placement_date, start_time, end_time, venue,
  latitude, longitude, radius_meters, absent_rule, status, reminders_processed, created_by
) VALUES
(
  1,
  'Google Cloud India',
  'Associate Cloud Engineer',
  '18 LPA',
  'Full-time cloud infrastructure and developer relations role with mentorship and rotational tracks.',
  'Minimum 7.50 CGPA with zero active backlogs. Strong fundamentals in Node.js, SQL, and Cloud architecture.',
  7.50,
  'JavaScript, Node.js, SQL, Cloud',
  'CSE,IT,ECE',
  CURDATE(),
  '09:00:00',
  '23:59:00',
  'Placement Cell Auditorium',
  12.9716000,
  77.5946000,
  250,
  'ABSENT',
  'ACTIVE',
  0,
  2
),
(
  2,
  'Microsoft',
  'Software Engineer Intern',
  '14 LPA (PPO)',
  'Summer internship focused on distributed systems, frontend engineering, and AI developer tools.',
  'Minimum 8.00 CGPA from CSE or IT branches with strong problem-solving and React/TypeScript skills.',
  8.00,
  'React, TypeScript, Data Structures',
  'CSE,IT',
  DATE_ADD(CURDATE(), INTERVAL 3 DAY),
  '09:30:00',
  '17:30:00',
  'CS Block Hall 1',
  12.9720000,
  77.5942000,
  200,
  'ABSENT',
  'UPCOMING',
  0,
  2
),
(
  3,
  'TCS Digital',
  'Systems Engineer',
  '7.5 LPA',
  'Enterprise software engineering drive open to all engineering disciplines.',
  'Minimum 6.50 CGPA across all departments. Proficiency in Java, Python, or SQL.',
  6.50,
  'Java, Python, SQL',
  'ALL',
  DATE_ADD(CURDATE(), INTERVAL 6 DAY),
  '10:00:00',
  '16:00:00',
  'Main Placement Hall',
  12.9715000,
  77.5944000,
  200,
  'PENDING_REVIEW',
  'UPCOMING',
  0,
  2
);

-- 5. Seed Event Registrations
INSERT INTO event_registrations (event_id, student_id, is_eligible, registration_status) VALUES
(1, 1, 1, 'REGISTERED'),
(1, 2, 1, 'REGISTERED'),
(1, 3, 1, 'REGISTERED'),
(1, 4, 1, 'REGISTERED'),
(2, 1, 1, 'REGISTERED'),
(2, 2, 1, 'ASSIGNED'),
(3, 1, 1, 'REGISTERED'),
(3, 2, 1, 'REGISTERED');

-- 6. Seed Placement Registrations
INSERT INTO placement_registrations (placement_id, student_id, is_eligible, registration_status) VALUES
(1, 1, 1, 'REGISTERED'),
(1, 2, 1, 'REGISTERED'),
(1, 3, 1, 'ASSIGNED'),
(1, 4, 1, 'REGISTERED'),
(2, 1, 1, 'REGISTERED'),
(2, 2, 1, 'ASSIGNED'),
(2, 4, 1, 'REGISTERED'),
(3, 5, 1, 'REGISTERED'),
(3, 6, 1, 'REGISTERED');

-- 7. Seed Initial Notifications
INSERT INTO notifications (user_id, title, message, type, reference_key, email_sent, is_read) VALUES
(3, 'Welcome to Smart Campus', 'Your student portal is active. Check upcoming placement drives and mark attendance via QR + GPS.', 'INFO', 'welcome_student_3', 0, 0),
(3, 'Active Placement Drive: Google Cloud India', 'Google Cloud India (Associate Cloud Engineer) drive is active today at Placement Cell Auditorium.', 'REMINDER', 'seed_drive_1_user_3', 0, 0),
(4, 'Active Event: AI & Cloud Career Readiness Summit', 'Please scan the official QR code at Main Campus Auditorium to verify your attendance.', 'REMINDER', 'seed_event_1_user_4', 0, 0);
