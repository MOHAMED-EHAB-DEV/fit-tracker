import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_LINK, LegalList, LegalPage, LegalSection, Lead } from "@/components/marketing/LegalPage";
import { CONTACT_URL, OPERATOR_NAME, PRIVACY_PATH, TERMS_PATH } from "@/lib/marketing/legal";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The terms for using FitTracker: your account, your data, AI features, health and safety, and the limits of the service.",
  alternates: { canonical: TERMS_PATH },
  robots: { index: false, follow: true },
};

const SECTIONS = [
  { id: "agreement", title: "Agreeing to these terms" },
  { id: "service", title: "The service" },
  { id: "health", title: "Not medical advice" },
  { id: "account", title: "Your account" },
  { id: "content", title: "Your data" },
  { id: "ai", title: "AI features" },
  { id: "use", title: "Acceptable use" },
  { id: "android", title: "The Android app" },
  { id: "licence", title: "The software" },
  { id: "ending", title: "Suspension and ending" },
  { id: "liability", title: "No warranty, and limits of liability" },
  { id: "changes", title: "Changes to these terms" },
] as const;

/** Terms of service. The text is the owner's: change it only with the owner's approval, and bump LEGAL_LAST_UPDATED. */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      contents={SECTIONS}
      intro={
        <p>
          These terms apply to FitTracker, a free personal fitness app run by {OPERATOR_NAME}, on the web and on Android. The{" "}
          <Link href={PRIVACY_PATH} className={LEGAL_LINK}>
            privacy notice
          </Link>{" "}
          explains how your data is handled.
        </p>
      }
    >
      <LegalSection id="agreement" title="1. Agreeing to these terms">
        <p>
          By creating an account or using FitTracker, you agree to these terms. If you do not agree, do not use the app. You
          must be old enough to agree to these terms where you live.
        </p>
      </LegalSection>

      <LegalSection id="service" title="2. The service">
        <p>
          FitTracker lets you log training, cardio, meals, water, steps, habits, plans and body check-ins, and offers AI
          estimates and suggestions. It is free to use and is offered as it is, as a personal project. Features may change, be
          limited or be removed, and the service may be unavailable at times or stop altogether.
        </p>
      </LegalSection>

      <LegalSection id="health" title="3. Not medical advice">
        <LegalList>
          <li>
            FitTracker is a tracking tool, not a medical device, and does not diagnose, treat or prevent any condition.
          </li>
          <li>
            Calorie targets, calories burned, body-fat estimates, heart-rate zones, training load, meal estimates and anything
            the Coach or other AI features say are estimates. They can be wrong.
          </li>
          <li>
            Talk to a doctor or other qualified professional before starting a new training or nutrition plan, especially if you
            are pregnant, have a medical condition, take medication, or have or have had an eating disorder.
          </li>
          <li>Stop exercising and get help if you feel pain, faintness, dizziness or shortness of breath.</li>
          <li>
            When you record a ride, run or walk, keep your attention on the road and follow traffic rules. Do not handle the
            phone while moving.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="account" title="4. Your account">
        <LegalList>
          <li>Give a real email address you can read; it is how you reset your password.</li>
          <li>Keep your password to yourself. An account is for one person.</li>
          <li>
            You are responsible for what is done with your account. If you think someone else has used it, change your password
            and use Sign out everywhere else in Settings.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="content" title="5. Your data">
        <LegalList>
          <li>What you log and upload stays yours.</li>
          <li>
            You allow FitTracker to store, process and display it, and to send it to the services listed in the privacy notice,
            only so the app can work for you. This permission ends when your data is deleted.
          </li>
          <li>
            Upload only photos and files you have the right to use. Do not upload photos of other people without their
            permission.
          </li>
          <li>
            Keep your own copy of anything that matters to you: export your data from Settings from time to time. FitTracker
            cannot promise that data will never be lost.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="ai" title="6. AI features">
        <LegalList>
          <li>
            AI features run on Google Gemini. Without your own key they use a shared, limited quota, which may run out or be
            changed or withdrawn at any time.
          </li>
          <li>
            <Lead>Check every suggestion</Lead> before you accept it. Nothing the AI prepares is saved until you accept it, and
            what you accept is your choice.
          </li>
          <li>
            If you add your own Gemini key, you are responsible for following Google&apos;s terms for it and for any cost on your
            Google account.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="use" title="7. Acceptable use">
        <p>Do not:</p>
        <LegalList>
          <li>break the law with FitTracker, or use it to harm anyone;</li>
          <li>try to reach another person&apos;s account or data, or test, probe or break the app&apos;s security;</li>
          <li>get around rate limits or the AI quota, or overload the service;</li>
          <li>scrape the app, or access it by automated means other than the app itself;</li>
          <li>upload malware, or content that is illegal or that you have no right to share;</li>
          <li>resell the service or present it as your own.</li>
        </LegalList>
        <p>
          If you find a security problem, report it privately through the{" "}
          <a href={CONTACT_URL} className={LEGAL_LINK} rel="noopener">
            contact page
          </a>{" "}
          instead of using it.
        </p>
      </LegalSection>

      <LegalSection id="android" title="8. The Android app">
        <p>
          The Android app is published on GitHub, not in an app store. Install it only from the project&apos;s GitHub releases. It
          offers updates when they are released and installs one only after you accept and only if it is signed with the same key
          as the installed app.
        </p>
      </LegalSection>

      <LegalSection id="licence" title="9. The software">
        <p>
          FitTracker&apos;s source code is public to read, but all rights are reserved: no permission is given to use, copy, modify
          or distribute it. You may use the app as a service under these terms. The FitTracker name and logo may not be used for
          other products.
        </p>
      </LegalSection>

      <LegalSection id="ending" title="10. Suspension and ending">
        <LegalList>
          <li>You can stop using FitTracker at any time, and ask for your account to be deleted through the contact page.</li>
          <li>
            An account that breaks these terms, or puts the service or other people at risk, may be suspended or deleted, where
            possible after a warning.
          </li>
          <li>Deleting an account removes all of its data and photos, and cannot be undone. Export your data first.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="liability" title="11. No warranty, and limits of liability">
        <p>
          FitTracker is provided free and &quot;as is&quot;, without any warranty that it is accurate, available, error-free or
          fit for a particular purpose. As far as the law allows, {OPERATOR_NAME} is not liable for any loss or damage from using
          or being unable to use FitTracker, including injury, health effects, or lost data. Nothing in these terms limits
          liability that cannot be limited by law.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="12. Changes to these terms">
        <p>
          These terms may change. When they do, the date at the top changes too. If you keep using FitTracker after a change,
          the new terms apply; if you do not agree with them, stop using the app and ask for your account to be deleted.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
