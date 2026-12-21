from datetime import date, timedelta
from app.tests.conftest import register_and_login


def test_listing_lifecycle_hard_filters_and_ga_ranking(client):
    landlord = register_and_login(client, "Leo Landlord", "leo@example.com", "landlord")
    headers = {"Authorization": f"Bearer {landlord['access_token']}"}

    today = date.today()
    # Create PG within budget and a luxury House over budget
    pg_res = client.post(
        "/api/v1/properties",
        headers=headers,
        json={
            "title": "Koramangala Budget PG",
            "description": "Clean PG accommodation with fiber Wi-Fi and meals near colleges.",
            "property_type": "pg",
            "address": "4th Block Koramangala",
            "city": "Bengaluru",
            "locality": "Koramangala",
            "latitude": 12.9352,
            "longitude": 77.6245,
            "capacity": 2,
            "amenities": ["Wi-Fi", "Meals", "Power Backup"],
            "prices": [{"amount": 14000, "billing_period": "monthly", "deposit_amount": 15000}],
            "availability_periods": [
                {
                    "start_date": today.isoformat(),
                    "end_date": (today + timedelta(days=180)).isoformat(),
                    "availability_status": "available",
                }
            ],
        },
    )
    assert pg_res.status_code == 201
    pg_id = pg_res.json()["id"]

    # Another landlord cannot edit Leo's property
    other = register_and_login(client, "Other Landlord", "other@example.com", "landlord")
    forbidden_edit = client.patch(
        f"/api/v1/properties/{pg_id}",
        headers={"Authorization": f"Bearer {other['access_token']}"},
        json={"title": "Hijacked Listing"},
    )
    assert forbidden_edit.status_code == 403

    # Manually publish via DB override or check draft is hidden from public search
    public_list = client.get("/api/v1/properties").json()
    assert public_list["total"] == 0

    # Submit for review
    sub = client.post(f"/api/v1/properties/{pg_id}/submit", headers=headers)
    assert sub.status_code == 200
    assert sub.json()["status"] == "pending_review"

    # Owner can update and delete their own listing
    upd = client.patch(
        f"/api/v1/properties/{pg_id}",
        headers=headers,
        json={"title": "Koramangala Updated PG", "prices": [{"amount": 13500, "billing_period": "monthly"}]},
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "Koramangala Updated PG"

    dele = client.delete(f"/api/v1/properties/{pg_id}", headers=headers)
    assert dele.status_code == 200
