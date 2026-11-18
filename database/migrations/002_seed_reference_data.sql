INSERT INTO roles (code, name, description) VALUES
('admin', 'Administrator', 'System administrator with full platform control'),
('trainer', 'Trainer', 'Training and field facilitation user'),
('program_manager', 'Program Manager', 'Program-level reporting and oversight user'),
('supervisor', 'Supervisor', 'Supervisor user for review and approvals'),
('itsm', 'ITSM User', 'IT service management support user');

INSERT INTO training_programs (code, name, description) VALUES
('smartcare_level_1', 'SmartCare Pro Level 1', 'Foundation SmartCare Pro training'),
('smartcare_level_2', 'SmartCare Pro Level 2', 'Advanced SmartCare Pro training'),
('manager_training', 'Manager Training', 'Manager-focused SmartCare training'),
('ojt', 'On-the-Job Training', 'Structured workplace follow-up training'),
('deployment', 'CarePro Deployment', 'Facility deployment and activation program');

INSERT INTO deployment_phases (code, name, description) VALUES
('phase_1', 'Phase 1', 'Initial deployment phase'),
('phase_2', 'Phase 2', 'Expansion deployment phase'),
('phase_3', 'Phase 3', 'Scale-up deployment phase');

INSERT INTO assessment_templates (code, name, category, description, scoring_method) VALUES
('pre_test', 'Pre-Test', 'test', 'Baseline SmartCare knowledge test', 'auto'),
('post_test', 'Post-Test', 'test', 'Post training SmartCare knowledge test', 'auto'),
('manager_pre_test', 'Manager Pre-Test', 'test', 'Manager baseline knowledge test', 'auto'),
('manager_post_test', 'Manager Post-Test', 'test', 'Manager post training knowledge test', 'auto'),
('competence_assessment', 'Competence Assessment', 'competency', 'Competence assessment by module', 'manual'),
('training_evaluation', 'Training Evaluation', 'evaluation', 'Participant evaluation of the training session', 'none'),
('end_user_satisfaction', 'End User Satisfaction', 'satisfaction', 'User satisfaction survey', 'none'),
('ojt_checklist', 'OJT Checklist', 'ojt', 'On-the-job training checklist', 'mixed'),
('training_validation', 'Training Validation', 'validation', 'Facility training validation checklist', 'none');

INSERT INTO app_settings (setting_key, setting_value) VALUES
('system.profile', JSON_OBJECT(
    'name', 'SCHISS Training Tracker v2',
    'short_form', 'SCHISS',
    'support_email', 'support@example.org',
    'contact', '+260000000000'
));
