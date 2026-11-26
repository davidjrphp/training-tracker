<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\Request;
use App\Core\Response;
use App\Support\Access;

/**
 * One-click CSV exports (SRS FR-7.4). CSV files open directly in Excel (UTF-8 with BOM).
 */
final class ReportService extends BaseService
{
    private const STATUS_LABELS = [
        'not_started' => 'Not Started',
        'in_progress' => 'In Progress',
        'pending_evaluation' => 'Pending Evaluation',
        'completed' => 'Completed',
        'incomplete' => 'Incomplete',
        'withdrawn' => 'Withdrawn',
    ];

    /** GET /exports/progress?cohort_id= - Individual Learner Progress Matrix */
    public function progress(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $cohorts = new CohortService($this->db, $this->access, $this->audit, $this->events);
        $data = $cohorts->buildProgress($cohort);

        $headers = ['Learner ID', 'Name', 'Sex', 'Job title', 'School', 'District', 'Status', 'Pre-reading', 'Materials downloaded', 'Pre-reading quiz %'];

        foreach ($data['days'] as $day) {
            $headers[] = 'Day ' . $day['day_number'] . ' (' . $day['session_date'] . ')';
        }

        array_push($headers, 'Attendance %', 'Pre-test %', 'Post-test best %', 'Post attempts', 'Knowledge gain (pts)',
            'Trainer eval', 'Training eval', 'Certificate serial');

        $rows = [];

        foreach ($data['learners'] as $learner) {
            $m = $learner['ledger']['milestones'] ?? null;

            if ($m === null) {
                continue;
            }

            $row = [
                $learner['learner_code'],
                $learner['name'],
                ucfirst((string) $learner['sex']),
                $learner['job_title'],
                $learner['school_name'],
                $learner['district_name'],
                self::STATUS_LABELS[$learner['ledger']['status']] ?? $learner['ledger']['status'],
                $this->stateLabel($m['prereading']['state']),
                ($m['prereading']['mandatory_opened'] ?? 0) . '/' . ($m['prereading']['mandatory_total'] ?? 0),
                $m['prereading']['quiz_score'] ?? null,
            ];

            foreach ($data['days'] as $day) {
                $row[] = ucfirst((string) ($m['attendance']['by_day'][$day['day_number']] ?? ''));
            }

            array_push(
                $row,
                $m['attendance']['pct'],
                $m['pre_test']['score_pct'],
                $m['post_test']['best_pct'],
                $m['post_test']['attempts_used'],
                $learner['ledger']['knowledge_gain'],
                $this->stateLabel($m['trainer_eval']['state']),
                $this->stateLabel($m['training_eval']['state']),
                $m['certificate']['serial_number']
            );
            $rows[] = $row;
        }

        $this->audit->log($request, (int) $user['id'], 'export', (int) $cohort['id'], 'progress_matrix');
        Response::csv($cohort['cohort_code'] . '-progress-matrix.csv', $headers, $rows);
    }

