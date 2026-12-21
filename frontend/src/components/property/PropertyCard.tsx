import { Link } from 'react-router-dom';
import { Heart, MapPin, Star, Users } from 'lucide-react';
import { useSavedProperties } from '../../hooks/useSavedProperties';
import { Property } from '../../types';
import {
  formatCurrency,
  getPrimaryPrice,
  PROPERTY_TYPE_LABELS,
  resolveImageUrl,
} from '../../utils/format';

export function PropertyCard({
  property,
  matchScore,
  explanation,
}: {
  property: Property;
  matchScore?: number;
  explanation?: string;
}) {
  const primary = getPrimaryPrice(property.prices);
  const cover = resolveImageUrl(property.images?.[0]?.url);
  const { savedIds, toggleSave } = useSavedProperties();
  const isSaved = savedIds.has(property.id);

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
      <div className="relative h-48 overflow-hidden bg-slate-100">
        <img
          src={cover}
          alt={property.title}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-800 shadow-sm">
          {PROPERTY_TYPE_LABELS[property.property_type] || property.property_type}
        </span>
        {property.is_booked && (
          <span
            className={`absolute left-3 bottom-3 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm ${
              property.booked_by_me
                ? 'bg-teal-600 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            {property.booked_by_me ? 'Booked by You' : 'Already Booked'}
          </span>
        )}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {matchScore !== undefined && (
            <span className="rounded-full bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white shadow">
              {Math.round(matchScore * 100)}% Match
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleSave(property.id);
            }}
            title={isSaved ? 'Remove from Saved Properties' : 'Save Property'}
            className={`flex h-8 w-8 items-center justify-center rounded-full shadow transition ${
              isSaved
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-white/95 text-slate-600 hover:text-rose-600'
            }`}
          >
            <Heart className={`h-4 w-4 ${isSaved ? 'fill-white' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            to={`/properties/${property.id}`}
            className="text-base font-bold text-slate-900 hover:text-indigo-600 line-clamp-1"
          >
            {property.title}
          </Link>
          <div className="flex items-center gap-1 shrink-0 text-xs font-semibold text-amber-600">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {property.review_count > 0 ? property.avg_rating.toFixed(1) : 'New'}
          </div>
        </div>

        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
          <MapPin className="h-3.5 w-3.5 text-slate-400" />
          {property.locality}, {property.city}
          {property.owner_name ? ` • Host: ${property.owner_name}` : ''}
        </p>

        {explanation && (
          <p className="mt-2 rounded-lg bg-indigo-50/70 px-2.5 py-2 text-xs text-indigo-900 line-clamp-2">
            {explanation}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {property.amenities.slice(0, 4).map((am) => (
            <span
              key={am}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
            >
              {am}
            </span>
          ))}
        </div>

        <div className="mt-auto pt-4 flex items-center justify-between border-t border-slate-100">
          <div>
            {primary ? (
              <div className="text-sm font-bold text-slate-900">
                {formatCurrency(primary.amount, primary.currency)}
                <span className="text-xs font-normal text-slate-500">
                  {' '}
                  / {primary.billing_period}
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-400">Contact for pricing</span>
            )}
            {primary && primary.deposit_amount > 0 && (
              <p className="text-[11px] text-slate-400">
                Deposit: {formatCurrency(primary.deposit_amount, primary.currency)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <Users className="h-3.5 w-3.5" /> {property.capacity}
            </span>
            <Link
              to={`/properties/${property.id}`}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-600"
            >
              View
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
