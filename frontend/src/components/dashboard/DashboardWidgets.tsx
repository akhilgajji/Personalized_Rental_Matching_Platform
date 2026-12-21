import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Heart, LucideIcon, MapPin, Star, TrendingUp } from 'lucide-react';
import { Property } from '../../types';
import { formatCurrency, PROPERTY_TYPE_LABELS, resolveImageUrl } from '../../utils/format';

export function WelcomeHeroBanner({
  heading,
  description,
  primaryCtaLabel,
  primaryCtaTo,
  secondaryCtaLabel,
  secondaryCtaTo,
}: {
  heading: string;
  description: string;
  primaryCtaLabel: string;
  primaryCtaTo: string;
  secondaryCtaLabel?: string;
  secondaryCtaTo?: string;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-cyan-100 bg-gradient-to-r from-[#F0F9FF] via-[#E6F7FA] to-[#CCFBF1]/70 p-7 sm:p-9 shadow-2xs">
      <div className="relative z-10 max-w-2xl space-y-3.5">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          {heading}
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{description}</p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            to={primaryCtaTo}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700"
          >
            {primaryCtaLabel} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          {secondaryCtaLabel && secondaryCtaTo && (
            <Link
              to={secondaryCtaTo}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-teal-300 hover:text-teal-700"
            >
              {secondaryCtaLabel}
            </Link>
          )}
        </div>
      </div>

      {/* Decorative Skyline SVG matching reference banner */}
      <svg
        viewBox="0 0 360 150"
        className="pointer-events-none hidden md:block absolute right-0 bottom-0 h-full w-72 text-teal-800/80"
        fill="none"
      >
        <defs>
          <linearGradient id="skylineWave" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0D9488" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0284C7" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <path d="M40 150 C130 130, 210 70, 360 10 L360 150 Z" fill="url(#skylineWave)" />
        <rect x="135" y="65" width="22" height="75" rx="2" fill="#0F766E" fillOpacity="0.85" />
        <rect x="163" y="45" width="26" height="95" rx="2" fill="#0E7490" fillOpacity="0.9" />
        <rect x="195" y="25" width="28" height="115" rx="2" fill="#0369A1" fillOpacity="0.95" />
        <rect x="229" y="55" width="24" height="85" rx="2" fill="#155E75" fillOpacity="0.9" />
        <rect x="259" y="75" width="20" height="65" rx="2" fill="#0F766E" fillOpacity="0.85" />
        <rect x="202" y="34" width="4" height="6" fill="#E0F2FE" />
        <rect x="210" y="34" width="4" height="6" fill="#E0F2FE" />
        <rect x="202" y="46" width="4" height="6" fill="#E0F2FE" />
        <rect x="210" y="46" width="4" height="6" fill="#E0F2FE" />
        <rect x="170" y="54" width="4" height="6" fill="#CCFBF1" />
        <rect x="178" y="54" width="4" height="6" fill="#CCFBF1" />
        <circle cx="115" cy="126" r="10" fill="#14B8A6" fillOpacity="0.55" />
        <circle cx="295" cy="122" r="12" fill="#0D9488" fillOpacity="0.7" />
      </svg>
    </section>
  );
}

export function KpiStatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'teal',
  to,
}: {
  label: string;
  value: number | string;
  subtext: string;
  icon: LucideIcon;
  tone?: 'teal' | 'rose' | 'amber' | 'indigo';
  to: string;
}) {
  const toneClasses: Record<string, string> = {
    teal: 'bg-teal-50 text-teal-600 border-teal-100',
    rose: 'bg-rose-50 text-rose-500 border-rose-100',
    amber: 'bg-amber-50 text-amber-500 border-amber-100',
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  };

  return (
    <Link
      to={to}
      className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition hover:border-teal-300 hover:shadow-sm"
    >
      <div className="flex items-center gap-3">
        <div className={`flex h-10 w-10 items-center justify-center rounded-full border ${toneClasses[tone]}`}>
          <Icon className="h-4 w-4" />
        </div>
        <span className="text-xs font-semibold text-slate-600 group-hover:text-teal-700">
          {label}
        </span>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-extrabold text-slate-900">{value}</span>
        <span className="text-[11px] font-semibold text-teal-600">{subtext}</span>
      </div>
    </Link>
  );
}

