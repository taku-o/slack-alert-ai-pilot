# 調査メモ（2026年11月）

欲しかったもの:

1. Slack の部屋に入る
2. アラートを種類別に記録する
3. 人の対応を記録する
4. 知っている種類が来たら、対応手順を書く
5. できれば原因のコード箇所を示し、pull request も作る
6. 調査の実行は Claude Code に渡す
7. 部屋A・B・Cで対応が似るので、方針をグループにできる

「公開されているものを丸ごと使う」を先に検討し、無かった部分だけ当番として実装した。

## 結論

丸ごと使える公開ボットは無かった。一番近い公式の組は、**Claude Tag（または On-Call Kit）で調査し、定石の共有が要るなら当番の台帳を足す**、である。Claude の Team / Enterprise がまだ無い会社では、当番単体で 1〜4 と 7 が動き、5 は Claude Code の読み取りと、人が出す PR 用の依頼文までになる。

## 候補

### Anthropic On-Call Kit

<https://github.com/anthropics/oncall-kit>

Apache-2.0。2026年8月公開の参照実装で、コントリビューションは受け付けていない。

アラートが来る、Claude が種類を判定して手順書と `lessons.md` を読む、根拠つきの見立てを書く、人は決めて直す、学びをファイルに残す、というループが文書化されている。手順は Markdown の skill で、監視ツールの名前は `STACK.md` に逃がしてある。過去インシデントから手順の下書きを作るセットアップもある。

足りないところ:

- 常駐ボットではない。Slack では Claude Tag（`@Claude`）が部屋にいて、このリポジトリを読む前提。
- Claude Team または Enterprise が要る。個人プランの Pro / Max / Ultra では Claude Tag は使えない。
- 部屋A・B・Cだけ同じ定石、課金の部屋は別、というグループはデータモデルに無い。同じリポジトリを複数の部屋に読ませれば共有はできるが、グループの付け替えは手作業になる。
- コードを自分では変えない、と明記されている。提案と、人が出す revert PR の話まではある。

思想（人が決める、学びは git に残す、種類ごとに手順を持つ）は当番も同じにした。skill 一式はコピーしていない。未メンテの参照実装をベンダーすると、会社のリポジトリがすぐ古くなる。

### Claude Tag のオンコール

<https://claude.com/docs/claude-tag/admins/setup-oncall>

<https://claude.com/docs/claude-tag/users/use-cases/watch-monitors>

製品機能。組織のオンコールに、接続先とリポジトリと skill をまとめ、選んだ部屋へ付ける。チャンネル名の接頭辞で新しいインシデント部屋に入る、という動きもある。既知の誤報は部屋の指示に書ける。

公式ドキュメントでは、アラートのスレッドで「いつから、何が変わったか、最初に見る場所」を書かせるプロンプトが例になっている。定石を種類ごとに台帳へ蓄積し、部屋グループで出し分ける機能としては書かれていない。公開ベータ。

以前の「Claude Code in Slack」は廃止され、Team / Enterprise は Claude Tag、それ以外は Projects かクラウドセッション、と公式が案内している。

<https://code.claude.com/docs/en/slack>

### Claude Code のスケジュールタスク

<https://code.claude.com/docs/en/headless>

<https://code.claude.com/docs/en/routines>

スケジュール、API、GitHub イベントで Claude Code を起動できる。研究プレビュー。アラートの例は、監視ツールが `/fire` に本文を送り、Claude がスタックトレースと直近のコミットを見て、下書きの pull request を開く、というもの。

非対話の呼び出しは `claude -p`。スクリプトからは `--bare` と、許可するツールの明示が推奨されている。当番の CLI 呼び出しはこのドキュメントに合わせた。`--bare` はサブスクリプションのログインを使わないので、`ANTHROPIC_API_KEY` が要る。

この機能だけでは、部屋への参加も、人の返信の記録も、方針グループも無い。PR を自動で出す段階になったら、当番の中で git を叩くより、この API に依頼文を渡す方が公式の経路に近い。

### Keep

<https://github.com/keephq/keep>

オープンソースのアラート集約。重複排除、エンリッチ、YAML のワークフロー、Slack への通知。本体は MIT で、`ee/` は別ライセンス。

アラートの洪水を一つのキューにまとめる製品であり、Slack の返信を種類の定石として覚える製品ではない。受け口を Datadog や CloudWatch まで増やす段階で、当番の前に置く候補。今回の核ではないので、依存にしていない。

### HolmesGPT

<https://github.com/holmesgpt/holmesgpt>

CNCF Sandbox。Prometheus、Kubernetes、Datadog などを読んで原因を書く。Operator モードは問題を見つけて Slack に言い、GitHub 連携で PR も開ける、と README にある。

Slack の「Ask Holmes」は Robusta の UI アカウントが要る、と開発者が issue で説明している。単体のオープンソースとして部屋に常駐するボットではない。Kubernetes の調査が主なら併用する。定石のグループは持っていない。

### その他の調査ボット

- Vishwakarma は、ランブックをキーワードで選び、調査後の正解・不正解から学びをカテゴリへ足す。フィードバックで手順が育つ点は当番の「定石にする」に近い。Claude Code への委譲と、部屋グループは無い。
- OpsPilot は Alertmanager から Slack へ見立てを書き、Ack / Resolve を持つ。ランブック検索はキーワード。人の対応から定石を作らない。
- OpsAgent はランブックを RAG して、承認後にコマンドを実行できる。実行まで含むので、当番が会社へ持っていく初期の形より権限が広い。

商用の PagerDuty、incident.io、Rootly、FireHydrant はインシデントの進行管理が主で、ソースを会社のリポジトリへ持って帰れるものではない。今回の「ここで作って会社へ持っていく」には合わない。

## 当番で足したもの

| 要件 | 既存で足りるか | 当番 |
| --- | --- | --- |
| 部屋に入る | Claude Tag なら可。契約が要る | Socket Mode の Slack アプリ |
| 種類別に記録 | On-Call Kit の failure class に相当 | アラート名のフィンガープリント |
| 人の対応を記録 | lessons.md を Claude が追記 | スレッドの返信を保存。定石は人がピン |
| 知っている種類へ手順を書く | triage skill が手順書を読む | 同じグループの定石をそのまま出す |
| 箇所と PR | HolmesGPT やスケジュールタスク | 読み取りだけ Claude Code。PR は依頼文 |
| 方針グループ | 見つからなかった | 部屋をグループに付け、定石を共有 |

自動で本番を直す機能は入れていない。On-Call Kit が「提案まで。実行は人」と切っているのと揃えている。誤った定石が次の部屋へコピーされる方が、誤ったコマンドが走ることの次に高い。定石は明示的な操作だけで更新する。
