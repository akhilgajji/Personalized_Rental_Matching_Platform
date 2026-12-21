import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ClipboardList, PlusCircle, Wrench } from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { useAuth } from '../app/AuthContext';
import { EmptyState, LoadingState } from '../components/common/StateViews';
import { DashboardMenuItem, DashboardShell } from '../components/dashboard/DashboardShell';

export function MaintenanceWorkspace() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState('all');
  const [propertyId, setPropertyId] = useState<number | ''>('');
  const [roomUnit, setRoomUnit] = useState('');
  const [category, setCategory] = useState('plumbing');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [triageBanner, setTriageBanner] = useState<{
    emergency_flag: boolean;
    emergency_guidance?: string;
    triage_rationale: string;
  } | null>(null);
  const [assigneeMap, setAssigneeMap] = useState<Record<number, string>>({});

  const propsQ = useQuery({ queryKey: ['maint-props'], queryFn: () => rentalApi.listProperties() });
  const ticketsQ = useQuery({ queryKey: ['maint-tickets'], queryFn: () => rentalApi.listTickets() });

  const createMutation = useMutation({
    mutationFn: () =>
      rentalApi.createTicket({
        property_id: Number(propertyId),
        room_unit: roomUnit || undefined,
        category,
        title,
        description,
      }),
    onSuccess: (res: any) => {
      setTriageBanner(res.triage);
      setTitle('');
      setDescription('');
      setActiveTab('all');
      qc.invalidateQueries({ queryKey: ['maint-tickets'] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Record<string, unknown> }) =>
      rentalApi.updateTicket(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['maint-tickets'] }),
  });

  const isManager =
    user?.role === 'landlord' || user?.role === 'property_manager' || user?.role === 'admin';
  const canSubmit = user?.role === 'tenant' || user?.role === 'admin';

  if (ticketsQ.isLoading) return <LoadingState message="Loading maintenance center..." />;

  const tickets = ticketsQ.data?.items || [];
  const props = propsQ.data?.items || [];

  const openTickets = tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const resolvedTickets = tickets.filter((t) => ['resolved', 'closed'].includes(t.status));

  const displayedTickets =
    activeTab === 'open' ? openTickets : activeTab === 'resolved' ? resolvedTickets : tickets;

  return (
    <div className="space-y-5">
      {/* Filter Pills + New Ticket Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `All Tickets (${tickets.length})` },
            { id: 'open', label: `Open & In Progress (${openTickets.length})` },
            { id: 'resolved', label: `Resolved & Closed (${resolvedTickets.length})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setActiveTab(pill.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                activeTab === pill.id
                  ? 'border-teal-600 bg-teal-600 text-white shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
        {canSubmit && (
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'submit' ? 'all' : 'submit')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <PlusCircle className="h-4 w-4" /> {activeTab === 'submit' ? 'Back to Tickets' : 'New Ticket'}
          </button>
        )}
      </div>
      {/* Emergency Notice */}
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 flex items-start gap-2.5">
        <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
        <div>
          <strong>Safety First:</strong> For active fire, gas leaks, electrical sparking, or medical/security emergencies, evacuate immediately and call local emergency services (<strong>112</strong>) before submitting a ticket.
        </div>
      </div>

      {triageBanner && (
        <div
          className={`rounded-xl border p-4 text-xs ${
            triageBanner.emergency_flag
              ? 'border-rose-400 bg-rose-100 text-rose-950 font-semibold'
              : 'border-indigo-200 bg-indigo-50 text-indigo-950'
          }`}
        >
          <p>{triageBanner.triage_rationale}</p>
          {triageBanner.emergency_guidance && <p className="mt-1">{triageBanner.emergency_guidance}</p>}
        </div>
      )}

      {activeTab === 'submit' && canSubmit ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900">Submit New Maintenance Ticket</h2>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <select
              value={propertyId}
              onChange={(e) => setPropertyId(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">Select Property...</option>
              {props.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <input
              placeholder="Room / Unit (e.g. Room 304)"
              value={roomUnit}
              onChange={(e) => setRoomUnit(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="plumbing">Plumbing</option>
              <option value="electrical">Electrical</option>
              <option value="appliance">Appliance</option>
              <option value="internet">Internet / Wi-Fi</option>
              <option value="security">Security</option>
              <option value="cleanliness">Cleanliness</option>
              <option value="other">Other</option>
            </select>
          </div>
          <input
            placeholder="Issue summary title (min 4 chars)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <textarea
            rows={3}
            placeholder="Describe the issue clearly (min 10 chars)..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 p-3 text-xs"
          />
          <button
            onClick={() => propertyId && createMutation.mutate()}
            disabled={!propertyId || title.length < 4 || description.length < 10 || createMutation.isPending}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Submit & Run AI Triage
          </button>
        </div>
      ) : (
        <section className="space-y-4">
          {displayedTickets.length === 0 ? (
            <EmptyState title="No maintenance tickets in this view" description="Select another category in the side menu or submit a new ticket." />
          ) : (
            displayedTickets.map((t) => (
              <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-slate-900">#{t.id} — {t.title}</span>
                    <p className="text-slate-500">
                      {t.property_title} {t.room_unit ? `• ${t.room_unit}` : ''} • Category: {t.category}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {t.emergency_flag && (
                      <span className="rounded-full bg-rose-600 px-2.5 py-0.5 font-bold text-white uppercase">
                        EMERGENCY
                      </span>
                    )}
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-800 uppercase">
                      {t.priority}
                    </span>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-800 uppercase">
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>

                <p className="text-slate-700">{t.description}</p>

                {isManager && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <input
                      placeholder="Assign technician name..."
                      value={assigneeMap[t.id] || ''}
                      onChange={(e) => setAssigneeMap({ ...assigneeMap, [t.id]: e.target.value })}
                      className="rounded-lg border border-slate-300 px-2.5 py-1"
                    />
                    <button
                      onClick={() =>
                        assigneeMap[t.id] &&
                        updateMutation.mutate({ id: t.id, payload: { assignee_name: assigneeMap[t.id] } })
                      }
                      className="rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white"
                    >
                      Assign
                    </button>
                    {(['in_progress', 'resolved', 'closed'] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => updateMutation.mutate({ id: t.id, payload: { status: st } })}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold hover:bg-slate-50 capitalize"
                      >
                        Mark {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                )}

                {!isManager && (t.status === 'resolved' || t.status === 'closed') && (
                  <button
                    onClick={() =>
                      updateMutation.mutate({
                        id: t.id,
                        payload: { status: 'submitted', note: 'Issue recurred; tenant requested reopen.' },
                      })
                    }
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 font-semibold text-amber-900"
                  >
                    Reopen Ticket
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}

export function MaintenancePage() {
  const { user } = useAuth();
  const isManager =
    user?.role === 'landlord' || user?.role === 'property_manager' || user?.role === 'admin';
  const menuItems: DashboardMenuItem[] = [
    { id: 'overview', label: 'Back to Dashboard', icon: ClipboardList, to: isManager ? '/dashboard/landlord' : '/dashboard/tenant' },
    { id: 'maint', label: 'Maintenance Center', icon: Wrench, to: '/maintenance', end: true },
    { id: 'done', label: 'Resolved History', icon: CheckCircle2, to: '/maintenance?view=resolved' },
  ];

  return (
    <DashboardShell
      title="Maintenance Dashboard"
      subtitle="AI Triage classifies urgency and flags safety emergencies immediately without suppressing reports."
      roleLabel={isManager ? 'Manager Queue' : 'Resident Support'}
      items={menuItems}
      activeId="maint"
    >
      <MaintenanceWorkspace />
    </DashboardShell>
  );
}
