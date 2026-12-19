"""Tests for Email OTP confirmation during Candidate Registration."""

from datetime import timedelta
import re
import unittest
from unittest.mock import patch

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import RegistrationOtp, utcnow
from recrument_management_app.seed import seed_defaults


class RegisterOtpTestCase(unittest.TestCase):
    """Verify registration OTP generation, validation, cooldown, max attempts, expiry, and replay protection."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.app.config["AUTH_PASSWORD_RESET_OTP_TTL_SECONDS"] = 600
        self.app.config["AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS"] = 60
        self.app.config["AUTH_PASSWORD_RESET_MAX_ATTEMPTS"] = 3
        self.app.config["SMTP_HOST"] = "smtp.gmail.com"
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seed_defaults()

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _extract_otp(self, body_text: str) -> str:
        match = re.search(r"\b(\d{6})\b", body_text)
        self.assertIsNotNone(match, f"Expected 6-digit OTP in email body: {body_text}")
        return match.group(1)

    def test_register_requires_valid_single_use_otp_and_enforces_cooldown(self) -> None:
        sent_emails: list[dict] = []

        def fake_send(*, to_email: str, subject: str, body_text: str, reply_to: str = ""):
            sent_emails.append({"to_email": to_email, "subject": subject, "body_text": body_text})

        with patch(
            "recrument_management_app.services.password_reset_service.send_smtp_email",
            side_effect=fake_send,
        ):
            # Missing OTP rejected
            no_otp = self.client.post(
                "/api/v1/portal/candidate/register",
                json={
                    "full_name": "Dara Candidate",
                    "email": "dara.otp@example.com",
                    "password": "StrongPass1!",
                },
            )
            self.assertEqual(no_otp.status_code, 400)

            # Request OTP for new email
            req_res = self.client.post(
                "/api/v1/auth/request-register-otp",
                json={"email": "dara.otp@example.com", "full_name": "Dara Candidate"},
            )
            self.assertEqual(req_res.status_code, 200, req_res.get_json())
            self.assertEqual(len(sent_emails), 1)
            otp = self._extract_otp(sent_emails[0]["body_text"])

            # Immediate resend hits cooldown (429)
            cd_res = self.client.post(
                "/api/v1/auth/request-register-otp",
                json={"email": "dara.otp@example.com", "full_name": "Dara Candidate"},
            )
            self.assertEqual(cd_res.status_code, 429)

        # Verify-register-otp rejects bad code and accepts valid code without consuming it
        wrong = "000000" if otp != "000000" else "111111"
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/verify-register-otp",
                json={"email": "dara.otp@example.com", "otp": wrong},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/verify-register-otp",
                json={"email": "dara.otp@example.com", "otp": otp},
            ).status_code,
            200,
        )

        # Register with valid OTP succeeds and consumes OTP
        reg_res = self.client.post(
            "/api/v1/portal/candidate/register",
            json={
                "full_name": "Dara Candidate",
                "email": "dara.otp@example.com",
                "password": "StrongPass1!",
                "otp": otp,
                "phone": "+85512991122",
            },
        )
        self.assertEqual(reg_res.status_code, 201, reg_res.get_json())
        self.assertIn("access_token", reg_res.get_json())
        with self.app.app_context():
            self.assertIsNone(
                RegistrationOtp.query.filter_by(email="dara.otp@example.com").first()
            )

        # Re-requesting OTP for already-registered email returns 409
        dup_otp_req = self.client.post(
            "/api/v1/auth/request-register-otp",
            json={"email": "dara.otp@example.com", "full_name": "Dara Candidate"},
        )
        self.assertEqual(dup_otp_req.status_code, 409)

    def test_register_otp_invalidated_after_max_attempts_and_expiry(self) -> None:
        self.app.config["AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS"] = 0
        sent_emails: list[dict] = []

        def fake_send(*, to_email: str, subject: str, body_text: str, reply_to: str = ""):
            sent_emails.append({"to_email": to_email, "subject": subject, "body_text": body_text})

        with patch(
            "recrument_management_app.services.password_reset_service.send_smtp_email",
            side_effect=fake_send,
        ):
            req = self.client.post(
                "/api/v1/auth/request-register-otp",
                json={"email": "attempt.test@example.com", "full_name": "Attempt User"},
            )
            self.assertEqual(req.status_code, 200)
            otp = self._extract_otp(sent_emails[-1]["body_text"])
            wrong = "000000" if otp != "000000" else "999999"

            for _ in range(3):
                res = self.client.post(
                    "/api/v1/portal/candidate/register",
                    json={
                        "full_name": "Attempt User",
                        "email": "attempt.test@example.com",
                        "password": "StrongPass1!",
                        "otp": wrong,
                    },
                )
                self.assertEqual(res.status_code, 400)

            # Real OTP was invalidated after 3 wrong attempts
            self.assertEqual(
                self.client.post(
                    "/api/v1/portal/candidate/register",
                    json={
                        "full_name": "Attempt User",
                        "email": "attempt.test@example.com",
                        "password": "StrongPass1!",
                        "otp": otp,
                    },
                ).status_code,
                400,
            )

            # Request fresh OTP and expire it
            self.assertEqual(
                self.client.post(
                    "/api/v1/auth/request-register-otp",
                    json={"email": "attempt.test@example.com", "full_name": "Attempt User"},
                ).status_code,
                200,
            )
            fresh_otp = self._extract_otp(sent_emails[-1]["body_text"])

        with self.app.app_context():
            rec = RegistrationOtp.query.filter_by(email="attempt.test@example.com").first()
            self.assertIsNotNone(rec)
            rec.expires_at = utcnow() - timedelta(seconds=5)
            db.session.commit()

        exp_res = self.client.post(
            "/api/v1/portal/candidate/register",
            json={
                "full_name": "Attempt User",
                "email": "attempt.test@example.com",
                "password": "StrongPass1!",
                "otp": fresh_otp,
            },
        )
        self.assertEqual(exp_res.status_code, 400)


if __name__ == "__main__":
    unittest.main()
