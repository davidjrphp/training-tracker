<?php

declare(strict_types=1);

namespace App\Support;

use RuntimeException;

final class EmailService
{
    public function sendStakeholderEngagementReviewNotification(
        string $toEmail,
        string $toName,
        string $technicalLeadName,
        string $technicalLaneName,
        string $stakeholderOrganization,
        string $engagementDate,
        string $referenceCode,
    ): void {
        $subject = 'New stakeholder engagement submitted for review';
        $greetingName = trim($toName) !== '' ? trim($toName) : 'Supervisor';
        $laneText = trim($technicalLaneName) !== '' ? trim($technicalLaneName) : 'Unassigned lane';
        $organizationText = trim($stakeholderOrganization) !== '' ? trim($stakeholderOrganization) : 'Stakeholder organization';

        $body = implode("\r\n", [
            'Dear ' . $greetingName . ',',
            '',
            'A new stakeholder engagement update has been submitted for review in the Healthy Learners Training Tracking System.',
            '',
            'Technical lead: ' . $technicalLeadName,
            'Technical lane involved: ' . $laneText,
            'Stakeholder organization: ' . $organizationText,
            'Engagement date: ' . $engagementDate,
            'Reference: ' . $referenceCode,
            '',
            'Kindly log in to the tracker to review the details of the submission.',
            '',
            'Regards,',
            'Healthy Learners Training Tracking System',
        ]);

        $this->send([
            'to_email' => $toEmail,
            'to_name' => $toName,
            'subject' => $subject,
            'text_body' => $body,
        ]);
    }

    public function sendTrainerAccessStatusNotification(
        string $toEmail,
        string $toName,
        string $decision,
        string $decidedByName,
    ): void {
        $isApproved = $decision === 'grant';
        $subject = $isApproved
            ? 'Your Healthy Learners Training Tracking System account has been approved'
            : 'Your Healthy Learners Training Tracking System account request was not approved';
        $greetingName = trim($toName) !== '' ? trim($toName) : 'Trainer';
        $decisionLine = $isApproved
            ? 'Your Healthy Learners Training Tracking System account access has been approved.'
            : 'Your Healthy Learners Training Tracking System account access request has been denied.';
        $nextStepLine = $isApproved
            ? 'You can now sign in to the tracker using your registered credentials.'
            : 'Please contact the supervising team if you need clarification or support on the request.';

        $body = implode("\r\n", [
            'Dear ' . $greetingName . ',',
            '',
            $decisionLine,
            'Actioned by: ' . $decidedByName,
            '',
            $nextStepLine,
            '',
            'Regards,',
            'Healthy Learners Training Tracking System',
        ]);

        $this->send([
            'to_email' => $toEmail,
            'to_name' => $toName,
            'subject' => $subject,
            'text_body' => $body,
        ]);
    }

    public function sendPasswordResetOtp(
        string $toEmail,
        string $toName,
        string $otp,
        int $expiresInMinutes,
    ): void {
        $subject = 'Healthy Learners Training Tracking System password reset code';
        $greetingName = trim($toName) !== '' ? trim($toName) : 'Healthy Learners user';
        $body = implode("\r\n", [
            'Dear ' . $greetingName . ',',
            '',
            'We received a request to reset your Healthy Learners Training Tracking System password.',
            '',
            'Your one-time password (OTP) is: ' . $otp,
            'This code will expire in ' . $expiresInMinutes . ' minutes.',
            '',
            'If you did not request this password reset, you can ignore this email.',
            '',
            'Regards,',
            'Healthy Learners Training Tracking System',
        ]);

        $this->send([
            'to_email' => $toEmail,
            'to_name' => $toName,
            'subject' => $subject,
            'text_body' => $body,
        ]);
    }

    public function sendTrainingCompletionConfirmation(
        string $toEmail,
        string $toName,
        string $referenceCode,
        string $trainingLabel,
        string $facilityName,
        string $registrationDate,
        ?float $preTestScore,
        ?float $postTestScore,
    ): void {
        $subject = 'Your Healthy Learners training is complete';
        $greetingName = trim($toName) !== '' ? trim($toName) : 'Learner';

        $body = implode("\r\n", [
            'Dear ' . $greetingName . ',',
            '',
            'Congratulations. You have successfully completed your Healthy Learners training.',
            '',
            'Training summary:',
            'Registration: Completed on ' . $registrationDate,
            'Training type: ' . $trainingLabel,
            'Facility: ' . $facilityName,
            'Reference: ' . $referenceCode,
            'Pre-test score: ' . $this->formatPercentage($preTestScore),
            'Post-test score: ' . $this->formatPercentage($postTestScore),
            'Training evaluation: Completed',
            '',
            'Thank you for completing each phase from registration through evaluation. We wish you every success as you put your learning into practice at your school.',
            '',
            'Regards,',
            'Healthy Learners Training Tracking System',
        ]);

        $this->send([
            'to_email' => $toEmail,
            'to_name' => $toName,
            'subject' => $subject,
            'text_body' => $body,
        ]);
    }

