// Public privacy information: what is collected, why, who sees it, how long it is kept and how to use your rights.
// Written to match what the system does. Have it reviewed against your organisation's own legal position
// (Privacy Act 1988 / APPs, state health records law, and the GDPR if you have members in the UK or EU) before relying on it.

export const metadata = { title: "Privacy", description: "How personal information is collected, used, kept and corrected." };

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    <h2 className="text-xl font-black text-[#06054e]">{title}</h2>
    <div className="space-y-2 text-slate-700">{children}</div>
  </section>
);

export default function PrivacyPage() {
  const contact = String(process.env.PRIVACY_OFFICER_EMAIL ?? "").trim();
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-black text-[#06054e]">Privacy</h1>
        <p className="text-slate-600">How your club, association and this system handle your personal information. We follow the Australian Privacy Principles, and apply the same rights to members in the UK, the EU and elsewhere.</p>
      </header>

      <Section title="What we collect and why">
        <p>To run your membership and your hockey we hold your name, date of birth, contact details, address, emergency contacts and, if you give it, health and medical information needed to keep you safe. We also hold registrations and payments, teams and match records, selection and nomination records, coaching, umpiring and safety credentials, and any suspension or safety record that applies to you.</p>
        <p>We use it to register you, run competitions and selection, keep people safe, take payment, and tell you about things you need to know. Optional messages, such as weekly tips, are only sent while you have them switched on.</p>
      </Section>

      <Section title="Who sees it">
        <p>Your club and your association see what they need to run your membership. Selectors, coaches and officials see what their role needs. Medical and certificate files you upload are private and are opened only through logged screens. Match results, team lists and ladders are public.</p>
        <p>Some services that run the system store or send information outside Australia (for example hosting, database, email, SMS and payment providers). We choose providers that protect it, and we do not sell personal information.</p>
      </Section>

      <Section title="How long we keep it">
        <p>Financial and registration records are kept for 7 years. Safety, conduct and suspension records are kept as long as needed for safety and legal reasons. Uploaded certificates are deleted 12 months after they are finished with. When a membership has ended for 7 years we review the record and remove or de-identify it. Delivery logs and expired notices are cleared automatically.</p>
      </Section>

      <Section title="Your rights">
        <p>You can ask to see what we hold, have it corrected, stop marketing, pause how it is used, or have it deleted. Signed in members can do all of this from <strong>My privacy</strong>, including downloading a copy straight away. There is no charge. We reply within 30 days and check who is asking first.</p>
        <p>Some records must be kept by law or for safety. If we cannot fully meet a request we will tell you what we are keeping and why. Where information was deleted, a record that had to be kept no longer identifies you.</p>
        <p>A parent or guardian can ask for a child&apos;s information through the club, which will check who is asking.</p>
      </Section>

      <Section title="Questions and complaints">
        <p>{contact ? <>Contact us at <a className="underline" href={`mailto:${contact}`}>{contact}</a>, or through your club.</> : <>Contact your club or association.</>} If you are not satisfied with our response you can complain to the Office of the Australian Information Commissioner at oaic.gov.au. If you are in the UK or EU you can also complain to your data protection authority, such as the ICO in the UK.</p>
        <p>If we find that personal information has been accessed or lost in a way that is likely to cause serious harm, we will tell the people affected and the regulator as the law requires.</p>
      </Section>
    </main>
  );
}
