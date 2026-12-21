from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import get_settings
from app.database import get_conn
from app.models import Role, UserGetDto

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user: UserGetDto) -> str:
    cfg = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(milliseconds=cfg.jwt_expiration_ms)
    payload = {
        "iss": cfg.jwt_issuer,
        "sub": user.id,
        "username": user.username,
        "role": user.role.value,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(payload, cfg.jwt_secret, algorithm="HS256")


def row_to_user(row) -> UserGetDto:
    return UserGetDto(
        id=row["id"],
        username=row["username"],
        fullName=row["full_name"],
        role=Role(row["role"]),
        active=bool(row["active"]),
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
    )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> UserGetDto:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Não autenticado.")

    cfg = get_settings()
    try:
        claims = jwt.decode(
            credentials.credentials,
            cfg.jwt_secret,
            algorithms=["HS256"],
            issuer=cfg.jwt_issuer,
            options={"require": ["sub", "iss", "exp"]},
        )
        user_id = claims.get("sub")
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido.")
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido ou expirado.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (user_id,)).fetchone()
        if row is None or not bool(row["active"]):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário inativo ou não encontrado.")
        return row_to_user(row)


def require_admin(user: UserGetDto = Depends(get_current_user)) -> UserGetDto:
    if user.role != Role.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Você não tem permissão para esta ação.",
        )
    return user
