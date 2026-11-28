/** Browser-side shapes of the Phase 5 API. */
import type { CityView } from './events'

export type CommunityJoinPolicy = 'open' | 'approval'
export type CommunityStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended' | 'archived'
export type MembershipStatus = 'pending' | 'active' | 'left' | 'rejected' | 'removed'

export interface CommunityViewer {
  authenticated: boolean
  membership: MembershipStatus | null
  role: 'member' | 'manager' | null
  canManage: boolean
  canPost: boolean
}

export interface CommunitySummary {
  id: string
  slug: string
  name: string
  summary: string
  city: CityView | null
  categories: string[]
  joinPolicy: CommunityJoinPolicy
  status: CommunityStatus
  memberCount: number
  postCount: number
  upcomingEventCount: number
  coverMediaId: string | null
  viewer: CommunityViewer
}

export interface CommunityDetail extends CommunitySummary {
  description: string
  founder: { userId: string; displayName: string }
  managers: { userId: string; displayName: string; role: 'manager'; joinedAt: string | null }[]
  createdAt: string
}

export interface CommunityMember {
  userId: string
  displayName: string
  status: MembershipStatus
  createdAt: string
}

export interface PostView {
  id: string
  communityId: string
  body: string
  status: 'published' | 'hidden' | 'removed'
  author: { userId: string; displayName: string }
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
  author: { userId: string; displayName: string }
  reactionCount: number
  reactedByViewer: boolean
  createdAt: string
  editedAt: string | null
  canEdit: boolean
  canModerate: boolean
}

export interface PostDetail extends PostView {
  comments: CommentView[]
}

export interface ConversationSummary {
  id: string
  other: { userId: string; displayName: string }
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

export interface CommunityListResponse {
  data: {
    items: CommunitySummary[]
    page: number
    pageSize: number
    total: number
    hasMore: boolean
  }
}

export interface CommunityDetailResponse {
  data: { community: CommunityDetail }
}

export interface PostListResponse {
  data: { items: PostView[]; page: number; pageSize: number; hasMore: boolean }
}

export interface PostDetailResponse {
  data: { post: PostDetail }
}

export interface ConversationListResponse {
  data: { conversations: ConversationSummary[] }
}

export interface MessageListResponse {
  data: { items: MessageView[]; hasMore: boolean }
}
