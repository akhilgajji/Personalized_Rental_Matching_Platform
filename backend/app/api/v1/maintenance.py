from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.agents.workflows import triage_maintenance_ticket
from app.core.permissions import UserRole, get_current_user, require_roles
from app.database.models import (
    MaintenanceTicket,
    Property,
    TicketAssignment,
    TicketAttachment,
    TicketComment,
    TicketHistory,
    User,
)
from app.database.session import get_db
from app.schemas.dto import (
    TicketCommentRequest,
    TicketCreateRequest,
    TicketUpdateRequest,
)
from app.services.helpers import (
    create_notification_idempotent,
    save_validated_image,
)

router = APIRouter(prefix="/maintenance", tags=["Maintenance & Complaints"])


def _serialize_ticket(t: MaintenanceTicket, db: Session) -> dict:
    prop = db.get(Property, t.property_id)
    reporter = db.get(User, t.reporter_id)
    return {
        "id": t.id,
        "property_id": t.property_id,
        "property_title": prop.title if prop else "Property",
        "reporter_id": t.reporter_id,
        "reporter_name": reporter.name if reporter else "Resident",
        "room_unit": t.room_unit,
        "category": t.category,
        "priority": t.priority,
        "ai_suggested_category": t.ai_suggested_category,
        "ai_suggested_priority": t.ai_suggested_priority,
        "emergency_flag": t.emergency_flag,
        "title": t.title,
        "description": t.description,
        "contact_preference": t.contact_preference,
        "status": t.status,
        "resolution_notes": t.resolution_notes,
        "attachments": [
            {"id": a.id, "url": f"/uploads/{Path(a.storage_key).name}"}
            for a in t.attachments
        ],
        "assignments": [
            {
                "id": asg.id,
                "assignee_name": asg.assignee_name,
                "assignee_role": asg.assignee_role,
                "assigned_at": asg.assigned_at.isoformat(),
            }
            for asg in t.assignments
        ],
        "comments": [
            {
                "id": c.id,
                "author_id": c.author_id,
                "comment_text": c.comment_text,
                "created_at": c.created_at.isoformat(),
            }
            for c in t.comments
        ],
        "history": [
            {
                "id": h.id,
                "old_status": h.old_status,
                "new_status": h.new_status,
                "note": h.note,
                "created_at": h.created_at.isoformat(),
            }
            for h in t.history
        ],
        "created_at": t.created_at.isoformat(),
        "updated_at": t.updated_at.isoformat(),
    }


