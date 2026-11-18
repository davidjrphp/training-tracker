<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use PDO;

final class DashboardAnalyticsService
{
    private const FULL_DASHBOARD_ROLES = ['admin', 'supervisor'];
    private const TRAINER_DASHBOARD_ROLES = ['trainer'];
    private const DEPLOYMENT_ONLY_ROLES = ['itsm'];
    private const SUPPORTED_TABS = [
        'master_dashboard',
        'numbers_by_province',
        'hcw_profile',
        'assessment',
        'stakeholder_engagement',
        'deployment',
    ];

    public function __construct(
        private readonly PDO $db,
        private readonly AuthService $auth,
    ) {
    }

    public static function make(): self
    {
        return new self(Database::connection(), AuthService::make());
    }

    public function stats(Request $request): void
    {
        $user = $this->requireAuthenticatedUser($request);

        $tab = $request->string('tab');
        if (! in_array($tab, self::SUPPORTED_TABS, true)) {
            throw new HttpException('Unsupported dashboard view.', 422);
        }

        $this->assertTabAccess((string) ($user['role_code'] ?? ''), $tab);

        $filters = [
            'province_id' => max(0, (int) $request->input('province_id', 0)),
            'district_id' => max(0, (int) $request->input('district_id', 0)),
            'facility_id' => max(0, (int) $request->input('facility_id', 0)),
            'deployment_phase_id' => max(0, (int) $request->input('deployment_phase_id', 0)),
            'start_date' => $request->string('start_date'),
            'end_date' => $request->string('end_date'),
        ];

        if (
            $filters['start_date'] !== ''
            && $filters['end_date'] !== ''
            && $filters['start_date'] > $filters['end_date']
        ) {
            throw new HttpException('Start date cannot be later than end date.', 422);
        }

        $values = match ($tab) {
            'master_dashboard' => $this->masterDashboardStats($filters),
            'numbers_by_province' => $this->numbersByProvinceStats($filters),
            'hcw_profile' => $this->hcwProfileStats($filters),
            'assessment' => $this->assessmentStats($filters),
            'stakeholder_engagement' => $this->stakeholderEngagementStats($filters),
            'deployment' => $this->deploymentStats($filters),
        };

        Response::json([
            'success' => true,
            'message' => 'Dashboard metrics loaded successfully.',
            'data' => [
                'tab' => $tab,
                'values' => $values,
            ],
        ]);
    }

    private function requireAuthenticatedUser(Request $request): array
    {
        $user = $this->auth->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        return $user;
    }

    private function assertTabAccess(string $roleCode, string $tab): void
    {
        if (in_array($roleCode, self::FULL_DASHBOARD_ROLES, true)) {
            return;
        }

        if (
            in_array($roleCode, self::TRAINER_DASHBOARD_ROLES, true)
            && in_array($tab, ['master_dashboard', 'numbers_by_province', 'hcw_profile', 'assessment'], true)
        ) {
            return;
        }

        if (
            in_array($roleCode, self::DEPLOYMENT_ONLY_ROLES, true)
            && $tab === 'deployment'
        ) {
            return;
        }

        throw new HttpException('You are not authorized to access this resource.', 403);
    }

    private function masterDashboardStats(array $filters): array
    {
        $registered = $this->countRegistrations($filters);
        $pretests = $this->countAttemptsByTemplateCodes($filters, ['pre_test', 'manager_pre_test']);
        $posttests = $this->countAttemptsByTemplateCodes($filters, ['post_test', 'manager_post_test']);
        $trainedFacilities = $this->countDistinctTrainedFacilities($filters);
        $availableFacilities = $this->countAvailableFacilities($filters);
        $knowledgeRate = $this->averageScoreByTemplateCodes($filters, ['post_test', 'manager_post_test']);

        if ($knowledgeRate === null) {
            $knowledgeRate = $this->averageScoreByTemplateCodes($filters, ['pre_test', 'manager_pre_test']);
        }

        return [
            'registered' => $registered,
            'pretest' => $pretests,
            'posttest' => $posttests,
            'knowledge' => $knowledgeRate,
            'facilities' => $trainedFacilities,
            'percentage' => $availableFacilities > 0
                ? round(($trainedFacilities / $availableFacilities) * 100, 2)
                : 0.0,
            'managers' => $this->countManagerRegistrations($filters),
        ];
    }

    private function numbersByProvinceStats(array $filters): array
    {
        return [
            'province_registered' => $this->countRegistrations($filters),
            'province_pretest' => $this->countAttemptsByTemplateCodes($filters, ['pre_test', 'manager_pre_test']),
            'province_posttest' => $this->countAttemptsByTemplateCodes($filters, ['post_test', 'manager_post_test']),
            'province_facilities' => $this->countDistinctTrainedFacilities($filters),
            'cascade_chart' => $this->provinceCascadeChart($filters),
        ];
    }

