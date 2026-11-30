import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";

export default function AboutPage() {
  return (
    <div>
      <SiteHeader current="about" />
      <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-xs tracking-[0.18em] text-muted-foreground">SURVEY</p>
      <h1 className="font-mincho text-4xl">既存のものを調べて、足りないところだけ作った</h1>
      <p className="mt-4 text-sm leading-7">
        部屋に入ったらアラートを種類で覚え、人の対応を残し、次の同じアラートには「このように対応してください」と書く。余裕があれば原因の箇所や pull request まで。処理は Claude Code に渡す。部屋A・B・Cの対応が似るので、方針をグループにしたい。
      </p>
      <p className="mt-3 text-sm leading-7">
        2026年11月時点で、これを丸ごと引き受ける公開ボットは見つかりませんでした。近いものはあります。当番は、そのうち「人が書いた定石を、部屋のグループで覚えておく」部分だけをコードにしています。
      </p>

      <section className="mt-8 space-y-4">
        <h2 className="font-mincho text-2xl">そのまま使えるか</h2>
        <Article
          title="Anthropic On-Call Kit"
          href="https://github.com/anthropics/oncall-kit"
          body="構想に一番近いです。アラートを種類に分け、lessons.md に学びを残し、次の調査でその種類の手順を読む。人が決め、Claude は提案する、まで決まっています。ただし動くボットではなく、Claude Team / Enterprise の Claude Tag（Slack の @Claude）に読ませる Markdown です。メンテされない参照実装で、部屋ごとの方針グループもデータとしては持っていません。同じリポジトリを複数の部屋に読ませれば共有はできます。"
        />
        <Article
          title="Claude Tag のオンコール"
          href="https://claude.com/docs/claude-tag/admins/setup-oncall"
          body="製品として、選んだ Slack の部屋でアラートを調べます。会社が Claude の Team か Enterprise を契約するなら、調査そのものはこちらに寄せた方がよいです。定石の台帳と、部屋A・B・Cだけ同じ手順にする、という仕分けは製品の機能としては見当たりませんでした。公開ベータです。"
        />
        <Article
          title="Claude Code のスケジュールタスク"
          href="https://code.claude.com/docs/en/routines"
          body="監視ツールから API で起動し、アラートを調べて下書きの pull request を開く、という例が公式にあります。研究プレビューです。部屋への参加、人の返信の記録、方針グループはありません。当番が PR を自分で作らないのは、この公式の経路へ後から渡せるようにするためです。"
        />
        <Article
          title="Keep"
          href="https://github.com/keephq/keep"
          body="オープンソースのアラート集約です。重複排除、ワークフロー、Slack 通知が本業で、ライセンスは本体 MIT です。人が Slack に書いた対応を種類の定石として覚える機能ではありません。アラートの受け口を増やしたくなったら、当番の前段に置く候補です。"
        />
        <Article
          title="HolmesGPT"
          href="https://github.com/holmesgpt/holmesgpt"
          body="CNCF の調査エージェントで、原因を調べ、条件が揃えば PR も開けます。Slack のボタンは Robusta 側の機能で、単体のオープンソースアプリとしては完結していません。Kubernetes の調査が主目的なら併用が向きます。部屋をまたぐ定石の記憶は持っていません。"
        />
        <Article
          title="Vishwakarma / OpsPilot / OpsAgent"
          href="https://github.com/vijaygupta18/Vishwakarma"
          body="自前のランブックと、調査結果への正解・不正解から学びを残すボットはあります。どれも Claude Code に処理を渡す形ではなく、インフラ調査用のエージェントです。定石を人が明示してピンする、という当番の操作は Vishwakarma のフィードバックに近いです。"
        />
      </section>

      <section className="mt-8">
        <h2 className="font-mincho text-2xl">当番が引き受けた範囲</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7">
          <li>Slack に招待されると部屋を台帳に入れ、最初は「共通・初期」という方針グループに置きます。</li>
          <li>アラート名で種類を分けます。Pod 名、IP、時刻が違っても同じ種類です。</li>
          <li>スレッドの返信は対応として残し、次回は「前回はこう対応しました」と出します。「一次対応: 手順」と書くと、次からの手順になります。</li>
          <li>同じグループの別の部屋で同じ種類が来たら、一次対応をその投稿のスレッドに出します。</li>
          <li>原因の箇所は Claude Code の読み取り（Read / Grep / Glob）に渡します。変更、commit、push はしません。</li>
          <li>PR が欲しければ、Claude Code に貼る依頼文を作ります。出すかどうかは人が決めます。</li>
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="font-mincho text-2xl">会社へ持っていくとき</h2>
        <p className="mt-3 text-sm leading-7">
          Claude の Team 契約があり、Slack に @Claude を入れられるなら、調査ループは On-Call Kit と Claude Tag に寄せてください。当番は、その契約が無い、または定石を自前の台帳で持ちたいときの実行系です。手順はリポジトリの README にあります。
        </p>
      </section>

      <Link href="/playbooks" className={`${buttonVariants({ variant: "outline" })} mt-8`}>
        方針を見る
      </Link>
    </main>
    </div>
  );
}

function Article({ title, href, body }: { title: string; href: string; body: string }) {
  return (
    <article className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <h3 className="font-medium">
        <a className="underline decoration-border underline-offset-4" href={href}>
          {title}
        </a>
      </h3>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">{body}</p>
    </article>
  );
}
