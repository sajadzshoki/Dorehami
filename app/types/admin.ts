/** Browser-side Phase 7 admin/workspace shapes (API-CONTRACTS §12). */

export interface AdminUserRow {
  id: string
  displayName: string
  phoneMasked: string | null
  status: 'active' | 'deactivated' | 'suspended' | 'deletion_pending' | 'deleted'
  isPlatformAdmin: boolean
  organizer: {
    slug: string
    trustLevel: 'new' | 'established'
    verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
    suspended: boolean
  } | null
  eventCount: number
  registrationCount: number
  createdAt: string
  lastLoginAt: string | null
  suspendedAt: string | null
  suspendedReason: string | null
}

export interface AdminOrganizerRow {
  userId: string
  slug: string
  displayName: string
  bio: string | null
  trustLevel: 'new' | 'established'
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
  verificationRequestedAt: string | null
  verificationReviewedAt: string | null
  verificationNote: string | null
  suspended: boolean
  suspendedReason: string | null
  eventCount: number
  createdAt: string
}

export interface AdminEventRow {
  id: string
  slug: string
  title: string
  status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'unpublished' | 'cancelled'
  format: 'in_person' | 'online' | 'hybrid'
  organizer: { userId: string; slug: string; displayName: string }
  city: string | null
  capacityDefault: number
  registeredCount: number
  occurrenceCount: number
  upcomingCount: number
  createdAt: string
  publishedAt: string | null
  updatedAt: string
}

export interface AdminCommunityRow {
  id: string
  slug: string
  name: string
  status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended' | 'archived'
  founder: { userId: string; displayName: string }
  memberCount: number
  postCount: number
  createdAt: string
  publishedAt: string | null
  deletedAt: string | null
}

export interface AdminReportRow {
  id: string
  targetType: 'community' | 'post' | 'comment' | 'event' | 'user' | 'message'
  targetId: string
  target: { label: string; status: string | null; excerpt: string | null; href: string | null } | null
  reason: string
  details: string | null
  status: 'open' | 'under_review' | 'resolved_action_taken' | 'resolved_no_action'
  reporter: { userId: string; displayName: string } | null
  handledBy: { userId: string; displayName: string } | null
  resolutionNote: string | null
  createdAt: string
  handledAt: string | null
}

export interface AdminAuditRow {
  id: string
  actor: { userId: string; displayName: string } | null
  action: string
  targetType: string | null
  targetId: string | null
  metadata: Record<string, string | number | boolean | null> | null
  createdAt: string
}

export interface AdminSettingRow {
  key: string
  value: string | number | boolean | null
  updatedAt: string | null
  updatedBy: { userId: string; displayName: string } | null
}

export interface AdminDashboard {
  users: { total: number; active: number; suspended: number }
  organizers: { total: number; pendingVerification: number; suspended: number }
  events: { draft: number; pendingReview: number; published: number; cancelled: number }
  communities: { pendingReview: number; published: number; suspended: number }
  reports: { open: number; underReview: number }
  registrations: { confirmedUpcoming: number }
  recentAudit: AdminAuditRow[]
}

export interface TaxonomyRow {
  id: string
  slug: string
  nameFa: string
  nameEn: string
  province: string | null
  isActive: boolean
  sortOrder: number
  usageCount: number
}

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface ManagedCommunityView {
  id: string
  slug: string
  name: string
  status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended' | 'archived'
  memberCount: number
  postCount: number
  eventCount: number
  createdAt: string
}

export interface OrganizerOccurrenceOverview {
  id: string
  startsAt: string
  endsAt: string
  status: 'scheduled' | 'cancelled'
  capacity: number
  registeredCount: number
  cancelledCount: number
  hiddenCount: number
  namesVisible: boolean
  attendees: { displayName: string | null }[]
}

export interface OrganizerRegistrationOverview {
  event: {
    id: string
    slug: string
    title: string
    status: AdminEventRow['status']
    timezone: string
  }
  stats: {
    occurrences: number
    upcomingOccurrences: number
    confirmed: number
    cancelledByUser: number
    cancelledByEvent: number
    capacity: number
    fillRate: number
  }
  occurrences: OrganizerOccurrenceOverview[]
}

export interface OrganizerWorkspaceCounts {
  events: number
  communities: number
  upcomingRegistrations: number
}
