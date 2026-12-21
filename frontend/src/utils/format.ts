import { PropertyPrice } from '../types';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export function formatCurrency(amount: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function resolveImageUrl(url?: string): string {
  if (!url) {
    return 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=900&q=80';
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${API_BASE_URL}${url}`;
}

export function resolveOptionalImageUrl(url?: string | null): string | null {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return `${API_BASE_URL}${trimmed}`;
}

export function getPrimaryPrice(prices: PropertyPrice[]): PropertyPrice | undefined {
  return prices.find((p) => p.billing_period === 'monthly') || prices[0];
}

export const PROPERTY_TYPE_LABELS: Record<string, string> = {
  house: 'House / Apt',
  hotel: 'Hotel',
  resort: 'Resort',
  pg: 'PG Stay',
  hostel: 'Hostel',
};
