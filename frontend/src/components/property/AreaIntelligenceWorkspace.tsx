import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Compass, GraduationCap, Hospital, MapPin, Train, Utensils } from 'lucide-react';
import { rentalApi } from '../../services/rentalApi';
import { InteractiveMap } from './InteractiveMap';
import { EmptyState, LoadingState } from '../common/StateViews';

const CATEGORIES = [
  { id: '', label: 'All Facilities', icon: Compass },
  { id: 'college', label: 'Colleges', icon: GraduationCap },
  { id: 'hospital', label: 'Hospitals', icon: Hospital },
  { id: 'transit', label: 'Transit', icon: Train },
  { id: 'restaurant', label: 'Restaurants', icon: Utensils },
];

export function AreaIntelligenceWorkspace() {
  const propsQ = useQuery({
    queryKey: ['area-intel-properties'],
    queryFn: () => rentalApi.listProperties({ page_size: 100 }),
  });

  const props = propsQ.data?.items || [];
  const [selectedId, setSelectedId] = useState<number>(0);
  const [category, setCategory] = useState('');

  useEffect(() => {
    if (!selectedId && props.length > 0) {
      setSelectedId(props[0].id);
    }
  }, [props, selectedId]);

  const activeProp = props.find((p) => p.id === selectedId) || props[0];
  const propertyId = activeProp?.id || 0;

  const nearbyQ = useQuery({
    queryKey: ['area-nearby', propertyId, category],
    queryFn: () => rentalApi.getNearbyPlaces(propertyId, category || undefined, 12),
    enabled: !!propertyId,
  });

  const summaryQ = useQuery({
    queryKey: ['area-summary', propertyId],
    queryFn: () => rentalApi.getAreaSummary(propertyId),
    enabled: !!propertyId,
  });

  if (propsQ.isLoading) return <LoadingState message="Loading area intelligence..." />;
  if (!activeProp) {
    return (
      <EmptyState
        title="No published properties available"
        description="Area intelligence maps appear once verified properties are published."
      />
    );
  }

  const nearby = nearbyQ.data?.items || [];
  const markers = [
    {
      lat: activeProp.latitude,
      lon: activeProp.longitude,
      title: activeProp.title,
      subtitle: `${activeProp.locality}, ${activeProp.city}`,
      color: '#0D9488',
    },
    ...nearby.map((n) => ({
      lat: n.latitude,
      lon: n.longitude,
      title: n.name,
      subtitle: `${n.category.toUpperCase()} • ${n.distance_km} km (${n.estimated_walk_min}m walk)`,
      color: '#0284C7',
    })),
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Inspect Neighborhood For Property
            </label>
            <select
              value={propertyId}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
            >
              {props.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} — {p.locality}, {p.city} ({p.property_type.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
          <Link
            to={`/properties/${activeProp.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700"
          >
            <Building2 className="h-4 w-4" /> Open Property Page
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                  active
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {cat.label}
              </button>
            );
          })}
        </div>

        {summaryQ.data && (
          <div className="rounded-xl border border-teal-100 bg-teal-50/60 p-4 text-xs text-teal-950 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-teal-600" /> AI Locality Summary — {summaryQ.data.locality}, {summaryQ.data.city}
            </p>
            <p className="leading-relaxed text-slate-700">{summaryQ.data.summary}</p>
          </div>
        )}

        <InteractiveMap
          centerLat={activeProp.latitude}
          centerLon={activeProp.longitude}
          markers={markers}
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {nearby.map((place, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-slate-900 truncate">{place.name}</p>
                <p className="text-[11px] uppercase text-slate-500 mt-0.5">
                  {place.category} • {place.source}
                </p>
              </div>
              <div className="text-right shrink-0 ml-3">
                <p className="font-extrabold text-teal-700">{place.distance_km} km</p>
                <p className="text-[11px] text-slate-500">
                  {place.estimated_walk_min}m walk • {place.estimated_drive_min}m drive
                </p>
              </div>
            </div>
          ))}
          {nearby.length === 0 && (
            <p className="text-xs text-slate-500 col-span-full">
              No nearby places found for this filter.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
