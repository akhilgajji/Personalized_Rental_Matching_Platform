from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, text

from app.api.v1 import (
    admin,
    auth,
    bookings,
    listings,
    location,
    maintenance,
    matching,
    notifications,
    profiles,
    recommendations,
    reviews,
)
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.database.session import engine

settings = get_settings()


def _ensure_profile_columns() -> None:
    try:
        insp = inspect(engine)
        if "user_profiles" not in insp.get_table_names():
            return
        cols = {c["name"] for c in insp.get_columns("user_profiles")}
        with engine.begin() as conn:
            if "address" not in cols:
                conn.execute(text("ALTER TABLE user_profiles ADD COLUMN address VARCHAR(255)"))
            if "profile_photo" not in cols:
                conn.execute(text("ALTER TABLE user_profiles ADD COLUMN profile_photo VARCHAR(500)"))
    except Exception:
        pass


_ensure_profile_columns()

app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="AI-powered Personalized Rental Matching Platform for Houses, Hotels, Resorts, PGs, and Hostels.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)

upload_path = Path(settings.UPLOAD_DIR)
upload_path.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(upload_path)), name="uploads")

api_prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=api_prefix)
app.include_router(profiles.router, prefix=api_prefix)
app.include_router(listings.router, prefix=api_prefix)
app.include_router(matching.router, prefix=api_prefix)
app.include_router(recommendations.router, prefix=api_prefix)
app.include_router(location.router, prefix=api_prefix)
app.include_router(bookings.router, prefix=api_prefix)
app.include_router(reviews.router, prefix=api_prefix)
app.include_router(reviews.my_router, prefix=api_prefix)
app.include_router(maintenance.router, prefix=api_prefix)
app.include_router(notifications.router, prefix=api_prefix)
app.include_router(admin.router, prefix=api_prefix)


@app.get("/")
def home():
    return {
        "message": "Personalized Rental Matching Platform API is running",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"status": "healthy", "environment": settings.ENVIRONMENT}
