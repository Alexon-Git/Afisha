"""Editorial placements and aggregate first-party engagement."""
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import re
from fastapi import APIRouter, Depends, Header, HTTPException, Request, UploadFile
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from ..auth.auth import get_current_admin_user
from ..database import get_db
from ..models.event import Event
from ..models.event_status import PublicationStatus
from ..models.promotion import EngagementCount, Promotion, SiteConfig
from ..schemas.event import SafeHttpUrl, validate_http_url
from ..services.event_service import EventService
from ..services.exceptions import InvalidImageError

router = APIRouter(tags=['promotions'])


def telegram(value: str | None) -> str | None:
    if not value:
        return None
    url = validate_http_url(value)
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.hostname not in {'t.me', 'www.t.me'} or parts.port or parts.query or parts.fragment or not re.fullmatch(r'/[A-Za-z0-9_]{5,32}/?', parts.path):
        raise ValueError('Use a public https://t.me/channel URL')
    return url


class SettingsIn(BaseModel):
    telegram_url: str | None = None
    utm_source: str = Field(default='business-afisha', pattern=r'^[a-z0-9][a-z0-9_-]{1,79}$')

    @model_validator(mode='after')
    def valid(self):
        self.telegram_url = telegram(self.telegram_url)
        return self


class SettingsOut(SettingsIn):
    model_config = ConfigDict(from_attributes=True)


class PromotionIn(BaseModel):
    event_id: int | None = Field(default=None, ge=1)
    external_url: SafeHttpUrl | None = None
    image_url: str | None = Field(default=None, max_length=500)
    title: str = Field(min_length=1, max_length=200)
    cta: str = Field(min_length=1, max_length=80)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    sort_order: int = Field(default=0, ge=-10000, le=10000)
    is_active: bool = False
    is_ad: bool = False
    label: str | None = Field(default=None, max_length=100)
    erid: str | None = Field(default=None, max_length=100)

    @model_validator(mode='after')
    def valid(self):
        if (self.event_id is None) == (self.external_url is None):
            raise ValueError('Choose exactly one destination')
        if self.starts_at and self.ends_at and self.starts_at >= self.ends_at:
            raise ValueError('End must follow start')
        if any(value is not None and value.utcoffset() is None for value in (self.starts_at, self.ends_at)):
            raise ValueError('Period requires timezone')
        if self.is_ad and (not (self.label or '').strip() or not (self.erid or '').strip()):
            raise ValueError('Advertisement requires a label and ERID')
        if self.image_url and EventService._normalize_local_image_url(self.image_url) != self.image_url:
            raise ValueError('Use an uploaded image')
        return self


class PromotionOut(PromotionIn):
    id: int
    model_config = ConfigDict(from_attributes=True)


class PublicPromotion(BaseModel):
    id: int
    title: str
    cta: str
    image_url: str | None
    is_ad: bool
    label: str | None
    erid: str | None
    href: str


def active(identifier: int | None = None):
    now = datetime.now(timezone.utc)
    stmt = select(Promotion).where(Promotion.is_active.is_(True),
        or_(Promotion.starts_at.is_(None), Promotion.starts_at <= now),
        or_(Promotion.ends_at.is_(None), Promotion.ends_at > now),
        or_(Promotion.event_id.is_(None), Promotion.event_id.in_(select(Event.id).where(Event.publication_status == PublicationStatus.PUBLISHED))))
    return stmt.where(Promotion.id == identifier) if identifier is not None else stmt


def increment(db: Session, target_type: str, target_id: int, kind: str):
    from sqlalchemy.dialects.postgresql import insert as pg_insert
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert
    dialect = db.get_bind().dialect.name
    if dialect not in {'postgresql', 'sqlite'}:
        raise HTTPException(503, 'Metrics unavailable')
    table = EngagementCount.__table__
    stmt = (pg_insert if dialect == 'postgresql' else sqlite_insert)(table).values(
        target_type=target_type, target_id=target_id, day=datetime.now(timezone.utc).date(), kind=kind, count=1)
    db.execute(stmt.on_conflict_do_update(index_elements=['target_type', 'target_id', 'day', 'kind'], set_={'count': table.c.count + 1}))
    db.commit()


def tracked_url(url: str, source: str, campaign: str) -> str:
    validate_http_url(url)
    parts = urlsplit(url)
    pairs = parse_qsl(parts.query, keep_blank_values=True)
    if any(re.search(r'(sig(nature)?|token|key|auth|expires|policy)', key, re.I) for key, _ in pairs):
        return url
    existing = {key.lower() for key, _ in pairs}
    for key, value in [('utm_source', source), ('utm_medium', 'referral'), ('utm_campaign', campaign)]:
        if key not in existing:
            pairs.append((key, value))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(pairs), parts.fragment))


@router.get('/site-config', response_model=SettingsOut)
def public_config(db: Session = Depends(get_db)):
    return db.get(SiteConfig, 1) or SettingsOut()


@router.get('/admin/site-config', response_model=SettingsOut, dependencies=[Depends(get_current_admin_user)])
def admin_config(db: Session = Depends(get_db)):
    return db.get(SiteConfig, 1) or SettingsOut()


@router.put('/admin/site-config', response_model=SettingsOut, dependencies=[Depends(get_current_admin_user)])
def save_config(data: SettingsIn, db: Session = Depends(get_db)):
    item = db.get(SiteConfig, 1)
    if item is None:
        item = SiteConfig(id=1)
        db.add(item)
    item.telegram_url, item.utm_source = data.telegram_url, data.utm_source
    db.commit()
    return item


