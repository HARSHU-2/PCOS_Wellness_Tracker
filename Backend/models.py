from datetime import date
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator


# Shared Mood & Stress options aligned with existing MongoDB documents & frontend emoji sliders
MOOD_OPTIONS = Literal[
    "Very low",
    "Low",
    "Down",
    "Okay",
    "Good",
    "Great",
    "Amazing",
]

STRESS_OPTIONS = Literal[
    "Relaxed",
    "Calm",
    "Moderate",
    "Stressed",
    "Very stressed",
]

USER_ROLES = Literal["patient", "doctor", "nutritionist", "admin"]
PUBLIC_REGISTER_ROLES = Literal["patient", "doctor", "nutritionist"]
ACCOUNT_STATUS = Literal["Active", "Disabled"]
CONSULTATION_STATUS = Literal["Pending", "Confirmed", "Completed", "Cancelled"]
FORUM_CATEGORIES = Literal["Questions", "Discussion"]
FORUM_MOD_STATUS = Literal["Approved", "Flagged"]


def _check_password_bytes(value: str) -> str:
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must not exceed 72 UTF-8 bytes")
    return value


# ==========================================
# 1. AUTHENTICATION & USERS
# ==========================================

class UserRegister(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8)
    role: PUBLIC_REGISTER_ROLES

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must contain at least 2 characters")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        return _check_password_bytes(value)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)


