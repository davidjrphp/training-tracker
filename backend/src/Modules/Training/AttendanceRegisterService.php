<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\HttpException;
use App\Core\Request;

/**
 * Daily attendance registers (SRS FR-3.1 - FR-3.3, NFR-3).
 */
final class AttendanceRegisterService extends BaseService
{
    private const STATUSES = ['present', 'absent', 'late', 'excused'];

    /** GET /cohorts/attendance?cohort_id=&day_number= */
    public function register(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $days = $this->dayOverview((int) $cohort['id']);

        if ($days === []) {
            $this->ok(['days' => [], 'day' => null, 'roster' => []]);

            return;
        }

        $requested = $this->intInput($request, 'day_number');
        $today = date('Y-m-d');
        $day = null;

        foreach ($days as $candidate) {
            if ($candidate['day_number'] === $requested) {
                $day = $candidate;
            }
        }

        if ($day === null) {
            // Default to today's session, otherwise the latest past day, otherwise Day 1.
            $day = $days[0];

            foreach ($days as $candidate) {
                if ($candidate['session_date'] <= $today) {
                    $day = $candidate;
                }
            }
        }

        $roster = $this->fetchAll(
            "SELECT tr.id AS registration_id, p.learner_code, p.first_name, p.last_name, p.sex, p.job_title,
                    f.name AS school_name,
                    ar.attendance_status, ar.verification_status, ar.check_in_method, ar.notes, ar.checked_in_at, ar.updated_at
             FROM training_registrations tr
             INNER JOIN participants p ON p.id = tr.participant_id
             LEFT JOIN facilities f ON f.id = p.home_facility_id
             LEFT JOIN attendance_records ar ON ar.training_registration_id = tr.id AND ar.attendance_date = :date
             WHERE tr.training_event_id = :cohort AND tr.deleted_at IS NULL AND tr.registration_status <> 'cancelled'
             ORDER BY p.first_name, p.last_name",
            ['date' => $day['session_date'], 'cohort' => (int) $cohort['id']]
        );

        $pinRow = $this->fetchOne('SELECT checkin_pin, pin_expires_at FROM cohort_days WHERE id = :id', ['id' => $day['id']]);
        $pinActive = $pinRow !== null && $pinRow['checkin_pin'] !== null && $pinRow['pin_expires_at'] > date('Y-m-d H:i:s');

        $this->ok([
            'cohort' => [
                'id' => (int) $cohort['id'],
                'cohort_code' => $cohort['cohort_code'],
                'title' => $cohort['title'],
                'self_checkin_enabled' => (int) $cohort['self_checkin_enabled'] === 1,
                'status' => $cohort['status'],
            ],
            'days' => $days,
            'day' => $day + [
                'is_today' => $day['session_date'] === $today,
                'is_future' => $day['session_date'] > $today,
                'pin' => $pinActive ? $pinRow['checkin_pin'] : null,
                'pin_expires_at' => $pinActive ? $pinRow['pin_expires_at'] : null,
            ],
            'roster' => array_map(static fn (array $row): array => [
                'registration_id' => (int) $row['registration_id'],
                'learner_code' => $row['learner_code'],
                'name' => $row['first_name'] . ' ' . $row['last_name'],
                'sex' => $row['sex'],
                'job_title' => $row['job_title'],
                'school_name' => $row['school_name'],
                'status' => $row['attendance_status'],
                'verification_status' => $row['verification_status'],
                'check_in_method' => $row['check_in_method'],
                'notes' => $row['notes'],
                'checked_in_at' => $row['checked_in_at'],
            ], $roster),
        ]);
    }

