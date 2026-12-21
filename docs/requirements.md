# System Requirements

## 1. Functional Scope
The Personalized Rental Matching Platform supports five accommodation categories:
- `house` (long-term houses/apartments)
- `hotel` (nightly/short-stay hospitality)
- `resort` (leisure & vacation properties)
- `pg` (paying guest accommodations with shared/single rooms)
- `hostel` (student/backpacker shared dorms and private rooms)

## 2. User Roles & Permissions Matrix
| Capability | Guest | Tenant | Landlord | Property Manager | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Browse published listings & locality data | Yes | Yes | Yes | Yes | Yes |
| Natural-language AI match & GA optimization | Yes | Yes | Yes | Yes | Yes |
| Save searches, enquiries, draft negotiations | Yes | Yes | No | No | No |
| Book stays, pay schedules, submit reviews | No | Yes | No | No | No |
| Submit & track maintenance tickets | No | Yes | View/Manage | View/Manage | View/Manage |
| Create/edit/submit own property listings | No | No | Yes | Assigned | All |
| Moderate/verify/reject listings & users | No | No | No | No | Yes |

## 3. Non-Functional & Safeguard Requirements
- **Security:** Argon2/bcrypt password hashing, short-lived JWT access tokens, rotating refresh tokens, server-side RBAC on every endpoint.
- **No Unapproved AI Side Effects:** AI agents never publish listings, approve tenants, execute SQL directly, alter prices, debit accounts, or send messages automatically.
- **Grounded Responses:** Every recommendation and negotiation draft cites verified listing prices, deposits, taxes, utilities, amenities, and availability timestamps.
- **Safety:** Emergency keywords (fire, gas leak, electrical hazard, medical, security) in maintenance tickets bypass AI suppression and surface immediate emergency guidance.
