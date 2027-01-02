from datetime import datetime, timezone
from getpass import getpass

from bson import ObjectId
from database import db
from auth import hash_password

users = db["users"]
professionals = db["professionals"]

accounts = [
    {
        "name": "Dr. Priya Sharma",
        "email": "priyasharma@gmail.com",
        "role": "doctor",
        "profile_id": "6b2ac580ed938603bec0a1c8",
    },
    {
        "name": "Ms. Ananya Desai",
        "email": "ananyadesai@gmail.com",
        "role": "nutritionist",
        "profile_id": "6b2ac580ed938603bec0a1c9",
    },
]


def main():
    print("Professional account setup")
    print("--------------------------")

    passwords = {}
    for account in accounts:
        passwords[account["email"]] = getpass(
            f"Enter password for {account['name']}: "
        )

    # Validate all accounts and profiles before making changes.
    profiles = []

    for account in accounts:
        profile = professionals.find_one({
            "_id": ObjectId(account["profile_id"])
        })

        if not profile:
            raise RuntimeError(
                f"Profile not found: {account['name']}"
            )

        if profile.get("name") != account["name"]:
            raise RuntimeError(
                f"Profile name mismatch: {account['name']}"
            )

        expected_type = (
            "Doctor" if account["role"] == "doctor"
            else "Nutritionist"
        )

        if profile.get("type") != expected_type:
            raise RuntimeError(
                f"Profile type mismatch: {account['name']}"
            )

        if profile.get("user_id"):
            raise RuntimeError(
                f"Profile already linked: {account['name']}"
            )

        if users.find_one({"email": account["email"]}):
            raise RuntimeError(
                f"Email already exists: {account['email']}"
            )

        profiles.append(profile)

    now = datetime.now(timezone.utc)
    created_ids = []

    try:
        for account in accounts:
            result = users.insert_one({
                "name": account["name"],
                "email": account["email"],
                "password": hash_password(
                    passwords[account["email"]]
                ),
                "role": account["role"],
                "status": "Active",
                "created_at": now,
                "updated_at": now,
            })

            created_ids.append(result.inserted_id)

        for account, profile, user_id in zip(
            accounts, profiles, created_ids
        ):
            result = professionals.update_one(
                {
                    "_id": profile["_id"],
                    "user_id": {"$exists": False}
                },
                {
                    "$set": {
                        "user_id": user_id,
                        "updated_at": now
                    }
                }
            )

            if result.modified_count != 1:
                raise RuntimeError(
                    f"Could not link profile: {account['name']}"
                )

        print("\nSUCCESS: Both accounts created and linked.")

        for account in accounts:
            print(
                account["name"],
                "-",
                account["email"],
                "-",
                account["role"]
            )

    except Exception:
        # Roll back newly created users and their profile links.
        for account, user_id in zip(accounts, created_ids):
            professionals.update_one(
                {"_id": ObjectId(account["profile_id"]),
                 "user_id": user_id},
                {"$unset": {"user_id": ""}}
            )
            users.delete_one({"_id": user_id})

        raise


if __name__ == "__main__":
    main()
