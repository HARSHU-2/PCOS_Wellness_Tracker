from getpass import getpass
from auth import hash_password
from database import db

email = "admin@gmail.com"

user = db["users"].find_one({"email": email})

if not user:
    print("Admin account not found.")
else:
    new_password = getpass("Enter new admin password: ")
    confirm_password = getpass("Confirm new password: ")

    if new_password != confirm_password:
        print("Passwords do not match.")
    elif len(new_password) < 8:
        print("Password must have at least 8 characters.")
    else:
        db["users"].update_one(
            {"email": email},
            {
                "$set": {
                    "password": hash_password(new_password),
                    "role": "admin",
                    "status": "Active"
                }
            }
        )
        print("Admin password updated successfully!")