    /**
     * POST /cohorts/attendance/mark
     * {cohort_id, day_number, marks: [{registration_id, status, notes?}], reason?}
     *
     * Changing a mark that was already verified is an administrative override and needs a reason.
     */
    public function mark(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $day = $this->requireDay((int) $cohort['id'], $this->intInput($request, 'day_number'));
        $marks = $request->input('marks');
        $reason = $request->string('reason');

        if ($day['session_date'] > date('Y-m-d')) {
            throw new HttpException('Attendance can only be recorded on or after the training day.', 422);
        }

        if ($cohort['status'] === 'cancelled') {
            throw new HttpException('This cohort has been cancelled.', 422);
        }

        if (! is_array($marks) || $marks === []) {
            $this->failIfErrors(['marks' => 'Mark at least one learner.']);
        }

        $registrations = array_flip(array_map('intval', array_column($this->fetchAll(
            "SELECT id FROM training_registrations WHERE training_event_id = :id AND deleted_at IS NULL AND registration_status <> 'cancelled'",
            ['id' => (int) $cohort['id']]
        ), 'id')));

        $existing = [];

        foreach ($this->fetchAll(
            'SELECT ar.* FROM attendance_records ar
             INNER JOIN training_registrations tr ON tr.id = ar.training_registration_id
             WHERE tr.training_event_id = :id AND ar.attendance_date = :date',
            ['id' => (int) $cohort['id'], 'date' => $day['session_date']]
        ) as $row) {
            $existing[(int) $row['training_registration_id']] = $row;
        }

        $overrides = [];
        $clean = [];

        foreach ($marks as $mark) {
            $registrationId = (int) ($mark['registration_id'] ?? 0);
            $status = (string) ($mark['status'] ?? '');

            if (! isset($registrations[$registrationId]) || ! in_array($status, self::STATUSES, true)) {
                continue;
            }

            $notes = isset($mark['notes']) && is_string($mark['notes']) ? mb_substr(trim($mark['notes']), 0, 255) : null;
            $previous = $existing[$registrationId] ?? null;

            if ($previous !== null && $previous['verification_status'] === 'verified' && $previous['attendance_status'] !== $status) {
                $overrides[] = $registrationId;
            }

            $clean[] = ['registration_id' => $registrationId, 'status' => $status, 'notes' => $notes !== '' ? $notes : null, 'previous' => $previous];
        }

        if ($clean === []) {
            $this->failIfErrors(['marks' => 'No valid attendance marks were submitted.']);
        }

        if ($overrides !== [] && mb_strlen($reason) < 5) {
            throw new \App\Core\ValidationException(
                'A reason is required to change attendance that was already recorded.',
                ['reason' => 'Explain why the recorded attendance is being changed.', 'override_count' => (string) count($overrides)]
            );
        }

        $upsert = $this->db->prepare(
            "INSERT INTO attendance_records (training_registration_id, attendance_date, attendance_status, check_in_method,
                verification_status, notes, captured_by, verified_by, verified_at)
             VALUES (:registration_id, :date, :status, 'roll_call', 'verified', :notes, :user, :user_verify, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE
                attendance_status = VALUES(attendance_status),
                verification_status = 'verified',
                notes = COALESCE(VALUES(notes), notes),
                verified_by = VALUES(verified_by),
                verified_at = CURRENT_TIMESTAMP"
        );

        $this->db->beginTransaction();

        try {
            foreach ($clean as $mark) {
                $upsert->execute([
                    'registration_id' => $mark['registration_id'],
                    'date' => $day['session_date'],
                    'status' => $mark['status'],
                    'notes' => $mark['notes'],
                    'user' => (int) $user['id'],
                    'user_verify' => (int) $user['id'],
                ]);

                if (in_array($mark['registration_id'], $overrides, true)) {
                    $this->audit->log($request, (int) $user['id'], 'attendance', $mark['registration_id'], 'override',
                        ['date' => $day['session_date'], 'status' => $mark['previous']['attendance_status']],
                        ['date' => $day['session_date'], 'status' => $mark['status'], 'reason' => $reason]);
                }
            }

            $this->db->commit();
        } catch (\Throwable $exception) {
            $this->db->rollBack();

            throw $exception;
        }

        $this->audit->log($request, (int) $user['id'], 'attendance_register', (int) $day['id'], 'roll_call', null, [
            'cohort_code' => $cohort['cohort_code'],
            'day_number' => $day['day_number'],
            'marked' => count($clean),
            'overrides' => count($overrides),
        ]);
        $this->events->record('attendance.recorded', 'cohort_day', (int) $day['id'], [
            'cohort_code' => $cohort['cohort_code'],
            'day_number' => (int) $day['day_number'],
            'session_date' => $day['session_date'],
            'records' => count($clean),
        ]);
        $this->engine()->refreshCohort((int) $cohort['id']);

        $this->ok(['saved' => count($clean), 'overrides' => count($overrides)], 'Attendance saved for Day ' . $day['day_number'] . '.');
    }