@router.post("/tickets", status_code=status.HTTP_201_CREATED)
def create_ticket(
    payload: TicketCreateRequest,
    current_user: User = Depends(require_roles(UserRole.TENANT, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    prop = db.get(Property, payload.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found.")

    triage = triage_maintenance_ticket(payload.title, payload.description, payload.category)

    ticket = MaintenanceTicket(
        property_id=prop.id,
        reporter_id=current_user.id,
        room_unit=payload.room_unit,
        category=payload.category if payload.category != "other" else triage.suggested_category,
        priority=triage.suggested_priority,
        ai_suggested_category=triage.suggested_category,
        ai_suggested_priority=triage.suggested_priority,
        emergency_flag=triage.emergency_flag,
        title=payload.title.strip(),
        description=payload.description.strip(),
        contact_preference=payload.contact_preference,
        status="submitted",
    )
    db.add(ticket)
    db.flush()

    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            actor_id=current_user.id,
            old_status=None,
            new_status="submitted",
            note=triage.triage_rationale,
        )
    )

    create_notification_idempotent(
        db=db,
        user_id=prop.owner_id,
        event_type="maintenance_update",
        title=f"[{'EMERGENCY' if triage.emergency_flag else triage.suggested_priority.upper()}] Maintenance ticket #{ticket.id}",
        message=f"{prop.title}: {ticket.title}",
        idempotency_key=f"ticket_created:{ticket.id}:owner:{prop.owner_id}",
        payload={"ticket_id": ticket.id, "property_id": prop.id},
    )
    db.commit()
    db.refresh(ticket)
    return {
        "ticket": _serialize_ticket(ticket, db),
        "triage": triage.model_dump(),
    }


@router.get("/tickets")
def list_tickets(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(MaintenanceTicket).options(
        joinedload(MaintenanceTicket.attachments),
        joinedload(MaintenanceTicket.assignments),
        joinedload(MaintenanceTicket.comments),
        joinedload(MaintenanceTicket.history),
    )

    if current_user.role in (UserRole.LANDLORD.value, UserRole.PROPERTY_MANAGER.value):
        owned_ids = [
            p.id for p in db.query(Property.id).filter(Property.owner_id == current_user.id).all()
        ]
        if not owned_ids:
            return {"items": []}
        query = query.filter(MaintenanceTicket.property_id.in_(owned_ids))
    elif current_user.role != UserRole.ADMIN.value:
        query = query.filter(MaintenanceTicket.reporter_id == current_user.id)

    if status_filter:
        query = query.filter(MaintenanceTicket.status == status_filter)
    if priority:
        query = query.filter(MaintenanceTicket.priority == priority)

    rows = query.order_by(
        MaintenanceTicket.emergency_flag.desc(),
        MaintenanceTicket.created_at.desc(),
    ).all()
    return {"items": [_serialize_ticket(t, db) for t in rows]}


@router.patch("/tickets/{ticket_id}")
def update_ticket(
    ticket_id: int,
    payload: TicketUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket = db.get(MaintenanceTicket, ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    prop = db.get(Property, ticket.property_id)

    is_owner = prop and prop.owner_id == current_user.id
    is_admin = current_user.role == UserRole.ADMIN.value
    is_reporter = ticket.reporter_id == current_user.id

    # Tenant can only reopen a resolved/closed ticket with a reason
    if is_reporter and not (is_owner or is_admin):
        if payload.status == "submitted" and ticket.status in ("resolved", "closed"):
            if not payload.note or len(payload.note.strip()) < 5:
                raise HTTPException(status_code=400, detail="Reopening requires a clear reason note.")
        else:
            raise HTTPException(status_code=403, detail="Only managers or admins can update ticket workflow status.")

    old_status = ticket.status
    if payload.status and payload.status != old_status:
        ticket.status = payload.status
        db.add(
            TicketHistory(
                ticket_id=ticket.id,
                actor_id=current_user.id,
                old_status=old_status,
                new_status=payload.status,
                note=payload.note or f"Status updated to {payload.status}",
            )
        )

    if payload.priority and (is_owner or is_admin):
        ticket.priority = payload.priority
    if payload.resolution_notes is not None and (is_owner or is_admin):
        ticket.resolution_notes = payload.resolution_notes
    if payload.assignee_name and (is_owner or is_admin):
        db.add(
            TicketAssignment(
                ticket_id=ticket.id,
                assignee_name=payload.assignee_name.strip(),
                assigned_by_id=current_user.id,
            )
        )
        if ticket.status in ("submitted", "acknowledged"):
            prev = ticket.status
            ticket.status = "assigned"
            db.add(
                TicketHistory(
                    ticket_id=ticket.id,
                    actor_id=current_user.id,
                    old_status=prev,
                    new_status="assigned",
                    note=f"Assigned to {payload.assignee_name.strip()}",
                )
            )

    notify_user_id = ticket.reporter_id if (is_owner or is_admin) else (prop.owner_id if prop else None)
    if notify_user_id:
        create_notification_idempotent(
            db=db,
            user_id=notify_user_id,
            event_type="maintenance_update",
            title=f"Maintenance ticket #{ticket.id} is {ticket.status}",
            message=payload.note or f"Ticket '{ticket.title}' updated to {ticket.status}.",
            idempotency_key=f"ticket_update:{ticket.id}:{ticket.status}:{len(ticket.history)}",
            payload={"ticket_id": ticket.id},
        )

    db.commit()
    db.refresh(ticket)
    return _serialize_ticket(ticket, db)


@router.post("/tickets/{ticket_id}/comments", status_code=201)
def add_ticket_comment(
    ticket_id: int,
    payload: TicketCommentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket = db.get(MaintenanceTicket, ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    prop = db.get(Property, ticket.property_id)
    allowed = (
        ticket.reporter_id == current_user.id
        or (prop and prop.owner_id == current_user.id)
        or current_user.role == UserRole.ADMIN.value
    )
    if not allowed:
        raise HTTPException(status_code=403, detail="Access denied to this property ticket.")

    comment = TicketComment(
        ticket_id=ticket.id,
        author_id=current_user.id,
        comment_text=payload.comment_text.strip(),
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return {"id": comment.id, "comment_text": comment.comment_text}


@router.post("/tickets/{ticket_id}/attachments", status_code=201)
async def upload_ticket_attachment(
    ticket_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ticket = db.get(MaintenanceTicket, ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    if ticket.reporter_id != current_user.id and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only the ticket reporter or admin can upload evidence.")

    key = await save_validated_image(file, prefix=f"ticket_{ticket_id}")
    att = TicketAttachment(ticket_id=ticket.id, storage_key=key)
    db.add(att)
    db.commit()
    return {"id": att.id, "url": f"/uploads/{key}"}
