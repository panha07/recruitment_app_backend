"""Tests for authentication login attempt rate limiting and lockout protection."""

from datetime import timedelta
import time
import unittest

from redis.exceptions import ConnectionError as RedisConnectionError

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import AuditLog, LoginAttemptGuard, Role, User, utcnow
from recrument_management_app.seed import seed_defaults
from recrument_management_app.services.telegram_service import compute_telegram_hash


class AuthRateLimitTestCase(unittest.TestCase):
    """Verify per-account, per-IP, and Telegram login attempt limits."""

    BOT_TOKEN = "123456:TEST_RATE_LIMIT_BOT"

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.app.config["AUTH_LOGIN_MAX_ATTEMPTS"] = 5
        self.app.config["AUTH_LOGIN_IP_MAX_ATTEMPTS"] = 8
        self.app.config["AUTH_LOGIN_WINDOW_SECONDS"] = 900
        self.app.config["AUTH_LOGIN_LOCKOUT_SECONDS"] = 300
        self.app.config["TELEGRAM_BOT_TOKEN"] = self.BOT_TOKEN
        self.client = self.app.test_client()

        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            recruiter_role = Role.query.filter_by(name="recruiter").first()
            recruiter = User(
                organization_id=seeded["organization_id"],
                branch_id=seeded["branch_id"],
                team_id=seeded["team_id"],
                role_id=recruiter_role.id,
                email="recruiter@agency.local",
                full_name="Recruiter User",
                telegram_user_id="555000111",
            )
            recruiter.set_password("Recruiter123!")
            db.session.add(recruiter)
            db.session.commit()

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _login(self, email: str, password: str, ip: str = "10.0.0.10"):
        return self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
            headers={"X-Forwarded-For": ip},
        )

    def test_account_lockout_after_max_failed_attempts_and_expiry(self) -> None:
        # Attempts 1..4 return 401 with decreasing X-RateLimit-Remaining
        for attempt in range(1, 5):
            res = self._login("admin@agency.local", "WrongPass!")
            self.assertEqual(res.status_code, 401)
            self.assertEqual(res.headers.get("X-RateLimit-Limit"), "5")
            self.assertEqual(res.headers.get("X-RateLimit-Remaining"), str(5 - attempt))
            if attempt >= 3:
                self.assertIn("remaining before temporary lockout", res.get_json()["message"])

        # 5th failure hits the threshold and triggers lockout
        fifth = self._login("admin@agency.local", "WrongPass!")
        self.assertEqual(fifth.status_code, 401)
        self.assertEqual(fifth.headers.get("X-RateLimit-Remaining"), "0")
        self.assertIsNotNone(fifth.headers.get("Retry-After"))
        self.assertIn("temporarily locked", fifth.get_json()["message"])

        # 6th attempt is blocked with 429 even if the correct password is supplied
        blocked = self._login("admin@agency.local", "Admin123!")
        self.assertEqual(blocked.status_code, 429)
        self.assertIsNotNone(blocked.headers.get("Retry-After"))
        payload = blocked.get_json()
        self.assertEqual(payload["status"], 429)
        self.assertGreater(payload["retry_after_seconds"], 0)

        # Other accounts from a clean IP are unaffected
        other = self._login("recruiter@agency.local", "Recruiter123!", ip="10.0.0.11")
        self.assertEqual(other.status_code, 200)

        # Audit log records lockout event
        with self.app.app_context():
            audit = AuditLog.query.filter_by(entity_type="security", action="login_locked").first()
            self.assertIsNotNone(audit)
            guard = LoginAttemptGuard.query.filter_by(
                scope="account", identifier="admin@agency.local"
            ).first()
            self.assertIsNotNone(guard)
            # Expire lockout window manually and verify login recovers cleanly
            guard.locked_until = utcnow() - timedelta(seconds=1)
            db.session.commit()

        recovered = self._login("admin@agency.local", "Admin123!")
        self.assertEqual(recovered.status_code, 200)

    def test_successful_login_resets_failed_attempts_counter(self) -> None:
        for _ in range(3):
            self.assertEqual(self._login("admin@agency.local", "WrongPass!").status_code, 401)

        ok = self._login("admin@agency.local", "Admin123!")
        self.assertEqual(ok.status_code, 200)

        # Counter should be reset so another 4 failed attempts still do not lock yet
        for attempt in range(1, 5):
            res = self._login("admin@agency.local", "WrongPass!")
            self.assertEqual(res.status_code, 401)
            self.assertEqual(res.headers.get("X-RateLimit-Remaining"), str(5 - attempt))

    def test_ip_spray_protection_locks_after_ip_limit(self) -> None:
        ip = "198.51.100.77"
        for idx in range(8):
            res = self._login(f"spray{idx}@agency.local", "WrongPass!", ip=ip)
            self.assertEqual(res.status_code, 401)

        blocked = self._login("admin@agency.local", "Admin123!", ip=ip)
        self.assertEqual(blocked.status_code, 429)
        self.assertIn("this network", blocked.get_json()["message"])

    def test_telegram_login_rate_limiting(self) -> None:
        bad_payload = {
            "id": 555000111,
            "first_name": "Recruiter",
            "username": "recruiter_tg",
            "auth_date": int(time.time()),
            "hash": "0" * 64,
        }
        for _ in range(5):
            res = self.client.post(
                "/api/v1/auth/telegram/login",
                json=bad_payload,
                headers={"X-Forwarded-For": "10.0.0.99"},
            )
            self.assertEqual(res.status_code, 401)

        valid_payload = {
            "id": 555000111,
            "first_name": "Recruiter",
            "username": "recruiter_tg",
            "auth_date": int(time.time()),
        }
        valid_payload["hash"] = compute_telegram_hash(valid_payload, self.BOT_TOKEN)
        blocked = self.client.post(
            "/api/v1/auth/telegram/login",
            json=valid_payload,
            headers={"X-Forwarded-For": "10.0.0.99"},
        )
        self.assertEqual(blocked.status_code, 429)
        self.assertIsNotNone(blocked.headers.get("Retry-After"))

    def test_redis_backed_rate_limiting_and_health(self) -> None:
        class FakeRedis:
            def __init__(self) -> None:
                self.values: dict[str, str] = {}
                self.ttls: dict[str, int] = {}

            def ping(self) -> bool:
                return True

            def incr(self, key: str) -> int:
                val = int(self.values.get(key, "0")) + 1
                self.values[key] = str(val)
                return val

            def expire(self, key: str, seconds: int) -> bool:
                self.ttls[key] = seconds
                return True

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

        health_res = self.client.get("/api/health")
        self.assertEqual(health_res.status_code, 200)
        self.assertEqual(health_res.get_json()["redis"], "connected")

        # 2 wrong attempts -> stored in Redis, then cleared on valid login
        self.assertEqual(self._login("admin@agency.local", "WrongPass!", ip="10.0.0.50").status_code, 401)
        self.assertEqual(
            fake_redis.values.get("kindro:auth:fail:account:admin@agency.local"),
            "1",
        )
        self.assertEqual(self._login("admin@agency.local", "Admin123!", ip="10.0.0.50").status_code, 200)
        self.assertNotIn("kindro:auth:fail:account:admin@agency.local", fake_redis.values)

        # 5 wrong attempts -> locks in Redis and rejects 6th attempt with 429
        for _ in range(5):
            self.assertEqual(
                self._login("admin@agency.local", "WrongPass!", ip="10.0.0.50").status_code,
                401,
            )
        self.assertEqual(
            fake_redis.ttls.get("kindro:auth:lock:account:admin@agency.local"),
            300,
        )
        blocked = self._login("admin@agency.local", "Admin123!", ip="10.0.0.50")
        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(blocked.headers.get("Retry-After"), "300")

        # Database table remains untouched when Redis handled rate limiting
        with self.app.app_context():
            self.assertEqual(LoginAttemptGuard.query.count(), 0)

    def test_redis_failure_gracefully_falls_back_to_database(self) -> None:
        class BrokenRedis:
            def ping(self) -> bool:
                raise RedisConnectionError("redis offline")

            def ttl(self, _key: str) -> int:
                raise RedisConnectionError("redis offline")

            def incr(self, _key: str) -> int:
                raise RedisConnectionError("redis offline")

            def delete(self, *_keys: str) -> int:
                raise RedisConnectionError("redis offline")

        self.app.config["REDIS_CLIENT"] = BrokenRedis()

        health_res = self.client.get("/api/health")
        self.assertEqual(health_res.status_code, 200)
        self.assertEqual(health_res.get_json()["redis"], "disconnected")

        for _ in range(5):
            self.assertEqual(
                self._login("admin@agency.local", "WrongPass!", ip="10.0.0.60").status_code,
                401,
            )
        blocked = self._login("admin@agency.local", "Admin123!", ip="10.0.0.60")
        self.assertEqual(blocked.status_code, 429)
