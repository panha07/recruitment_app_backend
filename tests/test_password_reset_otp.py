"""Tests for Forgot Password & OTP Reset Password endpoints (DB fallback & Redis)."""

from datetime import timedelta
import re
import unittest
from unittest.mock import patch

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import AuditLog, PasswordResetOtp, utcnow
from recrument_management_app.seed import seed_defaults


class PasswordResetOtpTestCase(unittest.TestCase):
    """Verify OTP generation, cooldown, attempt limits, expiry, and Redis/DB storage."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.app.config["AUTH_PASSWORD_RESET_OTP_TTL_SECONDS"] = 600
        self.app.config["AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS"] = 60
        self.app.config["AUTH_PASSWORD_RESET_MAX_ATTEMPTS"] = 5
        self.app.config["AUTH_LOGIN_MAX_ATTEMPTS"] = 3
        self.app.config["SMTP_HOST"] = "smtp.mailtrap.test"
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
        assert match is not None
        return match.group(1)

    def test_full_otp_reset_flow_unlocks_account_and_prevents_reuse(self) -> None:
        sent_emails: list[dict[str, str]] = []

        def fake_send(**kwargs):
            sent_emails.append(kwargs)

        with patch("recrument_management_app.services.password_reset_service.send_smtp_email", side_effect=fake_send):
            # Non-existent email returns identical generic 200 without sending email
            ghost = self.client.post("/api/v1/auth/forgot-password", json={"email": "missing@agency.local"})
            self.assertEqual(ghost.status_code, 200)
            self.assertEqual(len(sent_emails), 0)

            # Resend cooldown applies evenly even for unknown email (no enumeration)
            ghost_again = self.client.post("/api/v1/auth/forgot-password", json={"email": "missing@agency.local"})
            self.assertEqual(ghost_again.status_code, 429)
            self.assertIsNotNone(ghost_again.headers.get("Retry-After"))

            # Lock admin@agency.local via failed password logins first
            for _ in range(3):
                self.assertEqual(
                    self.client.post(
                        "/api/v1/auth/login",
                        json={"email": "admin@agency.local", "password": "WrongPass!"},
                    ).status_code,
                    401,
                )
            self.assertEqual(
                self.client.post(
                    "/api/v1/auth/login",
                    json={"email": "admin@agency.local", "password": "Admin123!"},
                ).status_code,
                429,
            )

            # Request OTP for real user
            req = self.client.post("/api/v1/auth/forgot-password", json={"email": "admin@agency.local"})
            self.assertEqual(req.status_code, 200)
            self.assertEqual(req.get_json()["message"], ghost.get_json()["message"])
            self.assertEqual(len(sent_emails), 1)
            otp = self._extract_otp(sent_emails[0]["body_text"])

            # Verify OTP endpoint validates without consuming OTP
            bad_verify = self.client.post(
                "/api/v1/auth/verify-reset-otp",
                json={"email": "admin@agency.local", "otp": "000000" if otp != "000000" else "111111"},
            )
            self.assertEqual(bad_verify.status_code, 400)

            good_verify = self.client.post(
                "/api/v1/auth/verify-reset-otp",
                json={"email": "admin@agency.local", "otp": otp},
            )
            self.assertEqual(good_verify.status_code, 200)
            self.assertTrue(good_verify.get_json()["valid"])

            # Weak password rejected
            weak = self.client.post(
                "/api/v1/auth/reset-password",
                json={"email": "admin@agency.local", "otp": otp, "new_password": "short"},
            )
            self.assertEqual(weak.status_code, 400)

            # Valid reset succeeds, sends confirmation email, and clears login lockout
            reset_res = self.client.post(
                "/api/v1/auth/reset-password",
                json={"email": "admin@agency.local", "otp": otp, "new_password": "NewStrongPass9!"},
            )
            self.assertEqual(reset_res.status_code, 200)
            self.assertEqual(len(sent_emails), 2)

        # Single-use OTP cannot be reused
        reuse = self.client.post(
            "/api/v1/auth/reset-password",
            json={"email": "admin@agency.local", "otp": otp, "new_password": "AnotherPass9!"},
        )
        self.assertEqual(reuse.status_code, 400)

        # Old password fails, new password works immediately (lockout cleared)
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "admin@agency.local", "password": "Admin123!"},
            ).status_code,
            401,
        )
        ok_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "admin@agency.local", "password": "NewStrongPass9!"},
        )
        self.assertEqual(ok_login.status_code, 200)

        with self.app.app_context():
            self.assertIsNotNone(
                AuditLog.query.filter_by(entity_type="user", action="password_reset_requested").first()
            )
            self.assertIsNotNone(
                AuditLog.query.filter_by(entity_type="user", action="password_reset_completed").first()
            )

    def test_otp_invalidated_after_max_wrong_attempts_and_expiry(self) -> None:
        sent_emails: list[dict[str, str]] = []
        with patch(
            "recrument_management_app.services.password_reset_service.send_smtp_email",
            side_effect=lambda **kw: sent_emails.append(kw),
        ):
            self.assertEqual(
                self.client.post("/api/v1/auth/forgot-password", json={"email": "admin@agency.local"}).status_code,
                200,
            )
        otp = self._extract_otp(sent_emails[0]["body_text"])
        wrong_otp = "000000" if otp != "000000" else "999999"

        for _ in range(5):
            res = self.client.post(
                "/api/v1/auth/verify-reset-otp",
                json={"email": "admin@agency.local", "otp": wrong_otp},
            )
            self.assertEqual(res.status_code, 400)

        # Real OTP is now invalidated
        res = self.client.post(
            "/api/v1/auth/reset-password",
            json={"email": "admin@agency.local", "otp": otp, "new_password": "NewStrongPass9!"},
        )
        self.assertEqual(res.status_code, 400)

        # Request fresh OTP with cooldown bypassed and simulate expiry
        self.app.config["AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS"] = 0
        with patch(
            "recrument_management_app.services.password_reset_service.send_smtp_email",
            side_effect=lambda **kw: sent_emails.append(kw),
        ):
            self.assertEqual(
                self.client.post("/api/v1/auth/forgot-password", json={"email": "admin@agency.local"}).status_code,
                200,
            )
        fresh_otp = self._extract_otp(sent_emails[-1]["body_text"])
        with self.app.app_context():
            record = PasswordResetOtp.query.filter_by(email="admin@agency.local").first()
            self.assertIsNotNone(record)
            record.expires_at = utcnow() - timedelta(seconds=5)
            db.session.commit()

        expired_res = self.client.post(
            "/api/v1/auth/reset-password",
            json={"email": "admin@agency.local", "otp": fresh_otp, "new_password": "NewStrongPass9!"},
        )
        self.assertEqual(expired_res.status_code, 400)
        self.assertIn("expired", expired_res.get_json()["message"].lower())

    def test_redis_backed_password_reset_otp(self) -> None:
        class FakeRedis:
            def __init__(self) -> None:
                self.values: dict[str, str] = {}
                self.ttls: dict[str, int] = {}

            def ping(self) -> bool:
                return True

            def get(self, key: str) -> str | None:
                return self.values.get(key)

            def setex(self, key: str, seconds: int, value: str) -> bool:
                self.values[key] = str(value)
                self.ttls[key] = seconds
                return True

            def ttl(self, key: str) -> int:
                return self.ttls.get(key, -2) if key in self.values else -2

            def delete(self, *keys: str) -> int:
                removed = 0
                for key in keys:
                    if key in self.values:
                        del self.values[key]
                        self.ttls.pop(key, None)
                        removed += 1
                return removed

        fake_redis = FakeRedis()
        self.app.config["REDIS_CLIENT"] = fake_redis
        sent_emails: list[dict[str, str]] = []

        with patch(
            "recrument_management_app.services.password_reset_service.send_smtp_email",
            side_effect=lambda **kw: sent_emails.append(kw),
        ):
            self.assertEqual(
                self.client.post("/api/v1/auth/forgot-password", json={"email": "admin@agency.local"}).status_code,
                200,
            )
            otp = self._extract_otp(sent_emails[0]["body_text"])
            self.assertIn("kindro:auth:pwd_reset:admin@agency.local", fake_redis.values)
            self.assertIn("kindro:auth:pwd_reset_cd:admin@agency.local", fake_redis.values)

            # DB fallback table should remain unused
            with self.app.app_context():
                self.assertEqual(PasswordResetOtp.query.count(), 0)

            reset_res = self.client.post(
                "/api/v1/auth/reset-password",
                json={"email": "admin@agency.local", "otp": otp, "new_password": "RedisResetPass1!"},
            )
            self.assertEqual(reset_res.status_code, 200)
            self.assertNotIn("kindro:auth:pwd_reset:admin@agency.local", fake_redis.values)

        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "admin@agency.local", "password": "RedisResetPass1!"},
            ).status_code,
            200,
        )
