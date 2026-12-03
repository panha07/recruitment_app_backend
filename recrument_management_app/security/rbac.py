"""JWT loading and RBAC permission/scope enforcement."""

from functools import wraps
from typing import Callable

from flask import abort, g
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import User

ACTION_IMPLICATIONS: dict[str, set[str]] = {
    "view": {"view"},
    "limited": {"limited", "view"},
    "create": {"create", "view"},
    "approve": {"approve", "view"},
    "manage": {"manage", "create", "view", "limited"},
    "full": {"full", "approve", "manage", "create", "view", "limited"},
}

SCOPE_RANK: dict[str, int] = {
    "own": 1,
    "assigned": 2,
    "team": 3,
    "branch": 4,
    "all": 5,
}


def load_authenticated_user(refresh: bool = False) -> User:
    """Verify JWT and return the active User record, or abort 401."""
    verify_jwt_in_request(refresh=refresh)
    identity = get_jwt_identity()
    try:
        user_id = int(identity)
    except (TypeError, ValueError):
        abort(401, description="Invalid authentication token.")

    user = db.session.get(User, user_id)
    if user is None or not user.is_active:
        abort(401, description="User account is inactive or does not exist.")

    g.current_user = user
    return user


def resolve_user_scope(user: User, resource: str, required_action: str) -> str | None:
    """Return the broadest matching scope for (user, resource, action), or None."""
    if user.role is None:
        return None

    best_scope: str | None = None
    best_rank = 0
    for rp in user.role.role_permissions:
        if rp.permission.resource != resource:
            continue
        granted_actions = ACTION_IMPLICATIONS.get(rp.permission.action, {rp.permission.action})
        if required_action in granted_actions:
            rank = SCOPE_RANK.get(rp.scope, 0)
            if rank > best_rank:
                best_rank = rank
                best_scope = rp.scope
    return best_scope


def is_limited_only(user: User, resource: str) -> bool:
    """Return True if the user only has 'limited' access on a resource."""
    if user.role is None:
        return True
    actions = {
        rp.permission.action
        for rp in user.role.role_permissions
        if rp.permission.resource == resource
    }
    return actions == {"limited"}


def require_auth(fn: Callable):
    """Require an active authenticated user without specific RBAC resource checks."""

    @wraps(fn)
    def wrapper(*args, **kwargs):
        load_authenticated_user()
        return fn(*args, **kwargs)

    return wrapper


def require_permission(resource: str, action: str):
    """Enforce RBAC permission and store the resolved record scope in g.permission_scope."""

    def decorator(fn: Callable):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = load_authenticated_user()
            scope = resolve_user_scope(user, resource, action)
            if scope is None:
                abort(403, description=f"Permission denied for {resource}:{action}.")
            g.permission_scope = scope
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def require_portal(portal_type: str):
    """Enforce external portal identity isolation ('client' or 'candidate')."""

    def decorator(fn: Callable):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = load_authenticated_user()
            role_name = user.role.name if user.role else ""
            if user.portal_type != portal_type or role_name != f"{portal_type}_portal":
                abort(403, description=f"{portal_type.capitalize()} portal access required.")
            if portal_type == "client" and user.client_id is None:
                abort(403, description="User is not linked to a client account.")
            if portal_type == "candidate" and user.candidate_id is None:
                abort(403, description="User is not linked to a candidate profile.")
            return fn(*args, **kwargs)

        return wrapper

    return decorator
