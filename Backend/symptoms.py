from datetime import date, datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from auth import require_roles
from database import db, serialize_doc, serialize_list
from models import SymptomCreate, SymptomResponse

router = APIRouter(
    prefix="/symptoms",
    tags=["Symptom Tracker"]
)


@router.post("/", response_model=SymptomResponse)
def create_symptoms(
    data: SymptomCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    if data.date > date.today():
        raise HTTPException(status_code=400, detail="Symptom date cannot be in the future")

    user_id = current_user["_id"]
    date_iso = data.date.isoformat()
    now = datetime.now(timezone.utc)

    db.symptoms.update_one(
        {"user_id": user_id, "date": date_iso},
        {
            "$set": {
                "user_id": user_id,
                "date": date_iso,
                "symptoms": data.symptoms,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    saved = db.symptoms.find_one({"user_id": user_id, "date": date_iso})
    return serialize_doc(saved, exclude=("user_id",))


@router.get("/", response_model=list[SymptomResponse])
def get_symptoms(
    current_user: dict = Depends(require_roles("patient"))
):
    records = list(
        db.symptoms.find({"user_id": current_user["_id"]}).sort("date", -1)
    )
    return serialize_list(records, exclude=("user_id",))


@router.delete("/{symptom_id}")
def delete_symptoms(
    symptom_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(symptom_id):
        raise HTTPException(status_code=400, detail="Invalid symptom record ID")

    result = db.symptoms.delete_one({
        "_id": ObjectId(symptom_id),
        "user_id": current_user["_id"],
    })
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Symptom record not found")

    return {"message": "Symptom record deleted successfully"}