class UserResponse(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: USER_ROLES
    status: ACCOUNT_STATUS = "Active"


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    email: EmailStr
    reset_code: str = Field(..., min_length=6, max_length=12)
    new_password: str = Field(..., min_length=8)
    confirm_password: str = Field(..., min_length=8)

    @field_validator("reset_code")
    @classmethod
    def clean_code(cls, value: str) -> str:
        return value.strip()

    @field_validator("new_password", "confirm_password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        return _check_password_bytes(value)


# ==========================================
# 2. ADMIN USER MANAGEMENT
# ==========================================

class AdminUserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8)
    role: USER_ROLES = "patient"
    status: ACCOUNT_STATUS = "Active"

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must contain at least 2 characters")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        return _check_password_bytes(value)


class AdminUserUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    email: Optional[EmailStr] = None
    role: Optional[USER_ROLES] = None
    status: Optional[ACCOUNT_STATUS] = None
    new_password: Optional[str] = Field(None, min_length=8)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must contain at least 2 characters")
        return cleaned

    @field_validator("new_password")
    @classmethod
    def validate_password_bytes(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _check_password_bytes(value)


class AdminUserStatusUpdate(BaseModel):
    status: ACCOUNT_STATUS


# ==========================================
# 3. CYCLE TRACKING
# ==========================================

class CycleCreate(BaseModel):
    start_date: date
    end_date: Optional[date] = None
    flow_intensity: Literal["Light", "Moderate", "Heavy"]


class CycleResponse(BaseModel):
    id: str
    start_date: str
    end_date: Optional[str] = None
    flow_intensity: str
    cycle_length: Optional[int] = None
    created_at: Optional[str] = None


# ==========================================
# 4. SYMPTOM TRACKING
# ==========================================

class SymptomCreate(BaseModel):
    date: date
    symptoms: list[str] = Field(..., min_length=1)

    @field_validator("symptoms")
    @classmethod
    def clean_symptoms(cls, values: list[str]) -> list[str]:
        cleaned = []
        seen = set()
        for item in values:
            text = str(item).strip()
            if text and text not in seen:
                seen.add(text)
                cleaned.append(text[:80])
        if not cleaned:
            raise ValueError("Please select at least one symptom")
        return cleaned


class SymptomResponse(BaseModel):
    id: str
    date: str
    symptoms: list[str]


# ==========================================
# 5. DAILY WELLNESS (ACTIVITY, NUTRITION, HYDRATION, SLEEP)
# ==========================================

class ActivityCreate(BaseModel):
    date: date
    activity_type: str = Field(..., min_length=2, max_length=100)
    duration: str = Field(..., min_length=1, max_length=60)

    @field_validator("activity_type", "duration")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


class NutritionCreate(BaseModel):
    date: date
    breakfast: Optional[str] = Field(None, max_length=100)
    lunch: Optional[str] = Field(None, max_length=100)
    dinner: Optional[str] = Field(None, max_length=100)

    @field_validator("breakfast", "lunch", "dinner")
    @classmethod
    def strip_meal(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return value.strip() or None


class HydrationCreate(BaseModel):
    date: date
    liters: float = Field(..., ge=0, le=20)


class SleepCreate(BaseModel):
    date: date
    hours: float = Field(..., ge=0.5, le=16)
    quality: Literal["Poor", "Fair", "Good", "Excellent"]


# ==========================================
# 6. MOOD & STRESS + MEDICATION TRACKING
# ==========================================

class MoodStressCreate(BaseModel):
    date: date
    mood: MOOD_OPTIONS
    stress: STRESS_OPTIONS
    notes: Optional[str] = Field(None, max_length=300)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return value.strip() or None


class MedicationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    dosage: str = Field(..., min_length=1, max_length=60)
    time: str = Field(..., pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    frequency: Literal[
        "Daily",
        "Twice Daily",
        "Every 12 Hours",
        "Weekly",
        "Selected days"
    ]
    channels: list[Literal["Email", "In-app notification"]] = Field(..., min_length=1)

    @field_validator("name", "dosage")
    @classmethod
    def clean_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


# ==========================================
# 7. COMMUNITY FORUM
# ==========================================

class ForumPostCreate(BaseModel):
    category: FORUM_CATEGORIES
    title: str = Field(..., min_length=3, max_length=140)
    body: str = Field(..., min_length=3, max_length=2000)

    @field_validator("title", "body")
    @classmethod
    def strip_content(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Must be at least 3 characters")
        return cleaned


class ForumPostUpdate(BaseModel):
    category: Optional[FORUM_CATEGORIES] = None
    title: Optional[str] = Field(None, min_length=3, max_length=140)
    body: Optional[str] = Field(None, min_length=3, max_length=2000)

    @field_validator("title", "body")
    @classmethod
    def strip_optional(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Must be at least 3 characters")
        return cleaned


class ForumCommentCreate(BaseModel):
    body: str = Field(..., min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Reply cannot be empty")
        return cleaned


class ForumCommentUpdate(BaseModel):
    body: str = Field(..., min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Reply cannot be empty")
        return cleaned


class ForumModerationUpdate(BaseModel):
    moderation_status: FORUM_MOD_STATUS
    moderation_note: Optional[str] = Field(None, max_length=300)


# ==========================================
# 8. PROFESSIONALS & CONSULTATIONS
# ==========================================

class ProfessionalCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    type: Literal["Doctor", "Nutritionist"]
    specialty: str = Field(..., min_length=2, max_length=100)
    focus: str = Field(..., min_length=2, max_length=180)
    fee: float = Field(..., gt=0, le=50000)
    bio: Optional[str] = Field("", max_length=500)
    availability: Optional[str] = Field("", max_length=150)
    user_id: Optional[str] = None
    is_active: bool = True


class ProfessionalUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    type: Optional[Literal["Doctor", "Nutritionist"]] = None
    specialty: Optional[str] = Field(None, min_length=2, max_length=100)
    focus: Optional[str] = Field(None, min_length=2, max_length=180)
    fee: Optional[float] = Field(None, gt=0, le=50000)
    bio: Optional[str] = Field(None, max_length=500)
    availability: Optional[str] = Field(None, max_length=150)
    user_id: Optional[str] = None
    is_active: Optional[bool] = None


class ProfessionalSelfUpdate(BaseModel):
    specialty: Optional[str] = Field(None, min_length=2, max_length=100)
    focus: Optional[str] = Field(None, min_length=2, max_length=180)
    bio: Optional[str] = Field(None, max_length=500)
    availability: Optional[str] = Field(None, max_length=150)
    fee: Optional[float] = Field(None, gt=0, le=50000)


class ConsultationCreate(BaseModel):
    professional_id: str
    date: date
    time: str = Field(..., min_length=3, max_length=20)
    payment_method: Literal["Card", "UPI", "NetBanking", "Demo"] = "Demo"
    notes: Optional[str] = Field(None, max_length=400)


class ConsultationStatusUpdate(BaseModel):
    status: CONSULTATION_STATUS
    notes: Optional[str] = Field(None, max_length=400)
