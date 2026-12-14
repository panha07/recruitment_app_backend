"""Migrate recruitment data from local SQLite (instance/recruitment.db) to PostgreSQL.

Usage:
    ./venv/bin/python scripts/migrate_sqlite_to_postgres.py [--truncate]
"""

from __future__ import annotations

import argparse
from datetime import date, datetime
import json
from pathlib import Path
import sqlite3
import sys

from sqlalchemy import Boolean, Date, DateTime, JSON, LargeBinary, inspect, text

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from recrument_management_app import create_app  # noqa: E402
from recrument_management_app.extensions import db  # noqa: E402
from recrument_management_app.services.soft_delete import ensure_soft_delete_columns  # noqa: E402


def _coerce_value(col_type, value):
    """Convert SQLite scalar encodings to Python types expected by PostgreSQL."""
    if value is None:
        return None
    if isinstance(col_type, Boolean):
        if isinstance(value, bool):
            return value
        return bool(int(value)) if isinstance(value, (int, str)) and str(value).isdigit() else bool(value)
    if isinstance(col_type, JSON):
        if isinstance(value, str):
            return json.loads(value)
        return value
    if isinstance(col_type, DateTime):
        if isinstance(value, str):
            return datetime.fromisoformat(value)
        return value
    if isinstance(col_type, Date):
        if isinstance(value, str):
            return date.fromisoformat(value[:10])
        return value
    if isinstance(col_type, LargeBinary):
        return bytes(value)
    return value


def _reset_sequence(table_name: str, pk_col: str = "id") -> None:
    """Align PostgreSQL serial/identity sequence with the table's max primary key."""
    seq = db.session.execute(
        text("SELECT pg_get_serial_sequence(:table_name, :pk_col)"),
        {"table_name": table_name, "pk_col": pk_col},
    ).scalar()
    if not seq:
        return
    max_id = db.session.execute(text(f'SELECT MAX("{pk_col}") FROM "{table_name}"')).scalar()
    if max_id is None:
        db.session.execute(text("SELECT setval(:seq, 1, false)"), {"seq": seq})
    else:
        db.session.execute(text("SELECT setval(:seq, :val, true)"), {"seq": seq, "val": int(max_id)})


def migrate(sqlite_path: Path, truncate: bool = False) -> None:
    """Create PostgreSQL schema, copy rows in FK order, and verify counts."""
    if not sqlite_path.exists():
        raise FileNotFoundError(f"SQLite database not found at {sqlite_path}")

    app = create_app("development")
    with app.app_context():
        dialect = db.engine.dialect.name
        if dialect != "postgresql":
            raise RuntimeError(
                f"Expected PostgreSQL DATABASE_URL in .env/environment, got dialect '{dialect}'. "
                f"URI starts with '{str(app.config['SQLALCHEMY_DATABASE_URI']).split('://', 1)[0]}://'."
            )

        db.create_all()
        ensure_soft_delete_columns()

        sqlite_conn = sqlite3.connect(str(sqlite_path))
        sqlite_conn.row_factory = sqlite3.Row
        try:
            sqlite_tables = {
                row[0]
                for row in sqlite_conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
                ).fetchall()
            }

            pg_inspector = inspect(db.engine)
            pg_tables = set(pg_inspector.get_table_names())
            ordered_tables = [t for t in db.metadata.sorted_tables if t.name in sqlite_tables and t.name in pg_tables]

            if truncate and ordered_tables:
                quoted = ", ".join(f'"{t.name}"' for t in reversed(ordered_tables))
                db.session.execute(text(f"TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE"))
                db.session.commit()
            else:
                non_empty = []
                for table in ordered_tables:
                    existing = db.session.execute(text(f'SELECT COUNT(*) FROM "{table.name}"')).scalar() or 0
                    if existing > 0:
                        non_empty.append(f"{table.name}={existing}")
                if non_empty:
                    raise RuntimeError(
                        "Destination PostgreSQL tables already contain data: "
                        + ", ".join(non_empty)
                        + ". Re-run with --truncate to replace PostgreSQL contents."
                    )

            print(f"Migrating {len(ordered_tables)} tables from {sqlite_path} -> PostgreSQL...")
            for table in ordered_tables:
                sqlite_cols = {
                    row["name"]
                    for row in sqlite_conn.execute(f'PRAGMA table_info("{table.name}")').fetchall()
                }
                common_cols = [col for col in table.columns if col.name in sqlite_cols]
                col_names = [col.name for col in common_cols]
                select_sql = f'SELECT {", ".join(f"""\"{c}\"""" for c in col_names)} FROM "{table.name}"'
                if "id" in sqlite_cols:
                    select_sql += ' ORDER BY "id" ASC'

                rows = sqlite_conn.execute(select_sql).fetchall()
                if rows:
                    payload = [
                        {col.name: _coerce_value(col.type, row[col.name]) for col in common_cols}
                        for row in rows
                    ]
                    db.session.execute(table.insert(), payload)
                    db.session.flush()

                if "id" in [col.name for col in table.primary_key.columns]:
                    _reset_sequence(table.name, "id")

                pg_count = db.session.execute(text(f'SELECT COUNT(*) FROM "{table.name}"')).scalar() or 0
                if pg_count != len(rows):
                    raise RuntimeError(
                        f"Row count mismatch on '{table.name}': sqlite={len(rows)}, postgres={pg_count}"
                    )
                print(f"  - {table.name}: {pg_count} rows migrated")

            db.session.commit()
            print("Migration completed and verified.")
        except Exception:
            db.session.rollback()
            raise
        finally:
            sqlite_conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Migrate recruitment SQLite DB to PostgreSQL.")
    parser.add_argument(
        "--sqlite-path",
        type=Path,
        default=ROOT_DIR / "instance" / "recruitment.db",
        help="Path to the source SQLite database file.",
    )
    parser.add_argument(
        "--truncate",
        action="store_true",
        help="Truncate destination PostgreSQL tables before copying.",
    )
    args = parser.parse_args()
    migrate(args.sqlite_path, truncate=args.truncate)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