export function DonutScoreCard({
  title,
  periodLabel = 'Live Score',
  percentage,
  centerLabel,
  legend,
  footerText,
}: {
  title: string;
  periodLabel?: string;
  percentage: number;
  centerLabel: string;
  legend: { label: string; colorClass: string }[];
  footerText: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          {periodLabel}
        </span>
      </div>

      <div className="flex justify-center py-1">
        <div className="relative h-36 w-36 flex items-center justify-center">
          <svg className="h-36 w-36 -rotate-90" viewBox="0 0 128 128">
            <circle
              cx="64"
              cy="64"
              r={radius}
              stroke="#E2E8F0"
              strokeWidth="12"
              fill="none"
            />
            <circle
              cx="64"
              cy="64"
              r={radius}
              stroke="url(#scoreGrad)"
              strokeWidth="12"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
            <defs>
              <linearGradient id="scoreGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0D9488" />
                <stop offset="100%" stopColor="#38BDF8" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-extrabold text-slate-900">{clamped}%</span>
            <span className="text-[11px] font-medium text-slate-500">{centerLabel}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
        {legend.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${item.colorClass}`} />
            {item.label}
          </span>
        ))}
      </div>

      <div className="border-t border-slate-100 pt-3 flex items-center gap-2 text-xs text-slate-600">
        <TrendingUp className="h-4 w-4 text-teal-600 shrink-0" />
        <span>{footerText}</span>
      </div>
    </section>
  );
}

export interface FeedAlertRow {
  id: number | string;
  title: string;
  subtitle: string;
  timeLabel: string;
  icon: LucideIcon;
  toneClass: string;
}

export function AlertsFeedCard({
  title,
  seeAllTo,
  rows,
  emptyMessage,
  className = '',
}: {
  title: string;
  seeAllTo: string;
  rows: FeedAlertRow[];
  emptyMessage: string;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs flex flex-col justify-between gap-4 ${className}`}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <Link to={seeAllTo} className="text-xs font-semibold text-teal-600 hover:underline">
            See All
          </Link>
        </div>

        {rows.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-5 text-xs leading-relaxed text-slate-500">{emptyMessage}</p>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => {
              const Icon = row.icon;
              return (
                <Link
                  key={row.id}
                  to={seeAllTo}
                  className="flex items-start justify-between gap-3 rounded-xl p-2.5 -mx-2.5 transition hover:bg-slate-50"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${row.toneClass}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{row.title}</p>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{row.subtitle}</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium text-slate-400 pt-0.5">
                    {row.timeLabel}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export function RecommendedPropertyTile({
  property,
  badgeText,
  isSaved,
  onToggleSave,
  actionTo,
  actionLabel = 'View Details',
}: {
  property: Property;
  badgeText?: string;
  isSaved?: boolean;
  onToggleSave?: (id: number) => void;
  actionTo?: string;
  actionLabel?: string;
}) {
  const price = property.prices?.[0];
  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs transition hover:border-teal-300 hover:shadow-md">
      <div className="relative h-40 w-full overflow-hidden bg-slate-100">
        <img
          src={resolveImageUrl(property.images?.[0]?.url)}
          alt={property.title}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        {badgeText && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-teal-600/95 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs">
            {badgeText} <CheckCircle2 className="h-3 w-3" />
          </span>
        )}
        {onToggleSave && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onToggleSave(property.id);
            }}
            aria-label={isSaved ? 'Remove from saved' : 'Save property'}
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-slate-600 shadow-xs transition hover:scale-105"
          >
            <Heart className={`h-4 w-4 ${isSaved ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}`} />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{property.title}</h3>
          <p className="flex items-center gap-1 text-[11px] text-slate-500 line-clamp-1">
            <MapPin className="h-3 w-3 text-teal-600 shrink-0" />
            {property.locality}, {property.city}
          </p>
          <p className="flex items-center gap-2 text-[11px] text-slate-500 pt-0.5">
            <span>{PROPERTY_TYPE_LABELS[property.property_type] || property.property_type}</span>
            <span>•</span>
            <span>{property.capacity} guest{property.capacity > 1 ? 's' : ''}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {property.avg_rating > 0 ? property.avg_rating.toFixed(1) : 'New'}
            </span>
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <div>
            <span className="text-base font-extrabold text-slate-900">
              {price ? formatCurrency(price.amount, price.currency) : 'Contact'}
            </span>
            {price && (
              <span className="text-[11px] text-slate-500"> /{price.billing_period === 'monthly' ? 'month' : price.billing_period}</span>
            )}
          </div>
          <Link
            to={actionTo || `/properties/${property.id}`}
            className="rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-600 hover:text-white"
          >
            {actionLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
