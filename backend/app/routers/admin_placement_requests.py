from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth.auth import get_current_admin_user
from ..database import get_db
from ..schemas.placement_request import (
    PlacementRequestAdmin,
    PlacementRequestList,
    PlacementRequestStatusUpdate,
)
from ..services.placement_request_service import PlacementRequestNotFound, PlacementRequestService

router = APIRouter(prefix="/admin/placement-requests", tags=["admin-placement-requests"],
                   dependencies=[Depends(get_current_admin_user)])


@router.get("", response_model=PlacementRequestList, include_in_schema=False)
@router.get("/", response_model=PlacementRequestList)
def list_requests(limit: int = 100, db: Session = Depends(get_db)):
    return PlacementRequestService(db).list(max(1, min(limit, 100)))


@router.patch("/{request_id}", response_model=PlacementRequestAdmin)
def update_request_status(request_id: int, data: PlacementRequestStatusUpdate, db: Session = Depends(get_db)):
    try:
        return PlacementRequestService(db).update_status(request_id, data.status)
    except PlacementRequestNotFound as exc:
        raise HTTPException(status_code=404, detail="Request not found") from exc
