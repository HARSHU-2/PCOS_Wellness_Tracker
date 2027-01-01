from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from auth import find_user_by_email, hash_password, require_roles
from database import db, serialize_doc, serialize_list
from models import (
    AdminUserCreate,
    AdminUserStatusUpdate,
    AdminUserUpdate,
    ProfessionalCreate,
    ProfessionalUpdate,
)

router = APIRouter(
    prefix="/admin",
    tags=["Admin Dashboard"],
    dependencies=[Depends(require_roles("admin"))]
)

users_collection = db["users"]
professionals_collection = db["professionals"]
posts_collection = db["forum_posts"]
consultations_collection = db["consultations"]
audit_collection = db["admin_audit_logs"]


def _log_audit(admin_user: dict, action: str, target_type: str, target_id: str, details: str):
    audit_collection.insert_one({
        "admin_id": admin_user["_id"],
        "admin_email": admin_user["email"],
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "details": details,
        "created_at": datetime.now(timezone.utc),
    })


# ==========================================
# DASHBOARD STATS
# ==========================================

@router.get("/stats")
def get_admin_stats():
    return {
        "total_users": users_collection.count_documents({}),
        "active_users": users_collection.count_documents({"status": {"$ne": "Disabled"}}),
        "patients": users_collection.count_documents({"role": "patient"}),
        "doctors": users_collection.count_documents({"role": "doctor"}),
        "nutritionists": users_collection.count_documents({"role": "nutritionist"}),
        "admins": users_collection.count_documents({"role": "admin"}),
        "active_professionals": professionals_collection.count_documents({"is_active": {"$ne": False}}),
        "total_posts": posts_collection.count_documents({}),
        "flagged_posts": posts_collection.count_documents({"moderation_status": "Flagged"}),
        "total_consultations": consultations_collection.count_documents({}),
    }


# ==========================================
# USERS CRUD (NEVER EXPOSES PASSWORD HASHES)
# ==========================================

@router.get("/users")
def list_users():
    docs = list(users_collection.find({}, {"password": 0}).sort("created_at", -1))
    out = []
    for doc in docs:
        item = serialize_doc(doc, exclude=("password",))
        item.setdefault("status", "Active")
        out.append(item)
    return out


@router.post("/users", status_code=201)
def create_user(
    data: AdminUserCreate,
    admin_user: dict = Depends(require_roles("admin"))
):
    normalized_email = str(data.email).strip().lower()
    if find_user_by_email(normalized_email):
        raise HTTPException(status_code=400, detail="Email already registered")

    now = datetime.now(timezone.utc)
    user_doc = {
        "name": data.name.strip(),
        "email": normalized_email,
        "password": hash_password(data.password),
        "role": data.role,
        "status": data.status,
        "created_at": now,
        "updated_at": now,
    }

    try:
        result = users_collection.insert_one(user_doc)
    except Exception as e:
        if getattr(e, "code", None) == 11000:
            raise HTTPException(status_code=400, detail="Email already registered")
        raise
    user_id = str(result.inserted_id)

    if data.role in ("doctor", "nutritionist"):
        pro_type = "Doctor" if data.role == "doctor" else "Nutritionist"
        professionals_collection.insert_one({
            "user_id": result.inserted_id,
            "initials": "DR" if pro_type == "Doctor" else "NT",
            "name": user_doc["name"],
            "type": pro_type,
            "specialty": "Gynaecologist" if pro_type == "Doctor" else "Clinical Nutritionist",
            "focus": "PCOS & women's health" if pro_type == "Doctor" else "PCOS nutrition & meal planning",
            "fee": 800 if pro_type == "Doctor" else 600,
            "bio": "",
            "availability": "By appointment",
            "is_active": data.status == "Active",
            "created_at": now,
            "updated_at": now,
        })

    _log_audit(admin_user, "user_created", "user", user_id, f"Created {data.role} account for {normalized_email}")

    user_doc["_id"] = result.inserted_id
    return serialize_doc(user_doc, exclude=("password",))


