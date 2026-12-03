"""Unit tests for Request and Response DTO validation, coercion, and serialization."""

import unittest

from werkzeug.exceptions import BadRequest

from recrument_management_app import create_app
from recrument_management_app.dtos.auth_admin import LoginDTO, OrganizationUpdateDTO, UserCreateDTO
from recrument_management_app.dtos.crm import AgreementCreateDTO, LeadUpdateDTO
from recrument_management_app.dtos.finance import PaymentCreateDTO
from recrument_management_app.dtos.selection import OfferCreateDTO


class DtoValidationTestCase(unittest.TestCase):
    """Test suite for DTO validation and coercion rules."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.ctx = self.app.app_context()
        self.ctx.push()

    def tearDown(self) -> None:
        self.ctx.pop()

    def test_required_strip_lower_and_alias_coercion(self) -> None:
        login = LoginDTO.from_dict({"email": "  Admin@Agency.LOCAL ", "password": "secret"})
        self.assertEqual(login.email, "admin@agency.local")

        # Alias mapping (`settings` -> `settings_json`) and partial `provided_dict()`
        org_dto = OrganizationUpdateDTO.from_dict({"name": "  Acme  ", "settings": {"tz": "UTC"}})
        self.assertEqual(org_dto.name, "Acme")
        self.assertEqual(org_dto.settings_json, {"tz": "UTC"})
        self.assertEqual(org_dto.provided_dict(), {"name": "Acme", "settings_json": {"tz": "UTC"}})

    def test_missing_required_and_constraint_errors_abort_400(self) -> None:
        with self.assertRaises(BadRequest):
            UserCreateDTO.from_dict({"email": "a@b.com"})

        with self.assertRaises(BadRequest):
            UserCreateDTO.from_dict(
                {
                    "email": "a@b.com",
                    "password": "123",
                    "full_name": "Test",
                    "role_id": "not-an-int",
                }
            )

        with self.assertRaises(BadRequest):
            OfferCreateDTO.from_dict({"application_id": 1, "offered_salary": 0})

        with self.assertRaises(BadRequest):
            PaymentCreateDTO.from_dict({"amount": 100, "method": "crypto"})

        with self.assertRaises(BadRequest):
            AgreementCreateDTO.from_dict(
                {
                    "client_id": 1,
                    "start_date": "bad-date",
                    "expiry_date": "2027-01-01",
                    "fee_type": "fixed",
                    "fee_value": 500,
                }
            )

    def test_partial_patch_dto_tracks_explicitly_provided_fields(self) -> None:
        dto = LeadUpdateDTO.from_dict({"company_name": "Updated Co", "next_follow_up_at": None})
        self.assertTrue(dto.has_field("company_name"))
        self.assertTrue(dto.has_field("next_follow_up_at"))
        self.assertFalse(dto.has_field("status"))
        self.assertEqual(dto.provided_dict(), {"company_name": "Updated Co", "next_follow_up_at": None})


if __name__ == "__main__":
    unittest.main()
