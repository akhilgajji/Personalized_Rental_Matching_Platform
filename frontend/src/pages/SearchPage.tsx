import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Filter, Map as MapIcon, LayoutGrid } from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { PropertyCard } from '../components/property/PropertyCard';
import { InteractiveMap } from '../components/property/InteractiveMap';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';

export function SearchPage() {
  const [searchParams] = useSearchParams();
  const [propertyType, setPropertyType] = useState(searchParams.get('type') || '');
  const [city, setCity] = useState('');
  const [q, setQ] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [amenity, setAmenity] = useState('');
  const [showMap, setShowMap] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['search-properties', propertyType, city, q, maxPrice, billingPeriod, amenity],
    queryFn: () =>
      rentalApi.listProperties({
        property_type: propertyType || undefined,
        city: city || undefined,
        q: q || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        billing_period: billingPeriod,
        amenity: amenity || undefined,
      }),
  });

  const items = data?.items || [];
  const mapCenter = items[0]
    ? { lat: items[0].latitude, lon: items[0].longitude }
    : { lat: 12.9716, lon: 77.5946 };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Advanced Property Search</h1>
          <p className="text-sm text-slate-500">Filter across Houses, Hotels, Resorts, PGs, and Hostels.</p>
        </div>
        <button
          onClick={() => setShowMap((s) => !s)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {showMap ? <LayoutGrid className="h-4 w-4" /> : <MapIcon className="h-4 w-4" />}
          {showMap ? 'Show Grid Only' : 'Show Interactive Map'}
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm mb-6">
        <div className="flex items-center gap-2 text-xs font-bold uppercase text-slate-500 mb-3">
          <Filter className="h-3.5 w-3.5" /> Search Filters
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="text"
            placeholder="Keyword / locality..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={propertyType}
            onChange={(e) => setPropertyType(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Types</option>
            <option value="house">House / Flat</option>
            <option value="pg">PG Accommodation</option>
            <option value="hostel">Hostel</option>
            <option value="hotel">Hotel</option>
            <option value="resort">Resort</option>
          </select>
          <input
            type="text"
            placeholder="City (e.g. Bengaluru)"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={billingPeriod}
            onChange={(e) => setBillingPeriod(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly</option>
            <option value="nightly">Nightly</option>
          </select>
          <input
            type="number"
            placeholder="Max Budget"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Amenity (e.g. Wi-Fi)"
            value={amenity}
            onChange={(e) => setAmenity(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {showMap && items.length > 0 && (
        <div className="mb-6">
          <InteractiveMap
            centerLat={mapCenter.lat}
            centerLon={mapCenter.lon}
            heightClass="h-96"
            markers={items.map((p) => ({
              lat: p.latitude,
              lon: p.longitude,
              title: p.title,
              subtitle: `${p.property_type.toUpperCase()} • ${p.locality}, ${p.city}`,
            }))}
          />
        </div>
      )}

      {isLoading && <LoadingState message="Searching listings..." />}
      {isError && <ErrorState onRetry={() => refetch()} />}
      {!isLoading && !isError && items.length === 0 && <EmptyState />}

      {items.length > 0 && (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((prop) => (
            <PropertyCard key={prop.id} property={prop} />
          ))}
        </div>
      )}
    </div>
  );
}
