"use client";

import {
  useActionState,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { DeleteNoteState, NoteFormState } from "@/lib/notes/actions";
import { previewNoteAction } from "@/lib/notes/actions";
import {
  NOTE_STATUS_LABELS,
  NOTE_STATUS_PILL,
  type NoteDisplayStatus,
  type NoteWhen,
} from "@/lib/notes/rules";
import {
  characterCount,
  readMinutes,
  slugFromTitle,
  SUMMARY_MAX,
  wordCount,
  type NoteFormValues,
} from "@/lib/notes/validation";

type SaveAction = (prev: NoteFormState, formData: FormData) => Promise<NoteFormState>;
type DeleteAction = (prev: DeleteNoteState, formData: FormData) => Promise<DeleteNoteState>;

interface NoteEditorProps {
  action: SaveAction;
  deleteAction?: DeleteAction;
  status: NoteDisplayStatus;
  slugLocked: boolean;
  savedLabel?: string;
  initialValues: NoteFormValues;
  /** New notes: fill the slug from the title until the slug is edited. */
  suggestSlug?: boolean;
}

type Format = "h2" | "bold" | "italic" | "link" | "list" | "quote" | "code";

const TOOLBAR: { format: Format; label: string; text: ReactNode }[] = [
  { format: "h2", label: "Heading", text: "H2" },
  { format: "bold", label: "Bold", text: <strong>B</strong> },
  { format: "italic", label: "Italic", text: <em>I</em> },
  { format: "link", label: "Link", text: "Link" },
  { format: "list", label: "Bulleted list", text: "List" },
  { format: "quote", label: "Quote", text: "Quote" },
  { format: "code", label: "Code", text: "Code" },
];

/** Applies a toolbar format to the selection; returns the text and new selection. */
function formatMarkdown(
  value: string,
  start: number,
  end: number,
  format: Format,
): { value: string; start: number; end: number } {
  const selected = value.slice(start, end);

  const wrap = (before: string, after: string, fallback: string) => {
    const inner = selected || fallback;
    return {
      value: value.slice(0, start) + before + inner + after + value.slice(end),
      start: start + before.length,
      end: start + before.length + inner.length,
    };
  };

  const prefixLines = (prefix: string) => {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const block = value
      .slice(lineStart, end)
      .split("\n")
      .map((line) => prefix + line)
      .join("\n");
    return {
      value: value.slice(0, lineStart) + block + value.slice(end),
      start: lineStart,
      end: lineStart + block.length,
    };
  };

  switch (format) {
    case "h2":
      return prefixLines("## ");
    case "list":
      return prefixLines("- ");
    case "quote":
      return prefixLines("> ");
    case "bold":
      return wrap("**", "**", "text");
    case "italic":
      return wrap("*", "*", "text");
    case "link":
      return wrap("[", "](https://)", "text");
    case "code":
      return selected.includes("\n") ? wrap("```\n", "\n```", "") : wrap("`", "`", "code");
  }
}

/** A30 editor; A31 is the same editor with the Preview tab open. */
export function NoteEditor({
  action,
  deleteAction,
  status,
  slugLocked,
  savedLabel,
  initialValues,
  suggestSlug = false,
}: NoteEditorProps) {
  const [state, formAction, isSaving] = useActionState(action, { status: "idle", errors: {} });
  const [deleteState, deleteFormAction, isDeleting] = useActionState<DeleteNoteState, FormData>(
    deleteAction ?? (async () => ({})),
    {},
  );

  const [title, setTitle] = useState(initialValues.title);
  const [slug, setSlug] = useState(initialValues.slug);
  const [slugEdited, setSlugEdited] = useState(!suggestSlug);
  const [summary, setSummary] = useState(initialValues.summary);
  const [body, setBody] = useState(initialValues.body);
  const [tags, setTags] = useState(initialValues.tags);
  const [when, setWhen] = useState<NoteWhen>(initialValues.when);
  const [publishAt, setPublishAt] = useState(initialValues.publishAt);

  const [tab, setTab] = useState<"write" | "preview">("write");
  const [preview, setPreview] = useState<{ body: string; html?: string; error?: string } | null>(
    null,
  );
  const [isRendering, startRendering] = useTransition();
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const errors = state.errors;
  const isDraft = status === "DRAFT";
  const busy = isSaving || isDeleting;
  const words = wordCount(body);

  function showPreview() {
    setTab("preview");
    if (preview?.body === body && preview.html !== undefined) return;
    const source = body;
    startRendering(async () => {
      const result = await previewNoteAction(source);
      setPreview(
        result.ok ? { body: source, html: result.html } : { body: source, error: result.error },
      );
    });
  }

  function applyFormat(format: Format) {
    const el = bodyRef.current;
    if (!el) return;
    const next = formatMarkdown(el.value, el.selectionStart, el.selectionEnd, format);
    setBody(next.value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  }

  function onTitleChange(value: string) {
    setTitle(value);
    if (!slugEdited) setSlug(slugFromTitle(value));
  }

  // Enter in a one-line field must not submit: the first submit button is
  // "Save draft" or, on a published note, "Unpublish".
  function onFormKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") {
      event.preventDefault();
    }
  }

  function confirmDelete(event: MouseEvent<HTMLButtonElement>) {
    if (!window.confirm("Delete this draft? This cannot be undone.")) {
      event.preventDefault();
    }
  }

  const describedBy = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;

  const dateField = (
    <div className="field">
      <label htmlFor="note-publish-at">Publish date</label>
      <input
        id="note-publish-at"
        name="publishAt"
        type="datetime-local"
        className="input"
        value={publishAt}
        onChange={(event) => setPublishAt(event.target.value)}
        aria-invalid={errors.publishAt ? true : undefined}
        aria-describedby={describedBy(errors.publishAt && "note-publish-at-error")}
      />
      {errors.publishAt ? (
        <p className="field-error" id="note-publish-at-error" role="alert">
          {errors.publishAt}
        </p>
      ) : null}
    </div>
  );

  return (
    <form className="an-editor" action={formAction} onKeyDown={onFormKeyDown} noValidate>
      {state.formError ? (
        <p className="notice notice--bad an-editor__notice" role="alert">
          {state.formError}
        </p>
      ) : null}

      <div className="an-col">
        <div className="field">
          <label htmlFor="note-title">Title</label>
          <textarea
            id="note-title"
            name="title"
            rows={2}
            className="textarea an-title-input"
            value={title}
            onChange={(event) => onTitleChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={describedBy(errors.title && "note-title-error")}
          />
          {errors.title ? (
            <p className="field-error" id="note-title-error" role="alert">
              {errors.title}
            </p>
          ) : null}
        </div>

        <div className="panel panel--clip">
          <div className="tabs an-tabs" role="tablist" aria-label="Editor view">
            <button
              type="button"
              role="tab"
              id="note-tab-write"
              aria-controls="note-panel-write"
              aria-selected={tab === "write"}
              onClick={() => setTab("write")}
            >
              Write
            </button>
            <button
              type="button"
              role="tab"
              id="note-tab-preview"
              aria-controls="note-panel-preview"
              aria-selected={tab === "preview"}
              onClick={showPreview}
            >
              Preview
            </button>
          </div>

          <div
            role="tabpanel"
            id="note-panel-write"
            aria-labelledby="note-tab-write"
            hidden={tab !== "write"}
          >
            <div className="an-mdbar" role="toolbar" aria-label="Formatting">
              {TOOLBAR.map((item) => (
                <button
                  key={item.format}
                  type="button"
                  className="btn btn--sm btn--quiet an-mdbar__btn"
                  aria-label={item.label}
                  onClick={() => applyFormat(item.format)}
                >
                  {item.text}
                </button>
              ))}
            </div>
            <div className="an-body">
              <label htmlFor="note-body" className="sr-only">
                Body (Markdown)
              </label>
              <textarea
                ref={bodyRef}
                id="note-body"
                name="body"
                rows={18}
                className="textarea an-body__input"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                aria-invalid={errors.body ? true : undefined}
                aria-describedby={describedBy("note-body-help", errors.body && "note-body-error")}
              />
              {errors.body ? (
                <p className="field-error an-body__error" id="note-body-error" role="alert">
                  {errors.body}
                </p>
              ) : null}
              <p className="lbl an-body__foot" id="note-body-help">
                Markdown. ## for a section heading, a blank line between paragraphs.{" "}
                <span className="tab">
                  {words} {words === 1 ? "word" : "words"}, {readMinutes(words)} min read.
                </span>
              </p>
            </div>
          </div>

          <div
            role="tabpanel"
            id="note-panel-preview"
            className="an-preview-panel"
            aria-labelledby="note-tab-preview"
            hidden={tab !== "preview"}
          >
            <article className="an-preview" aria-busy={isRendering}>
              <p className="lbl">Notes / Draft preview</p>
              <h1 className="disp an-preview__title">{title}</h1>
              {preview?.error ? (
                <p className="notice notice--bad" role="alert">
                  {preview.error}
                </p>
              ) : (
                <div
                  className="mn-prose an-preview__body"
                  dangerouslySetInnerHTML={{ __html: preview?.html ?? "" }}
                />
              )}
            </article>
          </div>
        </div>
      </div>

      <div className="an-col">
        <section className="panel" aria-labelledby="note-publish-title">
          <div className="panel__head">
            <h2 className="panel__title" id="note-publish-title">
              Publish
            </h2>
          </div>
          <div className="panel__body an-stack">
            <dl className="ad-dl an-dl">
              <dt>Status</dt>
              <dd>
                <span className={`pill ${NOTE_STATUS_PILL[status]}`}>
                  {NOTE_STATUS_LABELS[status]}
                </span>
              </dd>
              {savedLabel ? (
                <>
                  <dt>Saved</dt>
                  <dd>{savedLabel}</dd>
                </>
              ) : null}
            </dl>

            {isDraft ? (
              <>
                <div className="field">
                  <label htmlFor="note-when">When</label>
                  <select
                    id="note-when"
                    name="when"
                    className="select"
                    value={when}
                    onChange={(event) => setWhen(event.target.value as NoteWhen)}
                  >
                    <option value="now">Publish now</option>
                    <option value="schedule">Schedule</option>
                  </select>
                </div>
                {when === "schedule" ? dateField : null}
              </>
            ) : (
              <>
                <input type="hidden" name="when" value="schedule" />
                {dateField}
              </>
            )}

            <div className="an-actions">
              <button
                type="submit"
                name="intent"
                value="draft"
                className="btn btn--sm btn--secondary"
                disabled={busy}
              >
                {isDraft ? "Save draft" : "Unpublish"}
              </button>
              <button
                type="submit"
                name="intent"
                value="publish"
                className="btn btn--sm btn--primary"
                disabled={busy}
              >
                {isDraft ? "Publish" : "Save changes"}
              </button>
            </div>
          </div>
        </section>

        <section className="panel" aria-labelledby="note-details-title">
          <div className="panel__head">
            <h2 className="panel__title" id="note-details-title">
              Details
            </h2>
          </div>
          <div className="panel__body an-fields">
            <div className="field">
              <label htmlFor="note-slug">URL slug</label>
              <input
                id="note-slug"
                name="slug"
                type="text"
                className="input"
                value={slug}
                readOnly={slugLocked}
                onChange={(event) => {
                  setSlugEdited(true);
                  setSlug(event.target.value);
                }}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={errors.slug ? true : undefined}
                aria-describedby={describedBy("note-slug-help", errors.slug && "note-slug-error")}
              />
              <p className="help an-help" id="note-slug-help">
                destinlmincy.com/blog/{slug}. Locked once published so links don’t break.
              </p>
              {errors.slug ? (
                <p className="field-error" id="note-slug-error" role="alert">
                  {errors.slug}
                </p>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="note-summary">Summary</label>
              <textarea
                id="note-summary"
                name="summary"
                rows={3}
                className="textarea an-summary"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                aria-invalid={errors.summary ? true : undefined}
                aria-describedby={describedBy(
                  "note-summary-help",
                  errors.summary && "note-summary-error",
                )}
              />
              <p className="help an-help" id="note-summary-help">
                Shows on the Notes list and in search results.{" "}
                <span className="tab">
                  {characterCount(summary.trim())} of {SUMMARY_MAX} characters.
                </span>
              </p>
              {errors.summary ? (
                <p className="field-error" id="note-summary-error" role="alert">
                  {errors.summary}
                </p>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="note-tags">Tags</label>
              <input
                id="note-tags"
                name="tags"
                type="text"
                className="input"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                autoComplete="off"
                aria-describedby="note-tags-help"
              />
              <p className="help" id="note-tags-help">
                Comma separated.
              </p>
            </div>
          </div>
        </section>

        {deleteAction ? (
          <div className="an-delete">
            <button
              type="submit"
              formAction={deleteFormAction}
              formNoValidate
              className="btn btn--sm btn--quiet an-delete__btn"
              onClick={confirmDelete}
              disabled={busy}
            >
              Delete draft
            </button>
            {deleteState.error ? (
              <p className="field-error" role="alert">
                {deleteState.error}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </form>
  );
}
