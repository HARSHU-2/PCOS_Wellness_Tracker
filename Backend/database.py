import os
from datetime import datetime, timezone
from pathlib import Path

from bson import ObjectId
from dotenv import load_dotenv
from pymongo import ASCENDING, DESCENDING, MongoClient

# Load environment variables from Backend/.env
load_dotenv(Path(__file__).resolve().parent / ".env")

# Get MongoDB connection URL
MONGO_URI = os.getenv("MONGO_URI")
if not MONGO_URI:
    raise RuntimeError("MONGO_URI is missing from Backend/.env")

# Connect to MongoDB
client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=5000
)

# Select database
db = client["pcos_wellness_tracker"]


def check_database_connection() -> bool:
    """Ping MongoDB to verify connectivity."""
    client.admin.command("ping")
    return True


def serialize_value(val):
    """Convert MongoDB ObjectIds and datetimes into JSON-safe values."""
    if isinstance(val, ObjectId):
        return str(val)
    if isinstance(val, datetime):
        if val.tzinfo is None:
            return val.replace(tzinfo=timezone.utc).isoformat()
        return val.isoformat()
    if isinstance(val, dict):
        return {k: serialize_value(v) for k, v in val.items()}
    if isinstance(val, list):
        return [serialize_value(item) for item in val]
    return val


def serialize_doc(doc: dict | None, *, exclude: tuple[str, ...] = ()) -> dict | None:
    """Convert a MongoDB document into a JSON-safe dictionary with string `id`."""
    if doc is None:
        return None
    out = {}
    for key, value in doc.items():
        if key in exclude:
            continue
        if key == "_id":
            out["id"] = str(value)
        else:
            out[key] = serialize_value(value)
    return out


def serialize_list(docs, *, exclude: tuple[str, ...] = ()) -> list[dict]:
    """Serialize an iterable of MongoDB documents."""
    return [serialize_doc(doc, exclude=exclude) for doc in docs if doc is not None]


def ensure_all_indexes():
    """Create indexes for all collections when MongoDB is reachable."""
    # Users (use default index names to stay compatible with existing indexes like email_1)
    db.users.create_index("email", unique=True)
    db.users.create_index("role")

    # Password reset tokens (TTL expires automatically after expires_at)
    db.password_reset_tokens.create_index("email")
    db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)

    # Wellness collections
    db.cycles.create_index([("user_id", ASCENDING), ("start_date", DESCENDING)])
    for col_name in ("symptoms", "activities", "nutrition", "hydration", "sleep", "mood_stress"):
        db[col_name].create_index(
            [("user_id", ASCENDING), ("date", ASCENDING)],
            unique=True
        )
    db.medications.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])

    # Community Forum
    db.forum_posts.create_index([("created_at", DESCENDING)])
    db.forum_posts.create_index("category")
    db.forum_posts.create_index("author_id")
    db.forum_posts.create_index("moderation_status")

    # Professionals
    db.professionals.create_index("type")
    db.professionals.create_index("is_active")
    db.professionals.create_index("user_id", unique=True, sparse=True)

    # Consultations / Bookings
    db.consultations.create_index([("patient_id", ASCENDING), ("created_at", DESCENDING)])
    db.consultations.create_index([("professional_id", ASCENDING), ("date", DESCENDING)])
    db.consultations.create_index("status")


    # Admin Audit Logs
    db.admin_audit_logs.create_index([("created_at", DESCENDING)])
    db.admin_audit_logs.create_index("admin_id")


def seed_default_professionals_if_empty():
    """Insert initial catalog professionals only when the collection is completely empty."""
    if db.professionals.count_documents({}) > 0:
        return
    now = datetime.now(timezone.utc)
    db.professionals.insert_many([
        {
            "initials": "DR",
            "name": "Dr. Priya Sharma",
            "type": "Doctor",
            "specialty": "Gynaecologist",
            "focus": "PCOS & women's health",
            "fee": 800,
            "bio": "Experienced gynaecologist specializing in hormonal balance, cycle irregularity, and PCOS care.",
            "availability": "Mon–Fri, 10:00 AM – 6:00 PM",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        },

        {
            "initials": "NT",
            "name": "Ms. Ananya Desai",
            "type": "Nutritionist",
            "specialty": "Clinical Nutritionist",
            "focus": "PCOS nutrition & meal planning",
            "fee": 600,
            "bio": "Clinical nutritionist helping women build sustainable, insulin-friendly PCOS meal routines.",
            "availability": "Mon–Sat, 9:30 AM – 5:30 PM",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        },
    ])
