import os
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.base import Base
from app.database.session import get_db
from app.main import app


@pytest.fixture()
def db_session_factory(tmp_path):
    db_file = tmp_path / "test_rental.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    yield TestingSessionLocal
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session_factory):
    def _override_db():
        db = db_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()


def register_and_login(client: TestClient, name: str, email: str, role: str) -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "Password123!", "role": role},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()
