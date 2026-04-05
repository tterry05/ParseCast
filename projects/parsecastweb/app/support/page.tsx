import { SUPPORT_EMAIL } from "../../src/lib/site";

export default function SupportPage() {
  return (
    <>
      <h1 className="title">Support</h1>
      <p className="subtitle">
        For account, policy, and launch-related support, email{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
      <ul className="supportList">
        <li>Include your platform (iOS, Android, or Web) and app version.</li>
        <li>Describe the issue and steps to reproduce it.</li>
        <li>For billing questions, include your storefront transaction reference.</li>
        <li>For privacy requests, include the email tied to your ParseCast account.</li>
      </ul>
    </>
  );
}
