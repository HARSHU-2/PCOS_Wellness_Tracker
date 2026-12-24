import os
from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

load_dotenv(Path(__file__).resolve().parent / ".env")

from admin import router as admin_router
from analytics import router as analytics_router
from auth import router as auth_router
from cycle import router as cycle_router
from database import check_database_connection, ensure_all_indexes, seed_default_professionals_if_empty
from forum import router as forum_router
from mood_medication import router as mood_medication_router
from professionals import router as professionals_router
from symptoms import router as symptoms_router
from wellness import router as wellness_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        ensure_all_indexes()
        seed_default_professionals_if_empty()
    except Exception:
        # Allow app startup so /health can report MongoDB connectivity status.
        pass
    yield


app = FastAPI(
    title="PCOS Wellness Tracker API",
    description="Backend API for PCOS Wellness Tracker",
    version="2.0",
    lifespan=lifespan
)

default_origins = [
    "http://127.0.0.1:5500",
    "http://localhost:5500",
    "http://127.0.0.1:8080",
    "http://localhost:8080",
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
]
env_origins = os.getenv("CORS_ORIGINS", "")
allowed_origins = [o.strip() for o in env_origins.split(",") if o.strip()] if env_origins else default_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register all routers
app.include_router(auth_router)
app.include_router(cycle_router)
app.include_router(symptoms_router)
app.include_router(wellness_router)
app.include_router(mood_medication_router)
app.include_router(analytics_router)
app.include_router(forum_router)
app.include_router(professionals_router)
app.include_router(admin_router)


@app.get("/")
def home():
    return {
        "message": "PCOS Wellness Tracker Backend is Running",
        "version": "2.0",
    }


@app.get("/health")
def health():
    try:
        check_database_connection()
        return {
            "status": "success",
            "api": "running",
            "database": "connected",
        }
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="MongoDB connection failed",
        )
