import type {
  CommunityJoinPolicy,
  CommunityRole,
  CommunityStatus,
  MembershipStatus,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from '../../../db/schema'

export interface CityRef {
  slug: string
  nameFa: string
  nameEn: string
}

export interface CommunityMember {
  userId: string
  displayName: string
  role: CommunityRole
  joinedAt: string | null
}

export interface CommunitySummary {
  id: string
  slug: string
  name: string
  summary: string
  city: CityRef | null
  categories: string[]
  joinPolicy: CommunityJoinPolicy
  status: CommunityStatus
  memberCount: number
  postCount: number
  upcomingEventCount: number
  coverMediaId: string | null
  viewer: {
    authenticated: boolean
    membership: MembershipStatus | null
    role: CommunityRole | null
    canManage: boolean
    canPost: boolean
  }
}

export interface CommunityDetail extends CommunitySummary {
  description: string
  founder: { userId: string; displayName: string }
  managers: CommunityMember[]
  createdAt: string
}

export interface CommunityMembershipView {
  communityId: string
  status: MembershipStatus
  role: CommunityRole
  joinedAt: string | null
}

export interface MembershipRequestView {
  userId: string
  displayName: string
  status: MembershipStatus
  createdAt: string
}

export interface PostAuthor {
  userId: string
  displayName: string
}

export interface PostView {
  id: string
  communityId: string
  body: string
  status: 'published' | 'hidden' | 'removed'
  author: PostAuthor
  commentCount: number
  reactionCount: number
  reactedByViewer: boolean
  createdAt: string
  editedAt: string | null
  canEdit: boolean
  canModerate: boolean
}

export interface CommentView {
  id: string
  postId: string
  parentCommentId: string | null
  body: string
  status: 'published' | 'hidden' | 'removed'
  author: PostAuthor
  reactionCount: number
  reactedByViewer: boolean
  createdAt: string
  editedAt: string | null
  canEdit: boolean
  canModerate: boolean
}

export interface PostDetailView extends PostView {
  comments: CommentView[]
}

export interface ReportView {
  id: string
  targetType: ReportTargetType
  targetId: string
  reason: ReportReason
  details: string | null
  status: ReportStatus
  createdAt: string
  reporter: PostAuthor | null
  /** A safe preview for the admin queue; never a DM body or report free text. */
  target: { label: string; status: string | null; excerpt: string | null; href: string | null } | null
  handledBy: PostAuthor | null
  resolutionNote: string | null
  handledAt: string | null
}

export interface ConversationSummary {
  id: string
  other: PostAuthor
  lastMessageAt: string | null
  lastMessage: string | null
  unreadCount: number
}

export interface MessageView {
  id: string
  conversationId: string
  senderId: string
  body: string
  createdAt: string
  readAt: string | null
}

/** Organizer workspace: communities the user can actually manage right now. */
export interface ManagedCommunityView {
  id: string
  slug: string
  name: string
  status: CommunityStatus
  memberCount: number
  postCount: number
  eventCount: number
  createdAt: string
}