    private function hcwProfileStats(array $filters): array
    {
        [$fromClause, $whereClause, $params] = $this->buildRegistrationQueryParts($filters);

        return [
            'nurses' => $this->queryCount(
                'SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause . " AND LOWER(COALESCE(p.role_name, '')) LIKE :nurse_role",
                [...$params, 'nurse_role' => '%nurse%']
            ),
            'clinicians' => $this->queryCount(
                'SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause . " AND (
                    LOWER(COALESCE(p.role_name, '')) LIKE :doctor_role
                    OR LOWER(COALESCE(p.role_name, '')) LIKE :clinical_role
                )",
                [
                    ...$params,
                    'doctor_role' => '%doctor%',
                    'clinical_role' => '%clinical%',
                ]
            ),
            'data_staff' => $this->queryCount(
                'SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause . " AND (
                    LOWER(COALESCE(p.role_name, '')) LIKE :data_role
                    OR LOWER(COALESCE(p.role_name, '')) LIKE :non_clinical_role
                    OR LOWER(COALESCE(p.staff_category, '')) LIKE :support_staff
                )",
                [
                    ...$params,
                    'data_role' => '%data%',
                    'non_clinical_role' => '%non-clinical%',
                    'support_staff' => '%support%',
                ]
            ),
            'managers_hcw' => $this->countManagerRegistrations($filters),
            'used_smartcare_chart' => $this->provinceBooleanChart($filters, 'tr.used_smartcare'),
            'current_smartcare_chart' => $this->provinceBooleanChart($filters, 'COALESCE(tr.currently_using_smartcare, 0)'),
        ];
    }

    private function assessmentStats(array $filters): array
    {
        return [
            'assessments' => $this->countAttemptsByTemplateCodes($filters, [
                'pre_test',
                'post_test',
                'manager_pre_test',
                'manager_post_test',
            ]),
            'evaluations' => $this->countAttemptsByTemplateCodes($filters, ['training_evaluation']),
            'satisfaction' => $this->countAttemptsByCategory($filters, 'satisfaction'),
            'ojt' => $this->countAttemptsByTemplateCodes($filters, ['ojt_checklist']),
            'average_scores_chart' => $this->assessmentAverageScoresByProvinceChart($filters),
            'evaluation_by_sex_chart' => $this->evaluationRespondentsBySexChart($filters),
            'evaluation_by_province_sex_chart' => $this->evaluationRespondentsByProvinceSexChart($filters),
            'recommendation_by_sex_chart' => $this->recommendationBySexChart($filters),
        ];
    }

    private function stakeholderEngagementStats(array $filters): array
    {
        $currentMonth = new \DateTimeImmutable('first day of this month');
        $currentMonthStart = $currentMonth->format('Y-m-d');
        $currentMonthEnd = $currentMonth->modify('last day of this month')->format('Y-m-d');
        $currentMonthLabel = $currentMonth->format('F Y');

        if (! $this->stakeholderSchemaReady()) {
            return [
                'schema_ready' => false,
                'engagement_total' => 0,
                'stakeholders_reached' => 0,
                'engagements_this_month' => 0,
                'current_month_label' => $currentMonthLabel,
                'invited_share' => 0.0,
                'inviting_share' => 0.0,
                'issue_resolution_rate' => 0.0,
                'organization_breakdown' => [],
                'technical_lane_analysis' => [],
                'meeting_type_breakdown' => [],
                'frequency_breakdown' => [],
                'monthly_trend' => [],
                'alerts' => [],
            ];
        }

        $rows = $this->fetchStakeholderEngagementRows($filters);
        $totalEngagements = count($rows);
        $distinctOrganizations = [];
        $organizationBuckets = [];
        $laneBuckets = [];
        $meetingTypeBuckets = [];
        $frequencyBuckets = [];
        $monthlyBuckets = [];
        $trackedOrganizations = [
            'moh' => [
                'label' => 'MoH',
                'detail' => 'Schedule follow-up meeting',
            ],
            'cdc' => [
                'label' => 'CDC',
                'detail' => 'Check status with the assigned technical lead',
            ],
            'smart zambia' => [
                'label' => 'SMART ZAMBIA',
                'detail' => 'Follow up with the Smart Zambia focal point',
            ],
        ];
        $trackedSnapshots = [];
        $invitedCount = 0;
        $invitingCount = 0;
        $issueResolutionCount = 0;
        $currentMonthCount = 0;

        foreach ($rows as $row) {
            $engagementDate = (string) ($row['engagement_date'] ?? '');
            $organization = trim((string) ($row['stakeholder_organization'] ?? ''));
            $organization = $organization !== '' ? $organization : 'Unknown organization';
            $organizationKey = mb_strtolower($organization);
            $lane = (string) ($row['technical_lane'] ?? '');
            $laneLabel = $this->stakeholderTechnicalLaneLabel($lane);
            $meetingType = (string) ($row['meeting_type'] ?? '');
            $meetingTypeLabel = $this->stakeholderMeetingTypeLabel($meetingType, (string) ($row['meeting_type_other'] ?? ''));
            $technicalLeadName = trim((string) ($row['technical_lead_name'] ?? ''));
            $technicalLeadName = $technicalLeadName !== '' ? $technicalLeadName : 'Not assigned';
            $invitationDirection = (string) ($row['invitation_direction'] ?? '');
            $frequencies = $this->decodeJsonArray((string) ($row['engagement_frequencies'] ?? '[]'));
            $monthKey = strlen($engagementDate) >= 7 ? substr($engagementDate, 0, 7) : 'unknown';

            $distinctOrganizations[$organizationKey] = $organization;

            if ($invitationDirection === 'invited_by_stakeholder') {
                $invitedCount++;
            } elseif ($invitationDirection === 'inviting_stakeholder') {
                $invitingCount++;
            }

            if ($meetingType === 'issue_resolution') {
                $issueResolutionCount++;
            }

            $isCurrentMonth = $engagementDate >= $currentMonthStart && $engagementDate <= $currentMonthEnd;
            if ($isCurrentMonth) {
                $currentMonthCount++;
            }

            if (! isset($organizationBuckets[$organizationKey])) {
                $organizationBuckets[$organizationKey] = [
                    'organization' => $organization,
                    'total' => 0,
                    'this_month' => 0,
                    'last_engaged' => null,
                    'meeting_types' => [],
                    'frequencies' => [],
                ];
            }

            $organizationBuckets[$organizationKey]['total']++;
            if ($isCurrentMonth) {
                $organizationBuckets[$organizationKey]['this_month']++;
            }

            if (
                $organizationBuckets[$organizationKey]['last_engaged'] === null
                || $engagementDate > $organizationBuckets[$organizationKey]['last_engaged']
            ) {
                $organizationBuckets[$organizationKey]['last_engaged'] = $engagementDate;
            }

            $organizationBuckets[$organizationKey]['meeting_types'][$meetingTypeLabel]
                = ($organizationBuckets[$organizationKey]['meeting_types'][$meetingTypeLabel] ?? 0) + 1;

            foreach ($frequencies as $frequency) {
                $frequencyLabel = $this->stakeholderFrequencyLabel((string) $frequency);
                $organizationBuckets[$organizationKey]['frequencies'][$frequencyLabel]
                    = ($organizationBuckets[$organizationKey]['frequencies'][$frequencyLabel] ?? 0) + 1;
                $frequencyBuckets[$frequencyLabel] = ($frequencyBuckets[$frequencyLabel] ?? 0) + 1;
            }

            if (! isset($laneBuckets[$laneLabel])) {
                $laneBuckets[$laneLabel] = [
                    'technical_lane' => $laneLabel,
                    'count' => 0,
                    'organizations' => [],
                    'leads' => [],
                ];
            }

            $laneBuckets[$laneLabel]['count']++;
            $laneBuckets[$laneLabel]['organizations'][$organization]
                = ($laneBuckets[$laneLabel]['organizations'][$organization] ?? 0) + 1;
            $laneBuckets[$laneLabel]['leads'][$technicalLeadName]
                = ($laneBuckets[$laneLabel]['leads'][$technicalLeadName] ?? 0) + 1;

            $meetingTypeBuckets[$meetingTypeLabel] = ($meetingTypeBuckets[$meetingTypeLabel] ?? 0) + 1;

            if (! isset($monthlyBuckets[$monthKey])) {
                $monthlyBuckets[$monthKey] = [
                    'month_key' => $monthKey,
                    'engagements' => 0,
                    'organizations' => [],
                    'lanes' => [],
                    'types' => [],
                ];
            }

            $monthlyBuckets[$monthKey]['engagements']++;
            $monthlyBuckets[$monthKey]['organizations'][$organization]
                = ($monthlyBuckets[$monthKey]['organizations'][$organization] ?? 0) + 1;
            $monthlyBuckets[$monthKey]['lanes'][$laneLabel]
                = ($monthlyBuckets[$monthKey]['lanes'][$laneLabel] ?? 0) + 1;
            $monthlyBuckets[$monthKey]['types'][$meetingTypeLabel]
                = ($monthlyBuckets[$monthKey]['types'][$meetingTypeLabel] ?? 0) + 1;

            foreach ($trackedOrganizations as $keyword => $config) {
                if (! str_contains(mb_strtolower($organization), $keyword)) {
                    continue;
                }

                if (! isset($trackedSnapshots[$keyword])) {
                    $trackedSnapshots[$keyword] = [
                        'organization' => $config['label'],
                        'last_engaged' => null,
                        'has_current_month' => false,
                        'recommended_action' => $config['detail'],
                    ];
                }

                if (
                    $trackedSnapshots[$keyword]['last_engaged'] === null
                    || $engagementDate > $trackedSnapshots[$keyword]['last_engaged']
                ) {
                    $trackedSnapshots[$keyword]['last_engaged'] = $engagementDate;
                }

                if ($isCurrentMonth) {
                    $trackedSnapshots[$keyword]['has_current_month'] = true;
                }
            }
        }

        $organizationBreakdown = array_values(array_map(
            fn (array $bucket): array => [
                'organization' => $bucket['organization'],
                'total' => $bucket['total'],
                'this_month' => $bucket['this_month'],
                'frequency_mode' => $this->topCountLabel($bucket['frequencies'], 'Not set'),
                'meeting_type' => $this->topCountLabel($bucket['meeting_types'], 'Not set'),
                'last_engaged' => $bucket['last_engaged'],
            ],
            $organizationBuckets
        ));
        usort($organizationBreakdown, static function (array $left, array $right): int {
            if ($left['total'] === $right['total']) {
                return strcmp($left['organization'], $right['organization']);
            }

            return $right['total'] <=> $left['total'];
        });

        $technicalLaneAnalysis = array_values(array_map(
            fn (array $bucket): array => [
                'technical_lane' => $bucket['technical_lane'],
                'count' => $bucket['count'],
                'share' => $totalEngagements > 0 ? round(($bucket['count'] / $totalEngagements) * 100, 1) : 0.0,
                'top_organization' => $this->topCountLabel($bucket['organizations'], 'Not set'),
                'lead_responsible' => $this->topCountLabel($bucket['leads'], 'Not set'),
            ],
            $laneBuckets
        ));
        usort($technicalLaneAnalysis, static function (array $left, array $right): int {
            if ($left['count'] === $right['count']) {
                return strcmp($left['technical_lane'], $right['technical_lane']);
            }

            return $right['count'] <=> $left['count'];
        });

        $meetingTypeBreakdown = $this->mapStakeholderBreakdown($meetingTypeBuckets, $totalEngagements, [
            'Demo',
            'Update',
            'Issue Resolution',
            'Training/Orientation',
            'Other',
        ]);

        $frequencyBreakdown = $this->mapStakeholderBreakdown($frequencyBuckets, array_sum($frequencyBuckets), [
            'Monthly',
            'Ad hoc',
            'Weekly',
            'Quarterly',
            'Other',
        ]);

        ksort($monthlyBuckets);
        $monthlyTrend = [];
        $previousEngagements = null;
        foreach (array_slice(array_values($monthlyBuckets), -6) as $bucket) {
            $currentTotal = (int) $bucket['engagements'];
            $monthlyTrend[] = [
                'month' => $bucket['month_key'],
                'engagements' => $currentTotal,
                'vs_previous' => $previousEngagements !== null && $previousEngagements > 0
                    ? round((($currentTotal - $previousEngagements) / $previousEngagements) * 100, 1)
                    : null,
                'top_organization' => $this->topCountLabel($bucket['organizations'], 'Not set'),
                'top_lane' => $this->topCountLabel($bucket['lanes'], 'Not set'),
                'top_type' => $this->topCountLabel($bucket['types'], 'Not set'),
            ];
            $previousEngagements = $currentTotal;
        }

        $alerts = [];
        foreach ($trackedOrganizations as $keyword => $config) {
            $snapshot = $trackedSnapshots[$keyword] ?? null;

            if ($snapshot === null) {
                $alerts[] = [
                    'organization' => $config['label'],
                    'alert_type' => 'No engagement',
                    'detail' => 'No stakeholder engagement has been logged for the current reporting scope.',
                    'recommended_action' => $config['detail'],
                ];
                continue;
            }

            if ($snapshot['has_current_month']) {
                continue;
            }

            $detail = $snapshot['last_engaged'] !== null
                ? 'Last engaged on ' . $snapshot['last_engaged'] . ', with no ' . $currentMonthLabel . ' log.'
                : 'No stakeholder engagement has been logged for the current reporting scope.';

            $alerts[] = [
                'organization' => $snapshot['organization'],
                'alert_type' => 'No engagement',
                'detail' => $detail,
                'recommended_action' => $snapshot['recommended_action'],
            ];
        }

        return [
            'schema_ready' => true,
            'engagement_total' => $totalEngagements,
            'stakeholders_reached' => count($distinctOrganizations),
            'engagements_this_month' => $currentMonthCount,
            'current_month_label' => $currentMonthLabel,
            'invited_share' => $totalEngagements > 0 ? round(($invitedCount / $totalEngagements) * 100, 1) : 0.0,
            'inviting_share' => $totalEngagements > 0 ? round(($invitingCount / $totalEngagements) * 100, 1) : 0.0,
            'issue_resolution_rate' => $totalEngagements > 0 ? round(($issueResolutionCount / $totalEngagements) * 100, 1) : 0.0,
            'organization_breakdown' => $organizationBreakdown,
            'technical_lane_analysis' => $technicalLaneAnalysis,
            'meeting_type_breakdown' => $meetingTypeBreakdown,
            'frequency_breakdown' => $frequencyBreakdown,
            'monthly_trend' => $monthlyTrend,
            'alerts' => $alerts,
        ];
    }

    private function deploymentStats(array $filters): array
    {
        $targetFacilities = $this->deploymentTargetFacilityCount($filters);
        $activatedFacilities = $this->deploymentActivatedFacilityCount($filters);

        return [
            'deployment_target' => $targetFacilities,
            'deployment_activated' => $activatedFacilities,
            'deployment_proportion' => $targetFacilities > 0
                ? round(($activatedFacilities / $targetFacilities) * 100, 2)
                : 0.0,
            'deployment_proportion_chart' => $this->deploymentProportionByProvinceChart($filters),
            'deployment_vs_target_chart' => $this->deploymentVsTargetByProvinceChart($filters),
        ];
    }

    private function assessmentAverageScoresByProvinceChart(array $filters): array
    {
        $provinces = $this->listScopedProvinces($filters);
        if ($provinces === []) {
            return [];
        }

        $pretestAverages = $this->groupAverageScoresByProvince($filters, ['pre_test', 'manager_pre_test']);
        $posttestAverages = $this->groupAverageScoresByProvince($filters, ['post_test', 'manager_post_test']);

        $chart = [];

        foreach ($provinces as $province) {
            $provinceId = (int) $province['id'];
            $chart[] = [
                'province_id' => $provinceId,
                'province_name' => $province['name'],
                'pretest' => $pretestAverages[$provinceId] ?? 0.0,
                'posttest' => $posttestAverages[$provinceId] ?? 0.0,
            ];
        }

        return $chart;
    }

    private function evaluationRespondentsBySexChart(array $filters): array
    {
        [$fromClause, $whereClause, $params] = $this->buildEvaluationAttemptQueryParts($filters);
        $sexExpression = $this->sexBucketExpression();
        $statement = $this->db->prepare(
            'SELECT ' . $sexExpression . ' AS sex_bucket, COUNT(*) AS aggregate_count
             ' . $fromClause . ' ' . $whereClause . '
             GROUP BY sex_bucket'
        );
        $statement->execute($params);
        $rows = $statement->fetchAll() ?: [];

        $counts = [
            'male' => 0,
            'female' => 0,
            'other' => 0,
        ];

        foreach ($rows as $row) {
            $sexBucket = (string) ($row['sex_bucket'] ?? 'other');
            $counts[$sexBucket] = (int) ($row['aggregate_count'] ?? 0);
        }

        return [
            [
                'key' => 'male',
                'label' => 'Male',
                'value' => $counts['male'],
            ],
            [
                'key' => 'female',
                'label' => 'Female',
                'value' => $counts['female'],
            ],
        ];
    }

    private function evaluationRespondentsByProvinceSexChart(array $filters): array
    {
        $provinces = $this->listScopedProvinces($filters);
        if ($provinces === []) {
            return [];
        }

        [$fromClause, $whereClause, $params] = $this->buildEvaluationAttemptQueryParts($filters);
        $sexExpression = $this->sexBucketExpression();
        $statement = $this->db->prepare(
            'SELECT
                COALESCE(aa.province_id, te.province_id) AS province_id,
                ' . $sexExpression . ' AS sex_bucket,
                COUNT(*) AS aggregate_count
             ' . $fromClause . ' ' . $whereClause . '
             GROUP BY COALESCE(aa.province_id, te.province_id), sex_bucket'
        );
        $statement->execute($params);
        $rows = $statement->fetchAll() ?: [];

        $grouped = [];
        foreach ($rows as $row) {
            $provinceId = (int) ($row['province_id'] ?? 0);
            $sexBucket = (string) ($row['sex_bucket'] ?? 'other');

            if ($provinceId <= 0) {
                continue;
            }

            if (! isset($grouped[$provinceId])) {
                $grouped[$provinceId] = [
                    'male' => 0,
                    'female' => 0,
                ];
            }

            if (isset($grouped[$provinceId][$sexBucket])) {
                $grouped[$provinceId][$sexBucket] = (int) ($row['aggregate_count'] ?? 0);
            }
        }

        $chart = [];
        foreach ($provinces as $province) {
            $provinceId = (int) $province['id'];
            $chart[] = [
                'province_id' => $provinceId,
                'province_name' => $province['name'],
                'male' => $grouped[$provinceId]['male'] ?? 0,
                'female' => $grouped[$provinceId]['female'] ?? 0,
            ];
        }

        return $chart;
    }

    private function recommendationBySexChart(array $filters): array
    {
        [$fromClause, $whereClause, $params] = $this->buildEvaluationAnswerQueryParts($filters, 6);
        $sexExpression = $this->sexBucketExpression();
        $answerExpression = "
            COALESCE(
                aaa.answer_boolean,
                CASE
                    WHEN LOWER(COALESCE(opt.option_value, '')) IN ('yes', 'true', '1') THEN 1
                    WHEN LOWER(COALESCE(opt.option_value, '')) IN ('no', 'false', '0') THEN 0
                    ELSE NULL
                END
            )
        ";
        $statement = $this->db->prepare(
            'SELECT
                ' . $sexExpression . ' AS sex_bucket,
                SUM(CASE WHEN ' . $answerExpression . ' = 1 THEN 1 ELSE 0 END) AS yes_count,
                SUM(CASE WHEN ' . $answerExpression . ' = 0 THEN 1 ELSE 0 END) AS no_count
             ' . $fromClause . ' ' . $whereClause . '
             GROUP BY sex_bucket'
        );
        $statement->execute($params);
        $rows = $statement->fetchAll() ?: [];

        $grouped = [
            'male' => ['yes' => 0, 'no' => 0],
            'female' => ['yes' => 0, 'no' => 0],
        ];

        foreach ($rows as $row) {
            $sexBucket = (string) ($row['sex_bucket'] ?? 'other');
            if (! isset($grouped[$sexBucket])) {
                continue;
            }

            $grouped[$sexBucket] = [
                'yes' => (int) ($row['yes_count'] ?? 0),
                'no' => (int) ($row['no_count'] ?? 0),
            ];
        }

        return [
            [
                'key' => 'male',
                'label' => 'Male',
                'yes' => $grouped['male']['yes'],
                'no' => $grouped['male']['no'],
            ],
            [
                'key' => 'female',
                'label' => 'Female',
                'yes' => $grouped['female']['yes'],
                'no' => $grouped['female']['no'],
            ],
        ];
    }

    private function countRegistrations(array $filters): int
    {
        [$fromClause, $whereClause, $params] = $this->buildRegistrationQueryParts($filters);

        return $this->queryCount('SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause, $params);
    }

    private function countManagerRegistrations(array $filters): int
    {
        [$fromClause, $whereClause, $params] = $this->buildRegistrationQueryParts($filters);

        return $this->queryCount(
            'SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause . " AND te.training_level IN ('level_2', 'manager')",
            $params
        );
    }

    private function countDistinctTrainedFacilities(array $filters): int
    {
        [$fromClause, $whereClause, $params] = $this->buildRegistrationQueryParts($filters);

        return $this->queryCount(
            'SELECT COUNT(DISTINCT te.facility_id) ' . $fromClause . ' ' . $whereClause . ' AND te.facility_id IS NOT NULL',
            $params
        );
    }

    private function countAvailableFacilities(array $filters): int
    {
        $conditions = [
            'f.deleted_at IS NULL',
            'f.is_active = 1',
        ];
        $params = [];

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'f.id = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        } elseif ($filters['district_id'] > 0) {
            $conditions[] = 'f.district_id = :district_id';
            $params['district_id'] = $filters['district_id'];
        } elseif ($filters['province_id'] > 0) {
            $conditions[] = 'd.province_id = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        return $this->queryCount(
            'SELECT COUNT(*) 
             FROM facilities f
             INNER JOIN districts d ON d.id = f.district_id
             WHERE ' . implode(' AND ', $conditions),
            $params
        );
    }

    private function countAttemptsByTemplateCodes(array $filters, array $codes): int
    {
        [$fromClause, $whereClause, $params] = $this->buildAssessmentQueryParts($filters);
        $inClause = $this->bindList($codes, 'template_code', $params);

        return $this->queryCount(
            'SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause . ' AND tpl.code IN (' . $inClause . ')',
            $params
        );
    }

    private function countAttemptsByCategory(array $filters, string $category): int
    {
        [$fromClause, $whereClause, $params] = $this->buildAssessmentQueryParts($filters);
        $params['template_category'] = $category;

        return $this->queryCount(
            'SELECT COUNT(*) ' . $fromClause . ' ' . $whereClause . ' AND tpl.category = :template_category',
            $params
        );
    }

    private function averageScoreByTemplateCodes(array $filters, array $codes): ?float
    {
        [$fromClause, $whereClause, $params] = $this->buildAssessmentQueryParts($filters);
        $inClause = $this->bindList($codes, 'score_template_code', $params);

        $statement = $this->db->prepare(
            'SELECT AVG(aa.percentage_score)
             ' . $fromClause . ' ' . $whereClause . '
             AND tpl.code IN (' . $inClause . ')
             AND aa.percentage_score IS NOT NULL'
        );
        $statement->execute($params);
        $value = $statement->fetchColumn();

        return $value !== false && $value !== null ? round((float) $value, 2) : null;
    }

    private function provinceCascadeChart(array $filters): array
    {
        $provinces = $this->listScopedProvinces($filters);
        if ($provinces === []) {
            return [];
        }

        $registeredCounts = $this->groupRegistrationCountsByProvince($filters);
        $pretestCounts = $this->groupAttemptCountsByProvince($filters, ['pre_test', 'manager_pre_test']);
        $posttestCounts = $this->groupAttemptCountsByProvince($filters, ['post_test', 'manager_post_test']);

        $chart = [];

        foreach ($provinces as $province) {
            $provinceId = (int) $province['id'];
            $chart[] = [
                'province_id' => $provinceId,
                'province_name' => $province['name'],
                'registered' => $registeredCounts[$provinceId] ?? 0,
                'pretest' => $pretestCounts[$provinceId] ?? 0,
                'posttest' => $posttestCounts[$provinceId] ?? 0,
            ];
        }

        return $chart;
    }

    private function provinceBooleanChart(array $filters, string $expression): array
    {
        $provinces = $this->listScopedProvinces($filters);
        if ($provinces === []) {
            return [];
        }

        [$fromClause, $whereClause, $params] = $this->buildRegistrationQueryParts($filters);
        $statement = $this->db->prepare(
            'SELECT
                te.province_id,
                SUM(CASE WHEN ' . $expression . ' = 1 THEN 1 ELSE 0 END) AS yes_count,
                SUM(CASE WHEN ' . $expression . ' = 0 THEN 1 ELSE 0 END) AS no_count
             ' . $fromClause . ' ' . $whereClause . '
             GROUP BY te.province_id'
        );
        $statement->execute($params);
        $grouped = $statement->fetchAll() ?: [];

        $map = [];
        foreach ($grouped as $row) {
            $provinceId = (int) ($row['province_id'] ?? 0);
            if ($provinceId <= 0) {
                continue;
            }

            $map[$provinceId] = [
                'yes' => (int) ($row['yes_count'] ?? 0),
                'no' => (int) ($row['no_count'] ?? 0),
            ];
        }

        $chart = [];
        foreach ($provinces as $province) {
            $provinceId = (int) $province['id'];
            $chart[] = [
                'province_id' => $provinceId,
                'province_name' => $province['name'],
                'yes' => $map[$provinceId]['yes'] ?? 0,
                'no' => $map[$provinceId]['no'] ?? 0,
            ];
        }

        return $chart;
    }

    private function buildRegistrationQueryParts(array $filters): array
    {
        $fromClause = '
            FROM training_registrations tr
            INNER JOIN training_events te
                ON te.id = tr.training_event_id
               AND te.deleted_at IS NULL
            INNER JOIN participants p
                ON p.id = tr.participant_id
               AND p.deleted_at IS NULL';

        $conditions = ['tr.deleted_at IS NULL'];
        $params = [];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'te.province_id = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'te.district_id = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'te.facility_id = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['start_date'] !== '') {
            $conditions[] = 'tr.registration_date >= :start_date';
            $params['start_date'] = $filters['start_date'];
        }

        if ($filters['end_date'] !== '') {
            $conditions[] = 'tr.registration_date <= :end_date';
            $params['end_date'] = $filters['end_date'];
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function buildAssessmentQueryParts(array $filters): array
    {
        $fromClause = '
            FROM assessment_attempts aa
            INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
            LEFT JOIN training_registrations tr
                ON tr.id = aa.training_registration_id
               AND tr.deleted_at IS NULL
            LEFT JOIN training_events te
                ON te.id = COALESCE(aa.training_event_id, tr.training_event_id)
               AND te.deleted_at IS NULL';

        $conditions = ['aa.deleted_at IS NULL', 'aa.status <> "draft"'];
        $params = [];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'COALESCE(aa.province_id, te.province_id) = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'COALESCE(aa.district_id, te.district_id) = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id) = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['start_date'] !== '') {
            $conditions[] = 'tr.registration_date >= :start_date';
            $params['start_date'] = $filters['start_date'];
        }

        if ($filters['end_date'] !== '') {
            $conditions[] = 'tr.registration_date <= :end_date';
            $params['end_date'] = $filters['end_date'];
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function buildDeploymentQueryParts(array $filters): array
    {
        $fromClause = '
            FROM facility_deployments fd
            INNER JOIN facilities fac ON fac.id = fd.facility_id
            INNER JOIN districts dist ON dist.id = fac.district_id
            INNER JOIN provinces prov ON prov.id = dist.province_id';

        $conditions = ['fd.deleted_at IS NULL'];
        $params = [];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'prov.id = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'dist.id = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'fac.id = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['deployment_phase_id'] > 0) {
            $conditions[] = 'fd.deployment_phase_id = :deployment_phase_id';
            $params['deployment_phase_id'] = $filters['deployment_phase_id'];
        }

        if ($filters['start_date'] !== '') {
            $conditions[] = 'fd.activated_at >= :start_date';
            $params['start_date'] = $filters['start_date'];
        }

        if ($filters['end_date'] !== '') {
            $conditions[] = 'fd.activated_at <= :end_date';
            $params['end_date'] = $filters['end_date'];
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function listScopedProvinces(array $filters): array
    {
        if ($filters['province_id'] > 0) {
            $statement = $this->db->prepare(
                'SELECT id, name
                 FROM provinces
                 WHERE id = :province_id
                 ORDER BY name ASC'
            );
            $statement->execute(['province_id' => $filters['province_id']]);

            return $statement->fetchAll() ?: [];
        }

        $statement = $this->db->query(
            'SELECT id, name
             FROM provinces
             ORDER BY name ASC'
        );

        return $statement->fetchAll() ?: [];
    }

    private function listScopedDeploymentProvinces(array $filters): array
    {
        [$provinceIds, $placeholders] = $this->resolveDeploymentScopedProvinceIds($filters);

        if ($provinceIds === []) {
            return [];
        }

        $params = [];
        foreach ($provinceIds as $index => $provinceId) {
            $params['target_scope_province_' . $index] = $provinceId;
        }

        $statement = $this->db->prepare(
            'SELECT id, name
             FROM provinces
             WHERE id IN (' . $placeholders . ')
             ORDER BY name ASC'
        );
        $statement->execute($params);

        return $statement->fetchAll() ?: [];
    }

    private function groupRegistrationCountsByProvince(array $filters): array
    {
        [$fromClause, $whereClause, $params] = $this->buildRegistrationQueryParts($filters);
        $statement = $this->db->prepare(
            'SELECT te.province_id, COUNT(*) AS aggregate_count
             ' . $fromClause . ' ' . $whereClause . '
             GROUP BY te.province_id'
        );
        $statement->execute($params);

        return $this->mapGroupedCounts($statement->fetchAll() ?: []);
    }

    private function groupAttemptCountsByProvince(array $filters, array $codes): array
    {
        [$fromClause, $whereClause, $params] = $this->buildAssessmentQueryParts($filters);
        $inClause = $this->bindList($codes, 'group_template_code', $params);
        $statement = $this->db->prepare(
            'SELECT COALESCE(aa.province_id, te.province_id) AS province_id, COUNT(*) AS aggregate_count
             ' . $fromClause . ' ' . $whereClause . '
             AND tpl.code IN (' . $inClause . ')
             GROUP BY COALESCE(aa.province_id, te.province_id)'
        );
        $statement->execute($params);

        return $this->mapGroupedCounts($statement->fetchAll() ?: []);
    }

    private function groupAverageScoresByProvince(array $filters, array $codes): array
    {
        [$fromClause, $whereClause, $params] = $this->buildAssessmentQueryParts($filters);
        $inClause = $this->bindList($codes, 'avg_template_code', $params);
        $statement = $this->db->prepare(
            'SELECT
                COALESCE(aa.province_id, te.province_id) AS province_id,
                AVG(aa.percentage_score) AS average_score
             ' . $fromClause . ' ' . $whereClause . '
             AND tpl.code IN (' . $inClause . ')
             AND aa.percentage_score IS NOT NULL
             GROUP BY COALESCE(aa.province_id, te.province_id)'
        );
        $statement->execute($params);
        $rows = $statement->fetchAll() ?: [];

        $averages = [];
        foreach ($rows as $row) {
            $provinceId = (int) ($row['province_id'] ?? 0);

            if ($provinceId <= 0) {
                continue;
            }

            $averages[$provinceId] = round((float) ($row['average_score'] ?? 0), 2);
        }

        return $averages;
    }

    private function deploymentTargetFacilityCount(array $filters): int
    {
        [$provinceIds, $placeholders] = $this->resolveDeploymentScopedProvinceIds($filters);
        if ($provinceIds === []) {
            return 0;
        }

        $params = [];
        foreach ($provinceIds as $index => $provinceId) {
            $params['target_scope_province_' . $index] = $provinceId;
        }

        $conditions = ['pt.province_id IN (' . $placeholders . ')'];

        if ($filters['deployment_phase_id'] > 0) {
            $conditions[] = 'pt.deployment_phase_id = :deployment_phase_id';
            $params['deployment_phase_id'] = $filters['deployment_phase_id'];
        }

        $statement = $this->db->prepare(
            'SELECT COALESCE(SUM(pt.target), 0)
             FROM provincial_targets pt
             WHERE ' . implode(' AND ', $conditions)
        );
        $statement->execute($params);

        return (int) ($statement->fetchColumn() ?: 0);
    }

    private function deploymentActivatedFacilityCount(array $filters): int
    {
        [$fromClause, $whereClause, $params] = $this->buildDeploymentQueryParts($filters);

        return $this->queryCount(
            'SELECT COUNT(DISTINCT fd.facility_id)
             ' . $fromClause . ' ' . $whereClause . '
             AND fd.status IN ("activated", "completed")
             AND fd.facility_id IS NOT NULL',
            $params
        );
    }

    private function deploymentProportionByProvinceChart(array $filters): array
    {
        $provinces = $this->listScopedDeploymentProvinces($filters);
        if ($provinces === []) {
            return [];
        }

        $targetMap = $this->groupDeploymentTargetsByProvince($filters);
        $activatedMap = $this->groupActivatedDeploymentsByProvince($filters);
        $chart = [];

        foreach ($provinces as $province) {
            $provinceId = (int) $province['id'];
            $target = $targetMap[$provinceId] ?? 0;
            $activated = $activatedMap[$provinceId] ?? 0;

            $chart[] = [
                'province_id' => $provinceId,
                'province_name' => $province['name'],
                'proportion' => $target > 0 ? round(($activated / $target) * 100, 1) : 0.0,
            ];
        }

        return $chart;
    }

    private function deploymentVsTargetByProvinceChart(array $filters): array
    {
        $provinces = $this->listScopedDeploymentProvinces($filters);
        if ($provinces === []) {
            return [];
        }

        $targetMap = $this->groupDeploymentTargetsByProvince($filters);
        $activatedMap = $this->groupActivatedDeploymentsByProvince($filters);
        $chart = [];

        foreach ($provinces as $province) {
            $provinceId = (int) $province['id'];
            $chart[] = [
                'province_id' => $provinceId,
                'province_name' => $province['name'],
                'target' => $targetMap[$provinceId] ?? 0,
                'activated' => $activatedMap[$provinceId] ?? 0,
            ];
        }

        return $chart;
    }

    private function groupDeploymentTargetsByProvince(array $filters): array
    {
        [$provinceIds, $placeholders] = $this->resolveDeploymentScopedProvinceIds($filters);
        if ($provinceIds === []) {
            return [];
        }

        $params = [];
        foreach ($provinceIds as $index => $provinceId) {
            $params['target_scope_province_' . $index] = $provinceId;
        }

        $conditions = ['pt.province_id IN (' . $placeholders . ')'];

        if ($filters['deployment_phase_id'] > 0) {
            $conditions[] = 'pt.deployment_phase_id = :deployment_phase_id';
            $params['deployment_phase_id'] = $filters['deployment_phase_id'];
        }

        $statement = $this->db->prepare(
            'SELECT pt.province_id, COALESCE(SUM(pt.target), 0) AS aggregate_count
             FROM provincial_targets pt
             WHERE ' . implode(' AND ', $conditions) . '
             GROUP BY pt.province_id'
        );
        $statement->execute($params);

        return $this->mapGroupedCounts($statement->fetchAll() ?: []);
    }

    private function groupActivatedDeploymentsByProvince(array $filters): array
    {
        [$fromClause, $whereClause, $params] = $this->buildDeploymentQueryParts($filters);
        $statement = $this->db->prepare(
            'SELECT prov.id AS province_id, COUNT(DISTINCT fd.facility_id) AS aggregate_count
             ' . $fromClause . ' ' . $whereClause . '
             AND fd.status IN ("activated", "completed")
             GROUP BY prov.id'
        );
        $statement->execute($params);

        return $this->mapGroupedCounts($statement->fetchAll() ?: []);
    }

    private function buildEvaluationAttemptQueryParts(array $filters): array
    {
        $fromClause = '
            FROM assessment_attempts aa
            INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
            LEFT JOIN training_registrations tr
                ON tr.id = aa.training_registration_id
               AND tr.deleted_at IS NULL
            LEFT JOIN training_events te
                ON te.id = COALESCE(aa.training_event_id, tr.training_event_id)
               AND te.deleted_at IS NULL
            LEFT JOIN participants p
                ON p.id = COALESCE(aa.participant_id, tr.participant_id)
               AND p.deleted_at IS NULL';

        $conditions = [
            'aa.deleted_at IS NULL',
            'tpl.code = :evaluation_template_code',
        ];
        $params = [
            'evaluation_template_code' => 'training_evaluation',
        ];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'COALESCE(aa.province_id, te.province_id) = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'COALESCE(aa.district_id, te.district_id) = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id) = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['start_date'] !== '') {
            $conditions[] = 'tr.registration_date >= :start_date';
            $params['start_date'] = $filters['start_date'];
        }

        if ($filters['end_date'] !== '') {
            $conditions[] = 'tr.registration_date <= :end_date';
            $params['end_date'] = $filters['end_date'];
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function buildEvaluationAnswerQueryParts(array $filters, int $sequenceNo): array
    {
        $fromClause = '
            FROM assessment_attempt_answers aaa
            INNER JOIN assessment_attempts aa
                ON aa.id = aaa.attempt_id
               AND aa.deleted_at IS NULL
            INNER JOIN assessment_questions q
                ON q.id = aaa.question_id
            INNER JOIN assessment_templates tpl
                ON tpl.id = aa.template_id
            LEFT JOIN assessment_question_options opt
                ON opt.id = aaa.option_id
            LEFT JOIN training_registrations tr
                ON tr.id = aa.training_registration_id
               AND tr.deleted_at IS NULL
            LEFT JOIN training_events te
                ON te.id = COALESCE(aa.training_event_id, tr.training_event_id)
               AND te.deleted_at IS NULL
            LEFT JOIN participants p
                ON p.id = COALESCE(aa.participant_id, tr.participant_id)
               AND p.deleted_at IS NULL';

        $conditions = [
            'tpl.code = :evaluation_template_code',
            'q.sequence_no = :evaluation_sequence_no',
        ];
        $params = [
            'evaluation_template_code' => 'training_evaluation',
            'evaluation_sequence_no' => $sequenceNo,
        ];

        if ($filters['province_id'] > 0) {
            $conditions[] = 'COALESCE(aa.province_id, te.province_id) = :province_id';
            $params['province_id'] = $filters['province_id'];
        }

        if ($filters['district_id'] > 0) {
            $conditions[] = 'COALESCE(aa.district_id, te.district_id) = :district_id';
            $params['district_id'] = $filters['district_id'];
        }

        if ($filters['facility_id'] > 0) {
            $conditions[] = 'COALESCE(aa.facility_id, te.facility_id, tr.nominated_facility_id) = :facility_id';
            $params['facility_id'] = $filters['facility_id'];
        }

        if ($filters['start_date'] !== '') {
            $conditions[] = 'tr.registration_date >= :start_date';
            $params['start_date'] = $filters['start_date'];
        }

        if ($filters['end_date'] !== '') {
            $conditions[] = 'tr.registration_date <= :end_date';
            $params['end_date'] = $filters['end_date'];
        }

        return [$fromClause, 'WHERE ' . implode(' AND ', $conditions), $params];
    }

    private function sexBucketExpression(string $column = 'p.sex'): string
    {
        return "
            CASE
                WHEN LOWER(COALESCE({$column}, '')) = 'male' THEN 'male'
                WHEN LOWER(COALESCE({$column}, '')) = 'female' THEN 'female'
                ELSE 'other'
            END
        ";
    }

    private function mapGroupedCounts(array $rows): array
    {
        $counts = [];

        foreach ($rows as $row) {
            $provinceId = (int) ($row['province_id'] ?? 0);

            if ($provinceId <= 0) {
                continue;
            }

            $counts[$provinceId] = (int) ($row['aggregate_count'] ?? 0);
        }

        return $counts;
    }

    private function queryCount(string $sql, array $params): int
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);

        return (int) ($statement->fetchColumn() ?: 0);
    }

    private function bindList(array $values, string $prefix, array &$params): string
    {
        $placeholders = [];

        foreach (array_values($values) as $index => $value) {
            $key = $prefix . '_' . $index;
            $placeholders[] = ':' . $key;
            $params[$key] = $value;
        }

        return implode(', ', $placeholders);
    }

    private function resolveDeploymentScopedProvinceIds(array $filters): array
    {
        if ($filters['facility_id'] > 0) {
            $statement = $this->db->prepare(
                'SELECT prov.id
                 FROM facilities fac
                 INNER JOIN districts dist ON dist.id = fac.district_id
                 INNER JOIN provinces prov ON prov.id = dist.province_id
                 WHERE fac.id = :facility_id
                 LIMIT 1'
            );
            $statement->execute(['facility_id' => $filters['facility_id']]);
            $provinceId = (int) ($statement->fetchColumn() ?: 0);

            if ($provinceId > 0) {
                return [[$provinceId], ':target_scope_province_0'];
            }
        }

        if ($filters['district_id'] > 0) {
            $statement = $this->db->prepare(
                'SELECT prov.id
                 FROM districts dist
                 INNER JOIN provinces prov ON prov.id = dist.province_id
                 WHERE dist.id = :district_id
                 LIMIT 1'
            );
            $statement->execute(['district_id' => $filters['district_id']]);
            $provinceId = (int) ($statement->fetchColumn() ?: 0);

            if ($provinceId > 0) {
                return [[$provinceId], ':target_scope_province_0'];
            }
        }

        if ($filters['province_id'] > 0) {
            return [[$filters['province_id']], ':target_scope_province_0'];
        }

        $statement = $this->db->query('SELECT id FROM provinces ORDER BY name ASC');
        $provinceIds = array_map(
            static fn (array $row): int => (int) $row['id'],
            $statement->fetchAll() ?: []
        );

        if ($provinceIds === []) {
            return [[], ''];
        }

        $placeholders = [];
        foreach (array_values($provinceIds) as $index => $_provinceId) {
            $placeholders[] = ':target_scope_province_' . $index;
        }

        return [$provinceIds, implode(', ', $placeholders)];
    }

    private function stakeholderSchemaReady(): bool
    {
        $statement = $this->db->prepare(
            'SELECT COUNT(*)
             FROM information_schema.tables
             WHERE table_schema = DATABASE()
               AND table_name = :table_name'
        );
        $statement->execute(['table_name' => 'stakeholder_engagements']);

        return (int) $statement->fetchColumn() === 1;
    }

    private function fetchStakeholderEngagementRows(array $filters): array
    {
        $conditions = ['1 = 1'];
        $params = [];

        if ($filters['start_date'] !== '') {
            $conditions[] = 'se.engagement_date >= :start_date';
            $params['start_date'] = $filters['start_date'];
        }

        if ($filters['end_date'] !== '') {
            $conditions[] = 'se.engagement_date <= :end_date';
            $params['end_date'] = $filters['end_date'];
        }

        $statement = $this->db->prepare(
            'SELECT
                se.engagement_date,
                se.stakeholder_organization,
                se.technical_lane,
                se.engagement_frequencies,
                se.engagement_frequency_other,
                se.meeting_type,
                se.meeting_type_other,
                se.technical_lead_name,
                se.invitation_direction
             FROM stakeholder_engagements se
             WHERE ' . implode(' AND ', $conditions) . '
             ORDER BY se.engagement_date ASC, se.id ASC'
        );
        $statement->execute($params);

        return $statement->fetchAll() ?: [];
    }

    private function stakeholderTechnicalLaneLabel(string $value): string
    {
        return match ($value) {
            'capacity_building_adoption' => 'Capacity Building & Adoption',
            'health_informatics' => 'Health Informatics',
            'software_development' => 'Software Development',
            'itsm' => 'ITSM',
            'business_analysis' => 'Business Analysis',
            default => $value !== '' ? $value : 'Not set',
        };
    }

    private function stakeholderMeetingTypeLabel(string $value, string $other = ''): string
    {
        return match ($value) {
            'demo' => 'Demo',
            'issue_resolution' => 'Issue Resolution',
            'update' => 'Update',
            'training_orientation' => 'Training/Orientation',
            'other' => $other !== '' ? $other : 'Other',
            default => $value !== '' ? $value : 'Not set',
        };
    }

    private function stakeholderFrequencyLabel(string $value): string
    {
        return match ($value) {
            'weekly' => 'Weekly',
            'monthly' => 'Monthly',
            'quarterly' => 'Quarterly',
            'ad_hoc' => 'Ad hoc',
            'other' => 'Other',
            default => $value !== '' ? $value : 'Not set',
        };
    }

    private function decodeJsonArray(string $value): array
    {
        $decoded = json_decode($value, true);

        return is_array($decoded) ? array_values($decoded) : [];
    }

    private function topCountLabel(array $items, string $fallback): string
    {
        if ($items === []) {
            return $fallback;
        }

        arsort($items);

        return (string) array_key_first($items);
    }

    private function mapStakeholderBreakdown(array $items, int $total, array $preferredOrder = []): array
    {
        $rows = [];

        foreach ($items as $label => $count) {
            $rows[] = [
                'label' => $label,
                'count' => (int) $count,
                'share' => $total > 0 ? round(((int) $count / $total) * 100, 1) : 0.0,
            ];
        }

        $orderLookup = array_flip($preferredOrder);
        usort($rows, static function (array $left, array $right) use ($orderLookup): int {
            $leftOrder = $orderLookup[$left['label']] ?? PHP_INT_MAX;
            $rightOrder = $orderLookup[$right['label']] ?? PHP_INT_MAX;

            if ($leftOrder !== $rightOrder) {
                return $leftOrder <=> $rightOrder;
            }

            if ($left['count'] === $right['count']) {
                return strcmp($left['label'], $right['label']);
            }

            return $right['count'] <=> $left['count'];
        });

        return $rows;
    }
}
