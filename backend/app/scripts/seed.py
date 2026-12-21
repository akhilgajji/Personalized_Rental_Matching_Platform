import json
from datetime import date, timedelta
from pathlib import Path

from app.core.security import hash_password
from app.database.models import (
    AgreementRecord,
    Amenity,
    AvailabilityPeriod,
    Booking,
    MaintenanceTicket,
    Notification,
    NotificationPreference,
    PaymentSchedule,
    Property,
    PropertyAmenity,
    PropertyImage,
    PropertyPrice,
    Review,
    ReviewDimension,
    ReviewSummaryVersion,
    Role,
    SavedPreference,
    SavedSearch,
    TicketHistory,
    User,
    UserProfile,
)
from app.database.session import SessionLocal


def _find_sample_properties_path() -> Path:
    candidates = [
        Path("/app/data/sample_properties/properties.json"),
        Path(__file__).resolve().parents[3] / "data" / "sample_properties" / "properties.json",
    ]
    for path in candidates:
        if path.exists():
            return path
    raise FileNotFoundError("Could not locate data/sample_properties/properties.json")


def seed() -> None:
    db = SessionLocal()
    try:
        # 1. Roles
        role_defs = [
            ("guest", "Browse, search, enquire"),
            ("tenant", "Browse, book, review, submit maintenance"),
            ("landlord", "Create and manage property listings"),
            ("property_manager", "Manage assigned properties and maintenance"),
            ("admin", "Moderate listings, users, and audit logs"),
        ]
        for rname, rdesc in role_defs:
            if not db.query(Role).filter(Role.name == rname).first():
                db.add(Role(name=rname, description=rdesc))

        # 2. Demo Users
        users_spec = [
            ("Aarav Tenant", "tenant@rentmatch.dev", "+919800000001", "TenantPass123!", "tenant"),
            ("Priya Guest", "guest@rentmatch.dev", "+919800000002", "GuestPass123!", "guest"),
            ("Vikram Landlord", "landlord@rentmatch.dev", "+919800000003", "LandlordPass123!", "landlord"),
            ("Meera Manager", "manager@rentmatch.dev", "+919800000004", "ManagerPass123!", "property_manager"),
            ("Admin Governance", "admin@rentmatch.dev", "+919800000005", "AdminPass123!", "admin"),
        ]
        users_map = {}
        for name, email, phone, pwd, role in users_spec:
            u = db.query(User).filter(User.email == email).first()
            if not u:
                u = User(
                    name=name,
                    email=email,
                    phone=phone,
                    password_hash=hash_password(pwd),
                    role=role,
                    status="active",
                )
                db.add(u)
                db.flush()
                db.add(UserProfile(user_id=u.id, city="Bengaluru", occupation=role.replace("_", " ").title()))
                db.add(
                    SavedPreference(
                        user_id=u.id,
                        preferred_location="Koramangala",
                        budget_max=20000.0,
                        preferred_types=["pg", "house"],
                        preferred_amenities=["Wi-Fi", "Power Backup"],
                    )
                )
                db.add(NotificationPreference(user_id=u.id))
            users_map[role] = u

        db.flush()

        # Skip property seeding if already seeded
        if db.query(Property).count() > 0:
            db.commit()
            print("Database already seeded.")
            return

        landlord = users_map["landlord"]
        manager = users_map["property_manager"]
        tenant = users_map["tenant"]
        guest = users_map["guest"]

        # 3. Sample Properties across all 5 accommodation types
        sample_path = _find_sample_properties_path()
        items = json.loads(sample_path.read_text(encoding="utf-8"))
        today = date.today()

        created_props = []
        for idx, item in enumerate(items):
            owner = landlord
            prop = Property(
                owner_id=owner.id,
                title=item["title"],
                description=item["description"],
                property_type=item["property_type"],
                address=item["address"],
                city=item["city"],
                locality=item["locality"],
                latitude=item["latitude"],
                longitude=item["longitude"],
                capacity=item["capacity"],
                bedrooms=item["bedrooms"],
                bathrooms=item["bathrooms"],
                house_rules=item["house_rules"],
                lifestyle_tags=item["lifestyle_tags"],
                status="published",
            )
            db.add(prop)
            db.flush()

            for p in item["prices"]:
                db.add(PropertyPrice(property_id=prop.id, **p))

            db.add(
                PropertyImage(
                    property_id=prop.id,
                    storage_key=item["image_url"],
                    image_type="cover",
                    caption=f"{item['title']} Exterior",
                )
            )
            gallery_rooms = [
                ("living_room", "Living Room", "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=900&q=80"),
                ("kitchen", "Modern Kitchen", "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=900&q=80"),
                ("bedroom", "Bedroom", "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=900&q=80"),
                ("garden", "Garden & Courtyard", "https://images.unsplash.com/photo-1558036117-15d82a90b9b1?auto=format&fit=crop&w=900&q=80"),
            ]
            for rtype, rcap, rurl in gallery_rooms:
                db.add(
                    PropertyImage(
                        property_id=prop.id,
                        storage_key=rurl,
                        image_type=rtype,
                        caption=rcap,
                    )
                )
            db.add(
                AvailabilityPeriod(
                    property_id=prop.id,
                    start_date=today - timedelta(days=30),
                    end_date=today + timedelta(days=365),
                    availability_status="available",
                )
            )
            for am_name in item["amenities"]:
                am = db.query(Amenity).filter(Amenity.name.ilike(am_name)).first()
                if not am:
                    am = Amenity(name=am_name, category="general")
                    db.add(am)
                    db.flush()
                db.add(PropertyAmenity(property_id=prop.id, amenity_id=am.id))

            created_props.append(prop)

        # Add one pending_review listing for Admin Moderation demo
        pending_prop = Property(
            owner_id=landlord.id,
            title="Whitefield Courtyard 2BHK (Pending Verification)",
            description="Newly listed 2BHK apartment near Whitefield Metro station awaiting admin verification.",
            property_type="house",
            address="ITPL Main Road, Whitefield",
            city="Bengaluru",
            locality="Whitefield",
            latitude=12.9760,
            longitude=77.7290,
            capacity=4,
            bedrooms=2,
            bathrooms=2,
            house_rules=["Family or professionals preferred"],
            lifestyle_tags=["quiet", "near metro"],
            status="pending_review",
        )
        db.add(pending_prop)
        db.flush()
        db.add(
            PropertyPrice(
                property_id=pending_prop.id,
                amount=28000,
                currency="INR",
                billing_period="monthly",
                deposit_amount=60000,
            )
        )
        db.add(
            AvailabilityPeriod(
                property_id=pending_prop.id,
                start_date=today,
                end_date=today + timedelta(days=180),
                availability_status="available",
            )
        )

        # 4. Completed Bookings + Verified Reviews + AI Summary on top properties
        for p_idx in range(min(3, len(created_props))):
            prop = created_props[p_idx]
            b1 = Booking(
                user_id=tenant.id,
                property_id=prop.id,
                start_date=today - timedelta(days=120),
                end_date=today - timedelta(days=30),
                status="completed",
                quoted_price=prop.prices[0].amount,
                billing_period=prop.prices[0].billing_period,
                guests_count=1,
            )
            b2 = Booking(
                user_id=guest.id,
                property_id=prop.id,
                start_date=today - timedelta(days=90),
                end_date=today - timedelta(days=15),
                status="completed",
                quoted_price=prop.prices[0].amount,
                billing_period=prop.prices[0].billing_period,
                guests_count=1,
            )
            db.add_all([b1, b2])
            db.flush()

            r1 = Review(
                property_id=prop.id,
                user_id=tenant.id,
                booking_id=b1.id,
                overall_rating=4.6,
                review_text="Fast Wi-Fi, responsive host, and super convenient transit access.",
                status="published",
            )
            r2 = Review(
                property_id=prop.id,
                user_id=guest.id,
                booking_id=b2.id,
                overall_rating=4.4,
                review_text="Clean rooms and accurate pricing with transparent utility billing.",
                status="published",
            )
            db.add_all([r1, r2])
            db.flush()

            db.add_all(
                [
                    ReviewDimension(
                        review_id=r1.id, cleanliness=4.7, maintenance=4.5, amenities=4.6, communication=4.8, location=4.7
                    ),
                    ReviewDimension(
                        review_id=r2.id, cleanliness=4.5, maintenance=4.2, amenities=4.4, communication=4.6, location=4.5
                    ),
                ]
            )
            prop.avg_rating = 4.5
            prop.review_count = 2
            db.add(
                ReviewSummaryVersion(
                    property_id=prop.id,
                    summary_text=f"Based on 2 verified stays, guests rated {prop.title} 4.5/5 overall. Highlights: Strong cleanliness (4.6/5), Strong communication (4.7/5), Strong location (4.6/5).",
                    positive_themes=["Strong cleanliness (4.6/5)", "Strong communication (4.7/5)", "Strong location (4.6/5)"],
                    negative_themes=[],
                    review_count=2,
                    source_review_ids=[r1.id, r2.id],
                    period_label=f"{(today - timedelta(days=90)).isoformat()} to {today.isoformat()}",
                    model_version="review-analyzer-v1",
                )
            )

        # 5. Active booking + agreement + upcoming payment schedules for Tenant
        active_prop = created_props[1]
        active_booking = Booking(
            user_id=tenant.id,
            property_id=active_prop.id,
            start_date=today - timedelta(days=25),
            end_date=today + timedelta(days=20),
            status="active",
            quoted_price=active_prop.prices[0].amount,
            billing_period="monthly",
            guests_count=1,
        )
        db.add(active_booking)
        db.flush()
        db.add(
            AgreementRecord(
                booking_id=active_booking.id,
                user_id=tenant.id,
                property_id=active_prop.id,
                start_date=active_booking.start_date,
                expiry_date=active_booking.end_date,
                monthly_rent=active_booking.quoted_price,
                deposit_held=active_prop.prices[0].deposit_amount,
                status="active",
            )
        )
        db.add_all(
            [
                PaymentSchedule(
                    user_id=tenant.id,
                    property_id=active_prop.id,
                    booking_id=active_booking.id,
                    charge_type="rent",
                    amount=active_prop.prices[0].amount,
                    due_date=today + timedelta(days=4),
                    status="due",
                ),
                PaymentSchedule(
                    user_id=tenant.id,
                    property_id=active_prop.id,
                    booking_id=active_booking.id,
                    charge_type="electricity",
                    amount=950.0,
                    due_date=today + timedelta(days=6),
                    status="upcoming",
                ),
            ]
        )

        # 6. Sample Saved Search, Maintenance Ticket, and Notifications
        db.add(
            SavedSearch(
                user_id=tenant.id,
                name="Koramangala / HSR PG under 16k",
                search_json={"location_query": "Bengaluru", "budget_max": 16000, "property_types": ["pg", "hostel"]},
                alert_enabled=True,
            )
        )

        ticket = MaintenanceTicket(
            property_id=active_prop.id,
            reporter_id=tenant.id,
            room_unit="Room 304",
            category="plumbing",
            priority="medium",
            ai_suggested_category="plumbing",
            ai_suggested_priority="medium",
            emergency_flag=False,
            title="Bathroom tap slow drip",
            description="The cold-water mixer tap in Room 304 has a steady drip since yesterday evening.",
            contact_preference="in_app",
            status="acknowledged",
        )
        db.add(ticket)
        db.flush()
        db.add(
            TicketHistory(
                ticket_id=ticket.id,
                actor_id=landlord.id,
                old_status="submitted",
                new_status="acknowledged",
                note="Plumber scheduled for tomorrow morning slot.",
            )
        )
        db.add(
            Notification(
                user_id=tenant.id,
                event_type="rent_bill_reminder",
                channel="in_app",
                title="Upcoming Rent Payment Reminder",
                message=f"Reminder: Monthly rent of INR {active_prop.prices[0].amount:,.0f} is due on {(today + timedelta(days=4)).isoformat()}.",
                payload={"property_id": active_prop.id},
            )
        )

        db.commit()
        print("Seed completed successfully with 12+ published listings across all 5 types!")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
