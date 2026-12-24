"""
Backend-only Admin Account Provisioning Script.

Usage (from Backend/ with venv activated):
    python create_admin.py

Passwords are NEVER hardcoded. Supply the password interactively or via
the ADMIN_INIT_PASSWORD environment variable.
"""
import getpass
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

from auth import find_user_by_email, hash_password
from database import check_database_connection, db, ensure_all_indexes


def main():
    try:
        check_database_connection()
        ensure_all_indexes()
    except Exception as exc:
        print(f"MongoDB connection failed: {exc}", file=sys.stderr)
        sys.exit(1)

    name = (os.getenv("ADMIN_INIT_NAME") or input("Admin full name: ")).strip()
    email = (os.getenv("ADMIN_INIT_EMAIL") or input("Admin email: ")).strip().lower()
    password = os.getenv("ADMIN_INIT_PASSWORD") or getpass.getpass("Admin password (min 8 chars): ")

    if len(name) < 2:
        print("Error: Name must be at least 2 characters.", file=sys.stderr)
        sys.exit(1)
    if "@" not in email or "." not in email:
        print("Error: Valid email address is required.", file=sys.stderr)
        sys.exit(1)
    if len(password) < 8 or len(password.encode("utf-8")) > 72:
        print("Error: Password must be 8 characters to 72 UTF-8 bytes.", file=sys.stderr)
        sys.exit(1)

    now = datetime.now(timezone.utc)
    existing = find_user_by_email(email)

    if existing:
        db.users.update_one(
            {"_id": existing["_id"]},
            {
                "$set": {
                    "name": name,
                    "email": email,
                    "password": hash_password(password),
                    "role": "admin",
                    "status": "Active",
                    "updated_at": now,
                }
            },
        )
        print(f"Updated existing account '{email}' to active admin role.")
    else:
        db.users.insert_one({
            "name": name,
            "email": email,
            "password": hash_password(password),
            "role": "admin",
            "status": "Active",
            "created_at": now,
            "updated_at": now,
        })
        print(f"Created new admin account for '{email}'.")


if __name__ == "__main__":
    main()
