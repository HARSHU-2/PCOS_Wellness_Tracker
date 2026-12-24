from datetime import date, datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from auth import require_roles
from database import db, serialize_doc, serialize_list
from models import (
    ActivityCreate,
    HydrationCreate,
    NutritionCreate,
    SleepCreate,
)

router = APIRouter(
    prefix="/wellness",
    tags=["Daily Wellness"]
)


def _check_not_future(record_date: date, label: str):
    if record_date > date.today():
        raise HTTPException(status_code=400, detail=f"{label} date cannot be in the future")


def _upsert_daily(collection, user_id, date_iso: str, fields: dict):
    now = datetime.now(timezone.utc)
    collection.update_one(
        {"user_id": user_id, "date": date_iso},
        {
            "$set": {"user_id": user_id, "date": date_iso, **fields, "updated_at": now},
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    return serialize_doc(collection.find_one({"user_id": user_id, "date": date_iso}), exclude=("user_id",))


def _delete_daily(collection, record_id: str, user_id, label: str):
    if not ObjectId.is_valid(record_id):
        raise HTTPException(status_code=400, detail=f"Invalid {label} ID")
    result = collection.delete_one({"_id": ObjectId(record_id), "user_id": user_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail=f"{label} record not found")
    return {"message": f"{label} record deleted successfully"}


# =====================================
# 1. PHYSICAL ACTIVITY
# =====================================

@router.post("/activity")
def save_activity(
    data: ActivityCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    _check_not_future(data.date, "Activity")
    saved = _upsert_daily(
        db.activities,
        current_user["_id"],
        data.date.isoformat(),
        {"activity_type": data.activity_type, "duration": data.duration},
    )
    return {"message": "Activity saved successfully!", **saved}


@router.delete("/activity/{record_id}")
def delete_activity(
    record_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    return _delete_daily(db.activities, record_id, current_user["_id"], "Activity")


# =====================================
# 2. NUTRITION
# =====================================

@router.post("/nutrition")
def save_nutrition(
    data: NutritionCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    _check_not_future(data.date, "Nutrition")
    if not any([data.breakfast, data.lunch, data.dinner]):
        raise HTTPException(status_code=400, detail="Enter at least one meal (breakfast, lunch, or dinner)")
    saved = _upsert_daily(
        db.nutrition,
        current_user["_id"],
        data.date.isoformat(),
        {"breakfast": data.breakfast, "lunch": data.lunch, "dinner": data.dinner},
    )
    return {"message": "Nutrition saved successfully!", **saved}


@router.delete("/nutrition/{record_id}")
def delete_nutrition(
    record_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    return _delete_daily(db.nutrition, record_id, current_user["_id"], "Nutrition")


# =====================================
# 3. HYDRATION
# =====================================

@router.post("/hydration")
def save_hydration(
    data: HydrationCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    _check_not_future(data.date, "Hydration")
    saved = _upsert_daily(
        db.hydration,
        current_user["_id"],
        data.date.isoformat(),
        {"liters": round(float(data.liters), 2)},
    )
    return {"message": "Hydration saved successfully!", **saved}


@router.delete("/hydration/{record_id}")
def delete_hydration(
    record_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    return _delete_daily(db.hydration, record_id, current_user["_id"], "Hydration")


# =====================================
# 4. SLEEP
# =====================================

@router.post("/sleep")
def save_sleep(
    data: SleepCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    _check_not_future(data.date, "Sleep")
    saved = _upsert_daily(
        db.sleep,
        current_user["_id"],
        data.date.isoformat(),
        {"hours": round(float(data.hours), 2), "quality": data.quality},
    )
    return {"message": "Sleep record saved successfully!", **saved}


@router.delete("/sleep/{record_id}")
def delete_sleep(
    record_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    return _delete_daily(db.sleep, record_id, current_user["_id"], "Sleep")


# =====================================
# GET ALL WELLNESS RECORDS
# =====================================

@router.get("/")
def get_wellness(
    current_user: dict = Depends(require_roles("patient"))
):
    user_id = current_user["_id"]
    return {
        "activity": serialize_list(db.activities.find({"user_id": user_id}).sort("date", -1), exclude=("user_id",)),
        "nutrition": serialize_list(db.nutrition.find({"user_id": user_id}).sort("date", -1), exclude=("user_id",)),
        "hydration": serialize_list(db.hydration.find({"user_id": user_id}).sort("date", -1), exclude=("user_id",)),
        "sleep": serialize_list(db.sleep.find({"user_id": user_id}).sort("date", -1), exclude=("user_id",)),
    }
