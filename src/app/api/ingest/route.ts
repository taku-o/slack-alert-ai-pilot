import { ingestAlert } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { parseIngest } from "@/lib/ingest";
import { renderKnowledge } from "@/lib/messages";
import { postGuidanceThread } from "@/lib/slack-reply";
import { withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    const token = process.env.TOBAN_INGEST_TOKEN;
    if (!token) {
      throw new TobanError(
        "TOBAN_INGEST_TOKEN が未設定です。社内の受信口はトークンなしでは開きません。",
        503,
      );
    }
    if (request.headers.get("authorization") !== `Bearer ${token}`) {
      throw new TobanError("トークンが違います。", 401);
    }
    const url = new URL(request.url);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new TobanError("JSON を読めませんでした。");
    }
    const incoming = parseIngest(body, url.searchParams.get("channel"));
    const results = [];
    for (const alert of incoming) {
      const channel =
        store.channelById(alert.channelRef) ||
        store.channelByName(alert.channelRef) ||
        store.channelBySlackId(alert.channelRef);
      if (!channel) {
        throw new TobanError(`部屋「${alert.channelRef}」がまだありません。先に当番をその部屋へ入れてください。`);
      }
      const result = ingestAlert(store, {
        channelId: channel.id,
        title: alert.title,
        body: alert.body,
        labels: alert.labels,
        status: alert.status,
        source: "受信",
        slackTs: alert.slackTs,
      });
      let threaded = false;
      const token = process.env.SLACK_BOT_TOKEN;
      if (alert.slackTs && channel.slackChannelId && token) {
        try {
          const rendered = renderKnowledge(result.knowledge);
          await postGuidanceThread({
            token,
            channel: channel.slackChannelId,
            threadTs: alert.slackTs,
            text: [rendered.title, ...rendered.paragraphs].join("\n"),
            eventId: result.eventId,
          });
          threaded = true;
        } catch (error) {
          console.error(error);
        }
      }
      results.push({ ...result, threaded });
    }
    return { results };
  });
}