@router.put("/users/{user_id}")
def update_user(
    user_id: str,
    data: AdminUserUpdate,
    admin_user: dict = Depends(require_roles("admin"))
):
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=400, detail="Invalid user ID")

    existing = users_collection.find_one({"_id": ObjectId(user_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="User not found")

    is_self = str(existing["_id"]) == str(admin_user["_id"])
    if is_self and data.status == "Disabled":
        raise HTTPException(status_code=400, detail="You cannot disable your own admin account")
    if is_self and data.role and data.role != "admin":
        raise HTTPException(status_code=400, detail="You cannot remove admin role from your own account")

    updates = {"updated_at": datetime.now(timezone.utc)}

    if data.name is not None:
        updates["name"] = data.name.strip()
    if data.email is not None:
        normalized_email = str(data.email).strip().lower()
        conflict = find_user_by_email(normalized_email)
        if conflict and conflict["_id"] != existing["_id"]:
            raise HTTPException(status_code=400, detail="Email already registered to another account")
        updates["email"] = normalized_email
    if data.role is not None:
        updates["role"] = data.role
    if data.status is not None:
        updates["status"] = data.status
    if data.new_password:
        updates["password"] = hash_password(data.new_password)
        updates["password_updated_at"] = datetime.now(timezone.utc)

    try:
        users_collection.update_one({"_id": existing["_id"]}, {"$set": updates})
    except Exception as e:
        if getattr(e, "code", None) == 11000:
            raise HTTPException(status_code=400, detail="Email already registered to another account")
        raise

    # Invalidate pending reset tokens when password, email, or disabled status changes
    if data.new_password or data.email is not None or data.status == "Disabled":
        db["password_reset_tokens"].delete_many({"email": existing.get("email")})

    updated = users_collection.find_one({"_id": existing["_id"]}, {"password": 0})
    _log_audit(admin_user, "user_updated", "user", user_id, f"Updated user {updated.get('email', '')}")
    item = serialize_doc(updated, exclude=("password",))
    item.setdefault("status", "Active")
    return item


@router.patch("/users/{user_id}/status")
def set_user_status(
    user_id: str,
    data: AdminUserStatusUpdate,
    admin_user: dict = Depends(require_roles("admin"))
):
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=400, detail="Invalid user ID")

    existing = users_collection.find_one({"_id": ObjectId(user_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="User not found")

    if str(existing["_id"]) == str(admin_user["_id"]) and data.status == "Disabled":
        raise HTTPException(status_code=400, detail="You cannot disable your own admin account")

    users_collection.update_one(
        {"_id": existing["_id"]},
        {"$set": {"status": data.status, "updated_at": datetime.now(timezone.utc)}}
    )
    if data.status == "Disabled":
        db["password_reset_tokens"].delete_many({"email": existing.get("email")})
    _log_audit(admin_user, "user_status_changed", "user", user_id, f"Set {existing.get('email', '')} status to {data.status}")
    return {"id": user_id, "status": data.status}


# ==========================================
# PROFESSIONALS CRUD
# ==========================================

@router.get("/professionals")
def admin_list_professionals():
    docs = list(professionals_collection.find({}).sort("created_at", -1))
    return serialize_list(docs)


@router.post("/professionals", status_code=201)
def admin_create_professional(
    data: ProfessionalCreate,
    admin_user: dict = Depends(require_roles("admin"))
):
    now = datetime.now(timezone.utc)
    doc = {
        "initials": "DR" if data.type == "Doctor" else "NT",
        "name": data.name.strip(),
        "type": data.type,
        "specialty": data.specialty.strip(),
        "focus": data.focus.strip(),
        "fee": float(data.fee),
        "bio": (data.bio or "").strip(),
        "availability": (data.availability or "").strip(),
        "is_active": data.is_active,
        "created_at": now,
        "updated_at": now,
    }
    if data.user_id:
        if not ObjectId.is_valid(data.user_id):
            raise HTTPException(status_code=400, detail="Invalid linked user_id")
        doc["user_id"] = ObjectId(data.user_id)

    try:
        result = professionals_collection.insert_one(doc)
    except Exception as e:
        if getattr(e, "code", None) == 11000:
            raise HTTPException(status_code=400, detail="That user account is already linked to a professional profile")
        raise

    doc["_id"] = result.inserted_id
    _log_audit(admin_user, "professional_created", "professional", str(result.inserted_id), f"Added {doc['name']} ({doc['type']})")
    return serialize_doc(doc)


@router.put("/professionals/{pro_id}")
def admin_update_professional(
    pro_id: str,
    data: ProfessionalUpdate,
    admin_user: dict = Depends(require_roles("admin"))
):
    if not ObjectId.is_valid(pro_id):
        raise HTTPException(status_code=400, detail="Invalid professional ID")

    existing = professionals_collection.find_one({"_id": ObjectId(pro_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Professional profile not found")

    updates = {"updated_at": datetime.now(timezone.utc)}
    if data.name is not None:
        updates["name"] = data.name.strip()
    if data.type is not None:
        updates["type"] = data.type
        updates["initials"] = "DR" if data.type == "Doctor" else "NT"
    if data.specialty is not None:
        updates["specialty"] = data.specialty.strip()
    if data.focus is not None:
        updates["focus"] = data.focus.strip()
    if data.fee is not None:
        updates["fee"] = float(data.fee)
    if data.bio is not None:
        updates["bio"] = data.bio.strip()
    if data.availability is not None:
        updates["availability"] = data.availability.strip()
    if data.is_active is not None:
        updates["is_active"] = data.is_active
    update_ops = {"$set": updates}
    if data.user_id is not None:
        if data.user_id == "":
            # Unset rather than setting null so MongoDB's sparse unique index allows multiple unlinked profiles.
            update_ops["$unset"] = {"user_id": ""}
        elif ObjectId.is_valid(data.user_id):
            updates["user_id"] = ObjectId(data.user_id)
        else:
            raise HTTPException(status_code=400, detail="Invalid linked user_id")

    try:
        professionals_collection.update_one({"_id": existing["_id"]}, update_ops)
    except Exception as e:
        if getattr(e, "code", None) == 11000:
            raise HTTPException(status_code=400, detail="That user account is already linked to a professional profile")
        raise
    updated = professionals_collection.find_one({"_id": existing["_id"]})
    _log_audit(admin_user, "professional_updated", "professional", pro_id, f"Updated {updated.get('name', '')}")
    return serialize_doc(updated)


@router.delete("/professionals/{pro_id}")
def admin_delete_professional(
    pro_id: str,
    admin_user: dict = Depends(require_roles("admin"))
):
    if not ObjectId.is_valid(pro_id):
        raise HTTPException(status_code=400, detail="Invalid professional ID")

    existing = professionals_collection.find_one({"_id": ObjectId(pro_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Professional profile not found")

    professionals_collection.delete_one({"_id": existing["_id"]})
    _log_audit(admin_user, "professional_deleted", "professional", pro_id, f"Deleted {existing.get('name', '')}")
    return {"message": "Professional profile deleted"}


# ==========================================
# FORUM, CONSULTATIONS & AUDIT LOGS
# ==========================================

@router.get("/consultations")
def admin_list_consultations():
    docs = list(consultations_collection.find({}).sort([("date", -1), ("created_at", -1)]))
    return serialize_list(docs)


@router.get("/audit-logs")
def admin_list_audit_logs():
    docs = list(audit_collection.find({}).sort("created_at", -1).limit(100))
    return serialize_list(docs)
