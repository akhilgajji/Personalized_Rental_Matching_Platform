import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, Mail, MapPin, Phone, Sparkles, Trash2, User, UserCheck } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { rentalApi } from '../services/rentalApi';
import { LoadingState } from '../components/common/StateViews';
import { resolveOptionalImageUrl } from '../utils/format';

export function ProfileEditor() {
  const { user, updateLocalUser } = useAuth();
  const qc = useQueryClient();
  const profileQ = useQuery({
    queryKey: ['my-profile', user?.id],
    queryFn: rentalApi.getMyProfile,
    refetchOnMount: 'always',
  });

  const [nlText, setNlText] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [occupation, setOccupation] = useState('');
  const [bio, setBio] = useState('');
  const [preferredLocation, setPreferredLocation] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [preferredTypes, setPreferredTypes] = useState('');
  const [preferredAmenities, setPreferredAmenities] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (profileQ.data) {
      setName(profileQ.data.user.name || '');
      setPhone(profileQ.data.user.phone || '');
      setCity(profileQ.data.profile.city || '');
      setOccupation(profileQ.data.profile.occupation || '');
      setBio(profileQ.data.profile.bio || '');
      setPreferredLocation(profileQ.data.preferences.preferred_location || '');
      setBudgetMax(profileQ.data.preferences.budget_max ? String(profileQ.data.preferences.budget_max) : '');
      setPreferredTypes((profileQ.data.preferences.preferred_types || []).join(', '));
      setPreferredAmenities((profileQ.data.preferences.preferred_amenities || []).join(', '));
    }
  }, [profileQ.data]);

  const extractMutation = useMutation({
    mutationFn: () => rentalApi.extractProfilePreferences(nlText),
    onSuccess: (res: any) => {
      if (res.preferred_location) setPreferredLocation(res.preferred_location);
      if (res.budget_max) setBudgetMax(String(res.budget_max));
      if (res.preferred_types?.length) setPreferredTypes(res.preferred_types.join(', '));
      if (res.preferred_amenities?.length) setPreferredAmenities(res.preferred_amenities.join(', '));
      setErrMsg('');
      setMsg(res.confidence_note);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      await rentalApi.updateMyProfile({
        name: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        occupation: occupation.trim(),
        bio: bio.trim(),
      });
      await rentalApi.updateMyPreferences({
        preferred_location: preferredLocation.trim() || null,
        budget_max: budgetMax ? Number(budgetMax) : null,
        preferred_types: preferredTypes.split(',').map((s) => s.trim()).filter(Boolean),
        preferred_amenities: preferredAmenities.split(',').map((s) => s.trim()).filter(Boolean),
      });
    },
    onSuccess: () => {
      setErrMsg('');
      setMsg('Profile and preferences saved! Visible in Admin Users & Profiles.');
      if (name.trim().length >= 2) {
        updateLocalUser({ name: name.trim(), phone: phone.trim() || null });
      }
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: any) => {
      setMsg('');
      const detail = err.response?.data?.detail;
      setErrMsg(
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((d: any) => d.msg).join(', ')
            : 'Failed to save profile.'
      );
    },
  });

  if (profileQ.isLoading) return <LoadingState message="Loading profile..." />;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
          {errMsg}
        </div>
      )}

      {/* Profile Assistant */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-3">
        <h2 className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 text-indigo-600" /> AI Profile Assistant
        </h2>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={nlText}
            onChange={(e) => setNlText(e.target.value)}
            placeholder="e.g. Software engineer looking for a quiet PG or 1BHK in Indiranagar under 22k with Wi-Fi and power backup"
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => nlText && extractMutation.mutate()}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Extract Fields
          </button>
        </div>
      </div>

      {/* Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 text-xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Current City</label>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Hyderabad"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Occupation</label>
            <input
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="e.g. Software Engineer"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Preferred Location</label>
            <input
              value={preferredLocation}
              onChange={(e) => setPreferredLocation(e.target.value)}
              placeholder="e.g. Koramangala"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Maximum Budget</label>
            <input
              type="number"
              value={budgetMax}
              onChange={(e) => setBudgetMax(e.target.value)}
              placeholder="e.g. 20000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Preferred Types (comma-separated)</label>
            <input
              value={preferredTypes}
              onChange={(e) => setPreferredTypes(e.target.value)}
              placeholder="pg, house, hostel"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Preferred Amenities (comma-separated)</label>
            <input
              value={preferredAmenities}
              onChange={(e) => setPreferredAmenities(e.target.value)}
              placeholder="Wi-Fi, Power Backup"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">About / Bio</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share a short note about your stay preferences..."
            className="w-full rounded-lg border border-slate-300 p-3"
          />
        </div>
        <button
          type="submit"
          disabled={saveMutation.isPending}
          className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
        >
          {saveMutation.isPending ? 'Saving...' : 'Save Profile & Preferences'}
        </button>
      </form>
    </div>
  );
}

export function LandlordProfileEditor() {
  const { user, updateLocalUser } = useAuth();
  const qc = useQueryClient();
  const profileQ = useQuery({
    queryKey: ['my-profile', user?.id],
    queryFn: rentalApi.getMyProfile,
    refetchOnMount: 'always',
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (profileQ.data) {
      setName(profileQ.data.user.name || '');
      setEmail(profileQ.data.user.email || '');
      setPhone(profileQ.data.user.phone || '');
      setAddress(profileQ.data.profile?.address || '');
      setProfilePhoto(profileQ.data.profile?.profile_photo || '');
    }
  }, [profileQ.data]);

  const handlePhotoUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingPhoto(true);
    setErrMsg('');
    setMsg('');
    try {
      const res = await rentalApi.uploadProfilePhoto(file);
      setProfilePhoto(res.profile_photo);
      updateLocalUser({ profile_photo: res.profile_photo });
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      setMsg('Profile photo uploaded!');
    } catch (err: any) {
      setErrMsg(err.response?.data?.detail || 'Photo upload failed (JPG/PNG/WEBP, max 5MB).');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      rentalApi.updateMyProfile({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        profile_photo: profilePhoto.trim(),
      }),
    onSuccess: (res: any) => {
      setErrMsg('');
      setMsg('Landlord profile updated successfully!');
      const updatedUser = res?.user;
      const updatedPhoto = res?.profile?.profile_photo ?? (profilePhoto.trim() || null);
      updateLocalUser({
        name: updatedUser?.name || name.trim(),
        email: updatedUser?.email || email.trim(),
        phone: updatedUser?.phone ?? (phone.trim() || null),
        profile_photo: updatedPhoto,
      });
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['my-properties'] });
      qc.invalidateQueries({ queryKey: ['properties-for-tenant'] });
      qc.invalidateQueries({ queryKey: ['landlord-bookings'] });
    },
    onError: (err: any) => {
      setMsg('');
      const detail = err.response?.data?.detail;
      setErrMsg(
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((d: any) => d.msg).join(', ')
            : 'Failed to update landlord profile.'
      );
    },
  });

  if (profileQ.isLoading) return <LoadingState message="Loading landlord profile..." />;

  const previewUrl = resolveOptionalImageUrl(profilePhoto);
  const initials = (name || user?.name || 'L')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
          {errMsg}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-6 text-xs"
      >
        {/* Optional Profile Photo */}
        <div className="flex flex-wrap items-center gap-5 border-b border-slate-100 pb-5">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-teal-100 bg-gradient-to-br from-teal-600 to-cyan-600 text-xl font-extrabold text-white shadow-xs">
            {previewUrl ? (
              <img src={previewUrl} alt={name || 'Landlord'} className="h-full w-full object-cover" />
            ) : (
              initials || <User className="h-8 w-8" />
            )}
          </div>

          <div className="flex-1 min-w-[220px] space-y-2">
            <div>
              <p className="text-sm font-bold text-slate-900">Profile Photo (Optional)</p>
              <p className="text-[11px] text-slate-500">
                Upload a JPG, PNG, or WEBP photo or paste an image URL to personalize your landlord profile.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 font-semibold text-teal-800 hover:bg-teal-100">
                <Camera className="h-3.5 w-3.5" />
                {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  className="hidden"
                  disabled={uploadingPhoto}
                  onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null)}
                />
              </label>
              {profilePhoto && (
                <button
                  type="button"
                  onClick={() => setProfilePhoto('')}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove Photo
                </button>
              )}
            </div>
            <input
              type="text"
              value={profilePhoto}
              onChange={(e) => setProfilePhoto(e.target.value)}
              placeholder="Optional photo URL (https://... or /uploads/...)"
              className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {/* Core Landlord Contact Details */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-teal-600" /> Email Address *
              </span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="landlord@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-teal-600" /> Phone Number
              </span>
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-teal-600" /> Address
              </span>
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, Locality, City, PIN"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {saveMutation.isPending ? 'Saving...' : 'Save Landlord Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  const isLandlord = user?.role === 'landlord' || user?.role === 'property_manager';
  const dashboardPath =
    user?.role === 'admin'
      ? '/dashboard/admin'
      : isLandlord
        ? '/dashboard/landlord'
        : '/dashboard/tenant';

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <UserCheck className="h-6 w-6 text-indigo-600" />{' '}
            {isLandlord ? 'Landlord Profile' : 'Profile & Preferences'}
          </h1>
          <p className="text-sm text-slate-500">
            {isLandlord
              ? 'Manage your landlord contact details, address, and optional profile photo.'
              : 'Use the Profile Assistant to populate structured preferences from plain text.'}
          </p>
        </div>
        <Link
          to={dashboardPath}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
        </Link>
      </div>

      {isLandlord ? <LandlordProfileEditor /> : <ProfileEditor />}
    </div>
  );
}
