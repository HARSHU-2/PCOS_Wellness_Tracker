from datetime import date, datetime, timezone
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from auth import require_roles
from database import db, serialize_doc, serialize_list
from models import CycleCreate, CycleResponse

router = APIRouter(
    prefix="/cycles",
    tags=["Menstrual Cycle Tracking"]
)

cycles_collection = db["cycles"]


@router.post("/", response_model=CycleResponse, status_code=201)
def create_cycle(
    cycle: CycleCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    today = date.today()

    if cycle.start_date > today:
        raise HTTPException(status_code=400, detail="Start date cannot be in the future")

    if cycle.end_date and cycle.end_date > today:
        raise HTTPException(status_code=400, detail="End date cannot be in the future")

    if cycle.end_date and cycle.end_date < cycle.start_date:
        raise HTTPException(status_code=400, detail="End date cannot be before start date")

    cycle_length = (cycle.end_date - cycle.start_date).days + 1 if cycle.end_date else None

    cycle_data = {
        "user_id": current_user["_id"],
        "start_date": cycle.start_date.isoformat(),
        "end_date": cycle.end_date.isoformat() if cycle.end_date else None,
        "flow_intensity": cycle.flow_intensity,
        "cycle_length": cycle_length,
        "created_at": datetime.now(timezone.utc),
    }

    result = cycles_collection.insert_one(cycle_data)
    cycle_data["_id"] = result.inserted_id
    return serialize_doc(cycle_data, exclude=("user_id",))


@router.get("/", response_model=list[CycleResponse])
def get_cycles(
    current_user: dict = Depends(require_roles("patient"))
):
    records = list(
        cycles_collection.find({"user_id": current_user["_id"]})
        .sort([("start_date", -1), ("created_at", -1)])
    )
    return serialize_list(records, exclude=("user_id",))


@router.put("/{cycle_id}", response_model=CycleResponse)
def update_cycle(
    cycle_id: str,
    cycle: CycleCreate,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(cycle_id):
        raise HTTPException(status_code=400, detail="Invalid cycle ID")

    existing = cycles_collection.find_one({
        "_id": ObjectId(cycle_id),
        "user_id": current_user["_id"],
    })

    if not existing:
        raise HTTPException(status_code=404, detail="Cycle record not found")

    today = date.today()
    if cycle.start_date > today:
        raise HTTPException(status_code=400, detail="Start date cannot be in the future")
    if cycle.end_date and cycle.end_date > today:
        raise HTTPException(status_code=400, detail="End date cannot be in the future")
    if cycle.end_date and cycle.end_date < cycle.start_date:
        raise HTTPException(status_code=400, detail="End date cannot be before start date")

    cycle_length = (cycle.end_date - cycle.start_date).days + 1 if cycle.end_date else None
    updates = {
        "start_date": cycle.start_date.isoformat(),
        "end_date": cycle.end_date.isoformat() if cycle.end_date else None,
        "flow_intensity": cycle.flow_intensity,
        "cycle_length": cycle_length,
        "updated_at": datetime.now(timezone.utc),
    }

    cycles_collection.update_one({"_id": existing["_id"]}, {"$set": updates})
    updated = cycles_collection.find_one({"_id": existing["_id"]})
    return serialize_doc(updated, exclude=("user_id",))


@router.delete("/{cycle_id}")
def delete_cycle(
    cycle_id: str,
    current_user: dict = Depends(require_roles("patient"))
):
    if not ObjectId.is_valid(cycle_id):
        raise HTTPException(status_code=400, detail="Invalid cycle ID")

    result = cycles_collection.delete_one({
        "_id": ObjectId(cycle_id),
        "user_id": current_user["_id"],
    })
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Cycle record not found")

    return {"message": "Cycle record deleted successfully"}
