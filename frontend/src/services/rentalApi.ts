import { api } from './api';
import {
  GroundedRecommendation,
  MaintenanceTicket,
  MatchRunResponse,
  NearbyPlace,
  NotificationItem,
  Property,
  ReviewItem,
} from '../types';

export const rentalApi = {
  // Password Reset
  forgotPassword: async (email: string) => {
    const res = await api.post<{ message: string }>('/auth/forgot-password', { email });
    return res.data;
  },
  verifyResetToken: async (token: string) => {
    const res = await api.get<{ valid: boolean; email: string }>('/auth/verify-reset-token', {
      params: { token },
    });
    return res.data;
  },
  resetPassword: async (token: string, new_password: string) => {
    const res = await api.post<{ message: string }>('/auth/reset-password', {
      token,
      new_password,
    });
    return res.data;
  },

  // Properties
  listProperties: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await api.get<{ items: Property[]; total: number }>('/properties', { params });
    return res.data;
  },
  getProperty: async (id: number) => {
    const res = await api.get<Property>(`/properties/${id}`);
    return res.data;
  },
  createProperty: async (payload: Record<string, unknown>) => {
    const res = await api.post<Property>('/properties', payload);
    return res.data;
  },
  updateProperty: async (id: number, payload: Record<string, unknown>) => {
    const res = await api.patch<Property>(`/properties/${id}`, payload);
    return res.data;
  },
  deleteProperty: async (id: number) => {
    const res = await api.delete(`/properties/${id}`);
    return res.data;
  },
  submitPropertyForReview: async (id: number) => {
    const res = await api.post(`/properties/${id}/submit`);
    return res.data;
  },
  uploadPropertyImage: async (id: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post(`/properties/${id}/images`, form);
    return res.data;
  },
  deletePropertyImage: async (propertyId: number, imageId: number) => {
    const res = await api.delete(`/properties/${propertyId}/images/${imageId}`);
    return res.data;
  },

  // Saved Properties (Tenant/Guest Wishlist)
  listSavedProperties: async () => {
    const res = await api.get<{ items: Property[]; saved_ids: number[] }>('/users/me/saved-properties');
    return res.data;
  },
  saveProperty: async (propertyId: number) => {
    const res = await api.post(`/users/me/saved-properties/${propertyId}`);
    return res.data;
  },
  unsaveProperty: async (propertyId: number) => {
    const res = await api.delete(`/users/me/saved-properties/${propertyId}`);
    return res.data;
  },

  // Matching & GA
  runMatch: async (payload: Record<string, unknown>) => {
    const res = await api.post<MatchRunResponse>('/matches', payload);
    return res.data;
  },
  listSavedSearches: async () => {
    const res = await api.get('/matches/saved-searches');
    return res.data;
  },
  createSavedSearch: async (payload: { name: string; search_json: Record<string, unknown>; alert_enabled: boolean }) => {
    const res = await api.post('/matches/saved-searches', payload);
    return res.data;
  },

  // Recommendations & Negotiation
  compareProperties: async (payload: {
    property_ids: number[];
    billing_period?: string;
    budget_max?: number;
    preferred_amenities?: string[];
  }) => {
    const res = await api.post<{
      recommendations: GroundedRecommendation[];
      comparison_summary: string;
      prompt_injection_sanitized: boolean;
    }>('/recommendations/compare', payload);
    return res.data;
  },
  draftNegotiation: async (payload: {
    property_id: number;
    move_in_date?: string;
    duration_days: number;
    proposed_price?: number;
    billing_period: string;
    custom_notes?: string;
  }) => {
    const res = await api.post('/recommendations/negotiations/draft', payload);
    return res.data;
  },
  sendNegotiation: async (payload: {
    property_id: number;
    message: string;
    proposed_move_in?: string;
    proposed_duration_days?: number;
    proposed_price?: number;
  }) => {
    const res = await api.post('/recommendations/negotiations/send', payload);
    return res.data;
  },

  // Location Intelligence
  getNearbyPlaces: async (propertyId: number, category?: string, radius_km = 10) => {
    const res = await api.get<{
      property_id: number;
      center: { latitude: number; longitude: number };
      items: NearbyPlace[];
    }>(`/properties/${propertyId}/nearby`, { params: { category, radius_km } });
    return res.data;
  },
  getAreaSummary: async (propertyId: number) => {
    const res = await api.get<{
      property_id: number;
      locality: string;
      city: string;
      summary: string;
      places_count: number;
      privacy_note: string;
    }>(`/properties/${propertyId}/area-summary`);
    return res.data;
  },

  // Reviews
  listMyReviews: async () => {
    const res = await api.get<{ items: ReviewItem[]; total: number }>('/my-reviews');
    return res.data;
  },
  listManagerReviews: async () => {
    const res = await api.get<{ items: ReviewItem[]; total: number }>('/manager-reviews');
    return res.data;
  },
  listAdminReviews: async () => {
    const res = await api.get<{ items: ReviewItem[]; total: number }>('/admin/reviews');
    return res.data;
  },
  listReviews: async (propertyId: number) => {
    const res = await api.get<{ items: ReviewItem[]; total: number }>(`/properties/${propertyId}/reviews`);
    return res.data;
  },
  getReviewSummary: async (propertyId: number) => {
    const res = await api.get(`/properties/${propertyId}/review-summary`);
    return res.data;
  },
  submitReview: async (propertyId: number, payload: Record<string, unknown>) => {
    const res = await api.post(`/properties/${propertyId}/reviews`, payload);
    return res.data;
  },
  respondToReview: async (reviewId: number, responseText: string) => {
    const res = await api.post(`/properties/reviews/${reviewId}/response`, {
      response_text: responseText,
    });
    return res.data;
  },

  // Bookings, Enquiries, Payments, Agreements
  listBookings: async () => {
    const res = await api.get('/bookings');
    return res.data;
  },
  createBooking: async (payload: Record<string, unknown>) => {
    const res = await api.post('/bookings', payload);
    return res.data;
  },
  updateBooking: async (bookingId: number, payload: Record<string, unknown>) => {
    const res = await api.patch(`/bookings/${bookingId}`, payload);
    return res.data;
  },
  deleteBooking: async (bookingId: number) => {
    const res = await api.delete(`/bookings/${bookingId}`);
    return res.data;
  },
  updateBookingStatus: async (bookingId: number, status: string) => {
    const res = await api.patch(`/bookings/${bookingId}/status`, { status });
    return res.data;
  },
  listTenantContacts: async () => {
    const res = await api.get<{
      items: { id: number; name: string; email: string; phone?: string | null; role: string }[];
    }>('/bookings/tenants');
    return res.data;
  },
  sendTenantAlert: async (payload: {
    property_id: number;
    tenant_id?: number;
    booking_id?: number;
    title?: string;
    message: string;
  }) => {
    const res = await api.post('/bookings/send-tenant-alert', payload);
    return res.data;
  },
  listEnquiries: async () => {
    const res = await api.get('/bookings/enquiries');
    return res.data;
  },
  replyEnquiry: async (enquiryId: number, reply_text: string, status = 'replied') => {
    const res = await api.patch(`/bookings/enquiries/${enquiryId}/reply`, { reply_text, status });
    return res.data;
  },
  listPayments: async () => {
    const res = await api.get('/bookings/payments');
    return res.data;
  },
  createPaymentBill: async (payload: {
    property_id: number;
    booking_id?: number;
    charge_type: 'rent' | 'electricity' | 'water' | 'maintenance' | 'other';
    amount: number;
    due_date: string;
  }) => {
    const res = await api.post('/bookings/payments', payload);
    return res.data;
  },
  markPaymentPaid: async (paymentId: number) => {
    const res = await api.patch(`/bookings/payments/${paymentId}/pay`);
    return res.data;
  },
  listAgreements: async () => {
    const res = await api.get('/bookings/agreements');
    return res.data;
  },

  // Maintenance
  listTickets: async (params?: Record<string, string | undefined>) => {
    const res = await api.get<{ items: MaintenanceTicket[] }>('/maintenance/tickets', { params });
    return res.data;
  },
  createTicket: async (payload: Record<string, unknown>) => {
    const res = await api.post('/maintenance/tickets', payload);
    return res.data;
  },
  updateTicket: async (ticketId: number, payload: Record<string, unknown>) => {
    const res = await api.patch(`/maintenance/tickets/${ticketId}`, payload);
    return res.data;
  },
  addTicketComment: async (ticketId: number, comment_text: string) => {
    const res = await api.post(`/maintenance/tickets/${ticketId}/comments`, { comment_text });
    return res.data;
  },

  // Notifications
  listNotifications: async () => {
    const res = await api.get<{ unread_count: number; items: NotificationItem[] }>('/notifications');
    return res.data;
  },
  markNotificationRead: async (id: number) => {
    const res = await api.patch(`/notifications/${id}/read`);
    return res.data;
  },
  getNotificationPreferences: async () => {
    const res = await api.get('/notifications/preferences');
    return res.data;
  },
  updateNotificationPreferences: async (payload: Record<string, unknown>) => {
    const res = await api.patch('/notifications/preferences', payload);
    return res.data;
  },
  runReminders: async () => {
    const res = await api.post('/notifications/run-reminders');
    return res.data;
  },

  // Profile
  getMyProfile: async () => {
    const res = await api.get('/users/me');
    return res.data;
  },
  updateMyProfile: async (payload: Record<string, unknown>) => {
    const res = await api.patch('/users/me', payload);
    return res.data;
  },
  uploadProfilePhoto: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post<{ profile_photo: string }>('/users/me/photo', form);
    return res.data;
  },
  updateMyPreferences: async (payload: Record<string, unknown>) => {
    const res = await api.put('/users/me/preferences', payload);
    return res.data;
  },
  extractProfilePreferences: async (description: string) => {
    const res = await api.post('/users/me/preferences/extract', { description });
    return res.data;
  },

  // Admin
  getPendingProperties: async () => {
    const res = await api.get('/admin/properties/pending');
    return res.data;
  },
  moderateProperty: async (propertyId: number, decision: string, note: string) => {
    const res = await api.post(`/admin/properties/${propertyId}/moderate`, { decision, note });
    return res.data;
  },
  getAdminUsers: async () => {
    const res = await api.get('/admin/users');
    return res.data;
  },
  createAdminUser: async (payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    role: string;
    city?: string;
    occupation?: string;
  }) => {
    const res = await api.post('/admin/users', payload);
    return res.data;
  },
  updateAdminUserStatus: async (userId: number, statusValue: 'active' | 'suspended') => {
    const res = await api.patch(`/admin/users/${userId}/status`, null, {
      params: { status_value: statusValue },
    });
    return res.data;
  },
  getAdminReports: async () => {
    const res = await api.get('/admin/reports');
    return res.data;
  },
  getAuditLogs: async () => {
    const res = await api.get('/admin/audit-logs');
    return res.data;
  },
};
