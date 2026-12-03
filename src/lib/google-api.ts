import type {
  CalendarEventDraft,
  CalendarEventItem,
  YouTubeChannelStats,
  YouTubeCommentItem,
  YouTubeVideoItem,
} from "@/types/ultron";

export async function getTodayCalendarEvents(
  accessToken: string,
  timeZone = "Asia/Kolkata"
): Promise<CalendarEventItem[]> {
  const now = new Date();
  // Compute start & end of "today" in the caller's timezone cleanly
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const dateStr = formatter.format(now); // YYYY-MM-DD

  // Pad +/- 14h around UTC day boundaries, then let Google filter or slice cleanly
  const startGuess = new Date(`${dateStr}T00:00:00Z`);
  const timeMin = new Date(startGuess.getTime() - 14 * 3600_000).toISOString();
  const timeMax = new Date(startGuess.getTime() + 38 * 3600_000).toISOString();

  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin", timeMin);
  url.searchParams.set("timeMax", timeMax);
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("timeZone", timeZone);
  url.searchParams.set("maxResults", "25");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Calendar API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      description?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };

  const items = data.items ?? [];
  // Filter to events that actually occur on today's local date in `timeZone`
  return items
    .filter((ev) => {
      const startRaw = ev.start?.dateTime || ev.start?.date;
      if (!startRaw) return false;
      if (ev.start?.date && !ev.start?.dateTime) {
        return ev.start.date === dateStr;
      }
      const evDate = formatter.format(new Date(startRaw));
      return evDate === dateStr;
    })
    .map((ev) => ({
      id: ev.id,
      summary: ev.summary || "(Untitled meeting)",
      start: ev.start?.dateTime || ev.start?.date || "",
      end: ev.end?.dateTime || ev.end?.date || "",
      location: ev.location,
      htmlLink: ev.htmlLink,
      description: ev.description,
    }));
}

export async function createCalendarEvent(
  accessToken: string,
  draft: CalendarEventDraft
): Promise<CalendarEventItem> {
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: draft.summary,
        description: draft.description || "Scheduled via ULTRON",
        start: {
          dateTime: draft.startIso,
          timeZone: draft.timeZone,
        },
        end: {
          dateTime: draft.endIso,
          timeZone: draft.timeZone,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Calendar create error (${res.status}): ${errText}`);
  }

  const created = (await res.json()) as {
    id: string;
    summary?: string;
    htmlLink?: string;
    description?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  };

  return {
    id: created.id,
    summary: created.summary || draft.summary,
    start: created.start?.dateTime || draft.startIso,
    end: created.end?.dateTime || draft.endIso,
    htmlLink: created.htmlLink,
    description: created.description,
  };
}

export async function getYouTubeOverview(accessToken: string): Promise<{
  channel: YouTubeChannelStats | null;
  videos: YouTubeVideoItem[];
  comments: YouTubeCommentItem[];
}> {
  const channelUrl = new URL("https://www.googleapis.com/youtube/v3/channels");
  channelUrl.searchParams.set("part", "snippet,statistics,contentDetails");
  channelUrl.searchParams.set("mine", "true");

  const chRes = await fetch(channelUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!chRes.ok) {
    const errText = await chRes.text();
    throw new Error(`YouTube channel error (${chRes.status}): ${errText}`);
  }

  const chData = (await chRes.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  };

  const ch = chData.items?.[0];
  if (!ch) {
    return { channel: null, videos: [], comments: [] };
  }

  const channel: YouTubeChannelStats = {
    id: ch.id,
    title: ch.snippet?.title || "Your Channel",
    subscriberCount: ch.statistics?.subscriberCount || "0",
    viewCount: ch.statistics?.viewCount || "0",
    videoCount: ch.statistics?.videoCount || "0",
    thumbnailUrl: ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url,
  };

  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    return { channel, videos: [], comments: [] };
  }

  const plUrl = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
  plUrl.searchParams.set("part", "snippet");
  plUrl.searchParams.set("playlistId", uploadsPlaylistId);
  plUrl.searchParams.set("maxResults", "5");

  const plRes = await fetch(plUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!plRes.ok) {
    return { channel, videos: [], comments: [] };
  }

  const plData = (await plRes.json()) as {
    items?: Array<{
      snippet?: {
        resourceId?: { videoId?: string };
      };
    }>;
  };

  const videoIds = (plData.items ?? [])
    .map((item) => item.snippet?.resourceId?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) {
    return { channel, videos: [], comments: [] };
  }

  const vidUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  vidUrl.searchParams.set("part", "snippet,statistics");
  vidUrl.searchParams.set("id", videoIds.join(","));

  const vidRes = await fetch(vidUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  let videos: YouTubeVideoItem[] = [];
  if (vidRes.ok) {
    const vidData = (await vidRes.json()) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          publishedAt?: string;
          thumbnails?: { medium?: { url?: string } };
        };
        statistics?: {
          viewCount?: string;
          likeCount?: string;
          commentCount?: string;
        };
      }>;
    };

    videos = (vidData.items ?? []).map((v) => ({
      id: v.id,
      title: v.snippet?.title || "Untitled Video",
      publishedAt: v.snippet?.publishedAt || "",
      viewCount: v.statistics?.viewCount || "0",
      likeCount: v.statistics?.likeCount || "0",
      commentCount: v.statistics?.commentCount || "0",
      thumbnailUrl: v.snippet?.thumbnails?.medium?.url,
    }));
  }

  // Fetch top comments across the latest 3 videos (best-effort)
  const comments: YouTubeCommentItem[] = [];
  for (const video of videos.slice(0, 3)) {
    try {
      const cmUrl = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
      cmUrl.searchParams.set("part", "snippet");
      cmUrl.searchParams.set("videoId", video.id);
      cmUrl.searchParams.set("order", "relevance");
      cmUrl.searchParams.set("maxResults", "4");

      const cmRes = await fetch(cmUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!cmRes.ok) continue;

      const cmData = (await cmRes.json()) as {
        items?: Array<{
          id: string;
          snippet?: {
            topLevelComment?: {
              id?: string;
              snippet?: {
                authorDisplayName?: string;
                textDisplay?: string;
                textOriginal?: string;
                likeCount?: number;
                publishedAt?: string;
              };
            };
          };
        }>;
      };

      for (const thread of cmData.items ?? []) {
        const top = thread.snippet?.topLevelComment;
        const snip = top?.snippet;
        if (!top?.id || !snip) continue;
        comments.push({
          id: top.id,
          videoId: video.id,
          videoTitle: video.title,
          author: snip.authorDisplayName || "Viewer",
          text: snip.textOriginal || snip.textDisplay || "",
          likeCount: snip.likeCount ?? 0,
          publishedAt: snip.publishedAt || "",
        });
      }
    } catch {
      // Ignore comments disabled or quota limit on individual video
    }
  }

  return { channel, videos, comments };
}

export async function postYouTubeCommentReply(
  accessToken: string,
  parentId: string,
  textOriginal: string
): Promise<{ id: string; textOriginal: string }> {
  const url = new URL("https://www.googleapis.com/youtube/v3/comments");
  url.searchParams.set("part", "snippet");

  const res = await fetch(url.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      snippet: {
        parentId,
        textOriginal,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`YouTube reply error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    id: string;
    snippet?: { textOriginal?: string };
  };
  return {
    id: data.id,
    textOriginal: data.snippet?.textOriginal || textOriginal,
  };
}