    /** GET /exports/attendance?cohort_id= - attendance sheet, one row per learner per day */
    public function attendance(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));

        $rows = array_map(static fn (array $row): array => [
            $row['day_number'], $row['session_date'], $row['learner_code'], $row['first_name'] . ' ' . $row['last_name'],
            $row['school_name'], ucfirst((string) ($row['attendance_status'] ?? 'not marked')),
            $row['check_in_method'] === 'self_check_in' ? 'Self check-in' : ($row['check_in_method'] ? 'Roll call' : ''),
            ucfirst((string) $row['verification_status']), $row['checked_in_at'], $row['notes'],
        ], $this->fetchAll(
            "SELECT cd.day_number, cd.session_date, p.learner_code, p.first_name, p.last_name, f.name AS school_name,
                    ar.attendance_status, ar.check_in_method, ar.verification_status, ar.checked_in_at, ar.notes
             FROM cohort_days cd
             INNER JOIN training_registrations tr ON tr.training_event_id = cd.training_event_id
                   AND tr.deleted_at IS NULL AND tr.registration_status <> 'cancelled'
             INNER JOIN participants p ON p.id = tr.participant_id
             LEFT JOIN facilities f ON f.id = p.home_facility_id
             LEFT JOIN attendance_records ar ON ar.training_registration_id = tr.id AND ar.attendance_date = cd.session_date
             WHERE cd.training_event_id = :id
             ORDER BY cd.day_number, p.first_name, p.last_name",
            ['id' => (int) $cohort['id']]
        ));

        $this->audit->log($request, (int) $user['id'], 'export', (int) $cohort['id'], 'attendance_sheet');
        Response::csv(
            $cohort['cohort_code'] . '-attendance.csv',
            ['Day', 'Date', 'Learner ID', 'Name', 'School', 'Status', 'Method', 'Verification', 'Checked in at', 'Notes'],
            $rows
        );
    }

    /** GET /exports/item-analysis?cohort_id= */
    public function itemAnalysis(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $insights = new InsightsService($this->db, $this->access, $this->audit, $this->events);
        $rows = [];

        foreach (['pre' => 'Pre-test', 'post' => 'Post-test (best attempt)'] as $stage => $label) {
            foreach ($insights->itemAnalysis((int) $cohort['id'], $stage) as $item) {
                $rows[] = [$label, $item['sequence_no'], $item['section'], $item['question'], $item['type'], $item['responses'], $item['correct'], $item['pct_correct']];
            }
        }

        $this->audit->log($request, (int) $user['id'], 'export', (int) $cohort['id'], 'item_analysis');
        Response::csv(
            $cohort['cohort_code'] . '-item-analysis.csv',
            ['Test', 'Q#', 'Section', 'Question', 'Type', 'Responses', 'Correct', '% Correct'],
            $rows
        );
    }

    /** GET /exports/evaluations?cohort_id= - aggregated, anonymised */
    public function evaluations(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $insights = new InsightsService($this->db, $this->access, $this->audit, $this->events);
        $cohorts = new CohortService($this->db, $this->access, $this->audit, $this->events);
        $blocks = [];

        foreach ($cohorts->trainers((int) $cohort['id']) as $trainer) {
            if (! Access::isManager($user) && $trainer['id'] !== (int) $user['id']) {
                continue;
            }

            $blocks[] = ['Trainer evaluation - ' . $trainer['name'], $insights->evaluationSummary((int) $cohort['id'], 'trainer_eval', $trainer['id'])];
        }

        if (Access::isManager($user)) {
            $blocks[] = ['Training evaluation', $insights->evaluationSummary((int) $cohort['id'], 'training_eval', null)];
        }

        $rows = [];

        foreach ($blocks as [$label, $summary]) {
            if (! $summary['enough_responses']) {
                $rows[] = [$label, '', 'Fewer than ' . InsightsService::MIN_RESPONSES . ' responses - details withheld to protect anonymity', $summary['responses'], '', ''];
                continue;
            }

            foreach ($summary['questions'] as $question) {
                $detail = '';

                if (isset($question['options'])) {
                    $detail = implode('; ', array_map(static fn ($o) => $o['label'] . ': ' . $o['count'], $question['options']));
                } elseif (isset($question['comments'])) {
                    $detail = implode(' | ', $question['comments']);
                }

                $rows[] = [$label, $question['section'], $question['question'], $question['responses'], $question['average'] ?? '', $detail];
            }
        }

        $this->audit->log($request, (int) $user['id'], 'export', (int) $cohort['id'], 'evaluation_summary');
        Response::csv(
            $cohort['cohort_code'] . '-evaluation-summary.csv',
            ['Instrument', 'Section', 'Question', 'Responses', 'Average (1-5)', 'Breakdown / comments'],
            $rows
        );
    }

    /** GET /exports/learners - learner registry */
    public function learners(Request $request): void
    {
        $user = $this->access->require($request, Access::MANAGERS);

        $rows = array_map(static fn (array $row): array => [
            $row['learner_code'], $row['first_name'], $row['last_name'], ucfirst((string) $row['sex']), $row['nrc'], $row['employee_number'],
            $row['phone'], $row['email'], $row['job_title'], $row['school_name'], $row['emis_code'], $row['zone_name'],
            $row['district_name'], $row['province_name'], $row['enrolments'], $row['completed'], $row['created_at'],
        ], $this->fetchAll(
            "SELECT p.learner_code, p.first_name, p.last_name, p.sex, p.nrc, p.employee_number, p.phone, p.email, p.job_title,
                    f.name AS school_name, f.emis_code, f.zone_name, d.name AS district_name, pr.name AS province_name, p.created_at,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.participant_id = p.id AND tr.deleted_at IS NULL) AS enrolments,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.participant_id = p.id AND tr.completion_status = 'completed') AS completed
             FROM participants p
             LEFT JOIN facilities f ON f.id = p.home_facility_id
             LEFT JOIN districts d ON d.id = p.home_district_id
             LEFT JOIN provinces pr ON pr.id = p.home_province_id
             WHERE p.deleted_at IS NULL
             ORDER BY pr.name, d.name, p.last_name"
        ));

        $this->audit->log($request, (int) $user['id'], 'export', null, 'learner_registry');
        Response::csv('healthy-learners-learner-registry-' . date('Ymd') . '.csv', [
            'Learner ID', 'First name', 'Last name', 'Sex', 'NRC', 'Employee No.', 'Phone', 'Email', 'Job title', 'School', 'EMIS code',
            'Zone', 'District', 'Province', 'Enrolments', 'Completed', 'Registered on',
        ], $rows);
    }

    /** GET /exports/cohorts?{dashboard filters} - the filtered dashboard as a cohort summary table */
    public function cohorts(Request $request): void
    {
        $user = $this->access->require($request);
        $insights = new InsightsService($this->db, $this->access, $this->audit, $this->events);
        $filters = $insights->filters($request);
        $cohortIds = $insights->filteredCohortIds($user, $filters);
        $this->engine()->refreshMany($cohortIds);

        $rows = array_map(static fn (array $row): array => [
            $row['cohort_code'], $row['title'], $row['province_name'], $row['start_date'], $row['end_date'], ucfirst($row['status']),
            $row['enrolled'], $row['attendance_rate'], $row['avg_pre'], $row['avg_post'], $row['avg_gain'], $row['completed'], $row['certificates'],
        ], $insights->cohortSummaries($cohortIds, $filters));

        $this->audit->log($request, (int) $user['id'], 'export', null, 'dashboard_cohort_summary', null, $filters);
        Response::csv('healthy-learners-cohort-summary-' . date('Ymd') . '.csv', [
            'Cohort', 'Title', 'Province', 'Start', 'End', 'Status', 'Enrolled', 'Attendance %', 'Avg pre-test %', 'Avg post-test %',
            'Avg knowledge gain (pts)', 'Completed', 'Certificates',
        ], $rows);
    }

    private function stateLabel(string $state): string
    {
        return match ($state) {
            'done', 'passed', 'issued' => 'Done',
            'not_required', 'not_configured' => 'N/A',
            'available', 'retake_available' => 'Open',
            'closed' => 'Missed',
            'failed' => 'Failed',
            default => ucfirst(str_replace('_', ' ', $state)),
        };
    }
}
