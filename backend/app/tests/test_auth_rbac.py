from app.tests.conftest import register_and_login


def test_register_login_refresh_and_duplicate_prevention(client):
    data = register_and_login(client, "Alice Tenant", "alice@example.com", "tenant")
    assert data["access_token"]
    assert data["user"]["role"] == "tenant"

    # Duplicate email must fail with 409
    dup = client.post(
        "/api/v1/auth/register",
        json={"name": "Alice2", "email": "alice@example.com", "password": "Password123!", "role": "tenant"},
    )
    assert dup.status_code == 409

    # Refresh rotation works once, then old token is revoked
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": data["refresh_token"]})
    assert ref.status_code == 200
    reused = client.post("/api/v1/auth/refresh", json={"refresh_token": data["refresh_token"]})
    assert reused.status_code == 401


def test_rbac_blocks_tenant_from_creating_property(client):
    tenant = register_and_login(client, "Bob Tenant", "bob@example.com", "tenant")
    res = client.post(
        "/api/v1/properties",
        headers={"Authorization": f"Bearer {tenant['access_token']}"},
        json={
            "title": "Unauthorized Villa",
            "description": "Trying to bypass role checks on backend.",
            "property_type": "house",
            "address": "123 Main St",
            "city": "Bengaluru",
            "locality": "Indiranagar",
            "latitude": 12.97,
            "longitude": 77.64,
            "prices": [{"amount": 25000, "billing_period": "monthly"}],
        },
    )
    assert res.status_code == 403


def test_forgot_password_verify_and_reset_flow(client, monkeypatch):
    register_and_login(client, "Reset Tester", "reset.tester@example.com", "tenant")

    sent_payloads = []

    def fake_send_email(to_email: str, recipient_name: str, reset_url: str, expires_minutes: int = 30):
        sent_payloads.append(
            {
                "to_email": to_email,
                "recipient_name": recipient_name,
                "reset_url": reset_url,
                "expires_minutes": expires_minutes,
            }
        )

    monkeypatch.setattr("app.api.v1.auth.send_password_reset_email", fake_send_email)

    # Unregistered email should return 404
    missing = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.com"})
    assert missing.status_code == 404

    # Registered email triggers reset email with token URL
    req = client.post("/api/v1/auth/forgot-password", json={"email": "reset.tester@example.com"})
    assert req.status_code == 200
    assert len(sent_payloads) == 1
    reset_url = sent_payloads[0]["reset_url"]
    assert "/reset-password?token=" in reset_url
    token = reset_url.split("token=", 1)[1]

    # Verify valid token
    verify_ok = client.get("/api/v1/auth/verify-reset-token", params={"token": token})
    assert verify_ok.status_code == 200
    assert verify_ok.json()["valid"] is True
    assert verify_ok.json()["email"] == "reset.tester@example.com"

    # Update password
    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "new_password": "NewStrongPassword99!"},
    )
    assert reset_res.status_code == 200

    # Old password no longer works; new password logs in cleanly
    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset.tester@example.com", "password": "Password123!"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "reset.tester@example.com", "password": "NewStrongPassword99!"},
    )
    assert new_login.status_code == 200

    # Token cannot be reused
    reused = client.get("/api/v1/auth/verify-reset-token", params={"token": token})
    assert reused.status_code == 400
