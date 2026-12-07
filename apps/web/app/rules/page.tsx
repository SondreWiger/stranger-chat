import Link from "next/link";

export const metadata = { title: "Rules · Stranger Chat" };

export default function Rules() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6 leading-relaxed">
      <h1 className="text-3xl font-semibold">Rules</h1>
      <p>Stranger Chat is an anonymous chat with random strangers on Discord. It is for adults only.</p>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">1. 18+ only</h2>
        <p>You must be 18 or older. Anyone who says or shows they are under 18 is banned permanently. If someone tells you they are under 18, stop the chat and report them.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">2. Zero tolerance for child abuse</h2>
        <p>Never share, ask for or talk about sexual content involving minors, including drawings, &quot;roleplay&quot; and &quot;age play&quot;. It is reported to NCMEC and the police (Kripos in Norway), and the account is banned for good.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">3. Adult content needs consent</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Sexual content is only allowed in Adult mode, and only with people who also turned it on.</li>
          <li>If someone says no or stop, stop.</li>
          <li>Never share intimate images of anyone else, real people without permission, or anything non-consensual.</li>
          <li>Images and videos are checked by our moderators in all chats, Adult mode included, to catch abuse and protect minors.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">4. Be decent</h2>
        <p>No threats, harassment, hate, scams, spam, advertising or sharing anyone&apos;s personal information. Don&apos;t send links that track or log people.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">5. Stay safe</h2>
        <p>Don&apos;t share your real name, address, school, workplace, socials or face unless you are sure. Anyone can claim to be anyone. Staff will never ask for your password. Use <code>/report</code> when something is wrong. Reports are reviewed by people.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">6. Bans and appeals</h2>
        <p>Breaking the rules can get you suspended or banned. Several reports can suspend you automatically while a moderator reviews them. If you think a ban is a mistake, use <code>/appeal</code>.</p>
      </section>
      <p className="text-sm text-zinc-400">
        See also the <Link href="/privacy">privacy notice</Link>. Discord&apos;s own Terms and Community Guidelines apply too.
      </p>
    </main>
  );
}
