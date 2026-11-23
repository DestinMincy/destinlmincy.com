-- Unit 17, data change 3: Notes move from content/blog/*.md to the database,
-- so publishing no longer needs a commit and a deploy.
--
-- Creates the notes table and imports the two existing posts with their
-- slugs, dates, descriptions (as summary) and tags, so every environment gets
-- them from `db:deploy`. The import is idempotent (ON CONFLICT on slug does
-- nothing); the Markdown files are deleted in the same change.
-- introducing-elatum already carries the Unit 17 content-facts fix (Hostfully
-- and OwnerRez only; no Airbnb, VRBO or pricing).

-- CreateEnum
CREATE TYPE "NoteStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "notes" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "NoteStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notes_slug_key" ON "notes"("slug");

-- CreateIndex
CREATE INDEX "notes_status_publishedAt_idx" ON "notes"("status", "publishedAt");

-- Import the existing posts.
INSERT INTO "notes" ("id", "title", "slug", "summary", "body", "tags", "status", "publishedAt", "createdAt", "updatedAt")
VALUES (
  $note$note_agents_as_a_service_explained$note$,
  $note$What Is Agents-as-a-Service and Why It Matters for Small Business$note$,
  $note$agents-as-a-service-explained$note$,
  $note$AI agents are more than chatbots. Here is what Agents-as-a-Service means, what problems it solves, and how DLM Agency builds them.$note$,
  $note$
A lot of the conversation around AI has settled into two camps: chatbots you talk to, and automation tools that connect your apps. Agents-as-a-Service is neither of those, exactly. It is worth being precise about what it is, because the distinction changes what you can actually do with it.

## What a chatbot is not

A chatbot responds to a prompt and gives you an answer. It does not take action. You ask it to draft an email and it drafts one. You still send it. You ask it to summarize your calendar and it summarizes. You still decide what to do with that.

That is useful for some things. It is not the same as having someone handle the work.

## What an agent actually does

An agent has a goal and a set of tools. It observes state, decides what to do next, takes an action, and checks whether it got closer to the goal. It does this in a loop until the job is done or it needs to hand off to you.

The practical difference: an agent does not just tell you what to do about the guest asking for a late check-out. It reads the message, checks your calendar for availability, responds to the guest with the right answer, and logs the interaction. You see the summary. The guest got a fast, accurate answer.

## What Agents-as-a-Service means

Agents-as-a-Service is a model where instead of buying software that helps your team do work, you are deploying an agent that does the work directly. The agent is the operator for a defined slice of your business.

This is different from a subscription to a SaaS product, where you pay for access to a tool your team uses. With AaaS, you are paying for the outcome of work being done, and the cost scales with what you need rather than with your headcount.

## Why this matters for small businesses specifically

Larger companies can hire specialists for things like vendor communication, customer response queues, pricing analysis, and review management. Small businesses cannot justify full-time roles for these functions, so the work either gets done badly or does not get done at all.

AI agents change that math. A small business can now deploy an agent to handle a specific, repeatable operational function at a cost that makes sense for the revenue it protects or generates.

The key word is specific. Agents work well when the task is bounded, the data is accessible, and the failure modes are clear. Trying to build a general-purpose agent that handles everything at once is how you end up with a system no one trusts.

## How DLM Agency builds them

My approach is narrow-first. I start with a single operational problem the business has right now: guest communication, pricing decisions, review responses, invoice follow-up. We define what done looks like, what the agent can do on its own, and what always requires a human decision.

The build is a working agent, not a prototype. The goal is something you can hand off a task to and not check on until you want a report.

ELATUM, our short-term rental agent, is the first product built on this model. More are coming for other verticals where the operational repetition is high and the cost of that repetition is clear.

If you are a small business owner with a recurring operational problem that takes more time than it should, that is the conversation I want to have. Reach me at [dlmincy@destinlmincy.com](mailto:dlmincy@destinlmincy.com).
$note$,
  ARRAY[$note$ai-agents$note$, $note$business$note$, $note$technology$note$]::TEXT[],
  'PUBLISHED',
  TIMESTAMP '2026-06-15 12:00:00.000',
  TIMESTAMP '2026-06-15 12:00:00.000',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "notes" ("id", "title", "slug", "summary", "body", "tags", "status", "publishedAt", "createdAt", "updatedAt")
VALUES (
  $note$note_introducing_elatum$note$,
  $note$Introducing ELATUM: AI Agent for Short-Term Rental Owners$note$,
  $note$introducing-elatum$note$,
  $note$AI guest support for short-term rental operators, with read-only connections to Hostfully and OwnerRez for properties and bookings.$note$,
  $note$If you manage a short-term rental, you already know the grind: guest questions coming in at 10 PM and reviews that go unanswered because you forgot. I built ELATUM because I kept hearing the same problem from STR hosts I talked to. The work is never fully done, and most of it is repeatable.

ELATUM is an AI agent built specifically for short-term rental hosts. It connects to Hostfully and OwnerRez for your properties and bookings, with no partner application required, and handles the operational layer so you can focus on the property itself.

## What it does

**Guest communication.** ELATUM reads incoming messages, understands context, and responds the way you would. Check-in instructions, early check-out requests, Wi-Fi passwords, restaurant recommendations: all handled without you touching your phone at midnight. You set the tone and limits; the agent handles the execution.

**Review management.** Reviews drive bookings. ELATUM drafts responses to guest reviews so you are not starting from a blank page. For five-star reviews it keeps responses warm and specific. For anything less, it helps you respond professionally without getting defensive.

## Who it helps most

ELATUM is built for hosts managing more than one property. When you have two, three, or five listings, the coordination overhead gets real. Responding to six simultaneous guest conversations while trying to flip a property is not a sustainable system.

Single-property hosts benefit too, especially when you travel or have a full-time job. The agent does not replace you; it keeps things moving when you cannot be the one moving them.

## How to get started

Visit [elatum.ai](https://elatum.ai) to see a demo and get on the early access list. The onboarding takes about 20 minutes: you connect your Hostfully or OwnerRez account, set your communication style and limits, and ELATUM starts learning your property.

I built ELATUM as the first product in a broader line of AI agents for small business operations. The short-term rental market was the right place to start because the problem is clear, the volume of repetitive work is high, and the margin for error is visible in your review score.

If you run STRs and want to talk through whether it fits your setup, email me directly at [dlmincy@destinlmincy.com](mailto:dlmincy@destinlmincy.com).
$note$,
  ARRAY[$note$ai-agents$note$, $note$short-term-rental$note$, $note$product$note$]::TEXT[],
  'PUBLISHED',
  TIMESTAMP '2026-05-01 12:00:00.000',
  TIMESTAMP '2026-05-01 12:00:00.000',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("slug") DO NOTHING;

