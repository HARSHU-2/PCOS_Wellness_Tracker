from datetime import date, datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from auth import require_roles
from database import db, serialize_doc, serialize_list
from models import MedicationCreate, MoodStressCreate

router = APIRouter(tags=["Mood, Stress & Medications"])


# =====================================
# MOOD & STRESS
# =====================================

@router.post("/mood-stress/")
def save_mood_stress(
    data: MoodStressCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    if data.date > date.today():
        raise HTTPException(status_code=400, detail="Mood & stress date cannot be in the future")

    user_id = current_user["_id"]
    date_iso = data.date.isoformat()
    now = datetime.now(timezone.utc)

    db.mood_stress.update_one(
        {"user_id": user_id, "date": date_iso},
        {
            "$set": {
                "user_id": user_id,
                "date": date_iso,
                "mood": data.mood,
                "stress": data.stress,
                "notes": data.notes,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    saved = db.mood_stress.find_one({"user_id": user_id, "date": date_iso})
    return {
        "message": "Mood and stress saved successfully!",
        **serialize_doc(saved, exclude=("user_id",)),
    }


@router.get("/mood-stress/")
def get_mood_stress(
    current_user: dict = Depends(require_roles("patient"))
):
    records = list(
        db.mood_stress.find({"user_id": current_user["_id"]}).sort("date", -1)
    )
    return serialize_list(records, exclude=("user_id",))


@router.delete("/mood-stress/{record_id}")
def delete_mood_stress(
    record_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(record_id):
        raise HTTPException(status_code=400, detail="Invalid mood & stress record ID")

    result = db.mood_stress.delete_one({
        "_id": ObjectId(record_id),
        "user_id": current_user["_id"],
    })
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Mood & stress record not found")

    return {"message": "Mood and stress record deleted successfully"}


# =====================================
# MEDICATION REMINDERS
# =====================================

@router.post("/medications/", status_code=201)
def create_medication(
    data: MedicationCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    now = datetime.now(timezone.utc)
    record = {
        "user_id": current_user["_id"],
        "name": data.name.strip(),
        "dosage": data.dosage.strip(),
        "time": data.time,
        "frequency": data.frequency,
        "channels": data.channels,
        "created_at": now,
        "updated_at": now,
    }

    result = db.medications.insert_one(record)
    record["_id"] = result.inserted_id
    return {
        "message": "Medication reminder saved (automated email/push delivery is not configured).",
        **serialize_doc(record, exclude=("user_id",)),
    }


@router.get("/medications/")
def get_medications(
    current_user: dict = Depends(require_roles("patient"))
):
    records = list(
        db.medications.find({"user_id": current_user["_id"]}).sort("created_at", -1)
    )
    items = serialize_list(records, exclude=("user_id",))
    for item in items:
        item.setdefault("dosage", "")
    return items


@router.put("/medications/{medication_id}")
def update_medication(
    medication_id: str,
    data: MedicationCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(medication_id):
        raise HTTPException(status_code=400, detail="Invalid medication ID")

    existing = db.medications.find_one({
        "_id": ObjectId(medication_id),
        "user_id": current_user["_id"],
    })
    if not existing:
        raise HTTPException(status_code=404, detail="Medication reminder not found")

    updates = {
        "name": data.name.strip(),
        "dosage": data.dosage.strip(),
        "time": data.time,
        "frequency": data.frequency,
        "channels": data.channels,
        "updated_at": datetime.now(timezone.utc),
    }
    db.medications.update_one({"_id": existing["_id"]}, {"$set": updates})
    updated = db.medications.find_one({"_id": existing["_id"]})
    return {
        "message": "Medication reminder updated.",
        **serialize_doc(updated, exclude=("user_id",)),
    }


@router.delete("/medications/{medication_id}")
def delete_medication(
    medication_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(medication_id):
        raise HTTPException(status_code=400, detail="Invalid medication ID")

    result = db.medications.delete_one({
        "_id": ObjectId(medication_id),
        "user_id": current_user["_id"],
    })
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Medication reminder not found")

    return {"message": "Medication reminder deleted successfully"}
