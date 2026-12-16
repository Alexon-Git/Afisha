import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..models.placement_request import PlacementRequest
from ..schemas.placement_request import PlacementRequestCreate


class PlacementRateLimited(Exception):
    pass


class PlacementRequestNotFound(Exception):
    pass


class PlacementRequestService:
    WINDOW = timedelta(hours=1)
    LIMIT = 5

    def __init__(self, session: Session):
        self.session = session

    @staticmethod
    def source_key(source: str) -> str:
        return hmac.new(settings.secret_key.encode(), source.encode(), hashlib.sha256).hexdigest()

    def create(self, data: PlacementRequestCreate, source: str) -> PlacementRequest:
        key = self.source_key(source)
        connection = self.session.connection()
        if connection.dialect.name == "sqlite" and not connection.connection.driver_connection.in_transaction:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
        elif connection.dialect.name == "postgresql":
            lock = int.from_bytes(bytes.fromhex(key[:16]), "big", signed=True)
            connection.exec_driver_sql("SELECT pg_advisory_xact_lock(%s)", (lock,))
        since = datetime.now(timezone.utc) - self.WINDOW
        count = self.session.scalar(select(func.count()).select_from(PlacementRequest).where(
            PlacementRequest.source_key == key, PlacementRequest.created_at >= since
        )) or 0
        if count >= self.LIMIT:
            self.session.rollback()
            raise PlacementRateLimited()
        item = PlacementRequest(**data.model_dump(exclude={"website"}), source_key=key)
        self.session.add(item)
        self.session.commit()
        self.session.refresh(item)
        return item

    def list(self, limit: int = 100):
        items = list(self.session.scalars(select(PlacementRequest).order_by(
            PlacementRequest.created_at.desc(), PlacementRequest.id.desc()).limit(limit)))
        total = self.session.scalar(select(func.count()).select_from(PlacementRequest)) or 0
        new_count = self.session.scalar(select(func.count()).select_from(PlacementRequest).where(
            PlacementRequest.status == "new")) or 0
        return {"items": items, "total_items": total, "new_count": new_count}

    def update_status(self, request_id: int, status: str) -> PlacementRequest:
        item = self.session.get(PlacementRequest, request_id)
        if item is None:
            raise PlacementRequestNotFound()
        item.status = status
        self.session.commit()
        self.session.refresh(item)
        return item
