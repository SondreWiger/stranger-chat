import Link from "next/link";

export const metadata = { title: "Privacy · Stranger Chat" };

export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6 leading-relaxed">
      <h1 className="text-3xl font-semibold">Privacy notice</h1>
      <p>This describes what Stranger Chat stores about you, why, and for how long. The service is run from Norway and the data is stored in the EU.</p>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What we don&apos;t store</h2>
        <p>Your text messages. During a normal chat, text passes from one DM to the other and is not saved. The other person never sees your Discord name or profile through the bot.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What we store</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Your Discord user id, when you accepted the rules and confirmed you are 18+, and your settings (interests, Adult mode). Kept while you use the bot. Deleted after 12 months of no activity.</li>
          <li>Chat records: who chatted with whom, when, for how long and how many messages. Never the content. Ratings too. Kept 90 days.</li>
          <li>Reports, moderator decisions, bans and appeals. Kept up to 12 months after they are closed. Child-safety bans are permanent.</li>
          <li>
            <strong>Image review:</strong> every image and video sent through the bot, in all chats including Adult mode, is put in a review queue for our moderators, to catch abuse and protect minors. We store only Discord&apos;s link to the file (which stops working on Discord&apos;s side within about a day), who sent it and in which chat, never a copy of the file. Deleted after 7 days.
          </li>
          <li>
            <strong>Evidence:</strong> if a chat is reported or our safety checks flag it, the last messages of that chat (up to 100) are saved for moderators. Images are not saved, only their file name and Discord link. Kept 90 days, or 12 months for child-safety cases, and longer only if the police need them.
          </li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Why</h2>
        <p>To run the service (contract) and to keep users safe, especially children (legitimate interest, and legal obligations to report child sexual abuse material).</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Who sees it</h2>
        <p>Only our moderators. We share information with the police or NCMEC only in cases of suspected child sexual exploitation or when the law requires it. Data is hosted by Neon (database, EU), Vercel (this website) and Wispbyte (the bot).</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Your rights</h2>
        <p>
          Use <code>/deletedata</code> in the bot to delete your data. Records we need to keep people safe (bans, reports, evidence) stay until they expire. For access requests or other questions, ask in the support server. You can also complain to Datatilsynet (the Norwegian Data Protection Authority).
        </p>
      </section>
      <p className="text-sm text-zinc-400"><Link href="/rules">Rules</Link></p>
    </main>
  );
}
