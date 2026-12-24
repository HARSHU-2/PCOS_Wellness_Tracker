import hashlib
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext

# Load environment variables before importing database
load_dotenv(Path(__file__).resolve().parent / ".env")

from database import db
from models import (
    ForgotPasswordRequest,
    PasswordResetConfirm,
    UserLogin,
    UserRegister,
    UserResponse,
)

# ==========================================
# AUTHENTICATION ROUTER
# ==========================================

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

# ==========================================
# PASSWORD HASHING
# ==========================================

pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto"
)

users_collection = db["users"]
reset_tokens_collection = db["password_reset_tokens"]
professionals_collection = db["professionals"]


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password or len(plain_password.encode("utf-8")) > 72:
        return False
    return pwd_context.verify(plain_password, hashed_password)


def _hash_reset_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


def ensure_auth_indexes():
    """Create the unique email index when MongoDB is reachable."""
    users_collection.create_index("email", unique=True)


# ==========================================
# JWT CONFIGURATION
# ==========================================

SECRET_KEY = os.getenv("SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is missing from .env")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
ENABLE_DEV_RESET_PREVIEW = os.getenv("ENABLE_DEV_RESET_PREVIEW", "false").lower() == "true"


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta if expires_delta is not None else timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def find_user_by_email(email: str):
    normalized_email = str(email).strip().lower()
    user = users_collection.find_one({"email": normalized_email})
    if not user:
        user = users_collection.find_one(
            {"email": {"$regex": f"^{re.escape(normalized_email)}$", "$options": "i"}}
        )
    return user


# ==========================================
# USER REGISTRATION API (PATIENT / DOCTOR / NUTRITIONIST ONLY)
# ==========================================

@router.post("/register", response_model=UserResponse, status_code=201)
def register_user(user: UserRegister):
    normalized_email = str(user.email).strip().lower()

    if user.role not in ("patient", "doctor", "nutritionist"):
        raise HTTPException(
            status_code=403,
            detail="Self-registration is only permitted for patient, doctor, or nutritionist accounts."
        )

    if find_user_by_email(normalized_email):
        raise HTTPException(status_code=400, detail="Email already registered")

    now = datetime.now(timezone.utc)
    user_data = {
        "name": user.name.strip(),
        "email": normalized_email,
        "password": hash_password(user.password),
        "role": user.role,
        "status": "Active",
        "created_at": now,
        "updated_at": now,
    }

    try:
        result = users_collection.insert_one(user_data)
    except Exception as e:
        if getattr(e, "code", None) == 11000:
            raise HTTPException(status_code=400, detail="Email already registered")
        raise

    # Create a linked professional profile for newly registered doctors/nutritionists
    if user.role in ("doctor", "nutritionist"):
        pro_type = "Doctor" if user.role == "doctor" else "Nutritionist"
        professionals_collection.insert_one({
            "user_id": result.inserted_id,
            "initials": "DR" if pro_type == "Doctor" else "NT",
            "name": user_data["name"],
            "type": pro_type,
            "specialty": "Gynaecologist" if pro_type == "Doctor" else "Clinical Nutritionist",
            "focus": "PCOS & women's health" if pro_type == "Doctor" else "PCOS nutrition & meal planning",
            "fee": 800 if pro_type == "Doctor" else 600,
            "bio": "",
            "availability": "By appointment",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        })

    return {
        "id": str(result.inserted_id),
        "name": user_data["name"],
        "email": normalized_email,
        "role": user.role,
        "status": "Active",
    }


# ==========================================
# USER LOGIN API
# ==========================================

