# 当番

Slack の部屋に入り、アラートを種類別に覚え、人が書いた対応を定石として残します。同じ種類がもう一度来たら、「このように対応してください」とその定石を出します。部屋A・B・Cのように対応が似る部屋は、方針グループで定石を共有します。原因の箇所を探す処理は Claude Code に渡し、当番自身はコードを変えません。

画面だけでも一通り触れます。Slack のトークンが無くても、見本の4部屋で同じ動きを確認できます。

## 画面での確認

```bash
npm install
npm test
npm run dev
```

ブラウザで開くと、部屋Aには Pod 再起動の定石が、部屋Dには決済の定石が入っています。部屋Bは空です。

1. 部屋Bで「Pod の再起動ループ」を流す。佐藤の定石が出ます。グループが同じだからです。
2. 部屋Dで同じアラートを流す。「初めて見ました」になります。課金グループにはその定石が無いからです。
3. 部屋Cで「ディスク残量」を流し、対応を書いて定石にする。部屋Aで同じものを流すと、その定石が出ます。
4. 「原因の箇所を調べる」は、既定ではデモの見立てです。ファイルは変更しません。

## 会社の Slack につなぐ

1. [api.slack.com/apps](https://api.slack.com/apps) で **Create New App** → **From a manifest** を選び、`slack/manifest.json` を貼る。
2. **Socket Mode** を有効にし、アプリレベルトークン（`connections:write`）を作る。これが `SLACK_APP_TOKEN`。
3. ワークスペースにインストールし、ボットトークンを `SLACK_BOT_TOKEN` にする。
4. `.env.example` を `.env` にコピーして、トークンを入れる。
5. 別のターミナルで `npm run slack`。
6. 対象の部屋で `/invite @当番`。最初の方針グループは「共通・初期」です。

部屋での操作:

- `[FIRING]`、`アラート:`、`【発火】` の形の投稿を種類として記録します。案内は部屋のタイムラインには出さず、その投稿のスレッドに返します。雑談は無視します。
- スレッドに対応を書くと記録します。次は「前回はこう対応しました」と出します。「一次対応: 手順」または「最新の返信を一次対応にする」で、次回の手順にします。
- `/toban group 課金` で、その部屋の方針グループを変えます。無ければ作ります。
- `/toban kinds` で、そのグループの一次対応を見ます。
- `/toban import` で、その部屋の過去ログとスレッドを台帳に入れます。取り込みのときは部屋に書きません。
- 「原因の箇所を調べる」は Claude Code に読み取りを頼み、結果も同じスレッドに返します。

画面の「方針」では、対応した種類と方針を一覧し、まだ出ていない種類の方針も先に登録できます。次に同じ種類が来たら、その投稿のスレッドで案内します。

## 既存のアラートログを読み込む

画面の「方針」に貼るか、ファイルを渡します。部屋がログに無い行は、選んだ部屋に入ります。同じ時刻の同じ文、または同じ Slack の時刻は二度入れません。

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
- Slack の書き出し。アラートの投稿と、そのスレッドの人の返信。ボットの返信は方針にしません。

受信口に `slackTs`（そのアラート投稿の `ts`）を付けると、記録したうえで案内をそのスレッドに返します。`ts` が無い受信は台帳だけに残り、部屋には書きません。

Alertmanager からは、トークンを付けて送ってください。`channel` ラベルか `?channel=部屋A` で部屋を指定します。

```bash
curl -X POST "http://127.0.0.1:4317/api/ingest?channel=部屋A" \
  -H "Authorization: Bearer $TOBAN_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"firing","alerts":[{"status":"firing","labels":{"alertname":"PodCrashLooping","service":"api"},"annotations":{"description":"再起動中"}}]}'
```

受信口は `TOBAN_INGEST_TOKEN` が無いと開きません。画面の書き込みを止めるときは `TOBAN_DEMO=0` です。

## Claude Code に調べさせる

同じマシンに Claude Code を入れ、調べたいリポジトリを向けます。

```bash
TOBAN_CLAUDE=cli
TOBAN_REPO=/path/to/your/service
ANTHROPIC_API_KEY=...
```

呼び方は公式の非対話モードです。`--bare -p`、使えるツールは `Read,Grep,Glob`、`--permission-prompts none`。変更も push もしません。依頼の文面は `prompts/investigate.md` と同じ方針です。

PR が必要なら、画面か Slack に出る依頼文を、そのリポジトリで Claude Code に渡してください。当番は下書きの文を作るところで止めます。公式のスケジュールタスク（研究プレビュー）が API から下書き PR を開く例を出しているので、会社でそれを使えるなら調査の実行はそちらへ寄せられます。

## なぜ自作したか

2026年11月に、公開されているボットと公式機能を調べました。丸ごと使えるものはありませんでした。詳しくは [RESEARCH.md](RESEARCH.md) と、画面の「調査の結論」です。

短く言うと次のとおりです。

- [On-Call Kit](https://github.com/anthropics/oncall-kit) が構想に一番近い。動くサービスではなく、Claude Tag（Team / Enterprise）に読ませる手順書です。
- Claude Code のスケジュールタスクは、アラートを調べて下書き PR を開く例がある。部屋の記憶と方針グループは無い。
- Keep はアラートの集約、HolmesGPT はインフラの調査。人が書いた定石を部屋グループで覚えない。

当番が持つのは、その足りない台帳です。調査そのものは Claude Code に渡します。

## 決めてある挙動

- 種類はアラート名です。`alertname` か `toban_kind` が無ければ、タイトルから名前を取ります。Pod 名、IP、時刻では分けません。
- スレッドの返信は対応として記録します。次の同じ種類では「前回はこう対応しました」と出します。
- 「一次対応: 手順」「こう対応する: 手順」と書いたもの、または方針の画面で登録した文だけを、次回の手順にします。様子見の返信は手順にしません。
- 当番の案内は、アラート投稿のスレッドにだけ書きます。`reply_broadcast` は使いません。
- 一次対応は方針グループの中だけで共有します。部屋を移すと、その後のアラートは移動先の一次対応を見ます。過去の記録は元のグループに残ります。
- 直近10分に同じ部屋・同じ種類があれば、その旨を足します。
- 当番は本番を直しません。人が定石を決め、人が PR を出します。
