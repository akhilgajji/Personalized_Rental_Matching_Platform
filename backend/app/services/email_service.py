from email.message import EmailMessage
import html
import smtplib
import ssl

from app.core.config import get_settings


def send_password_reset_email(
    to_email: str,
    recipient_name: str,
    reset_url: str,
    expires_minutes: int = 30,
) -> None:
    """Send a real password reset email via configured SMTP (Gmail STARTTLS)."""
    settings = get_settings()
    smtp_host = settings.SMTP_HOST.strip()
    smtp_user = settings.SMTP_USER.strip()
    smtp_password = settings.SMTP_PASSWORD.replace(" ", "").strip()

    if not smtp_host or not smtp_user or not smtp_password:
        raise RuntimeError("SMTP email service is not configured on the server.")

    safe_name = html.escape(recipient_name or "User")
    safe_url = html.escape(reset_url, quote=True)

    msg = EmailMessage()
    msg["Subject"] = "Reset Your RentMatch AI Password"
    msg["From"] = f"RentMatch AI <{smtp_user}>"
    msg["To"] = to_email

    msg.set_content(
        f"Hello {recipient_name or 'User'},\n\n"
        "We received a request to reset the password for your RentMatch AI account.\n"
        f"Click the link below to set a new password (valid for {expires_minutes} minutes):\n\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email.\n\n"
        "— RentMatch AI Team"
    )

    msg.add_alternative(
        f"""\
<!DOCTYPE html>
<html>
  <body style="font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
      <h2 style="margin:0 0 12px;color:#0f766e;">Reset Your Password</h2>
      <p style="font-size:14px;line-height:1.6;">Hello {safe_name},</p>
      <p style="font-size:14px;line-height:1.6;">
        We received a request to reset your RentMatch AI account password. Click the button below to choose a new password.
      </p>
      <div style="margin:24px 0;">
        <a href="{safe_url}" style="display:inline-block;background:#0d9488;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:10px;">
          Reset Password
        </a>
      </div>
      <p style="font-size:12px;color:#64748b;line-height:1.5;">
        This link expires in {expires_minutes} minutes and can only be used once.<br/>
        If the button doesn&apos;t work, copy and paste this URL into your browser:<br/>
        <span style="word-break:break-all;color:#0f766e;">{safe_url}</span>
      </p>
      <p style="font-size:12px;color:#94a3b8;margin-top:20px;">
        If you didn&apos;t request a password reset, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>
""",
        subtype="html",
    )

    context = ssl.create_default_context()
    with smtplib.SMTP(smtp_host, settings.SMTP_PORT, timeout=20) as server:
        server.ehlo()
        server.starttls(context=context)
        server.ehlo()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)
