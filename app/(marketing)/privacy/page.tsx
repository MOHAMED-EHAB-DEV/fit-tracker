import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_LINK, LegalList, LegalPage, LegalSection, Lead } from "@/components/marketing/LegalPage";
import { CONTACT_URL, OPERATOR_NAME, PRIVACY_PATH, TERMS_PATH } from "@/lib/marketing/legal";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What FitTracker collects, why, who processes it, and how to export or delete it.",
  alternates: { canonical: PRIVACY_PATH },
  robots: { index: false, follow: true },
};

const SECTIONS = [
  { id: "summary", title: "In short" },
  { id: "collect", title: "What FitTracker keeps" },
  { id: "device", title: "What stays on your device" },
  { id: "android", title: "Android permissions" },
  { id: "location", title: "Location and routes" },
  { id: "heart-rate", title: "Heart rate and other health data" },
  { id: "photos", title: "Photos" },
  { id: "ai", title: "AI features" },
  { id: "providers", title: "Services that process your data" },
  { id: "access", title: "Who can see your data" },
  { id: "keep-delete", title: "How long data is kept, and deleting it" },
  { id: "choices", title: "Your choices" },
  { id: "security", title: "Security" },
  { id: "changes", title: "Changes to this notice" },
] as const;

/**
 * Privacy notice. Every statement here must match the code: when a feature
 * changes what is collected, sent or kept, update this page in the same change
 * and bump LEGAL_LAST_UPDATED (lib/marketing/legal.ts).
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      contents={SECTIONS}
      intro={
        <>
          <p>
            FitTracker is a free personal fitness app run by {OPERATOR_NAME}. This page explains what it keeps about you, why,
            which outside services handle it, and how you can export or delete it. It covers the website, the installable web
            app and the Android app.
          </p>
          <p>
            Using FitTracker is also subject to the{" "}
            <Link href={TERMS_PATH} className={LEGAL_LINK}>
              terms of service
            </Link>
            .
          </p>
        </>
      }
    >
      <LegalSection id="summary" title="1. In short">
        <LegalList>
          <li>FitTracker keeps what you log so the app can show it back to you. It is not sold, rented or used for ads.</li>
          <li>There are no advertising or analytics trackers. The only cookie is the one that keeps you signed in.</li>
          <li>
            AI features send the data they need to Google Gemini, and only when you use them. Your GPS routes are never sent to
            the AI.
          </li>
          <li>Progress photos are private to your account. Nothing the AI suggests is saved until you accept it.</li>
          <li>You can export everything you logged at any time, and ask for your account and all its data to be deleted.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="collect" title="2. What FitTracker keeps">
        <p>On its servers, FitTracker keeps:</p>
        <LegalList>
          <li>
            <Lead>Account:</Lead> your name, email address and password. The password is stored only as a one-way hash, never in
            readable form. Also the date you joined and the time you last signed in.
          </li>
          <li>
            <Lead>Profile:</Lead> what you enter about yourself: sex, age or birth date, weight, height, activity level, goal,
            calorie and macro targets, maximum heart rate and FTP (cycling power), plus preferences such as units, time zone,
            week start, step and water goals.
          </li>
          <li>
            <Lead>What you log:</Lead> routines, workouts and their sets, cardio sessions (time, distance, effort, heart rate,
            power, climb), personal records, meals with their nutrients and photos, water, steps, habits, planner events, weight,
            body measurements, body-fat estimates and progress photos.
          </li>
          <li>
            <Lead>Recorded routes:</Lead> for a GPS recording or an imported watch file, a reduced track: positions, elevation,
            speed and, when present, heart rate and power, sampled a few seconds apart.
          </li>
          <li>
            <Lead>Your own Gemini key</Lead>, if you add one in Settings. It is stored encrypted and never sent back to your
            browser.
          </li>
          <li>
            <Lead>Technical records:</Lead> to limit repeated requests, your IP address on sign-in, sign-up and password-reset
            requests, and the email address entered there, each kept for at most about an hour. Server error logs record the
            page and the error, without cookies or the query string.
          </li>
        </LegalList>
        <p>
          FitTracker uses this data only to run the app for you: to store and show your logs, compute your targets, day totals,
          records and training load, power the AI features you choose to use, send a password-reset email you ask for, and keep
          the service secure.
        </p>
      </LegalSection>

      <LegalSection id="device" title="3. What stays on your device">
        <LegalList>
          <li>
            <Lead>One cookie</Lead> keeps you signed in. It cannot be read by page scripts, lasts up to 30 days and is renewed
            while you use the app.
          </li>
          <li>
            <Lead>Browser storage</Lead> holds your theme choice, your Coach conversation, an unfinished workout (so it survives a
            reload), onboarding progress, recently used exercises, rest-timer settings and whether you dismissed the install
            banner.
          </li>
          <li>
            <Lead>The Coach conversation</Lead> is kept only on your device, not on the server. Each message you send, with
            its attachments, is passed to the AI to get a reply (see section 8). Clear it with New chat or /clear.
          </li>
          <li>
            <Lead>On Android</Lead>, a GPS recording is written to the phone while it runs and is uploaded when you finish and
            save it. A recording waits on the phone until it can be sent if you are offline.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="android" title="4. Android permissions">
        <p>The Android app asks for each of these only when the feature needs it. You can refuse or withdraw any of them in the phone&apos;s settings; the feature then stops, and the rest of the app keeps working.</p>
        <LegalList>
          <li>
            <Lead>Location (precise):</Lead> to record a ride, run or walk, including with the screen off while the recording
            runs. Location is used only during a recording you start, and stops when you finish or discard it.
          </li>
          <li>
            <Lead>Physical activity:</Lead> to count steps with the phone&apos;s step sensor. The daily count is sent to your
            account.
          </li>
          <li>
            <Lead>Camera:</Lead> to take a meal or progress photo when you choose to.
          </li>
          <li>
            <Lead>Notifications and exact alarms:</Lead> for planner reminders, and for the notice shown while a recording runs
            or steps are being read. Reminders are set again after the phone restarts.
          </li>
          <li>
            <Lead>Install apps:</Lead> to install an update you accept. The app checks GitHub for a new release and installs it
            only if it is signed with the same key as the installed app.
          </li>
          <li>
            <Lead>Internet and network state:</Lead> to reach your account.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="location" title="5. Location and routes">
        <LegalList>
          <li>Location is collected only while you record an activity on Android. The web app never asks for it.</li>
          <li>
            A watch file you import (FIT, TCX or GPX) is read and reduced in your browser; only the reduced track is uploaded,
            not the original file.
          </li>
          <li>
            Routes are visible only to you, in your account and in your data export. They are never sent to the AI: the Coach
            receives totals such as distance, time and average heart rate, not positions.
          </li>
          <li>Deleting the workout deletes its route.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="heart-rate" title="6. Heart rate and other health data">
        <p>
          Weight, body measurements, body fat, heart rate, power, food intake and training are health-related data. FitTracker
          keeps them because you enter or import them, and uses them only to show your progress, compute zones, load, calories
          and targets, and, when you use the AI, to give advice.
        </p>
        <LegalList>
          <li>Heart rate comes from what you type in or from a watch file you import.</li>
          <li>
            The Coach and Build my week receive summaries of recent training, including average heart rate per session, and
            your profile figures (such as goal, weight and targets) when you use them.
          </li>
          <li>FitTracker does not share this data with insurers, employers, advertisers or data brokers.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="photos" title="7. Photos">
        <LegalList>
          <li>
            <Lead>Progress photos</Lead> are stored as private files at Cloudinary. They can be opened only through links that
            your signed-in account receives and that expire after 15 minutes.
          </li>
          <li>
            <Lead>Meal photos</Lead> are stored at Cloudinary under a long, random address that is not listed anywhere. They are
            not signed like progress photos: anyone who is given that exact address can open the image.
          </li>
          <li>
            When you ask for an AI estimate, the photo is also sent to Google Gemini: a meal photo for a nutrition estimate, a
            progress photo for a body-fat estimate, and any image you attach in the Coach.
          </li>
          <li>
            The data export lists your photos&apos; stored addresses but not the image files. Deleting a meal or check-in deletes
            its photos.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="ai" title="8. AI features">
        <p>AI features run on Google Gemini, and only when you use them:</p>
        <LegalList>
          <li>
            <Lead>Scan meal:</Lead> your photo or description.
          </li>
          <li>
            <Lead>Body-fat estimate:</Lead> your check-in photo, measurements and notes, with your sex, age, height and weight,
            and your earlier check-ins (weight, body fat, measurements and notes).
          </li>
          <li>
            <Lead>Coach:</Lead> your message and attachments, and earlier messages in the conversation. When you ask it to look
            at your data (for example /macros or /prs), also a summary of your recent records: goal, weight and targets,
            meals, water, steps, workouts and their totals, weight and body-fat trend.
          </li>
          <li>
            <Lead>Plan my day:</Lead> your profile and targets, habits, that day&apos;s events, week plan and last few workouts.
          </li>
          <li>
            <Lead>Build my week:</Lead> the choices in the form, your profile, routines and recent training.
          </li>
        </LegalList>
        <p>
          Your name and email address are not included in what is sent. Routes and positions are never sent. The AI&apos;s
          answers are suggestions: nothing it prepares is saved to your account until you accept it.
        </p>
        <p>
          Without your own key, requests use FitTracker&apos;s shared key and Google handles them under its{" "}
          <a href="https://aistudio.google.com/docs/terms" className={LEGAL_LINK} rel="noopener">
            Gemini API terms
          </a>
          , which set how long Google keeps the content and whether it may use it to improve its products. With your own key,
          your requests go to Google under your own agreement with Google. If you do not want data sent to Google, do not use
          the AI features; the rest of the app works without them.
        </p>
      </LegalSection>

      <LegalSection id="providers" title="9. Services that process your data">
        <p>FitTracker uses these services to run. Each receives only what its job needs:</p>
        <LegalList>
          <li>
            <Lead>Vercel</Lead>: hosts the website and app, and keeps its server logs.
          </li>
          <li>
            <Lead>MongoDB Atlas</Lead>: the database that stores your account and logs.
          </li>
          <li>
            <Lead>Google Gemini</Lead>: AI features, as described in section 8.
          </li>
          <li>
            <Lead>Cloudinary</Lead>: stores meal and progress photos.
          </li>
          <li>
            <Lead>Resend</Lead>: when email is set up, sends the password-reset email you ask for, with your email address.
          </li>
          <li>
            <Lead>GitHub</Lead>: hosts the Android app&apos;s releases; the app contacts it to check for updates.
          </li>
        </LegalList>
        <p>
          These services may store data in countries other than yours. FitTracker does not sell your data or share it with
          anyone else, unless the law requires it.
        </p>
      </LegalSection>

      <LegalSection id="access" title="10. Who can see your data">
        <LegalList>
          <li>You, when signed in to your account.</li>
          <li>
            FitTracker&apos;s administrators, through the admin panel: your name, email, account status, profile and targets,
            units, time zone, and when you joined and last signed in. Whoever runs the database has technical access to
            everything stored, and uses it only to run, secure and support the service.
          </li>
          <li>No other user can see your data.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="keep-delete" title="11. How long data is kept, and deleting it">
        <LegalList>
          <li>Your data is kept while your account exists.</li>
          <li>
            You can delete a meal, workout, check-in or planner event at any time; it is removed from the database, with its
            photos and route. Deleting a habit archives it: it is hidden and its history is kept until the account is deleted.
          </li>
          <li>
            To delete your account, ask through the{" "}
            <a href={CONTACT_URL} className={LEGAL_LINK} rel="noopener">
              contact page
            </a>{" "}
            from the address you signed up with. Deleting an account removes all of its data and photos at once.
          </li>
          <li>Records used to limit repeated requests (IP and email addresses) are removed automatically within about an hour.</li>
          <li>Data on your device stays until you clear it, sign out and clear the browser&apos;s site data, or uninstall the app.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="choices" title="12. Your choices">
        <LegalList>
          <li>
            <Lead>Export</Lead> everything you logged as one JSON file from Settings → Export my data.
          </li>
          <li>
            <Lead>Correct</Lead> your profile and any entry in the app at any time.
          </li>
          <li>
            <Lead>Delete</Lead> single entries in the app (habits are archived), or your whole account through the contact
            page.
          </li>
          <li>
            <Lead>Do not use AI features</Lead>, or use your own Gemini key.
          </li>
          <li>
            <Lead>Refuse or withdraw</Lead> Android permissions in the phone&apos;s settings.
          </li>
          <li>
            <Lead>Sign out everywhere else</Lead> from Settings if you think someone else is signed in to your account.
          </li>
        </LegalList>
        <p>
          You can also ask, through the contact page, for a copy of what is held about you or for any other request about your
          data.
        </p>
      </LegalSection>

      <LegalSection id="security" title="13. Security">
        <p>
          Connections are encrypted (HTTPS). Passwords are hashed, your own AI key is encrypted, sessions are checked against
          the database on every request and can be ended on all other devices, and requests are rate limited. No system is
          perfectly secure, so FitTracker cannot promise that your data will never be exposed.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="14. Changes to this notice">
        <p>
          When this notice changes, the date at the top changes too. Check this page from time to time; the current version
          always applies.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
