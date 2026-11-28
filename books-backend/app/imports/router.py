from typing import Annotated

from fastapi import APIRouter, Depends, File, Request, UploadFile, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.auth.security import get_current_user
from app.database import get_db
from app.imports.reading_list_import import (
    ImportReadingListError,
    import_reading_list_from_bytes,
)
from app.models import Import, User
from app.schemas import ImportResponse, ImportResultResponse

router = APIRouter()


async def import_error_handler(_request: Request, exception: Exception) -> JSONResponse:
    if not isinstance(exception, ImportReadingListError):
        raise exception

    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST, content={"detail": str(exception)}
    )


@router.post("/import/reading-list", response_model=ImportResultResponse)
def import_reading_list(
    file: Annotated[UploadFile, File(...)],
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return import_reading_list_from_bytes(
        db,
        current_user.id,
        file.file.read(),
        filename=file.filename,
    )


@router.get("/imports", response_model=list[ImportResponse])
def list_imports(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return (
        db.query(Import)
        .filter(Import.user_id == current_user.id)
        .order_by(Import.occurred_at.desc())
        .all()
    )
