"""Authentication endpoints using JWT access and refresh tokens."""

from flask import Blueprint, abort, g, jsonify
from flask_jwt_extended import create_access_token, create_refresh_token, jwt_required

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import User
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import load_authenticated_user, require_auth
from recrument_management_app.services.audit import record_audit_log

auth_bp = Blueprint("auth", __name__)


def _build_token_claims(user: User) -> dict:
    return {
        "role": user.role.name if user.role else None,
        "org_id": user.organization_id,
        "branch_id": user.branch_id,
        "team_id": user.team_id,
        "portal_type": user.portal_type,
        "client_id": user.client_id,
        "candidate_id": user.candidate_id,
    }


@auth_bp.post("/login")
def login():
    """Authenticate a user and issue JWT access and refresh tokens."""
    payload = get_json_object()
    require_fields(payload, ("email", "password"))

    email = str(payload["email"]).strip().lower()
    password = str(payload["password"])

    user = User.query.filter_by(email=email).first()
    if user is None or not user.check_password(password):
        abort(401, description="Invalid email or password.")
    if not user.is_active:
        abort(403, description="User account is inactive.")

    claims = _build_token_claims(user)
    identity = str(user.id)
    access_token = create_access_token(identity=identity, additional_claims=claims)
    refresh_token = create_refresh_token(identity=identity, additional_claims=claims)

    record_audit_log(
        entity_type="user",
        entity_id=user.id,
        action="login",
        actor_user_id=user.id,
    )
    db.session.commit()

    return (
        jsonify(
            {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "user": user.to_dict(),
            }
        ),
        200,
    )


@auth_bp.post("/refresh")
@jwt_required(refresh=True)
def refresh():
    """Issue a new access token using a valid refresh token."""
    user = load_authenticated_user(refresh=True)
    access_token = create_access_token(
        identity=str(user.id), additional_claims=_build_token_claims(user)
    )
    return jsonify({"access_token": access_token}), 200


@auth_bp.get("/me")
@require_auth
def me():
    """Return the authenticated user's profile and effective permissions."""
    user: User = g.current_user
    return (
        jsonify(
            {
                "user": user.to_dict(),
                "permissions": user.role.to_dict(include_permissions=True)["permissions"]
                if user.role
                else [],
            }
        ),
        200,
    )