@router.get('/promotions', response_model=list[PublicPromotion])
def public_promotions(db: Session = Depends(get_db)):
    items = db.scalars(active().order_by(Promotion.sort_order, Promotion.id).limit(30)).all()
    return [PublicPromotion(id=p.id, title=p.title, cta=p.cta, image_url=p.image_url,
        is_ad=p.is_ad, label=p.label, erid=p.erid, href=f'/api/promotions/{p.id}/go') for p in items]


@router.get('/admin/promotions', response_model=list[PromotionOut], dependencies=[Depends(get_current_admin_user)])
def admin_promotions(db: Session = Depends(get_db)):
    return db.scalars(select(Promotion).order_by(Promotion.sort_order, Promotion.id)).all()


def save(data: PromotionIn, db: Session, item: Promotion | None = None):
    if data.event_id is not None and db.get(Event, data.event_id) is None:
        raise HTTPException(422, 'Event not found')
    try:
        with EventService(db)._image_reference(data.image_url):
            if item is None:
                item = Promotion(**data.model_dump())
                db.add(item)
            else:
                for key, value in data.model_dump().items():
                    setattr(item, key, value)
            db.commit()
    except InvalidImageError as exc:
        raise HTTPException(422, str(exc)) from exc
    db.refresh(item)
    return item


@router.post('/admin/promotions', response_model=PromotionOut, dependencies=[Depends(get_current_admin_user)])
def create_promotion(data: PromotionIn, db: Session = Depends(get_db)):
    return save(data, db)


@router.put('/admin/promotions/{identifier}', response_model=PromotionOut, dependencies=[Depends(get_current_admin_user)])
def update_promotion(identifier: int, data: PromotionIn, db: Session = Depends(get_db)):
    item = db.get(Promotion, identifier)
    if item is None:
        raise HTTPException(404, 'Promotion not found')
    return save(data, db, item)


@router.delete('/admin/promotions/{identifier}', dependencies=[Depends(get_current_admin_user)])
def delete_promotion(identifier: int, db: Session = Depends(get_db)):
    item = db.get(Promotion, identifier)
    if item is None:
        raise HTTPException(404, 'Promotion not found')
    db.delete(item)
    db.commit()
    return {'ok': True}


@router.post('/admin/promotions/upload-image', dependencies=[Depends(get_current_admin_user)])
def upload_promotion_image(file: UploadFile, db: Session = Depends(get_db)):
    try:
        return {'image_url': EventService(db).save_image(file)}
    except InvalidImageError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.get('/admin/engagement', dependencies=[Depends(get_current_admin_user)])
def aggregates(db: Session = Depends(get_db)):
    rows = db.execute(select(EngagementCount.target_type, EngagementCount.target_id, EngagementCount.kind,
        func.sum(EngagementCount.count)).group_by(EngagementCount.target_type, EngagementCount.target_id, EngagementCount.kind)).all()
    return [{'target_type': row[0], 'target_id': row[1], 'kind': row[2], 'count': row[3]} for row in rows]


def browser_view(fetch_site: str | None):
    if fetch_site != 'same-origin':
        raise HTTPException(403, 'Same-origin browser request required')


@router.post('/promotions/{identifier}/view', status_code=204)
def promotion_view(identifier: int, sec_fetch_site: str | None = Header(default=None), db: Session = Depends(get_db)):
    browser_view(sec_fetch_site)
    if db.scalar(active(identifier)) is None:
        raise HTTPException(404, 'Promotion not found')
    increment(db, 'promotion', identifier, 'view')


@router.get('/promotions/{identifier}/go')
def promotion_click(identifier: int, request: Request, db: Session = Depends(get_db)):
    item = db.scalar(active(identifier))
    if item is None:
        raise HTTPException(404, 'Promotion not found')
    destination = f'/events/{item.event_id}' if item.event_id else validate_http_url(item.external_url)
    if request.headers.get('sec-fetch-user') == '?1' and request.headers.get('sec-fetch-site') == 'same-origin':
        increment(db, 'promotion', identifier, 'click')
    return RedirectResponse(destination, status_code=302, headers={'Cache-Control': 'no-store'})


@router.post('/events/{identifier}/view', status_code=204)
def event_view(identifier: int, sec_fetch_site: str | None = Header(default=None), db: Session = Depends(get_db)):
    browser_view(sec_fetch_site)
    if db.scalar(select(Event.id).where(Event.id == identifier, Event.publication_status == PublicationStatus.PUBLISHED)) is None:
        raise HTTPException(404, 'Event not found')
    increment(db, 'event', identifier, 'view')


@router.get('/out/events/{identifier}')
def registration_click(identifier: int, request: Request, db: Session = Depends(get_db)):
    event = db.get(Event, identifier)
    if event is None or event.publication_status != PublicationStatus.PUBLISHED or event.event_status.value != 'scheduled' or not event.event_url:
        raise HTTPException(404, 'Registration unavailable')
    item = db.get(SiteConfig, 1)
    destination = tracked_url(event.event_url, item.utm_source if item else 'business-afisha', f'event-{identifier}')
    if request.headers.get('sec-fetch-user') == '?1' and request.headers.get('sec-fetch-site') == 'same-origin':
        increment(db, 'event', identifier, 'click')
    return RedirectResponse(destination, status_code=302, headers={'Cache-Control': 'no-store'})
