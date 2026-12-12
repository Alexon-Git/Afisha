"""Authenticated editorial access; public routes never accept a visibility flag."""

from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

from ..auth.auth import get_current_admin_user
from ..dependencies import get_event_service
from ..schemas.event import Event, EventStatusChange, EventUpdate, PaginatedEvents, PublicationChange
from ..services.event_service import EventService
from ..services.external_image import ImageFetchError, save_external_image
from ..services.exceptions import CategoryNotFoundError, EventNotFoundError, InvalidDateFilterError, PublicationValidationError

router = APIRouter(prefix="/admin/events", tags=["admin-events"],
                   dependencies=[Depends(get_current_admin_user)])


class BulkEventsRequest(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=100)
    action: Literal['publish', 'unpublish', 'category', 'delete']
    category_id: int | None = None
    confirmed: bool = False

    @model_validator(mode='after')
    def valid_action(self):
        if len(set(self.ids)) != len(self.ids) or any(value < 1 for value in self.ids):
            raise ValueError('Укажите уникальные идентификаторы мероприятий')
        if self.action == 'category' and self.category_id is None:
            raise ValueError('Выберите категорию')
        if self.action in ('publish', 'delete') and not self.confirmed:
            raise ValueError('Подтвердите массовое действие')
        return self


@router.post('/bulk')
def bulk_events(request: BulkEventsRequest, service: EventService = Depends(get_event_service)):
    results = []
    for event_id in request.ids:
        try:
            item = service.get_event(event_id, include_unpublished=True)
            if request.action == 'publish':
                if item.publication_status.value == 'published':
                    outcome, reason = 'skipped', 'Уже опубликовано'
                elif item.publication_status.value != 'draft':
                    outcome, reason = 'skipped', 'Публиковать можно только черновик'
                else:
                    service.verify_and_publish(event_id)
                    outcome, reason = 'processed', 'Опубликовано'
            elif request.action == 'unpublish':
                if item.publication_status.value != 'published':
                    outcome, reason = 'skipped', 'Не опубликовано'
                else:
                    service.change_publication(event_id, item.publication_status.__class__.DRAFT)
                    outcome, reason = 'processed', 'Снято с публикации'
            elif request.action == 'category':
                if item.category_id == request.category_id:
                    outcome, reason = 'skipped', 'Категория уже назначена'
                else:
                    service.update_event(event_id, EventUpdate(category_id=request.category_id))
                    outcome, reason = 'processed', 'Категория назначена'
            else:
                service.delete_event(event_id)
                outcome, reason = 'processed', 'Удалено'
        except EventNotFoundError:
            outcome, reason = 'skipped', 'Мероприятие не найдено'
        except PublicationValidationError as exc:
            service._session.rollback()
            outcome, reason = 'error', '; '.join(f'{key}: {value}' for key, value in exc.fields.items())
        except CategoryNotFoundError:
            service._session.rollback()
            outcome, reason = 'error', 'Категория не найдена'
        except Exception:
            service._session.rollback()
            outcome, reason = 'error', 'Не удалось выполнить действие'
        results.append({'id': event_id, 'outcome': outcome, 'reason': reason})
    return {'processed_count': sum(r['outcome'] == 'processed' for r in results),
            'skipped_count': sum(r['outcome'] == 'skipped' for r in results),
            'error_count': sum(r['outcome'] == 'error' for r in results), 'results': results}


class RestoreImageItem(BaseModel):
    id: int = Field(ge=1)
    image_url: str = Field(min_length=8, max_length=2000)


class RestoreImagesRequest(BaseModel):
    items: list[RestoreImageItem] = Field(min_length=1, max_length=50)
    image_use_allowed: bool = False

    @model_validator(mode='after')
    def rights_confirmed(self):
        if not self.image_use_allowed:
            raise ValueError('Подтвердите право использовать фото')
        if len({item.id for item in self.items}) != len(self.items):
            raise ValueError('Укажите уникальные идентификаторы мероприятий')
        return self


@router.post('/restore-images')
def restore_images(request: RestoreImagesRequest, service: EventService = Depends(get_event_service)):
    """Attach editor-approved photos to existing drafts without photo; nothing else is changed."""
    results = []
    for entry in request.items:
        saved = None
        try:
            item = service.get_event(entry.id, include_unpublished=True)
            if item.publication_status.value != 'draft':
                outcome, reason = 'skipped', 'Фото восстанавливается только у черновиков'
            elif item.image_url:
                outcome, reason = 'skipped', 'Фото уже есть'
            else:
                saved = save_external_image(service, entry.image_url)
                locked = service._locked_event(entry.id)
                if locked.image_url:
                    raise ImageFetchError('Фото уже добавлено')
                locked.image_url = saved
                service._session.commit()
                saved = None
                outcome, reason = 'processed', 'Фото восстановлено'
        except EventNotFoundError:
            outcome, reason = 'skipped', 'Мероприятие не найдено'
        except ImageFetchError as exc:
            service._session.rollback()
            outcome, reason = 'error', str(exc)
        except Exception:
            service._session.rollback()
            outcome, reason = 'error', 'Не удалось восстановить фото'
        if saved:
            service._remove_image(saved)
        results.append({'id': entry.id, 'outcome': outcome, 'reason': reason})
    return {'processed_count': sum(r['outcome'] == 'processed' for r in results),
            'skipped_count': sum(r['outcome'] == 'skipped' for r in results),
            'error_count': sum(r['outcome'] == 'error' for r in results), 'results': results}


def editorial_action(action):
    try:
        return action()
    except EventNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Event not found") from exc
    except PublicationValidationError as exc:
        raise HTTPException(status_code=422, detail={"message": str(exc), "fields": exc.fields}) from exc


@router.get("", response_model=PaginatedEvents, include_in_schema=False)
@router.get("/", response_model=PaginatedEvents)
def list_events(page: int = 1, limit: int = 10, date: Optional[str] = None,
                date_from: Optional[str] = None, date_to: Optional[str] = None,
                category: Optional[str] = None, sort: Optional[str] = "asc",
                publication_status: Optional[str] = None,
                scope: Optional[Literal['current', 'past', 'drafts', 'all']] = None,
                service: EventService = Depends(get_event_service)):
    try:
        return service.list_events(page=page, limit=limit, date=date, date_from=date_from,
                                   date_to=date_to, category=category, sort=sort, include_unpublished=True,
                                   publication_status=publication_status, scope=scope)
    except InvalidDateFilterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/counts")
def scope_counts(category: Optional[str] = None, service: EventService = Depends(get_event_service)):
    """Tab counters computed on the backend over the whole data set."""
    return service.count_scopes(category=category)


@router.get("/{event_id}", response_model=Event)
def get_event(event_id: int, service: EventService = Depends(get_event_service)):
    return editorial_action(lambda: service.get_event(event_id, include_unpublished=True))


@router.post("/{event_id}/verify", response_model=Event)
def verify(event_id: int, service: EventService = Depends(get_event_service)):
    # There is no client timestamp/actor input: the service uses its UTC clock.
    return editorial_action(lambda: service.verify_event(event_id))


@router.patch("/{event_id}/publication", response_model=Event)
def publication(event_id: int, change: PublicationChange, service: EventService = Depends(get_event_service)):
    return editorial_action(lambda: service.change_publication(event_id, change.publication_status))


@router.patch("/{event_id}/status", response_model=Event)
def status(event_id: int, change: EventStatusChange, service: EventService = Depends(get_event_service)):
    return editorial_action(lambda: service.change_event_status(event_id, change.event_status))
