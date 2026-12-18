"""Unit tests for auth_service login flow and global exception handling."""

import unittest

from flask import g
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from recrument_management_app import create_app
from recrument_management_app.exceptions import (
    AppException,
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import AuditLog, Role, User, utcnow
from recrument_management_app.seed import seed_defaults
from recrument_management_app.services.auth_service import (
    authenticate_user,
    get_authenticated_profile,
    refresh_access_token,
)


class AuthServiceAndGlobalExceptionsTestCase(unittest.TestCase):
    """Verify auth service login behavior and global JSON exception handlers."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.app.config["AUTH_LOGIN_MAX_ATTEMPTS"] = 5
        self.app.config["AUTH_LOGIN_IP_MAX_ATTEMPTS"] = 10
        self.client = self.app.test_client()

        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            recruiter_role = Role.query.filter_by(name="recruiter").first()

            inactive_user = User(
                organization_id=seeded["organization_id"],
                branch_id=seeded["branch_id"],
                team_id=seeded["team_id"],
                role_id=recruiter_role.id,
                email="inactive@agency.local",
                full_name="Inactive User",
                is_active=False,
            )
            inactive_user.set_password("Inactive123!")

            deleted_user = User(
                organization_id=seeded["organization_id"],
                branch_id=seeded["branch_id"],
                team_id=seeded["team_id"],
                role_id=recruiter_role.id,
                email="deleted@agency.local",
                full_name="Deleted User",
                is_active=True,
                deleted_at=utcnow(),
            )
            deleted_user.set_password("Deleted123!")

            db.session.add_all([inactive_user, deleted_user])
            db.session.commit()

        @self.app.get("/_test/app-error")
        def _test_app_error():
            g.auth_rate_limit_headers = {"X-RateLimit-Remaining": "3"}
            raise BadRequestError(
                "Invalid filter parameter.",
                extra={"field": "status"},
                headers={"X-Custom-Error": "1"},
            )

        @self.app.get("/_test/conflict-error")
        def _test_conflict_error():
            raise ConflictError("Duplicate record.")

        @self.app.get("/_test/validation-error")
        def _test_validation_error():
            raise ValidationError("Unprocessable payload.")

        @self.app.get("/_test/not-found-error")
        def _test_not_found_error():
            raise NotFoundError("Missing item.")

        @self.app.get("/_test/integrity-error")
        def _test_integrity_error():
            raise IntegrityError("INSERT INTO users ...", {}, Exception("UNIQUE constraint failed"))

        @self.app.get("/_test/sqlalchemy-error")
        def _test_sqlalchemy_error():
            raise SQLAlchemyError("Database connection lost")

        @self.app.get("/_test/unexpected-error")
        def _test_unexpected_error():
            raise RuntimeError("Boom")

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def test_auth_service_login_success_and_audit(self) -> None:
        with self.app.test_request_context("/api/v1/auth/login", method="POST"):
            result = authenticate_user(" ADMIN@agency.local ", "Admin123!")
            self.assertTrue(result.access_token)
            self.assertTrue(result.refresh_token)
            self.assertEqual(result.user["email"], "admin@agency.local")
            payload = result.to_dict()
            self.assertIn("access_token", payload)
            self.assertIn("refresh_token", payload)

            audit = AuditLog.query.filter_by(entity_type="user", action="login").first()
            self.assertIsNotNone(audit)

            user = User.query.filter_by(email="admin@agency.local").first()
            refreshed = refresh_access_token(user)
            self.assertTrue(refreshed.access_token)
            profile = get_authenticated_profile(user)
            self.assertEqual(profile.user["email"], "admin@agency.local")
            self.assertTrue(len(profile.permissions) > 0)

    def test_auth_service_rejects_bad_credentials_inactive_and_deleted(self) -> None:
        with self.app.test_request_context("/api/v1/auth/login", method="POST"):
            with self.assertRaises(UnauthorizedError) as unknown_ctx:
                authenticate_user("unknown@agency.local", "Admin123!")
            self.assertEqual(unknown_ctx.exception.status_code, 401)

            with self.assertRaises(UnauthorizedError) as wrong_pw_ctx:
                authenticate_user("admin@agency.local", "WrongPass!")
            self.assertEqual(wrong_pw_ctx.exception.status_code, 401)

            with self.assertRaises(UnauthorizedError) as deleted_ctx:
                authenticate_user("deleted@agency.local", "Deleted123!")
            self.assertEqual(deleted_ctx.exception.status_code, 401)

            with self.assertRaises(ForbiddenError) as inactive_ctx:
                authenticate_user("inactive@agency.local", "Inactive123!")
            self.assertEqual(inactive_ctx.exception.status_code, 403)

    def test_login_endpoint_returns_consistent_json_and_rate_limit_headers(self) -> None:
        res = self.client.post(
            "/api/v1/auth/login",
            json={"email": "admin@agency.local", "password": "WrongPassword!"},
        )
        self.assertEqual(res.status_code, 401)
        body = res.get_json()
        self.assertEqual(body["error"], "Unauthorized")
        self.assertEqual(body["status"], 401)
        self.assertIn("Invalid email or password.", body["message"])
        self.assertEqual(res.headers.get("X-RateLimit-Limit"), "5")
        self.assertEqual(res.headers.get("X-RateLimit-Remaining"), "4")

        deleted_res = self.client.post(
            "/api/v1/auth/login",
            json={"email": "deleted@agency.local", "password": "Deleted123!"},
        )
        self.assertEqual(deleted_res.status_code, 401)

    def test_global_exception_handlers_return_structured_json(self) -> None:
        app_err = self.client.get("/_test/app-error")
        self.assertEqual(app_err.status_code, 400)
        self.assertEqual(
            app_err.get_json(),
            {
                "error": "Bad Request",
                "message": "Invalid filter parameter.",
                "status": 400,
                "field": "status",
            },
        )
        self.assertEqual(app_err.headers.get("X-Custom-Error"), "1")
        self.assertEqual(app_err.headers.get("X-RateLimit-Remaining"), "3")

        for path, code, err_name in (
            ("/_test/conflict-error", 409, "Conflict"),
            ("/_test/validation-error", 422, "Unprocessable Entity"),
            ("/_test/not-found-error", 404, "Not Found"),
        ):
            res = self.client.get(path)
            self.assertEqual(res.status_code, code)
            self.assertEqual(res.get_json()["error"], err_name)
            self.assertEqual(res.get_json()["status"], code)

        integrity_res = self.client.get("/_test/integrity-error")
        self.assertEqual(integrity_res.status_code, 409)
        self.assertEqual(
            integrity_res.get_json(),
            {
                "error": "Conflict",
                "message": "Database constraint violation.",
                "status": 409,
            },
        )

        sql_res = self.client.get("/_test/sqlalchemy-error")
        self.assertEqual(sql_res.status_code, 500)
        self.assertEqual(
            sql_res.get_json(),
            {
                "error": "Internal Server Error",
                "message": "A database error occurred.",
                "status": 500,
            },
        )

        unexpected_res = self.client.get("/_test/unexpected-error")
        self.assertEqual(unexpected_res.status_code, 500)
        self.assertEqual(
            unexpected_res.get_json(),
            {
                "error": "Internal Server Error",
                "message": "An unexpected error occurred.",
                "status": 500,
            },
        )

    def test_app_exception_base_defaults(self) -> None:
        exc = AppException()
        self.assertEqual(
            exc.to_dict(),
            {
                "error": "Internal Server Error",
                "message": "An unexpected error occurred.",
                "status": 500,
            },
        )


if __name__ == "__main__":
    unittest.main()
