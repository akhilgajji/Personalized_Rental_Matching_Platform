import React from 'react';
import { useNavigate } from 'react-router-dom';
import { RentMatchMenuItem, RentMatchShell } from './RentMatchShell';

export type TenantMenuItem = RentMatchMenuItem;

export function TenantDashboardShell({
  items,
  alertsCount = 0,
  children,
}: {
  items: TenantMenuItem[];
  alertsCount?: number;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();

  return (
    <RentMatchShell
      roleSubtitle="Tenant / Guest"
      brandHomeTo="/dashboard/tenant"
      items={items}
      alertsTo="/dashboard/tenant/alerts"
      profileTo="/dashboard/tenant/profile"
      alertsCount={alertsCount}
      searchPlaceholder="Search location, property or area..."
      onSearchSubmit={(query) => {
        const params = new URLSearchParams();
        if (query) params.set('q', query);
        navigate(
          params.toString()
            ? `/dashboard/tenant/ai-matches?${params.toString()}`
            : '/dashboard/tenant/ai-matches'
        );
      }}
      sidebarCta={{
        title: 'Find Your Perfect Match',
        subtitle: 'Let AI find homes tailored to you.',
        buttonLabel: 'Explore Matches',
        to: '/dashboard/tenant/ai-matches',
      }}
    >
      {children}
    </RentMatchShell>
  );
}
