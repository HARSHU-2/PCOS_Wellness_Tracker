from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query

from auth import get_current_user, require_roles
from database import db, serialize_value
from models import (
    ForumCommentCreate,
    ForumCommentUpdate,
    ForumModerationUpdate,
    ForumPostCreate,
    ForumPostUpdate,
)

router = APIRouter(
    prefix="/forum",
    tags=["Community Forum"]
)

posts_collection = db["forum_posts"]
audit_collection = db["admin_audit_logs"]


def _format_comment(comment: dict, current_user: dict) -> dict:
    user_id = str(current_user["_id"])
    is_admin = current_user.get("role") == "admin"
    author_id = str(comment.get("author_id", ""))
    return {
        "id": str(comment.get("id", "")),
        "author_id": author_id,
        "author_name": comment.get("author_name", "Member"),
        "author_role": comment.get("author_role", "patient"),
        "body": comment.get("body", ""),
        "created_at": serialize_value(comment.get("created_at")),
        "updated_at": serialize_value(comment.get("updated_at")),
        "can_edit": is_admin or author_id == user_id,
        "can_delete": is_admin or author_id == user_id,
    }


def _format_post(doc: dict, current_user: dict) -> dict:
    user_id = str(current_user["_id"])
    is_admin = current_user.get("role") == "admin"
    author_id = str(doc.get("author_id", ""))
    liked_by = [str(uid) for uid in (doc.get("liked_by") or [])]
    raw_comments = doc.get("comments") or []
    comments = [_format_comment(c, current_user) for c in raw_comments]
    user_commented = any(str(c.get("author_id", "")) == user_id for c in raw_comments)

    return {
        "id": str(doc["_id"]),
        "author_id": author_id,
        "author_name": doc.get("author_name", "Member"),
        "author_role": doc.get("author_role", "patient"),
        "category": doc.get("category", "Discussion"),
        "title": doc.get("title", ""),
        "body": doc.get("body", ""),
        "like_count": len(liked_by),
        "liked_by_me": user_id in liked_by,
        "comment_count": len(comments),
        "interacted_by_me": (user_id in liked_by) or user_commented or (author_id == user_id),
        "comments": comments,
        "moderation_status": doc.get("moderation_status", "Approved"),
        "moderation_note": doc.get("moderation_note"),
        "created_at": serialize_value(doc.get("created_at")),
        "updated_at": serialize_value(doc.get("updated_at")),
        "can_edit": is_admin or author_id == user_id,
        "can_delete": is_admin or author_id == user_id,
    }


@router.get("/posts")
def list_posts(
    category: str = Query("All"),
    filter_mode: str = Query("all", alias="filter"),
    current_user: dict = Depends(get_current_user)
):
    query = {}
    if category and category != "All":
        query["category"] = category

    user_id = str(current_user["_id"])
    is_admin = current_user.get("role") == "admin"

    # Non-admins see Approved posts plus their own posts (so they can see if flagged)
    if not is_admin:
        query["$or"] = [
            {"moderation_status": {"$ne": "Flagged"}},
            {"author_id": current_user["_id"]},
        ]

    if filter_mode == "mine":
        query["author_id"] = current_user["_id"]
    elif filter_mode == "interacted":
        query["$and"] = query.get("$and", []) + [{
            "$or": [
                {"author_id": current_user["_id"]},
                {"liked_by": user_id},
                {"comments.author_id": user_id},
            ]
        }]

    docs = list(posts_collection.find(query).sort("created_at", -1))
    return [_format_post(doc, current_user) for doc in docs]


