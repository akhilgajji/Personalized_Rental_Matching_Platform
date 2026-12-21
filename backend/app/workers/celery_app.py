from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "rental_platform",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    timezone="UTC",
    enable_utc=True,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    beat_schedule={
        "daily-payment-and-agreement-reminders": {
            "task": "app.workers.tasks.dispatch_due_reminders",
            "schedule": crontab(hour=8, minute=0),
        },
        "hourly-saved-search-alerts": {
            "task": "app.workers.tasks.check_saved_search_matches",
            "schedule": crontab(minute=0),
        },
    },
)
