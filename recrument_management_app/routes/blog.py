"""Blog management and public publication endpoints."""

from urllib.parse import urlsplit

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import func, or_

from recrument_management_app.extensions import db
from recrument_management_app.models.blog import BLOG_CATEGORIES, BlogPost
from recrument_management_app.models.foundation import utcnow
from recrument_management_app.routes.helpers import get_json_object
from recrument_management_app.security.rbac import require_permission
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import parse_iso_datetime


blog_bp = Blueprint("blog", __name__)
TEXT_LIMITS = {"title": 180, "summary": 500, "body": 40_000}


def _editable_posts():
    if g.current_user.portal_type != "staff" or g.permission_scope != "all":
        abort(403, description="Organization-wide settings access is required to manage the blog.")
    return BlogPost.query.filter_by(
        organization_id=g.current_user.organization_id, deleted_at=None
    )


def _public_posts():
    return BlogPost.query.filter(
        BlogPost.deleted_at.is_(None), BlogPost.published_at.is_not(None)
    )


def _list_posts(query, *, per_page=10, status_counts=None):
    category = request.args.get("category")
    if category is not None:
        if category not in BLOG_CATEGORIES:
            abort(400, description="Invalid blog category.")
        query = query.filter_by(category=category)
    page = query.paginate(per_page=per_page, error_out=False)
    result = {"items": [post.to_dict() for post in page.items], "total": page.total}
    if status_counts is not None:
        result["status_counts"] = status_counts
    return jsonify(result)


def _update_post(post, *, creating=False):
    payload = get_json_object()
    for field, limit in TEXT_LIMITS.items():
        if creating or field in payload:
            value = payload.get(field)
            if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
                abort(400, description=f"{field.capitalize()} must contain 1 to {limit} characters.")
            setattr(post, field, value.strip())

    if creating or "category" in payload:
        category = payload.get("category")
        if category not in BLOG_CATEGORIES:
            abort(400, description="Invalid blog category.")
        post.category = category

    for field, limit in (("author_name", 120), ("cover_url", 1000)):
        if field not in payload:
            continue
        value = payload[field]
        if value is not None and (not isinstance(value, str) or len(value.strip()) > limit):
            abort(400, description=f"{field} must contain at most {limit} characters.")
        setattr(post, field, value.strip() or None if isinstance(value, str) else None)

    if post.cover_url:
        try:
            url = urlsplit(post.cover_url)
            valid = (
                url.scheme in {"http", "https"}
                and url.hostname
                and url.username is None
                and not any(char.isspace() for char in post.cover_url)
            )
        except ValueError:
            valid = False
        if not valid:
            abort(400, description="Cover image URL must be an HTTP or HTTPS image link.")

    if "status" in payload:
        status = payload["status"]
        if status not in ("draft", "published"):
            abort(400, description="Status must be draft or published.")
        post.published_at = (post.published_at or utcnow()) if status == "published" else None


@blog_bp.get("/admin/blog/posts")
@require_permission("settings", "full")
def list_admin_posts():
    per_page = request.args.get("per_page", "10")
    if per_page not in {"10", "25", "50"}:
        abort(400, description="Rows per page must be 10, 25, or 50.")
    query = _editable_posts()
    date_from_raw = request.args.get("date_from")
    date_to_raw = request.args.get("date_to")
    effective_dt = func.coalesce(BlogPost.published_at, BlogPost.created_at)
    if date_from_raw:
        query = query.filter(effective_dt >= parse_iso_datetime(date_from_raw, "date_from"))
    if date_to_raw:
        query = query.filter(effective_dt <= parse_iso_datetime(date_to_raw, "date_to"))

    published = BlogPost.published_at.is_not(None)
    counts = dict(query.with_entities(published, func.count(BlogPost.id)).group_by(published).all())
    status = request.args.get("status")
    if status == "published":
        query = query.filter(BlogPost.published_at.is_not(None))
    elif status == "draft":
        query = query.filter(BlogPost.published_at.is_(None))
    elif status is not None:
        abort(400, description="Status must be draft or published.")

    search = request.args.get("q", "").strip()
    if search:
        query = query.filter(or_(
            BlogPost.title.icontains(search, autoescape=True),
            BlogPost.summary.icontains(search, autoescape=True),
            BlogPost.author_name.icontains(search, autoescape=True),
        ))
    return _list_posts(
        query.order_by(BlogPost.id.desc()), per_page=int(per_page),
        status_counts={"published": counts.get(True, 0), "draft": counts.get(False, 0)},
    )


@blog_bp.post("/admin/blog/posts")
@require_permission("settings", "full")
def create_post():
    _editable_posts()
    post = BlogPost(organization_id=g.current_user.organization_id)
    _update_post(post, creating=True)
    db.session.add(post)
    db.session.flush()
    record_audit_log("blog_post", "create", post.id, after=post.to_dict())
    db.session.commit()
    return jsonify(post.to_dict(include_body=True)), 201


@blog_bp.get("/admin/blog/posts/<int:post_id>")
@require_permission("settings", "full")
def get_admin_post(post_id):
    post = _editable_posts().filter_by(id=post_id).first_or_404()
    return jsonify(post.to_dict(include_body=True))


@blog_bp.patch("/admin/blog/posts/<int:post_id>")
@require_permission("settings", "full")
def update_post(post_id):
    post = _editable_posts().filter_by(id=post_id).first_or_404()
    before = post.to_dict(include_body=True)
    _update_post(post)
    record_audit_log("blog_post", "update", post.id, before=before, after=post.to_dict(include_body=True))
    db.session.commit()
    return jsonify(post.to_dict(include_body=True))


@blog_bp.delete("/admin/blog/posts/<int:post_id>")
@require_permission("settings", "full")
def delete_post(post_id):
    post = _editable_posts().filter_by(id=post_id).first_or_404()
    post.soft_delete(g.current_user.id)
    record_audit_log("blog_post", "delete", post.id, before=post.to_dict())
    db.session.commit()
    return "", 204


@blog_bp.get("/public/blog/posts")
def list_public_posts():
    return _list_posts(_public_posts().order_by(BlogPost.published_at.desc(), BlogPost.id.desc()))


@blog_bp.get("/public/blog/posts/<int:post_id>")
def get_public_post(post_id):
    post = _public_posts().filter_by(id=post_id).first_or_404()
    return jsonify(post.to_dict(include_body=True))