    /**
     * @param array{to_email:string,to_name?:string,subject:string,text_body:string} $message
     */
    public function send(array $message): void
    {
        if (! Env::bool('MAIL_ENABLED', false)) {
            throw new RuntimeException('Email delivery is disabled.');
        }

        if (Env::bool('MAIL_LOG_ONLY', false)) {
            error_log(sprintf(
                '[mail.log] To: %s | Subject: %s | Body: %s',
                $message['to_email'],
                $message['subject'],
                $message['text_body']
            ));

            return;
        }

        $driver = strtolower(Env::get('MAIL_DRIVER', 'smtp') ?? 'smtp');

        if ($driver !== 'smtp') {
            throw new RuntimeException('Only SMTP delivery is currently supported.');
        }

        $host = Env::get('MAIL_HOST');
        $port = Env::int('MAIL_PORT', 587);
        $username = Env::get('MAIL_USERNAME');
        $password = Env::get('MAIL_PASSWORD');
        $fromEmail = Env::get('MAIL_FROM_EMAIL');
        $fromName = Env::get('MAIL_FROM_NAME', 'Healthy Learners Training Tracking System') ?? 'Healthy Learners Training Tracking System';
        $replyTo = Env::get('MAIL_REPLY_TO', $fromEmail);
        $timeout = Env::int('MAIL_TIMEOUT_SECONDS', 15);
        $useStartTls = Env::bool('MAIL_TLS', true)
            || strtolower(Env::get('MAIL_ENCRYPTION', 'starttls') ?? 'starttls') === 'starttls';
        $useImplicitTls = strtolower(Env::get('MAIL_ENCRYPTION', '') ?? '') === 'ssl' || $port === 465;

        foreach ([
            'MAIL_HOST' => $host,
            'MAIL_USERNAME' => $username,
            'MAIL_PASSWORD' => $password,
            'MAIL_FROM_EMAIL' => $fromEmail,
        ] as $key => $value) {
            if (! is_string($value) || trim($value) === '') {
                throw new RuntimeException($key . ' is not configured.');
            }
        }

        $transport = ($useImplicitTls ? 'ssl://' : 'tcp://') . $host . ':' . $port;

        $socket = @stream_socket_client($transport, $errorNumber, $errorMessage, $timeout);

        if (! is_resource($socket)) {
            throw new RuntimeException('Unable to connect to the configured SMTP server: ' . $errorMessage);
        }

        stream_set_timeout($socket, $timeout);

        try {
            $this->expect($socket, [220]);
            $this->command($socket, 'EHLO localhost', [250]);

            if ($useStartTls && ! $useImplicitTls) {
                $this->command($socket, 'STARTTLS', [220]);

                $cryptoEnabled = stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);

                if ($cryptoEnabled !== true) {
                    throw new RuntimeException('Unable to secure the SMTP connection with STARTTLS.');
                }

                $this->command($socket, 'EHLO localhost', [250]);
            }

            $this->command($socket, 'AUTH LOGIN', [334]);
            $this->command($socket, base64_encode($username), [334]);
            $this->command($socket, base64_encode($password), [235]);

            $this->command($socket, 'MAIL FROM:<' . $fromEmail . '>', [250]);
            $this->command($socket, 'RCPT TO:<' . $message['to_email'] . '>', [250, 251]);
            $this->command($socket, 'DATA', [354]);

            $headers = [
                'Date: ' . date(DATE_RFC2822),
                'From: ' . $this->formatAddress($fromEmail, $fromName),
                'To: ' . $this->formatAddress($message['to_email'], $message['to_name'] ?? ''),
                'Reply-To: ' . $this->formatAddress((string) $replyTo, $fromName),
                'Subject: ' . $this->encodeHeader($message['subject']),
                'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8',
                'Content-Transfer-Encoding: 8bit',
            ];

            $payload = implode("\r\n", $headers)
                . "\r\n\r\n"
                . $this->dotStuff($message['text_body'])
                . "\r\n.";

            fwrite($socket, $payload . "\r\n");
            $this->expect($socket, [250]);
            $this->command($socket, 'QUIT', [221]);
        } finally {
            fclose($socket);
        }
    }

    private function command($socket, string $command, array $expectedCodes): void
    {
        fwrite($socket, $command . "\r\n");
        $this->expect($socket, $expectedCodes);
    }

    private function expect($socket, array $expectedCodes): void
    {
        [$code, $message] = $this->readResponse($socket);

        if (! in_array($code, $expectedCodes, true)) {
            throw new RuntimeException('SMTP error [' . $code . ']: ' . $message);
        }
    }

    private function readResponse($socket): array
    {
        $message = '';
        $code = 0;

        while (($line = fgets($socket, 515)) !== false) {
            $message .= $line;

            if (preg_match('/^(\d{3})([\s-])/', $line, $matches) !== 1) {
                continue;
            }

            $code = (int) $matches[1];

            if ($matches[2] === ' ') {
                break;
            }
        }

        if ($message === '') {
            throw new RuntimeException('No response received from SMTP server.');
        }

        return [$code, trim($message)];
    }

    private function formatAddress(string $email, string $name = ''): string
    {
        $trimmedName = trim($name);

        if ($trimmedName === '') {
            return '<' . $email . '>';
        }

        return sprintf('%s <%s>', $this->encodeHeader($trimmedName), $email);
    }

    private function encodeHeader(string $value): string
    {
        return mb_encode_mimeheader($value, 'UTF-8', 'B', "\r\n");
    }

    private function dotStuff(string $body): string
    {
        $normalized = str_replace(["\r\n", "\r"], "\n", $body);
        $lines = explode("\n", $normalized);

        $lines = array_map(
            static fn (string $line): string => str_starts_with($line, '.') ? '.' . $line : $line,
            $lines
        );

        return implode("\r\n", $lines);
    }

    private function formatPercentage(?float $value): string
    {
        if ($value === null) {
            return 'N/A';
        }

        return number_format($value, 2) . '%';
    }
}
