from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas.placement_request import PlacementRequestCreate, PlacementRequestPublic
from ..services.placement_request_service import PlacementRateLimited, PlacementRequestService

router = APIRouter(prefix="/placement-requests", tags=["placement-requests"])


@router.post("/", response_model=PlacementRequestPublic, status_code=201)
def create_request(payload: PlacementRequestCreate, request: Request, db: Session = Depends(get_db)):
    source = request.client.host if request.client else "unknown"
    try:
        return PlacementRequestService(db).create(payload, source)
    except PlacementRateLimited as exc:
        raise HTTPException(status_code=429, detail="Слишком много заявок. Попробуйте позже.", headers={"Retry-After": "3600"}) from exc
