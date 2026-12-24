from datetime import date, datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query

from auth import get_current_user, require_roles
from database import db, serialize_doc, serialize_list
from models import (
    ConsultationCreate,
    ConsultationStatusUpdate,
    ProfessionalSelfUpdate,
)

router = APIRouter(tags=["Professionals & Consultations"])

professionals_collection = db["professionals"]
consultations_collection = db["consultations"]


def _get_or_create_linked_professional(current_user: dict) -> dict:
    doc = professionals_collection.find_one({"user_id": current_user["_id"]})
    if doc:
        return doc

    now = datetime.now(timezone.utc)
    pro_type = "Doctor" if current_user.get("role") == "doctor" else "Nutritionist"
    new_doc = {
        "user_id": current_user["_id"],
        "initials": "DR" if pro_type == "Doctor" else "NT",
        "name": current_user["name"],
        "type": pro_type,
        "specialty": "Gynaecologist" if pro_type == "Doctor" else "Clinical Nutritionist",
        "focus": "PCOS & women's health" if pro_type == "Doctor" else "PCOS nutrition & meal planning",
        "fee": 800 if pro_type == "Doctor" else 600,
        "bio": "",
        "availability": "By appointment",
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }
    res = professionals_collection.insert_one(new_doc)
    new_doc["_id"] = res.inserted_id
    return new_doc


# ==========================================
# PROFESSIONALS
# ==========================================

@router.get("/professionals/")
def list_professionals(
    type_filter: str = Query("All", alias="type"),
    current_user: dict = Depends(get_current_user)
):
    query = {"is_active": {"$ne": False}}
    if type_filter and type_filter != "All":
        query["type"] = type_filter

    docs = list(professionals_collection.find(query).sort("created_at", 1))
    return serialize_list(docs)


@router.get("/professionals/me")
def get_my_professional_profile(
    current_user: dict = Depends(require_roles("doctor", "nutritionist"))
):
    doc = _get_or_create_linked_professional(current_user)
    return serialize_doc(doc)


@router.put("/professionals/me")
def update_my_professional_profile(
    data: ProfessionalSelfUpdate,
    current_user: dict = Depends(require_roles("doctor", "nutritionist"))
):
    doc = _get_or_create_linked_professional(current_user)
    updates = {"updated_at": datetime.now(timezone.utc)}

    if data.specialty is not None:
        updates["specialty"] = data.specialty.strip()
    if data.focus is not None:
        updates["focus"] = data.focus.strip()
    if data.bio is not None:
        updates["bio"] = data.bio.strip()
    if data.availability is not None:
        updates["availability"] = data.availability.strip()
    if data.fee is not None:
        updates["fee"] = float(data.fee)

    professionals_collection.update_one({"_id": doc["_id"]}, {"$set": updates})
    updated = professionals_collection.find_one({"_id": doc["_id"]})
    return serialize_doc(updated)


# ==========================================
# CONSULTATIONS / BOOKINGS
# ==========================================

@router.post("/consultations/", status_code=201)
def create_consultation(
    data: ConsultationCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(data.professional_id):
        raise HTTPException(status_code=400, detail="Invalid professional ID")

    pro = professionals_collection.find_one({
        "_id": ObjectId(data.professional_id),
        "is_active": {"$ne": False},
    })
    if not pro:
        raise HTTPException(status_code=404, detail="Professional not found or unavailable")

    if data.date < date.today():
        raise HTTPException(status_code=400, detail="Consultation date cannot be in the past")

    now = datetime.now(timezone.utc)
    demo_ref = f"DEMO-{str(ObjectId())[-6:].upper()}"

    # Note: Payment is explicitly DEMO-only; no real card/CVV/bank credentials are accepted or stored.
    doc = {
        "patient_id": current_user["_id"],
        "patient_name": current_user["name"],
        "patient_email": current_user["email"],
        "professional_id": pro["_id"],
        "professional_user_id": pro.get("user_id"),
        "professional_name": pro["name"],
        "professional_type": pro["type"],
        "professional_specialty": pro.get("specialty", ""),
        "date": data.date.isoformat(),
        "time": data.time.strip(),
        "fee": float(pro["fee"]),
        "payment_method": data.payment_method,
        "payment_mode": "DEMO",
        "payment_status": "Simulated (Demo - No Charge)",
        "demo_reference": demo_ref,
        "status": "Confirmed",
        "notes": (data.notes or "").strip() or None,
        "created_at": now,
        "updated_at": now,
    }

    result = consultations_collection.insert_one(doc)
    doc["_id"] = result.inserted_id
    return serialize_doc(doc)


@router.get("/consultations/my")
def get_my_consultations(
    current_user: dict = Depends(require_roles("patient"))
):
    docs = list(
        consultations_collection.find({"patient_id": current_user["_id"]})
        .sort([("date", -1), ("created_at", -1)])
    )
    return serialize_list(docs)


@router.get("/consultations/assigned")
def get_assigned_consultations(
    current_user: dict = Depends(require_roles("doctor", "nutritionist"))
):
    pro = _get_or_create_linked_professional(current_user)
    docs = list(
        consultations_collection.find({
            "$or": [
                {"professional_id": pro["_id"]},
                {"professional_user_id": current_user["_id"]},
            ]
        }).sort([("date", -1), ("created_at", -1)])
    )
    return serialize_list(docs)


@router.patch("/consultations/{booking_id}/status")
def update_consultation_status(
    booking_id: str,
    data: ConsultationStatusUpdate,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(booking_id):
        raise HTTPException(status_code=400, detail="Invalid consultation ID")

    booking = consultations_collection.find_one({"_id": ObjectId(booking_id)})
    if not booking:
        raise HTTPException(status_code=404, detail="Consultation booking not found")

    role = current_user.get("role")
    user_id = current_user["_id"]

    if role == "admin":
        pass
    elif role == "patient":
        if booking.get("patient_id") != user_id:
            raise HTTPException(status_code=403, detail="You can only manage your own consultations")
        if data.status != "Cancelled":
            raise HTTPException(status_code=403, detail="Patients can only cancel a consultation")
    elif role in ("doctor", "nutritionist"):
        pro = _get_or_create_linked_professional(current_user)
        if booking.get("professional_id") != pro["_id"] and booking.get("professional_user_id") != user_id:
            raise HTTPException(status_code=403, detail="You can only update consultations assigned to you")
    else:
        raise HTTPException(status_code=403, detail="Permission denied")

    updates = {
        "status": data.status,
        "updated_at": datetime.now(timezone.utc),
    }
    if data.notes is not None:
        updates["notes"] = data.notes.strip() or None

    consultations_collection.update_one({"_id": booking["_id"]}, {"$set": updates})
    updated = consultations_collection.find_one({"_id": booking["_id"]})
    return serialize_doc(updated)


@router.delete("/consultations/{booking_id}")
def delete_consultation(
    booking_id: str,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(booking_id):
        raise HTTPException(status_code=400, detail="Invalid consultation ID")

    booking = consultations_collection.find_one({"_id": ObjectId(booking_id)})
    if not booking:
        raise HTTPException(status_code=404, detail="Consultation booking not found")

    role = current_user.get("role")
    if role != "admin" and booking.get("patient_id") != current_user["_id"]:
        raise HTTPException(status_code=403, detail="You can only delete your own consultation bookings")

    consultations_collection.delete_one({"_id": booking["_id"]})
    return {"message": "Consultation booking deleted"}
