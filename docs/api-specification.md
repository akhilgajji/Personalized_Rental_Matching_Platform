# REST API Specification (`/api/v1`)

Interactive OpenAPI documentation is automatically served at `/docs` and `/redoc`.

## Endpoints Summary
- **Auth (`/api/v1/auth`):** `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`
- **Profiles (`/api/v1/users`):** `GET /me`, `PATCH /me`, `PUT /me/preferences`, `POST /me/preferences/extract` (Profile Assistant)
- **Listings (`/api/v1/properties`):** `GET /`, `POST /`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}`, `POST /{id}/submit`, `POST /{id}/images`, `POST /{id}/quality-check`
- **Matching (`/api/v1/matches`):** `POST /`, `GET /{run_id}`, `POST /saved-searches`, `GET /saved-searches`
- **Recommendations & Negotiation (`/api/v1/recommendations`):** `POST /explain`, `POST /compare`, `POST /negotiations/draft`, `POST /negotiations/send`
- **Location Intelligence (`/api/v1/properties/{id}`):** `GET /nearby`, `GET /area-summary`
- **Bookings & Enquiries (`/api/v1/bookings`):** `POST /enquiries`, `GET /enquiries`, `POST /`, `GET /`, `PATCH /{id}/status`, `GET /payments`, `GET /agreements`
- **Reviews (`/api/v1/properties/{id}/reviews`):** `GET /`, `POST /`, `GET /summary`, `POST /{review_id}/response`, `POST /{review_id}/report`
- **Maintenance (`/api/v1/maintenance`):** `POST /tickets`, `GET /tickets`, `GET /tickets/{id}`, `PATCH /tickets/{id}`, `POST /tickets/{id}/comments`, `POST /tickets/{id}/attachments`
- **Notifications (`/api/v1/notifications`):** `GET /`, `PATCH /{id}/read`, `GET /preferences`, `PATCH /preferences`
- **Admin (`/api/v1/admin`):** `GET /properties/pending`, `POST /properties/{id}/moderate`, `GET /users`, `PATCH /users/{id}/status`, `GET /audit-logs`, `GET /reports`
