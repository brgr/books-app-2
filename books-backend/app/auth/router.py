from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.auth.security import (
    REFRESH_TOKEN_COOKIE,
    AuthenticationError,
    authenticate_user,
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    get_current_user,
    set_access_token_cookie,
    set_auth_cookies,
)
from app.config import settings
from app.database import get_db
from app.imports.user_export import build_books_export
from app.models import User
from app.schemas import (
    AccessTokenResponse,
    BooksExportResponse,
    RefreshRequest,
    TokenResponse,
    UserResponse,
)

router = APIRouter()


async def authentication_error_handler(
    _request: Request, exception: Exception
) -> JSONResponse:
    if not isinstance(exception, AuthenticationError):
        raise exception

    return JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={"detail": str(exception)},
        headers={"WWW-Authenticate": "Bearer"},
    )


@router.post("/token", response_model=TokenResponse)
def login(
    response: Response,
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[Session, Depends(get_db)],
):
    """OAuth2 password flow: exchange credentials for a JWT access token.

    Sets HttpOnly cookies for browser clients. Also returns tokens in the
    response body for API clients and Swagger UI compatibility.
    """
    user = authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise AuthenticationError("Incorrect username or password")

    username = str(user.username)
    access_token = create_access_token(username)
    refresh_token = create_refresh_token(username)

    set_auth_cookies(response, access_token, refresh_token)

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.jwt_access_token_exp_minutes * 60,
        "refresh_expires_in": settings.jwt_refresh_token_exp_minutes * 60,
    }


@router.post("/auth/refresh", response_model=AccessTokenResponse)
def exchange_refresh_token_for_new_access_token(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    payload: RefreshRequest | None = None,
):
    """Exchange a refresh token for a new access token.

    Accepts refresh token from either:
    1. HttpOnly cookie (preferred for browser clients)
    2. Request body (for API clients)
    """
    refresh_token = request.cookies.get(REFRESH_TOKEN_COOKIE)
    if not refresh_token and payload:
        refresh_token = payload.refresh_token

    if not refresh_token:
        raise AuthenticationError("Refresh token required")

    username = decode_refresh_token(refresh_token)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise AuthenticationError("Invalid refresh token")

    access_token = create_access_token(str(user.username))
    set_access_token_cookie(response, access_token)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "expires_in": settings.jwt_access_token_exp_minutes * 60,
    }


@router.post("/auth/logout")
def logout(response: Response):
    """Clear authentication cookies to log out the user."""
    clear_auth_cookies(response)
    return {"message": "Logged out successfully"}


@router.get("/users/me", response_model=UserResponse)
def read_current_user(current_user: Annotated[User, Depends(get_current_user)]):
    """Get current authenticated user info."""
    return current_user


@router.get("/users/me/export", response_model=BooksExportResponse)
def export_books(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    """Export the current user's books along with their reading state."""
    return {
        "exported_at": datetime.now(UTC),
        "user": current_user,
        "books": build_books_export(db, current_user),
    }
