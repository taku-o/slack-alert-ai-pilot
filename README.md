# 当番

Slack の部屋に入り、アラートを種類別に覚え、人が書いた一次対応を残します。同じ種類がもう一度来たら、その手順をスレッドに出します。前回どうしたかも、誰がいつ何をしたかとして添えます。対応が似る部屋は、方針グループで手順を共有します。原因の箇所は Claude Code がコードを読んで示し、直すための依頼文まで同じスレッドに揃えます。

## 画面での確認

```bash
npm install
npm test
npm run dev
```

ブラウザで、部屋ごとのスレッドと一次対応を確認できます。

## 会社の Slack につなぐ

1. [api.slack.com/apps](https://api.slack.com/apps) で **Create New App** → **From a manifest** を選び、`slack/manifest.json` を貼る。
2. **Socket Mode** を有効にし、アプリレベルトークン（`connections:write`）を作る。これが `SLACK_APP_TOKEN`。
3. ワークスペースにインストールし、ボットトークンを `SLACK_BOT_TOKEN` にする。
4. `.env.example` を `.env` にコピーして、トークンを入れる。
5. 別のターミナルで `npm run slack`。
6. 対象の部屋で `/invite @当番`。最初の方針グループは「共通・初期」です。

部屋での操作:

- `[FIRING]`、`アラート:`、`【発火】` の形の投稿を種類として記録します。案内はその投稿のスレッドに返します。
- スレッドに対応を書くと記録します。次は「前回はこう対応しました」と出します。「一次対応: 手順」または「最新の返信を一次対応にする」で、次回の手順にします。
- `/toban group 課金` で、その部屋の方針グループを変えます。無ければ作ります。
- `/toban kinds` で、そのグループの一次対応を見ます。
- `/toban import` で、その部屋の過去ログとスレッドを台帳に入れます。
- 「原因の箇所を調べる」は Claude Code に読み取りを頼み、結果も同じスレッドに返します。

画面の「方針」では、対応した種類と方針を一覧し、まだ出ていない種類の方針も先に登録できます。次に同じ種類が来たら、その投稿のスレッドで案内します。

## 既存のアラートログを読み込む

画面の「方針」に貼るか、ファイルを渡します。部屋がログに無い行は、選んだ部屋に入ります。同じ時刻の同じ文、または同じ Slack の時刻は、一度だけ台帳に入ります。

```bash
npm run import -- examples/alerts.txt
npm run import -- examples/alerts.csv --channel 部屋A
npm run import -- examples/alerts.json
```

読める形:

- テキスト。`部屋: 部屋C` のあと、`[FIRING]` の行。`定石: 名前: 手順` がその種類の方針になります。
- CSV。`channel,title,body,at,author,response,pin`
- JSON。`channel`、`title`、`responses`。1行1件の JSONL も。
- Alertmanager の webhook と同じ `{ "alerts": [...] }`。
- Slack の書き出し。アラートの投稿と、そのスレッドの人の返信。

受信口に `slackTs`（そのアラート投稿の `ts`）を付けると、記録したうえで案内をそのスレッドに返します。

Alertmanager からは、トークンを付けて送ってください。`channel` ラベルか `?channel=部屋A` で部屋を指定します。

```bash
curl -X POST "http://127.0.0.1:4317/api/ingest?channel=部屋A" \
  -H "Authorization: Bearer $TOBAN_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"firing","alerts":[{"status":"firing","labels":{"alertname":"PodCrashLooping","service":"api"},"annotations":{"description":"再起動中"}}]}'
```

受信口は `TOBAN_INGEST_TOKEN` で受け付けます。画面の書き込みを止めるときは `TOBAN_DEMO=0` です。

## Claude Code に調べさせる

同じマシンに Claude Code を入れ、調べたいリポジトリを向けます。

```bash
TOBAN_CLAUDE=cli
TOBAN_REPO=/path/to/your/service
ANTHROPIC_API_KEY=...
```

呼び方は公式の非対話モードです。`--bare -p`、使えるツールは `Read,Grep,Glob`、`--permission-prompts none`。読み取った原因の箇所と、直すための依頼文をスレッドに出します。依頼の文面は `prompts/investigate.md` と同じ方針です。

依頼文をそのリポジトリの Claude Code に渡すと、PR の下書きに進めます。

## 決めてある挙動

- 種類はアラート名です。`alertname` か `toban_kind` が無ければ、タイトルから名前を取ります。Pod 名、IP、時刻が違っても、同じアラート名は同じ種類です。
- スレッドの返信は対応として記録します。次の同じ種類では「前回はこう対応しました」と出します。
- 「一次対応: 手順」「こう対応する: 手順」と書いたもの、または方針の画面で登録した文が、次回の手順になります。
- 案内は、アラート投稿のスレッドに書きます。
- 一次対応は方針グループの中で共有します。部屋を移すと、その後のアラートは移動先の一次対応を見ます。過去の記録は元のグループに残ります。
- 直近10分に同じ部屋・同じ種類があれば、その旨を足します。
- 一次対応は人が決めます。当番は次回の手順と、直すための依頼文を残します。
