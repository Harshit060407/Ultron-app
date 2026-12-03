export type MemoryCategory =
  | "identity"
  | "goals"
  | "preferences"
  | "people"
  | "tasks"
  | "meeting"
  | "watchlist"
  | "general";

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
  description?: string;
}

export interface CalendarEventDraft {
  summary: string;
  startIso: string;
  endIso: string;
  description?: string;
  timeZone: string;
}

export interface YouTubeChannelStats {
  id: string;
  title: string;
  subscriberCount: string;
  viewCount: string;
  videoCount: string;
  thumbnailUrl?: string;
}

export interface YouTubeVideoItem {
  id: string;
  title: string;
  publishedAt: string;
  viewCount: string;
  likeCount: string;
  commentCount: string;
  thumbnailUrl?: string;
}

export interface YouTubeCommentItem {
  id: string;
  videoId: string;
  videoTitle: string;
  author: string;
  text: string;
  likeCount: number;
  publishedAt: string;
}

export interface YouTubeIdeaSuggestion {
  title: string;
  hook: string;
  whyItWorks: string;
}

export interface YouTubeReplyDraft {
  commentId: string;
  videoTitle: string;
  author: string;
  originalComment: string;
  draftReply: string;
  status: "pending" | "posted" | "dismissed";
}

export interface GroundingSource {
  title: string;
  url: string;
}

export type ActionCard =
  | {
      type: "calendar_list";
      events: CalendarEventItem[];
    }
  | {
      type: "calendar_event_created";
      event: CalendarEventItem;
    }
  | {
      type: "calendar_event_draft";
      draft: CalendarEventDraft;
      needsWriteScope: boolean;
    }
  | {
      type: "youtube_overview";
      channel: YouTubeChannelStats;
      videos: YouTubeVideoItem[];
      comments: YouTubeCommentItem[];
      ideas: YouTubeIdeaSuggestion[];
      replyDrafts: YouTubeReplyDraft[];
    }
  | {
      type: "meeting_summary";
      title: string;
      summary: string;
      takeaways: string[];
      actionItems: string[];
      durationSeconds?: number;
      savedMemoryId?: string;
    }
  | {
      type: "morning_brief";
      generatedAt: string;
      disclaimer: "General info, not investment advice";
      spokenBrief: string;
      marketBrief: string;
      watchlist: string[];
      calendarEvents: CalendarEventItem[];
      youtubeChannel?: YouTubeChannelStats | null;
      sources: GroundingSource[];
    };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  memoriesAdded?: Array<{ category: MemoryCategory; title: string; content: string }>;
  actionCard?: ActionCard;
}

export interface GoogleConnectionStatus {
  configured: boolean;
  connected: boolean;
  email?: string;
  name?: string;
  picture?: string;
  scopes: string[];
  hasCalendarRead: boolean;
  hasCalendarWrite: boolean;
  hasYoutubeRead: boolean;
  hasYoutubeWrite: boolean;
}
