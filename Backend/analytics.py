from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query

from auth import require_roles
from database import db, serialize_list

router = APIRouter(
    prefix="/analytics",
    tags=["Analytics & Reports"]
)


def _compute_cycle_day(cycles: list[dict], today: date) -> int | None:
    """Return actual day count since the latest cycle start date (no artificial 60-day reset)."""
    if not cycles:
        return None
    latest_start = cycles[0].get("start_date")
    if not latest_start:
        return None
    try:
        start_d = date.fromisoformat(str(latest_start)[:10])
    except ValueError:
        return None
    if start_d > today:
        return None
    return (today - start_d).days + 1


def _in_range(iso_date: str | None, today: date, days: int | None) -> bool:
    if days is None:
        return True
    if not iso_date:
        return False
    try:
        d = date.fromisoformat(str(iso_date)[:10])
    except ValueError:
        return False
    return (today - timedelta(days=days - 1)) <= d <= today


@router.get("/")
def get_analytics(
    range_filter: str = Query("All", alias="range"),
    current_user: dict = Depends(require_roles("patient"))
):
    user_id = current_user["_id"]
    today = date.today()
    today_iso = today.isoformat()

    range_days_map = {
        "Daily": 1,
        "Weekly": 7,
        "Monthly": 30,
        "All": None,
    }
    max_days = range_days_map.get(range_filter, None)

    cycles = serialize_list(
        db.cycles.find({"user_id": user_id}).sort([("start_date", -1), ("created_at", -1)]),
        exclude=("user_id",),
    )
    symptoms = serialize_list(
        db.symptoms.find({"user_id": user_id}).sort("date", -1),
        exclude=("user_id",),
    )
    activities = serialize_list(
        db.activities.find({"user_id": user_id}).sort("date", -1),
        exclude=("user_id",),
    )
    nutrition = serialize_list(
        db.nutrition.find({"user_id": user_id}).sort("date", -1),
        exclude=("user_id",),
    )
    hydration = serialize_list(
        db.hydration.find({"user_id": user_id}).sort("date", -1),
        exclude=("user_id",),
    )
    sleep = serialize_list(
        db.sleep.find({"user_id": user_id}).sort("date", -1),
        exclude=("user_id",),
    )
    mood_stress = serialize_list(
        db.mood_stress.find({"user_id": user_id}).sort("date", -1),
        exclude=("user_id",),
    )
    medications = serialize_list(
        db.medications.find({"user_id": user_id}).sort("created_at", -1),
        exclude=("user_id",),
    )
    for m in medications:
        m.setdefault("dosage", "")

    consultations = serialize_list(
        db.consultations.find({"patient_id": user_id}).sort([("date", -1), ("created_at", -1)]),
    )

    filtered_cycles = [r for r in cycles if _in_range(r.get("start_date"), today, max_days)]
    filtered_symptoms = [r for r in symptoms if _in_range(r.get("date"), today, max_days)]
    filtered_activities = [r for r in activities if _in_range(r.get("date"), today, max_days)]
    filtered_hydration = [r for r in hydration if _in_range(r.get("date"), today, max_days)]
    filtered_sleep = [r for r in sleep if _in_range(r.get("date"), today, max_days)]

    today_hydration = next((r for r in hydration if r.get("date") == today_iso), None)
    today_sleep = next((r for r in sleep if r.get("date") == today_iso), None)
    today_activity = next((r for r in activities if r.get("date") == today_iso), None)

    avg_sleep = (
        round(sum(float(r.get("hours", 0)) for r in filtered_sleep) / len(filtered_sleep), 1)
        if filtered_sleep else 0
    )
    avg_water = (
        round(sum(float(r.get("liters", 0)) for r in filtered_hydration) / len(filtered_hydration), 2)
        if filtered_hydration else 0
    )

    upcoming_consultations = [
        c for c in consultations
        if c.get("status") not in ("Cancelled", "Completed") and str(c.get("date", "")) >= today_iso
    ]
    upcoming_consultations.sort(key=lambda c: str(c.get("date", "")))

    return {
        "today": today_iso,
        "range": range_filter if range_filter in range_days_map else "All",
        "total_cycles": len(filtered_cycles),
        "total_symptom_logs": len(filtered_symptoms),
        "current_cycle_day": _compute_cycle_day(cycles, today),
        "summary": {
            "today_water_liters": float(today_hydration["liters"]) if today_hydration else 0.0,
            "has_today_water": today_hydration is not None,
            "today_sleep": today_sleep,
            "latest_sleep": sleep[0] if sleep else None,
            "today_activity": today_activity,
            "latest_activity": activities[0] if activities else None,
            "average_sleep_hours": avg_sleep,
            "average_water_liters": avg_water,
            "upcoming_consultation": upcoming_consultations[0] if upcoming_consultations else None,
        },
        "cycles": cycles,
        "symptoms": symptoms,
        "activities": activities,
        "nutrition": nutrition,
        "hydration": hydration,
        "sleep": sleep,
        "mood_stress": mood_stress,
        "medications": medications,
        "consultations": consultations,
    }
