export type Profile = {
  id: string;
  display_name: string;
  avatar_color: string;
  phone: string | null;
  last_seen: string | null;
};

export type Family = {
  id: string;
  name: string;
  invite_code: string;
  created_by: string | null;
  created_at: string;
};

export type FamilyMemberRow = {
  family_id: string;
  user_id: string;
  role: 'admin' | 'member';
  joined_at: string;
};

export type LiveLocation = {
  user_id: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  battery: number | null;
  is_charging: boolean | null;
  sharing_enabled: boolean;
  recorded_at: string | null;
  updated_at: string;
};

export type HistoryPoint = {
  id: number;
  user_id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  recorded_at: string;
};

export type SosAlert = {
  id: string;
  family_id: string;
  user_id: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  message: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
};

export type MemberStatus = 'online' | 'idle' | 'offline' | 'paused';

/** A family member joined with their profile and live location – what the UI renders. */
export type Member = {
  userId: string;
  role: 'admin' | 'member';
  profile: Profile;
  location: LiveLocation | null;
  isMe: boolean;
  status: MemberStatus;
  activeSos: SosAlert | null;
};
