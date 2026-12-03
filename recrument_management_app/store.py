"""Simple thread-safe in-memory data store for starter API resources."""

from threading import Lock
from typing import Any


class InMemoryStore:
    """Auto-incrementing in-memory collection store."""

    def __init__(self) -> None:
        self._items: dict[int, dict[str, Any]] = {}
        self._next_id = 1
        self._lock = Lock()

    def list_all(self) -> list[dict[str, Any]]:
        """Return shallow copies of all stored items."""
        with self._lock:
            return [dict(item) for item in self._items.values()]

    def get(self, item_id: int) -> dict[str, Any] | None:
        """Return an item by ID or None if not found."""
        with self._lock:
            item = self._items.get(item_id)
            return dict(item) if item is not None else None

    def create(self, data: dict[str, Any]) -> dict[str, Any]:
        """Create and store a new item with an assigned ID."""
        with self._lock:
            item_id = self._next_id
            self._next_id += 1
            record = {"id": item_id, **data}
            self._items[item_id] = record
            return dict(record)

    def update(self, item_id: int, updates: dict[str, Any]) -> dict[str, Any] | None:
        """Update an existing item and return it, or None if not found."""
        with self._lock:
            existing = self._items.get(item_id)
            if existing is None:
                return None
            updated = {**existing, **updates, "id": item_id}
            self._items[item_id] = updated
            return dict(updated)

    def delete(self, item_id: int) -> bool:
        """Delete an item by ID; return True if deleted."""
        with self._lock:
            return self._items.pop(item_id, None) is not None