@router.get("/posts/{post_id}")
def get_post(
    post_id: str,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    is_admin = current_user.get("role") == "admin"
    is_author = str(doc.get("author_id")) == str(current_user["_id"])
    if doc.get("moderation_status") == "Flagged" and not (is_admin or is_author):
        raise HTTPException(status_code=403, detail="This post is currently under moderation review")

    return _format_post(doc, current_user)


@router.post("/posts", status_code=201)
def create_post(
    data: ForumPostCreate,
    current_user: dict = Depends(get_current_user)
):
    now = datetime.now(timezone.utc)
    doc = {
        "author_id": current_user["_id"],
        "author_name": current_user["name"],
        "author_role": current_user.get("role", "patient"),
        "category": data.category,
        "title": data.title,
        "body": data.body,
        "liked_by": [],
        "comments": [],
        "moderation_status": "Approved",
        "moderation_note": None,
        "created_at": now,
        "updated_at": now,
    }
    result = posts_collection.insert_one(doc)
    doc["_id"] = result.inserted_id
    return _format_post(doc, current_user)


@router.put("/posts/{post_id}")
def update_post(
    post_id: str,
    data: ForumPostUpdate,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    is_admin = current_user.get("role") == "admin"
    if not is_admin and str(doc.get("author_id")) != str(current_user["_id"]):
        raise HTTPException(status_code=403, detail="You can only edit your own posts")

    updates = {"updated_at": datetime.now(timezone.utc)}
    if data.category is not None:
        updates["category"] = data.category
    if data.title is not None:
        updates["title"] = data.title
    if data.body is not None:
        updates["body"] = data.body

    posts_collection.update_one({"_id": doc["_id"]}, {"$set": updates})
    updated = posts_collection.find_one({"_id": doc["_id"]})

    if is_admin and str(doc.get("author_id")) != str(current_user["_id"]):
        audit_collection.insert_one({
            "admin_id": current_user["_id"],
            "admin_email": current_user["email"],
            "action": "forum_post_updated",
            "target_type": "forum_post",
            "target_id": post_id,
            "details": f"Updated post '{updated.get('title', '')}'",
            "created_at": datetime.now(timezone.utc),
        })

    return _format_post(updated, current_user)


@router.delete("/posts/{post_id}")
def delete_post(
    post_id: str,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    is_admin = current_user.get("role") == "admin"
    if not is_admin and str(doc.get("author_id")) != str(current_user["_id"]):
        raise HTTPException(status_code=403, detail="You can only delete your own posts")

    posts_collection.delete_one({"_id": doc["_id"]})

    if is_admin:
        audit_collection.insert_one({
            "admin_id": current_user["_id"],
            "admin_email": current_user["email"],
            "action": "forum_post_deleted",
            "target_type": "forum_post",
            "target_id": post_id,
            "details": f"Deleted post '{doc.get('title', '')}' by {doc.get('author_name', '')}",
            "created_at": datetime.now(timezone.utc),
        })

    return {"message": "Post deleted successfully"}


@router.post("/posts/{post_id}/like")
def toggle_like(
    post_id: str,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    is_admin = current_user.get("role") == "admin"
    if doc.get("moderation_status") == "Flagged" and not is_admin:
        raise HTTPException(status_code=403, detail="This post is currently under moderation review")

    user_id = str(current_user["_id"])
    liked_by = [str(uid) for uid in (doc.get("liked_by") or [])]

    if user_id in liked_by:
        posts_collection.update_one(
            {"_id": doc["_id"]},
            {"$pull": {"liked_by": user_id}}
        )
        liked = False
    else:
        posts_collection.update_one(
            {"_id": doc["_id"]},
            {"$addToSet": {"liked_by": user_id}}
        )
        liked = True

    updated = posts_collection.find_one({"_id": doc["_id"]})
    return {
        "post_id": post_id,
        "liked_by_me": liked,
        "like_count": len(updated.get("liked_by") or []),
    }


@router.post("/posts/{post_id}/comments", status_code=201)
def add_comment(
    post_id: str,
    data: ForumCommentCreate,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    is_admin = current_user.get("role") == "admin"
    if doc.get("moderation_status") == "Flagged" and not is_admin:
        raise HTTPException(status_code=403, detail="This post is currently under moderation review")

    now = datetime.now(timezone.utc)
    comment = {
        "id": str(ObjectId()),
        "author_id": str(current_user["_id"]),
        "author_name": current_user["name"],
        "author_role": current_user.get("role", "patient"),
        "body": data.body,
        "created_at": now,
        "updated_at": now,
    }

    posts_collection.update_one(
        {"_id": doc["_id"]},
        {"$push": {"comments": comment}, "$set": {"updated_at": now}}
    )
    updated = posts_collection.find_one({"_id": doc["_id"]})
    return {
        "comment": _format_comment(comment, current_user),
        "comment_count": len(updated.get("comments") or []),
    }


@router.put("/posts/{post_id}/comments/{comment_id}")
def update_comment(
    post_id: str,
    comment_id: str,
    data: ForumCommentUpdate,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    comments = doc.get("comments") or []
    target = next((c for c in comments if str(c.get("id")) == comment_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Comment not found")

    is_admin = current_user.get("role") == "admin"
    if not is_admin and str(target.get("author_id")) != str(current_user["_id"]):
        raise HTTPException(status_code=403, detail="You can only edit your own comments")

    now = datetime.now(timezone.utc)
    posts_collection.update_one(
        {"_id": doc["_id"], "comments.id": comment_id},
        {"$set": {"comments.$.body": data.body, "comments.$.updated_at": now, "updated_at": now}}
    )
    updated = posts_collection.find_one({"_id": doc["_id"]})
    updated_comment = next((c for c in (updated.get("comments") or []) if str(c.get("id")) == comment_id), None)
    return _format_comment(updated_comment, current_user)


@router.delete("/posts/{post_id}/comments/{comment_id}")
def delete_comment(
    post_id: str,
    comment_id: str,
    current_user: dict = Depends(get_current_user)
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    comments = doc.get("comments") or []
    target = next((c for c in comments if str(c.get("id")) == comment_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Comment not found")

    is_admin = current_user.get("role") == "admin"
    if not is_admin and str(target.get("author_id")) != str(current_user["_id"]):
        raise HTTPException(status_code=403, detail="You can only delete your own comments")

    posts_collection.update_one(
        {"_id": doc["_id"]},
        {"$pull": {"comments": {"id": comment_id}}, "$set": {"updated_at": datetime.now(timezone.utc)}}
    )
    return {"message": "Comment deleted successfully"}


@router.patch("/posts/{post_id}/moderate")
def moderate_post(
    post_id: str,
    data: ForumModerationUpdate,
    admin_user: dict = Depends(require_roles("admin"))
):
    if not ObjectId.is_valid(post_id):
        raise HTTPException(status_code=400, detail="Invalid post ID")

    doc = posts_collection.find_one({"_id": ObjectId(post_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Post not found")

    now = datetime.now(timezone.utc)
    posts_collection.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "moderation_status": data.moderation_status,
                "moderation_note": (data.moderation_note or "").strip() or None,
                "moderated_by": str(admin_user["_id"]),
                "moderated_at": now,
                "updated_at": now,
            }
        }
    )

    audit_collection.insert_one({
        "admin_id": admin_user["_id"],
        "admin_email": admin_user["email"],
        "action": f"forum_post_{data.moderation_status.lower()}",
        "target_type": "forum_post",
        "target_id": post_id,
        "details": f"Set moderation status to {data.moderation_status} for '{doc.get('title', '')}'",
        "created_at": now,
    })

    updated = posts_collection.find_one({"_id": doc["_id"]})
    return _format_post(updated, admin_user)
