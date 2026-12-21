import math
from typing import Optional
from sqlalchemy import func
from sqlalchemy.orm import Session


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance between two WGS84 points in kilometers."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 3)


def is_postgres_session(db: Session) -> bool:
    return db.bind is not None and db.bind.dialect.name == "postgresql"


def postgis_distance_expr(lat_col, lon_col, target_lat: float, target_lon: float):
    """PostGIS geography distance in meters between property coordinates and target."""
    prop_point = func.ST_SetSRID(func.ST_MakePoint(lon_col, lat_col), 4326)
    target_point = func.ST_SetSRID(func.ST_MakePoint(target_lon, target_lat), 4326)
    return func.ST_Distance(prop_point, target_point, True)
