from datetime import date, timedelta
from app.core.security import hash_password
from app.database.models import User
from app.tests.conftest import register_and_login


def test_end_to_end_admin_moderation_booking_review_and_maintenance(client, db_session_factory):
    # Public registration must reject self-assigned admin role
    blocked_admin = client.post(
        "/api/v1/auth/register",
        json={"name": "Fake Admin", "email": "fake_admin@example.com", "password": "Password123!", "role": "admin"},
    )
    assert blocked_admin.status_code == 422

    # Seed legitimate admin in DB and log in
    db = db_session_factory()
    db.add(
        User(
            name="Admin User",
            email="admin_e2e@example.com",
            password_hash=hash_password("Password123!"),
            role="admin",
            status="active",
        )
    )
    db.commit()
    db.close()

    admin_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin_e2e@example.com", "password": "Password123!"},
    )
    assert admin_login.status_code == 200
    admin = admin_login.json()

    landlord = register_and_login(client, "Landlord User", "landlord_e2e@example.com", "landlord")
    tenant = register_and_login(client, "Tenant User", "tenant_e2e@example.com", "tenant")

    admin_h = {"Authorization": f"Bearer {admin['access_token']}"}
    landlord_h = {"Authorization": f"Bearer {landlord['access_token']}"}
    tenant_h = {"Authorization": f"Bearer {tenant['access_token']}"}

    today = date.today()
    # 1. Landlord creates and submits a listing
    create_res = client.post(
        "/api/v1/properties",
        headers=landlord_h,
        json={
            "title": "Indiranagar Quiet Studio PG",
            "description": "Furnished studio PG near Indiranagar metro with fiber Wi-Fi and backup.",
            "property_type": "pg",
            "address": "100 Feet Road, Indiranagar",
            "city": "Bengaluru",
            "locality": "Indiranagar",
            "latitude": 12.9718,
            "longitude": 77.6412,
            "capacity": 2,
            "amenities": ["Wi-Fi", "Power Backup", "Laundry"],
            "prices": [{"amount": 15000, "billing_period": "monthly", "deposit_amount": 15000, "utility_charges": 500}],
            "availability_periods": [
                {
                    "start_date": (today - timedelta(days=30)).isoformat(),
                    "end_date": (today + timedelta(days=180)).isoformat(),
                    "availability_status": "available",
                }
            ],
        },
    )
    assert create_res.status_code == 201
    prop_id = create_res.json()["id"]

    sub_res = client.post(f"/api/v1/properties/{prop_id}/submit", headers=landlord_h)
    assert sub_res.status_code == 200
    assert sub_res.json()["quality_report"]["quality_score"] >= 70

    # 2. Admin approves listing
    mod_res = client.post(
        f"/api/v1/admin/properties/{prop_id}/moderate",
        headers=admin_h,
        json={"decision": "published", "note": "Verified address and pricing."},
    )
    assert mod_res.status_code == 200
    assert mod_res.json()["status"] == "published"

    # 3. AI Matching & Genetic Algorithm + Location Intelligence + Comparison
    match_res = client.post(
        "/api/v1/matches",
        headers=tenant_h,
        json={"natural_query": "PG in Indiranagar under 18k with Wi-Fi", "use_ga": True},
    )
    assert match_res.status_code == 200
    assert len(match_res.json()["matches"]) == 1

    nearby_res = client.get(f"/api/v1/properties/{prop_id}/nearby")
    assert nearby_res.status_code == 200
    assert len(nearby_res.json()["items"]) > 0

    comp_res = client.post(
        "/api/v1/recommendations/compare",
        headers=tenant_h,
        json={"property_ids": [prop_id], "budget_max": 18000, "preferred_amenities": ["Wi-Fi"]},
    )
    assert comp_res.status_code == 200
    assert comp_res.json()["recommendations"][0]["validated_facts_only"] is True

    # 4. Booking -> Confirm -> Complete -> Verified Review (1 per stay enforced)
    book_res = client.post(
        "/api/v1/bookings",
        headers=tenant_h,
        json={
            "property_id": prop_id,
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=30)).isoformat(),
            "billing_period": "monthly",
            "guests_count": 1,
        },
    )
    assert book_res.status_code == 201
    booking_id = book_res.json()["id"]

    # Review before completion must fail
    early_rev = client.post(
        f"/api/v1/properties/{prop_id}/reviews",
        headers=tenant_h,
        json={
            "booking_id": booking_id,
            "cleanliness": 5,
            "maintenance": 5,
            "amenities": 5,
            "communication": 5,
            "location": 5,
            "overall_rating": 5,
            "review_text": "Trying to review before stay is completed.",
        },
    )
    assert early_rev.status_code == 400

    assert client.patch(
        f"/api/v1/bookings/{booking_id}/status",
        headers=landlord_h,
        json={"status": "confirmed"},
    ).status_code == 200
    assert client.patch(
        f"/api/v1/bookings/{booking_id}/status",
        headers=landlord_h,
        json={"status": "completed"},
    ).status_code == 200

    rev_res = client.post(
        f"/api/v1/properties/{prop_id}/reviews",
        headers=tenant_h,
        json={
            "booking_id": booking_id,
            "cleanliness": 4.5,
            "maintenance": 4.5,
            "amenities": 4.5,
            "communication": 5,
            "location": 5,
            "overall_rating": 4.7,
            "review_text": "Very clean studio and prompt communication from the owner.",
        },
    )
    assert rev_res.status_code == 201

    # Duplicate review for same booking must return 409
    dup_rev = client.post(
        f"/api/v1/properties/{prop_id}/reviews",
        headers=tenant_h,
        json={
            "booking_id": booking_id,
            "cleanliness": 5,
            "maintenance": 5,
            "amenities": 5,
            "communication": 5,
            "location": 5,
            "overall_rating": 5,
            "review_text": "Duplicate review attempt for same stay.",
        },
    )
    assert dup_rev.status_code == 409

    # 5. Maintenance ticket + Notifications
    ticket_res = client.post(
        "/api/v1/maintenance/tickets",
        headers=tenant_h,
        json={
            "property_id": prop_id,
            "category": "plumbing",
            "title": "Sink pipe leaking",
            "description": "Water leaking steadily under the kitchen sink.",
        },
    )
    assert ticket_res.status_code == 201

    notif_res = client.get("/api/v1/notifications", headers=landlord_h)
    assert notif_res.status_code == 200
    assert len(notif_res.json()["items"]) >= 1

    # 6. Admin can create a new user profile directly from Admin Dashboard
    admin_create_res = client.post(
        "/api/v1/admin/users",
        headers=admin_h,
        json={
            "name": "Created Profile User",
            "email": "created_by_admin@example.com",
            "password": "Password123!",
            "role": "landlord",
            "city": "Bengaluru",
            "occupation": "Property Owner",
        },
    )
    assert admin_create_res.status_code == 201
    assert admin_create_res.json()["city"] == "Bengaluru"

    # Non-admin cannot create users via admin endpoint
    forbidden_create = client.post(
        "/api/v1/admin/users",
        headers=tenant_h,
        json={
            "name": "Sneaky",
            "email": "sneaky@example.com",
            "password": "Password123!",
            "role": "admin",
        },
    )
    assert forbidden_create.status_code == 403

    # 7. Tenant can save/bookmark a published property, view it, and unsave it
    save_res = client.post(f"/api/v1/users/me/saved-properties/{prop_id}", headers=tenant_h)
    assert save_res.status_code == 201
    saved_list = client.get("/api/v1/users/me/saved-properties", headers=tenant_h)
    assert saved_list.status_code == 200
    assert prop_id in saved_list.json()["saved_ids"]

    unsave_res = client.delete(f"/api/v1/users/me/saved-properties/{prop_id}", headers=tenant_h)
    assert unsave_res.status_code == 200
    saved_after = client.get("/api/v1/users/me/saved-properties", headers=tenant_h)
    assert prop_id not in saved_after.json()["saved_ids"]

    # 8. Landlord can create property with image_urls and remove an image
    img_prop = client.post(
        "/api/v1/properties",
        headers=landlord_h,
        json={
            "title": "Cloned Listing With Photo",
            "description": "Property imported from existing catalog with an attached image URL.",
            "property_type": "house",
            "address": "100 Feet Road",
            "city": "Bengaluru",
            "locality": "Indiranagar",
            "latitude": 12.9718,
            "longitude": 77.6412,
            "prices": [{"amount": 25000, "billing_period": "monthly"}],
            "image_urls": ["https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800"],
        },
    )
    assert img_prop.status_code == 201
    imgs = img_prop.json()["images"]
    assert len(imgs) == 1
    del_img = client.delete(
        f"/api/v1/properties/{img_prop.json()['id']}/images/{imgs[0]['id']}",
        headers=landlord_h,
    )
    assert del_img.status_code == 200

    # 9. Tenant without any booking can submit preference-based feedback & rating
    pref_user = register_and_login(client, "Pref Reviewer", "pref.reviewer@example.com", "tenant")
    pref_tenant = {"Authorization": f"Bearer {pref_user['access_token']}"}
    pref_save = client.put(
        "/api/v1/users/me/preferences",
        headers=pref_tenant,
        json={
            "preferred_location": "Gachibowli",
            "budget_max": 18000,
            "preferred_types": ["pg"],
            "preferred_amenities": ["wifi", "ac"],
        },
    )
    assert pref_save.status_code == 200

    pref_rev = client.post(
        f"/api/v1/properties/{prop_id}/reviews",
        headers=pref_tenant,
        json={
            "cleanliness": 4.5,
            "maintenance": 4.0,
            "amenities": 5.0,
            "communication": 4.5,
            "location": 5.0,
            "preference_fit": 4.5,
            "manager_rating": 4.5,
            "overall_rating": 4.5,
            "preference_tags": ["Budget Match", "Amenities Match"],
            "review_text": "Matches my preferred Gachibowli location, Wi-Fi amenity, and budget.",
            "manager_feedback": "Very helpful property manager during inquiry and tour.",
        },
    )
    assert pref_rev.status_code == 201

    my_revs = client.get("/api/v1/my-reviews", headers=pref_tenant)
    assert my_revs.status_code == 200
    assert my_revs.json()["total"] == 1
    first_rev = my_revs.json()["items"][0]
    assert first_rev["booking_id"] is None
    assert first_rev["preference_fit"] == 4.5
    assert first_rev["manager_rating"] == 4.5
    assert first_rev["owner_name"] == "Landlord User"
    assert "Budget Match" in first_rev["preference_tags"]
    assert first_rev["preference_snapshot"]["preferred_location"] == "Gachibowli"

    mgr_revs = client.get("/api/v1/manager-reviews", headers=landlord_h)
    assert mgr_revs.status_code == 200
    assert any(
        r["manager_rating"] == 4.5 and "helpful property manager" in (r["manager_feedback"] or "")
        for r in mgr_revs.json()["items"]
    )

    adm_revs = client.get("/api/v1/admin/reviews", headers=admin_h)
    assert adm_revs.status_code == 200
    assert adm_revs.json()["total"] >= 2

    dup_pref_rev = client.post(
        f"/api/v1/properties/{prop_id}/reviews",
        headers=pref_tenant,
        json={
            "cleanliness": 4.0,
            "maintenance": 4.0,
            "amenities": 4.0,
            "communication": 4.0,
            "location": 4.0,
            "preference_fit": 4.0,
            "overall_rating": 4.0,
            "review_text": "Duplicate preference feedback should be blocked.",
        },
    )
    assert dup_pref_rev.status_code == 409

    # 10. Dynamic booking price scales proportionally by days and guest count
    scaled_book = client.post(
        "/api/v1/bookings",
        headers=pref_tenant,
        json={
            "property_id": prop_id,
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=15)).isoformat(),
            "billing_period": "monthly",
            "guests_count": 2,
        },
    )
    assert scaled_book.status_code == 201
    # 15/30 month * 2 guests * 15000 + (15/30 * 500 utilities) = 15250.0
    assert scaled_book.json()["quoted_price"] == 15250.0

    landlord_bookings = client.get("/api/v1/bookings", headers=landlord_h)
    assert landlord_bookings.status_code == 200
    latest_b = landlord_bookings.json()["items"][0]
    assert latest_b["tenant_name"] == "Pref Reviewer"
    assert latest_b["tenant_email"] == "pref.reviewer@example.com"
    assert latest_b["property_title"] == "Indiranagar Quiet Studio PG"
    assert latest_b["duration_days"] == 15
    assert latest_b["guests_count"] == 2
    assert latest_b["owner_name"] == "Landlord User"
    assert latest_b["booked_date"]

    # 11. Accept and Reject synchronization + tenant notifications
    accept_resp = client.patch(
        f"/api/v1/bookings/{latest_b['id']}/status",
        headers=landlord_h,
        json={"status": "confirmed"},
    )
    assert accept_resp.status_code == 200
    assert accept_resp.json()["status"] == "confirmed"

    tenant_bookings = client.get("/api/v1/bookings", headers=pref_tenant)
    assert tenant_bookings.status_code == 200
    assert tenant_bookings.json()["items"][0]["status"] == "confirmed"

    tenant_notifs = client.get("/api/v1/notifications", headers=pref_tenant)
    assert tenant_notifs.status_code == 200
    assert any("Booking Accepted" in n["title"] for n in tenant_notifs.json()["items"])

    second_book = client.post(
        "/api/v1/bookings",
        headers=pref_tenant,
        json={
            "property_id": prop_id,
            "start_date": (today + timedelta(days=20)).isoformat(),
            "end_date": (today + timedelta(days=25)).isoformat(),
            "billing_period": "monthly",
            "guests_count": 1,
        },
    )
    assert second_book.status_code == 201
    second_id = second_book.json()["id"]

    reject_resp = client.patch(
        f"/api/v1/bookings/{second_id}/status",
        headers=landlord_h,
        json={"status": "cancelled"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["status"] == "cancelled"

    tenant_bookings_after = client.get("/api/v1/bookings", headers=pref_tenant).json()["items"]
    rejected_item = next(item for item in tenant_bookings_after if item["id"] == second_id)
    assert rejected_item["status"] == "cancelled"

    tenant_notifs_after = client.get("/api/v1/notifications", headers=pref_tenant).json()["items"]
    assert any("Booking Rejected" in n["title"] for n in tenant_notifs_after)

    # 12. Change (PATCH) and Delete (DELETE) booking synchronization
    edit_book = client.patch(
        f"/api/v1/bookings/{latest_b['id']}",
        headers=pref_tenant,
        json={
            "start_date": (today + timedelta(days=2)).isoformat(),
            "end_date": (today + timedelta(days=12)).isoformat(),
            "guests_count": 1,
        },
    )
    assert edit_book.status_code == 200
    assert edit_book.json()["status"] == "pending"
    assert edit_book.json()["duration_days"] == 10
    assert edit_book.json()["guests_count"] == 1

    del_book = client.delete(f"/api/v1/bookings/{latest_b['id']}", headers=pref_tenant)
    assert del_book.status_code == 200
    assert del_book.json()["deleted"] is True

    remaining_ids = [
        item["id"] for item in client.get("/api/v1/bookings", headers=landlord_h).json()["items"]
    ]
    assert latest_b["id"] not in remaining_ids

    # 13. Landlord profile update (full name, email, phone, address, optional profile photo)
    ll_patch = client.patch(
        "/api/v1/users/me",
        headers=landlord_h,
        json={
            "name": "Updated Landlord",
            "email": "updated.landlord@example.com",
            "phone": "+919988776655",
            "address": "42 Residency Road, Bengaluru 560025",
            "profile_photo": "",
        },
    )
    assert ll_patch.status_code == 200
    ll_me = client.get("/api/v1/users/me", headers=landlord_h)
    assert ll_me.status_code == 200
    assert ll_me.json()["user"]["name"] == "Updated Landlord"
    assert ll_me.json()["user"]["email"] == "updated.landlord@example.com"
    assert ll_me.json()["user"]["phone"] == "+919988776655"
    assert ll_me.json()["profile"]["address"] == "42 Residency Road, Bengaluru 560025"
    assert ll_me.json()["profile"]["profile_photo"] is None

    # 14. Double-booking lock + automatic & manual Property Manager alert to tenant
    third_user = register_and_login(client, "Third Tenant", "third.tenant@example.com", "tenant")
    third_h = {"Authorization": f"Bearer {third_user['access_token']}"}
    first_lock = client.post(
        "/api/v1/bookings",
        headers=pref_tenant,
        json={
            "property_id": prop_id,
            "start_date": (today + timedelta(days=3)).isoformat(),
            "end_date": (today + timedelta(days=8)).isoformat(),
            "billing_period": "monthly",
            "guests_count": 1,
        },
    )
    assert first_lock.status_code == 201

    prop_status = client.get(f"/api/v1/properties/{prop_id}", headers=third_h)
    assert prop_status.status_code == 200
    assert prop_status.json()["is_booked"] is True
    assert prop_status.json()["booked_by_other"] is True

    blocked_attempt = client.post(
        "/api/v1/bookings",
        headers=third_h,
        json={
            "property_id": prop_id,
            "start_date": (today + timedelta(days=10)).isoformat(),
            "end_date": (today + timedelta(days=14)).isoformat(),
            "billing_period": "monthly",
            "guests_count": 1,
        },
    )
    assert blocked_attempt.status_code == 409

    third_notifs = client.get("/api/v1/notifications", headers=third_h).json()["items"]
    assert any("Already Booked Alert" in n["title"] for n in third_notifs)

    mgr_alert = client.post(
        "/api/v1/bookings/send-tenant-alert",
        headers=landlord_h,
        json={
            "property_id": prop_id,
            "tenant_id": third_user["user"]["id"],
            "message": "This room is currently occupied; please select another available room.",
        },
    )
    assert mgr_alert.status_code == 200
    assert mgr_alert.json()["sent"] is True
    third_notifs_after = client.get("/api/v1/notifications", headers=third_h).json()["items"]
    assert any("currently occupied" in n["message"] for n in third_notifs_after)

    # 15. Recurring bills (electricity, water, maintenance) + AI Monitor on login + price change alerts
    elec_bill = client.post(
        "/api/v1/bookings/payments",
        headers=pref_tenant,
        json={
            "property_id": prop_id,
            "charge_type": "electricity",
            "amount": 1450.0,
            "due_date": (today + timedelta(days=3)).isoformat(),
        },
    )
    assert elec_bill.status_code == 201
    assert elec_bill.json()["charge_type"] == "electricity"

    water_bill = client.post(
        "/api/v1/bookings/payments",
        headers=pref_tenant,
        json={
            "property_id": prop_id,
            "charge_type": "water",
            "amount": 450.0,
            "due_date": (today + timedelta(days=4)).isoformat(),
        },
    )
    assert water_bill.status_code == 201

    login_monitor = client.post(
        "/api/v1/auth/login",
        json={"email": "pref.reviewer@example.com", "password": "Password123!"},
    )
    assert login_monitor.status_code == 200
    pref_notifs_login = client.get("/api/v1/notifications", headers=pref_tenant).json()["items"]
    assert any("Electricity" in n["title"] for n in pref_notifs_login)
    assert any("Water" in n["title"] for n in pref_notifs_login)

    paid_res = client.patch(
        f"/api/v1/bookings/payments/{elec_bill.json()['id']}/pay",
        headers=pref_tenant,
    )
    assert paid_res.status_code == 200
    assert paid_res.json()["status"] == "paid"

    # Price change on saved/booked property sends price_change alert
    price_upd = client.patch(
        f"/api/v1/properties/{prop_id}",
        headers=landlord_h,
        json={"prices": [{"amount": 16000, "billing_period": "monthly"}]},
    )
    assert price_upd.status_code == 200
    pref_price_alerts = client.get("/api/v1/notifications", headers=pref_tenant).json()["items"]
    assert any(n["event_type"] == "price_change" for n in pref_price_alerts)
