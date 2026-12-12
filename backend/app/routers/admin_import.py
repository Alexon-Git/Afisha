"""Router for event import functionality."""
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..database import get_db
from ..auth.auth import get_current_admin_user
from ..models import User
from ..services.event_import_service import EventImportService
from ..services.event_service import EventService
from ..services.exceptions import PublicationValidationError
from ..parsers.geo import classify_city
from ..services.offtopic_hints import offtopic_reason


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
    organizer_public_contact: str | None = None
    category: str | None = None
    price: int | None = None
    price_kind: str = 'unknown'
    price_amount: str | None = None
    price_max: str | None = None
    currency: str | None = None
    registration_url: str | None = None
    registration_action: str | None = None
    image_url: str | None = None
    image_use_allowed: bool = False
    category_id: int | None = None
    category_selected: bool = False
    city_confirmed: bool = False
    offtopic_confirmed: bool = False
    event_url: str | None = None
    date_label: str | None = None
    event_date: str | None = None


class CreateEventsRequest(BaseModel):
    """Request to create events from import."""
    events: List[ImportedEventData]
    publish: bool = False
    confirm_publish: bool = False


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


@router.post("/refresh-facts")
async def refresh_imported_facts(
    current_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Re-read Bizafisha pages and update price/registration of imported events (manual edits are kept)."""
    try:
        return {"updated": await EventImportService(db).refresh_source_facts()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error refreshing events: {str(e)}")


@router.post("/create")
async def create_events_from_import(
    request: CreateEventsRequest,
    current_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Create events from selected imported data."""
    if request.publish and not request.confirm_publish:
        raise HTTPException(status_code=422, detail="Подтвердите публикацию выбранных мероприятий")
    try:
        service = EventImportService(db)

        # Convert Pydantic models to dicts
        events_data = [event.model_dump() for event in request.events]

        created_events, skipped = await service.create_events_with_report(
            events_data,
            current_user.id
        )

        published = []
        publication_errors = []
        if request.publish:
            editorial = EventService(db)
            originals = {event.event_url or event.source_url: event for event in request.events}
            for event in created_events:
                original = originals.get(event.source)
                if original and (not original.location or
                                 (classify_city(original.location) != 'novosibirsk' and not original.city_confirmed)):
                    publication_errors.append({'event_id': event.id, 'title': event.title,
                                               'code': 'location_review',
                                               'reason': 'Уточните место и подтвердите, что событие проходит в Новосибирске'})
                    continue
                if original and offtopic_reason(original.title) and not original.offtopic_confirmed:
                    publication_errors.append({'event_id': event.id, 'title': event.title,
                                               'code': 'offtopic_review',
                                               'reason': 'Подтвердите, что мероприятие соответствует тематике каталога'})
                    continue
                try:
                    editorial.verify_and_publish(event.id)
                    published.append(event.id)
                except PublicationValidationError as exc:
                    db.rollback()
                    publication_errors.append({'event_id': event.id, 'title': event.title,
                                               'code': 'publication_validation', 'reason': str(exc.fields)})
                except Exception:
                    db.rollback()
                    publication_errors.append({'event_id': event.id, 'title': event.title,
                                               'code': 'publication_failed', 'reason': 'Не удалось опубликовать; черновик сохранён'})

        skipped_by_index = {item['index']: item for item in skipped}
        created_by_source = {event.source: event for event in created_events}
        publication_by_id = {item['event_id']: item for item in publication_errors}
        warnings_by_index = {item['index']: item['reason'] for item in service.warnings}
        results = []
        for index, original in enumerate(request.events):
            if index in skipped_by_index:
                outcome = 'skipped'
                reason = skipped_by_index[index]['reason']
                event_id = None
            else:
                created = created_by_source.get(original.event_url or original.source_url)
                event_id = created.id if created else None
                failed = publication_by_id.get(event_id)
                outcome = 'error' if failed else 'published' if event_id in published else 'draft'
                reason = failed['reason'] if failed else 'Опубликовано' if outcome == 'published' else 'Черновик сохранён'
            results.append({'index': index, 'title': original.title, 'event_id': event_id,
                            'outcome': outcome, 'reason': reason, 'image_warning': warnings_by_index.get(index)})

        return {
            "success": True,
            "created_count": len(created_events),
            "event_ids": [event.id for event in created_events],
            "created_source_urls": [event.source for event in created_events],
            "published_count": len(published),
            "published_event_ids": published,
            "publication_errors": publication_errors,
            "warnings": service.warnings,
            "results": results,
            # Kept for older clients; `skipped` explains every skipped card.
            "skipped_count": len(skipped),
            "skipped": skipped,
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error creating events: {str(e)}")
