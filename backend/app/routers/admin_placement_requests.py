from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth.auth import get_current_admin_user
from ..database import get_db
from ..schemas.placement_request import PlacementRequestList
from ..services.placement_request_service import PlacementRequestService

router = APIRouter(prefix="/admin/placement-requests", tags=["admin-placement-requests"],
                   dependencies=[Depends(get_current_admin_user)])


@router.get("", response_model=PlacementRequestList, include_in_schema=False)
@router.get("/", response_model=PlacementRequestList)
def list_requests(limit: int = 100, db: Session = Depends(get_db)):
    return PlacementRequestService(db).list(max(1, min(limit, 100)))
