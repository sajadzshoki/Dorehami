/** Web Push provider port (ADR-0015). No domain code imports `web-push` directly. */
export interface PushTarget {
  endpoint: string
  p256dh: string
  auth: string
}

export interface PushMessage {
  title: string
  body: string
  /** Internal, already validated path. */
  url: string
  tag: string
}

export type PushResult =
  | { status: 'sent'; statusCode: number }
  | { status: 'gone'; statusCode: number }
  | { status: 'failed'; statusCode?: number; retryAfterSeconds?: number }

export interface PushProvider {
  send(target: PushTarget, message: PushMessage): Promise<PushResult>
}
