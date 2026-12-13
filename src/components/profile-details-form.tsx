"use client";

import { useState } from "react";
import type { FeedbackAction } from "@/lib/action-feedback";
import { FeedbackForm } from "./feedback-form";

export function ProfileDetailsForm({ action, displayName, contactEmail }: {
  action: FeedbackAction; displayName: string; contactEmail: string;
}) {
  const [name, setName] = useState(displayName);
  const [email, setEmail] = useState(contactEmail);
  return (
    <FeedbackForm action={action} className="profile-details-form">
      <label>
        <span>Full name</span>
        <input name="displayName" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} placeholder="Your name" />
      </label>
      <label>
        <span>Contact email</span>
        <input name="contactEmail" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email"
          maxLength={254} placeholder="you@example.com" aria-describedby="profile-contact-help" />
      </label>
      <p id="profile-contact-help">Your contact details are private.</p>
      <button className="site-button site-button-ink" type="submit">Save profile</button>
    </FeedbackForm>
  );
}