@router.post("/login")
def login_user(user: UserLogin):
    existing_user = find_user_by_email(user.email)

    if not existing_user or not verify_password(user.password, existing_user.get("password", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    status = existing_user.get("status", "Active")
    if status != "Active":
        raise HTTPException(
            status_code=403,
            detail="This account has been disabled. Please contact an administrator."
        )

    role = existing_user.get("role", "patient")
    access_token = create_access_token({
        "sub": str(existing_user["_id"]),
        "role": role,
    })

    return {
        "message": "Login successful",
        "access_token": access_token,
        "token_type": "bearer",
        "role": role,
        "expires_in_minutes": ACCESS_TOKEN_EXPIRE_MINUTES,
        "user": {
            "id": str(existing_user["_id"]),
            "name": existing_user["name"],
            "email": existing_user["email"],
            "role": role,
            "status": status,
        },
    }


# ==========================================
# PASSWORD RECOVERY (TOKEN-VERIFIED, EMAIL DELIVERY NOT CONFIGURED)
# ==========================================

@router.post("/forgot-password")
def request_password_reset(data: ForgotPasswordRequest):
    """
    Generate a single-use, 15-minute hashed reset code.
    Note: Email (SMTP) delivery is not configured in this environment.
    In local dev mode with ENABLE_DEV_RESET_PREVIEW=true, a preview code is returned.
    """
    normalized_email = str(data.email).strip().lower()
    existing_user = find_user_by_email(normalized_email)

    response = {
        "message": (
            "If an account exists for this email, a reset code has been generated. "
            "Note: Email (SMTP) delivery is not configured in this deployment."
        ),
        "email_delivery_configured": False,
        "expires_in_minutes": 15,
    }

    if existing_user and existing_user.get("status", "Active") == "Active":
        code = f"{secrets.randbelow(1000000):06d}"
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(minutes=15)

        reset_tokens_collection.delete_many({"email": existing_user["email"]})
        reset_tokens_collection.insert_one({
            "user_id": existing_user["_id"],
            "email": existing_user["email"],
            "code_hash": _hash_reset_code(code),
            "attempts": 0,
            "used": False,
            "created_at": now,
            "expires_at": expires_at,
        })

        if ENABLE_DEV_RESET_PREVIEW:
            response["dev_reset_code"] = code

    return response


def _perform_verified_reset(data: PasswordResetConfirm):
    normalized_email = str(data.email).strip().lower()

    if data.new_password != data.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match")

    existing_user = find_user_by_email(normalized_email)
    if not existing_user:
        raise HTTPException(status_code=400, detail="Invalid or expired reset code")

    token_doc = reset_tokens_collection.find_one({
        "email": existing_user["email"],
        "used": False,
    })

    if not token_doc:
        raise HTTPException(
            status_code=400,
            detail="No active reset code found. Request a new code first."
        )

    expires_at = token_doc.get("expires_at")
    if isinstance(expires_at, datetime) and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if not expires_at or datetime.now(timezone.utc) > expires_at:
        reset_tokens_collection.delete_one({"_id": token_doc["_id"]})
        raise HTTPException(status_code=400, detail="Reset code has expired. Request a new one.")

    if token_doc.get("attempts", 0) >= 5:
        reset_tokens_collection.delete_one({"_id": token_doc["_id"]})
        raise HTTPException(status_code=429, detail="Too many invalid attempts. Request a new reset code.")

    if not secrets.compare_digest(token_doc.get("code_hash", ""), _hash_reset_code(data.reset_code)):
        reset_tokens_collection.update_one(
            {"_id": token_doc["_id"]},
            {"$inc": {"attempts": 1}}
        )
        raise HTTPException(status_code=400, detail="Invalid or expired reset code")

    users_collection.update_one(
        {"_id": existing_user["_id"]},
        {
            "$set": {
                "password": hash_password(data.new_password),
                "password_updated_at": datetime.now(timezone.utc),
                "updated_at": datetime.now(timezone.utc),
            }
        }
    )

    reset_tokens_collection.delete_many({"email": existing_user["email"]})

    return {"message": "Password updated successfully. You can now log in."}


@router.post("/reset-password")
def reset_password_post(data: PasswordResetConfirm):
    return _perform_verified_reset(data)


@router.put("/reset-password")
def reset_password_put(data: PasswordResetConfirm):
    return _perform_verified_reset(data)


# ==========================================
# JWT BEARER AUTHENTICATION & RBAC
# ==========================================

security = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security)
):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Authentication token missing")

    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=401, detail="Invalid user ID")

    # Always verify actual database user, status, and role
    current_user = users_collection.find_one({"_id": ObjectId(user_id)})
    if current_user is None:
        raise HTTPException(status_code=401, detail="User not found")

    if current_user.get("status", "Active") != "Active":
        raise HTTPException(status_code=403, detail="Account is disabled")

    return current_user


def require_roles(*allowed_roles: str):
    def role_dependency(current_user: dict = Depends(get_current_user)):
        user_role = current_user.get("role")
        if user_role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this resource."
            )
        return current_user

    return role_dependency


# ==========================================
# PROFILE & LOGOUT
# ==========================================

@router.get("/me", response_model=UserResponse)
def get_my_profile(current_user: dict = Depends(get_current_user)):
    return {
        "id": str(current_user["_id"]),
        "name": current_user["name"],
        "email": current_user["email"],
        "role": current_user["role"],
        "status": current_user.get("status", "Active"),
    }


@router.post("/logout")
def logout_user(current_user: dict = Depends(get_current_user)):
    """Stateless JWT logout acknowledgement; client clears the stored token."""
    return {"message": "Logged out successfully"}
