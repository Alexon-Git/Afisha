"""Router for event import functionality."""
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..database import get_db
from ..auth.auth import get_current_admin_user
from ..models import User
from ..services.event_import_service import EventImportService


router = APIRouter(prefix="/admin/import/simple", tags=["import"])


class ImportSourceResponse(BaseModel):
    """Response model for import source."""
    name: str
    url: str


class ImportedEventData(BaseModel):
    """Data for creating event from import."""
    source_name: str
    source_url: str
    title: str
    description: str | None = None
    start_at: str | None = None
    end_at: str | None = None
    location: str | None = None
    organizer_name: str | None = None
    category: str | None = None
    price: int | None = None
    image_url: str | None = None
    event_url: str | None = None
    date_label: str | None = None
    event_date: str | None = None


class CreateEventsRequest(BaseModel):
    """Request to create events from import."""
    events: List[ImportedEventData]


class FetchEventsRequest(BaseModel):
    source_urls: List[str] | None = None


@router.get("/sources", response_model=List[ImportSourceResponse])
async def get_import_sources(
    current_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get list of available import sources."""
    service = EventImportService(db)
    sources = await service.get_sources()
    return sources


@router.post("/fetch")
async def fetch_events_from_sources(
    request: FetchEventsRequest | None = None,
    current_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Fetch new events from all sources (excluding duplicates)."""
    try:
        service = EventImportService(db)
        available = {source['url'] for source in await service.get_sources()}
        source_urls = request.source_urls if request else None
        if source_urls is not None and (not source_urls or set(source_urls) - available):
            raise HTTPException(status_code=422, detail="Выберите доступные источники")
        events = await service.fetch_new_events(source_urls)

        reports = getattr(service, 'source_reports', [])
        return {
            # Success only if at least one selected source answered without error.
            "success": not reports or any(r['error'] is None for r in reports),
            "count": len(events),
            "events": events,
            "sources": reports,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error fetching events: {str(e)}")


@router.post("/create")
async def create_events_from_import(
    request: CreateEventsRequest,
    current_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Create events from selected imported data."""
    try:
        service = EventImportService(db)

        # Convert Pydantic models to dicts
        events_data = [event.model_dump() for event in request.events]

        created_events, skipped = await service.create_events_with_report(
            events_data,
            current_user.id
        )

        return {
            "success": True,
            "created_count": len(created_events),
            "event_ids": [event.id for event in created_events],
            "created_source_urls": [event.source for event in created_events],
            # Kept for older clients; `skipped` explains every skipped card.
            "skipped_count": len(skipped),
            "skipped": skipped,
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error creating events: {str(e)}")
