import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Terms & Conditions',
  description: 'The terms that apply when you use Udyaibase: accounts, listings, payments, content and your responsibilities.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <h1 className="font-sora font-bold text-xl sm:text-2xl text-navy dark:text-white mb-6">
        Terms & Conditions
      </h1>
      <div className="prose prose-sm dark:prose-invert prose-blue max-w-none">
        <p className="text-sm text-gray-500 mb-8"><strong>Last updated:</strong> November 3, 2026</p>

        <p>
          Welcome to Udyaibase. By accessing or using our website, newsletters, funding resources, directories, event platform, job board, and related services (collectively, &quot;Services&quot;), you agree to abide by and be bound by the following Terms & Conditions. If you do not agree with any of these terms, please do not use our Services.
        </p>

        <h2>1. Eligibility</h2>
        <p>
          You must be at least <strong>18 years of age</strong> to use our Services. By using our Services, you represent and warrant that you are at least 18 years old and have the legal capacity to enter into these Terms. We do not knowingly collect data from or provide services to individuals under 18 years of age.
        </p>

        <h2>2. Scope of Services</h2>
        <p>
          Udyaibase is an informational platform dedicated to the Indian Artificial Intelligence ecosystem. We provide news, startup directory listings, AI tool reviews, funding reports, event management, a job board, and editorial content. All content provided is for informational purposes only and does not constitute professional, financial, or investment advice.
        </p>

        <h2>3. Intellectual Property Rights</h2>
        <p>
          All graphics, texts, logos, structural design, and multimedia content featured on Udyaibase are the exclusive property of Udyaibase or its respective licensors. Users are granted a limited, non-exclusive license to use the content for personal, non-commercial purposes.
        </p>
        <p>
          Scraping, copying, or republishing our comprehensive startup directories, funding data, or news articles without explicit written authorization is strictly prohibited and subject to legal action.
        </p>

        <h2>4. User Accounts</h2>
        <p>
          When you create an account (Founder, Employer, or Organizer), you are responsible for maintaining the confidentiality of your credentials and for all activities that occur under your account. You agree to provide accurate, current, and complete information during registration and to update it as necessary. We reserve the right to suspend or terminate accounts that violate these Terms or provide false information.
        </p>

        <h2>5. User-Submitted Content</h2>
        <p>
          When you submit information (e.g., startup profiles, tool listings, event details, job postings, comments) to Udyaibase, you grant us a worldwide, royalty-free license to use, reproduce, modify, and publish this content for the purpose of operating our Services. You guarantee that any submitted material is accurate, lawful, and does not infringe upon third-party rights. We reserve the right to reject or remove content at our discretion.
        </p>

        <h2>6. User Conduct</h2>
        <p>While using our Services, you agree that you will not:</p>
        <ul>
          <li>Misrepresent your identity or affiliation with any organization or startup.</li>
          <li>Attempt to breach or probe the security vulnerabilities of our hosting environment.</li>
          <li>Transmit any malicious software, viruses, or harmful code.</li>
          <li>Engage in automated scraping or systematic extraction of data from our APIs or pages.</li>
          <li>Use the Services to send unsolicited communications or spam.</li>
          <li>Attempt to gain unauthorized access to other user accounts.</li>
        </ul>

        <h2>7. Payments and Billing</h2>
        <p>
          Certain features of our Services (such as premium tool listings, job postings, and event promotions) require payment. All payments are processed securely through <strong>Razorpay</strong>, a PCI-DSS compliant payment gateway. We do not store your credit/debit card information on our servers.
        </p>
        <ul>
          <li>All prices are in Indian Rupees (INR). Plan and Event Boost prices are shown before GST; 18% GST is added at checkout and shown separately on your invoice.</li>
          <li>Payment is due at the time of purchase. Access to paid features is granted upon successful payment confirmation.</li>
          <li>Employer plans (Growth, Pro and Scale) and event host Pro are prepaid monthly (30 days) or yearly (365 days). No plan renews automatically.</li>
          <li><strong>Founding member price:</strong> the first 50 employer workspaces to buy a yearly plan get 30% off yearly prices. The founding price applies to renewals for 24 months from the first founding purchase, as long as the plan never lapses to Free. If it lapses, standard prices apply from then on. It cannot be combined with other offers. The same applies to event host Pro for the first 20 hosts on a yearly plan.</li>
          <li>When a paid plan ends, it keeps working for 3 grace days, except that new AI candidate reviews and new event promo emails pause. After that the account moves to the Free plan. Nothing is deleted; if more jobs are open than the Free plan allows, the most recently published stay open and the rest are paused.</li>
          <li>New employer workspaces get a free 7-day Pro trial from their first published job, and a host&apos;s first published event gets a free Event Boost. These are one per account and one per company or startup, need no payment, and end without grace days. We may change or end free trials for new accounts at any time.</li>
          <li>An Event Boost is a one-time purchase for a single event and lasts until that event ends.</li>
          <li>Plan limits (open jobs, upcoming events, registrations per event, teammates, AI reviews and promo emails) are shown on your Plans &amp; billing page and may change with notice for future periods.</li>
          <li>You are responsible for keeping your billing details (legal name, GSTIN, address and invoice email) correct. GST invoices are issued with the details saved at the time of payment and emailed to your invoice email.</li>
          <li>Refunds, and the GST credit notes issued for them, are governed by our <a href="/refund">Refund Policy</a>.</li>
        </ul>

        <h2>7A. Hiring and Event Workspaces</h2>
        <ul>
          <li>The verified owner of a startup or event account is responsible for every job and event published from it, including those published by teammates they invite. Owners are notified when a teammate publishes a job and can remove a teammate at any time.</li>
          <li>Jobs must be real, open roles. Employers must never ask candidates to pay for a job, training or equipment. Reported jobs may be hidden while we review them, and jobs that break these rules are closed.</li>
          <li>Paid plans may include AI screening that summarises a candidate&apos;s resume against the job. It is a suggestion for the hiring team; it never rejects or moves a candidate on its own, and every hiring decision is made by a person.</li>
          <li>Promo emails for events are sent by Udyaibase, in our layout, only to people who asked to hear about events in their area, and always include an unsubscribe link.</li>
        </ul>

        <h2>7B. Funding Data Downloads</h2>
        <ul>
          <li>The free Funding Snapshot (PDF) and the paid funding datasets (Excel) both need a verified email: we send a 6-digit code to confirm the address is yours. Downloading either also subscribes that email to the Udyaibase newsletter, as stated next to the checkbox you tick. You can unsubscribe at any time.</li>
          <li>Paid dataset prices are shown including 18% GST. A GST tax invoice is emailed after payment. Each purchase is a one-time payment; nothing renews automatically.</li>
          <li>Your download link works for the period and number of downloads shown at purchase (7 days and 5 downloads for Starter, Growth, Pro and Scale; 12 months for Full Dataset). Every download is built from the latest data for the choices you made when buying.</li>
          <li><strong>Data licence:</strong> datasets are licensed for use by the buyer and their organisation for research, analysis and internal work. You may quote figures and short extracts with credit to Udyaibase. You may not resell, republish, share or redistribute a dataset, in full or in substantial part, or use it to build a competing database. Each file is marked with the buyer&apos;s email and order number.</li>
          <li>Funding data comes from public announcements, press coverage and founder submissions. We work to keep it accurate but cannot guarantee it is complete or error-free. Please tell us about corrections at support@udyaibase.com.</li>
          <li>Refunds for datasets are covered by our <a href="/refund">Refund Policy</a>.</li>
        </ul>

        <h2>8. Newsletter and Marketing Communications</h2>
        <p>
          We send marketing emails only with your explicit consent, obtained through a double opt-in process, or by confirming your email with a one-time code and ticking a consent box (for example, when downloading funding data). You can unsubscribe at any time using the one-click unsubscribe link in every email. By subscribing, you consent to receiving newsletters, event updates, and promotional content. Your consent can be withdrawn at any time without affecting the lawfulness of processing done prior to withdrawal. See our <Link href="/privacy">Privacy Policy</Link> for details on how we handle your data.
        </p>

        <h2>9. External Links</h2>
        <p>
          Our platform frequently contains links to external websites, startups, and resources. These links do not imply an endorsement of the linked services. We hold no responsibility for the accuracy, legality, or content of these external sites.
        </p>

        <h2>10. Disclaimer of Warranties</h2>
        <p>
          The Services are provided strictly on an &quot;AS IS&quot; and &quot;AS AVAILABLE&quot; basis. While we strive to maintain accurate funding data and news regarding the Indian AI landscape, we offer no absolute guarantees or warranties, express or implied, regarding the timeliness, completeness, or reliability of any data.
        </p>

        <h2>11. Limitations of Liability</h2>
        <p>
          Under no circumstances shall Udyaibase, its directors, employees, or affiliates be liable for any indirect, incidental, consequential, special, or exemplary damages — including but not limited to loss of business, reduced profits, or lost data — resulting from your use of or reliance upon the Services. Our total liability for any claim arising from these Terms shall not exceed the amount you paid to us in the 12 months preceding the claim, or INR 5,000, whichever is greater.
        </p>

        <h2>12. Indemnification</h2>
        <p>
          You agree to indemnify and hold harmless Udyaibase, its directors, employees, and affiliates from any claims, losses, damages, liabilities, and expenses (including legal fees) arising from your use of the Services, your violation of these Terms, or your infringement of any third-party rights.
        </p>

        <h2>13. Termination</h2>
        <p>
          We may suspend or terminate your access to the Services at any time, with or without cause, with or without notice. Upon termination, your right to use the Services ceases immediately. Sections relating to intellectual property, limitation of liability, indemnification, and governing law survive termination.
        </p>

        <h2>14. Governing Law & Jurisdiction</h2>
        <p>
          These Terms & Conditions shall be governed by and construed in accordance with the laws of India. Any disputes arising from the use of our Services shall fall under the exclusive jurisdiction of the courts situated in Vijayawada, Andhra Pradesh.
        </p>

        <h2>15. Modifications</h2>
        <p>
          We reserve the right to modify these Terms at any time. Material changes will be communicated via email to registered users or through a prominent notification on our website. Continued use of the Services after changes are posted constitutes acceptance of the revised Terms.
        </p>

        <p className="mt-8">
          <strong>Contact Us:</strong> legal@udyaibase.com
        </p>
      </div>
    </div>
  );
}
