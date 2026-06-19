import * as Sentry from '@sentry/node';
import nodemailer from 'nodemailer';
import { TARGET_ALERT_EMAIL } from '../config/constants';

export interface SecurityAlertPayload {
  triggerType: 'PII_LEAK' | 'GUARDRAIL_BLOCK' | 'OUTPUT_VIOLATION';
  user_id: string;
  sessionId: string;
  rawInput?: string;
  blockedOutput?: string;
  details: string;
}

/**
 * Compliance Notification Service (HHI Execution-Time Governance Standard)
 * Routes real-time alerts to Sentry and triggers critical email notifications to Tim.
 */
export class NotificationService {
  private static readonly TARGET_EMAIL = TARGET_ALERT_EMAIL;

  /**
   * Dispatches a high-priority security alert.
   */
  public static async dispatchSecurityAlert(payload: SecurityAlertPayload): Promise<void> {
    const alertTitle = `SECURITY ALERT: Slay The Bear Compliance Trigger [${payload.triggerType}]`;
    console.warn(`\n[HHI SECURITY GATE] TRIGGERED: ${alertTitle}`);
    console.warn(`Details: ${payload.details}\n`);

    // 1. Route to Sentry as a Custom Security Event
    try {
      Sentry.withScope((scope: any) => {
        scope.setTag('security_event', 'true');
        scope.setTag('trigger_type', payload.triggerType);
        scope.setUser({ id: payload.user_id });
        scope.setExtra('session_id', payload.sessionId);
        scope.setExtra('details', payload.details);
        
        if (payload.rawInput) {
          scope.setExtra('raw_input_redacted', payload.rawInput);
        }
        if (payload.blockedOutput) {
          scope.setExtra('blocked_output', payload.blockedOutput);
        }

        Sentry.captureMessage(alertTitle, 'error');
      });
      console.log('Security alert successfully routed to Sentry.');
    } catch (sentryErr) {
      console.error('Failed to log compliance alert to Sentry:', sentryErr);
    }

    // 2. Dispatch email notification to compliance team
    try {
      await this.sendEmailAlert(alertTitle, payload);
    } catch (emailErr: any) {
      console.error('SMTP Email dispatch skipped or failed:', emailErr.message);
    }
  }

  /**
   * Sends actual SMTP email if configured, else prints beautiful HTML email block to logs.
   */
  private static async sendEmailAlert(subject: string, payload: SecurityAlertPayload): Promise<void> {
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = parseInt(process.env.SMTP_PORT || '587');
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;

    const emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; border: 2px solid #ff4d4d; border-radius: 8px; padding: 20px;">
        <h2 style="color: #d9534f; margin-top: 0;">Slay The Bear - Compliance Alert</h2>
        <hr style="border: 0; border-top: 1px solid #eee;" />
        <p><strong>Trigger Event:</strong> <span style="background-color: #f8d7da; color: #721c24; padding: 3px 8px; border-radius: 4px; font-family: monospace;">${payload.triggerType}</span></p>
        <p><strong>User ID:</strong> <code>${payload.user_id}</code></p>
        <p><strong>Session ID:</strong> <code>${payload.sessionId}</code></p>
        <p><strong>Timestamp:</strong> <code>${new Date().toISOString()}</code></p>
        <p><strong>Details:</strong> ${payload.details}</p>
        
        ${payload.rawInput ? `<p><strong>Redacted Input:</strong> <pre style="background: #f4f4f4; padding: 10px; border-radius: 4px; overflow-x: auto;">${payload.rawInput}</pre></p>` : ''}
        ${payload.blockedOutput ? `<p><strong>Blocked Output:</strong> <pre style="background: #f9f2f4; color: #c7254e; padding: 10px; border-radius: 4px; overflow-x: auto;">${payload.blockedOutput}</pre></p>` : ''}
        
        <hr style="border: 0; border-top: 1px solid #eee;" />
        <p style="font-size: 11px; color: #777;">This alert was generated automatically at execution time by the Slay the Bear HHI compliance engine.</p>
      </div>
    `;

    // If SMTP environment variables are defined, send actual email
    if (smtpHost && smtpUser && smtpPass) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: `"Slay The Bear Compliance" <${smtpUser}>`,
        to: this.TARGET_EMAIL,
        subject: subject,
        html: emailHtml,
      });

      console.log(`Compliance alert email sent to ${this.TARGET_EMAIL}`);
    } else {
      // No SMTP configured — log the email so it's visible during local dev.
      console.log(`--- Mock email to ${this.TARGET_EMAIL} ---`);
      console.log(`Subject: ${subject}`);
      console.log(`Body:\n${emailHtml}`);
    }
  }
}
