import { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapMarkerPoint {
  lat: number;
  lon: number;
  title: string;
  subtitle?: string;
  color?: string;
}

export function InteractiveMap({
  centerLat,
  centerLon,
  markers,
  heightClass = 'h-80',
}: {
  centerLat: number;
  centerLon: number;
  markers: MapMarkerPoint[];
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current).setView([centerLat, centerLon], 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapRef.current);
    } else {
      mapRef.current.setView([centerLat, centerLon], 13);
    }

    const map = mapRef.current;
    const layerGroup = L.layerGroup().addTo(map);

    markers.forEach((m) => {
      L.circleMarker([m.lat, m.lon], {
        radius: 8,
        color: m.color || '#4f46e5',
        fillColor: m.color || '#4f46e5',
        fillOpacity: 0.85,
        weight: 2,
      })
        .bindPopup(
          `<div style="font-size:12px"><strong>${m.title}</strong>${
            m.subtitle ? `<br/><span>${m.subtitle}</span>` : ''
          }</div>`
        )
        .addTo(layerGroup);
    });

    return () => {
      layerGroup.remove();
    };
  }, [centerLat, centerLon, markers]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return <div ref={containerRef} className={`w-full rounded-xl border border-slate-200 z-0 ${heightClass}`} />;
}
