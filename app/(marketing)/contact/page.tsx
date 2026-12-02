import type { Metadata } from "next";
import Link from "next/link";

import "@/app/styles/marketing-a.css";
import { FormspreeForm } from "@/components/marketing/home/FormspreeForm";
import { site, topicOptions, type TopicValue } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

type ContactPageProps = {
  searchParams?: Promise<{
    topic?: string | string[];
  }>;
};

export const metadata: Metadata = pageMetadata({
  title: "Contact",
  description:
    "Tell me the task: an AI agent, a website or web app, an automation, or tool setup. I reply within two business days.",
  path: "/contact",
});

function getSelectedTopic(topic: string | string[] | undefined): "" | TopicValue {
  const value = Array.isArray(topic) ? topic[0] : topic;

  return topicOptions.some((option) => option.value === value) ? (value as TopicValue) : "";
}

export default async function ContactPage({ searchParams }: ContactPageProps) {
  const params = await searchParams;
  const selectedTopic = getSelectedTopic(params?.topic);

  return (
    <section className="wrap mc-layout" aria-labelledby="mc-title">
      <div className="mc-aside">
        <h1 id="mc-title" className="disp mk-sec-h1 mc-title">
          Tell me the task.
        </h1>
        <p className="mk-sec-p">I read every message myself and reply within two business days.</p>
        <div className="ink-top mc-facts">
          <p className="hair">
            <strong>Next:</strong> if it sounds like a fit, we book a short call.
          </p>
          <p className="hair">
            <strong>Already a client?</strong> <Link href="/portal">Sign in to your portal</Link>
          </p>
          <p className="hair">
            <strong>Email:</strong> <a href={`mailto:${site.email}`}>{site.email}</a>
          </p>
        </div>
      </div>

      <div className="mc-main">
        <FormspreeForm className="panel mc-form">
          <div className="mk-sec-pair">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" className="input" name="name" type="text" autoComplete="name" required />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" className="input" name="email" type="email" autoComplete="email" required />
            </div>
          </div>
          <div className="field">
            <label htmlFor="company">Business (optional)</label>
            <input id="company" className="input" name="company" type="text" autoComplete="organization" />
          </div>
          <fieldset className="mc-topics">
            <legend className="mc-topics__legend">What do you need?</legend>
            <div className="mc-chips">
              {topicOptions.map((option) => (
                <label key={option.value} className="mc-chip">
                  <input
                    type="radio"
                    name="topic"
                    value={option.value}
                    defaultChecked={option.value === selectedTopic}
                    required
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="message">Describe the task</label>
            <textarea
              id="message"
              className="textarea"
              name="message"
              rows={5}
              required
              aria-describedby="message-help"
            />
            <p id="message-help" className="help">
              What happens today, who does it, and how often.
            </p>
          </div>
          <button className="btn btn--primary mk-sec-submit" type="submit">
            Send message
          </button>
        </FormspreeForm>
      </div>
    </section>
  );
}