    /** POST /cohorts/attendance/verify  {cohort_id, day_number, registration_ids: [], decision: approve|reject} */
    public function verify(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $day = $this->requireDay((int) $cohort['id'], $this->intInput($request, 'day_number'));
        $decision = $request->string('decision');
        $ids = array_values(array_filter(array_map('intval', (array) $request->input('registration_ids', []))));

        if (! in_array($decision, ['approve', 'reject'], true) || $ids === []) {
            $this->failIfErrors(['decision' => 'Select learners and choose approve or reject.']);
        }

        $updated = $this->execute(
            "UPDATE attendance_records ar
             INNER JOIN training_registrations tr ON tr.id = ar.training_registration_id
             SET ar.verification_status = :status, ar.verified_by = :user, ar.verified_at = CURRENT_TIMESTAMP
             WHERE tr.training_event_id = :cohort AND ar.attendance_date = :date AND ar.verification_status = 'pending'
               AND ar.training_registration_id IN (" . implode(',', $ids) . ')',
            [
                'status' => $decision === 'approve' ? 'verified' : 'rejected',
                'user' => (int) $user['id'],
                'cohort' => (int) $cohort['id'],
                'date' => $day['session_date'],
            ]
        );

        $this->audit->log($request, (int) $user['id'], 'attendance_register', (int) $day['id'], 'verify_self_check_in', null, [
            'decision' => $decision,
            'registration_ids' => $ids,
        ]);
        $this->engine()->refreshCohort((int) $cohort['id']);

        $this->ok(['updated' => $updated], $decision === 'approve' ? 'Self check-ins verified.' : 'Self check-ins rejected.');
    }

    /** POST /cohorts/attendance/pin  {cohort_id, day_number} - rotating 6-digit PIN for today's session */
    public function pin(Request $request): void
    {
        $user = $this->access->require($request);
        $cohort = $this->requireCohortAccess($user, $this->intInput($request, 'cohort_id'));
        $day = $this->requireDay((int) $cohort['id'], $this->intInput($request, 'day_number'));

        if ((int) $cohort['self_checkin_enabled'] !== 1) {
            throw new HttpException('Self check-in is switched off for this cohort.', 422);
        }

        if ($cohort['status'] !== 'scheduled') {
            throw new HttpException('Publish the cohort before opening self check-in.', 422);
        }

        if ($day['session_date'] !== date('Y-m-d')) {
            throw new HttpException('A check-in PIN can only be issued on the training day itself.', 422);
        }

        $pin = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $expiresAt = date('Y-m-d') . ' 23:59:59';
        $this->execute(
            'UPDATE cohort_days SET checkin_pin = :pin, pin_expires_at = :expires WHERE id = :id',
            ['pin' => $pin, 'expires' => $expiresAt, 'id' => $day['id']]
        );
        $this->audit->log($request, (int) $user['id'], 'attendance_register', (int) $day['id'], 'issue_pin', null, [
            'cohort_code' => $cohort['cohort_code'],
            'day_number' => $day['day_number'],
        ]);

        $this->ok([
            'pin' => $pin,
            'pin_expires_at' => $expiresAt,
            'cohort_code' => $cohort['cohort_code'],
        ], 'Check-in PIN issued. Learners can now check in from their phones.');
    }

    private function dayOverview(int $cohortId): array
    {
        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'day_number' => (int) $row['day_number'],
            'session_date' => $row['session_date'],
            'present' => (int) $row['present'],
            'absent' => (int) $row['absent'],
            'pending' => (int) $row['pending'],
            'marked' => (int) $row['marked'],
        ], $this->fetchAll(
            "SELECT cd.id, cd.day_number, cd.session_date,
                    SUM(CASE WHEN ar.verification_status = 'verified' AND ar.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) AS present,
                    SUM(CASE WHEN ar.verification_status = 'verified' AND ar.attendance_status IN ('absent', 'excused') THEN 1 ELSE 0 END) AS absent,
                    SUM(CASE WHEN ar.verification_status = 'pending' THEN 1 ELSE 0 END) AS pending,
                    COUNT(ar.id) AS marked
             FROM cohort_days cd
             LEFT JOIN training_registrations tr ON tr.training_event_id = cd.training_event_id
                  AND tr.deleted_at IS NULL AND tr.registration_status <> 'cancelled'
             LEFT JOIN attendance_records ar ON ar.training_registration_id = tr.id AND ar.attendance_date = cd.session_date
             WHERE cd.training_event_id = :id
             GROUP BY cd.id, cd.day_number, cd.session_date
             ORDER BY cd.day_number",
            ['id' => $cohortId]
        ));
    }

    private function requireDay(int $cohortId, int $dayNumber): array
    {
        $day = $this->fetchOne(
            'SELECT id, day_number, session_date FROM cohort_days WHERE training_event_id = :id AND day_number = :day',
            ['id' => $cohortId, 'day' => $dayNumber]
        );

        if ($day === null) {
            $this->notFound('Training day');
        }

        $day['id'] = (int) $day['id'];
        $day['day_number'] = (int) $day['day_number'];

        return $day;
    }
}
