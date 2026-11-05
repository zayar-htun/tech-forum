"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { MediaUploader, UploadItem } from "@/components/MediaUploader";
import {
  Alert,
  Button,
  ButtonLink,
  Field,
  Input,
  Textarea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Category, QuestionSummary, Tag } from "@/lib/types";
import { questionPath } from "@/lib/urls";

const LOCATIONS = [
  "Dubai",
  "Abu Dhabi",
  "Sharjah",
  "Ajman",
  "Ras Al Khaimah",
  "Fujairah",
  "Umm Al Quwain",
  "DIFC",
  "ADGM",
];

export default function AskPage() {
  const { token, ready } = useAuth();
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryQuery, setCategoryQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<{ name: string; slug?: string } | null>(null);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [categoryError, setCategoryError] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState(-1);
  const [form, setForm] = useState({
    title: "",
    body: "",
    jurisdiction: "",
    anonymous: false,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagQuery, setTagQuery] = useState("");
  const [tagResults, setTagResults] = useState<Tag[]>([]);
  const [tagLoading, setTagLoading] = useState(false);
  const [tagError, setTagError] = useState("");
  const [tagsOpen, setTagsOpen] = useState(false);
  const [activeTag, setActiveTag] = useState(-1);
  const normalizedTag = tagQuery.normalize("NFKC").trim().replace(/\s+/gu, " ");
  const tagSlug = (name: string) => name.normalize("NFKC").trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-+|-+$/g, "");
  const categoryTerm = categoryQuery.normalize("NFKC").trim().replace(/\s+/gu, " ");
  const canCreateCategory = !!tagSlug(categoryTerm) && !categoryLoading && !categoryError &&
    !categories.some((category) => category.slug === tagSlug(categoryTerm));
  const categoryOptions: { name: string; slug?: string }[] = [
    ...categories.map(({ name, slug }) => ({ name, slug })),
    ...(canCreateCategory ? [{ name: categoryTerm }] : []),
  ];

  function chooseCategory(category: { name: string; slug?: string }) {
    setSelectedCategory(category);
    setCategoryQuery("");
    setCategories([]);
    setCategoryOpen(false);
    setActiveCategory(-1);
  }
  const suggestions = tagResults.filter((tag) => !tags.some((name) => tagSlug(name) === tag.slug));
  const canCreate = !!tagSlug(normalizedTag) && !tagLoading && !tagError &&
    !tagResults.some((tag) => tag.slug === tagSlug(normalizedTag)) &&
    !tags.some((name) => tagSlug(name) === tagSlug(normalizedTag));
  const tagOptions = [...suggestions.map((tag) => ({ name: tag.name, create: false })),
    ...(canCreate ? [{ name: normalizedTag, create: true }] : [])];

  useEffect(() => {
    let cancelled = false;
    setTagResults([]);
    setTagError("");
    setActiveTag(-1);
    if (!normalizedTag || tags.length >= 20) {
      setTagLoading(false);
      return;
    }
    setTagLoading(true);
    const timer = setTimeout(() => {
      api<Tag[]>(`/tags?q=${encodeURIComponent(normalizedTag)}`)
        .then((results) => { if (!cancelled) setTagResults(results); })
        .catch(() => { if (!cancelled) setTagError("Tags could not be loaded. Edit your search to try again."); })
        .finally(() => { if (!cancelled) setTagLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [normalizedTag, tagQuery, tags.length]);

  function addTag(name: string) {
    if (tags.length >= 20 || tags.some((tag) => tagSlug(tag) === tagSlug(name))) return;
    setTags((previous) => [...previous, name]);
    setTagQuery("");
    setTagResults([]);
    setActiveTag(-1);
    setTagsOpen(false);
  }
  const uploading = uploads.some((u) => u.status === "uploading");

  useEffect(() => {
    let cancelled = false;
    setCategories([]);
    setCategoryError("");
    setActiveCategory(-1);
    if (!categoryTerm || selectedCategory) {
      setCategoryLoading(false);
      return;
    }
    setCategoryLoading(true);
    const timer = setTimeout(() => {
      api<Category[]>(`/categories?q=${encodeURIComponent(categoryTerm)}`)
        .then((results) => { if (!cancelled) setCategories(results); })
        .catch(() => { if (!cancelled) setCategoryError("Categories could not be loaded. Edit your search to try again."); })
        .finally(() => { if (!cancelled) setCategoryLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [categoryTerm, categoryQuery, selectedCategory]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!selectedCategory)
      return setError("Choose or create one category for your question.");
    if (uploading) return setError("Wait for your files to finish uploading.");
    if (tagQuery.trim()) return setError("Select or create your typed tag, or clear the tag search before posting.");
    if (uploads.some((u) => u.status === "error"))
      return setError(
        "Remove the files that failed to upload, then try again.",
      );
    setBusy(true);
    setError("");
    try {
      const media = uploads
        .filter((u) => u.status === "done" && u.key)
        .map((u) => ({ key: u.key! }));
      const q = await api<QuestionSummary>("/questions", {
        method: "POST",
        body: { ...form, media, tags, ...(selectedCategory.slug
          ? { categorySlug: selectedCategory.slug }
          : { categoryName: selectedCategory.name }) },
        token,
      });
      router.push(questionPath(q));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (ready && !token) {
    return (
      <div className="auth">
        <div className="auth-panel">
          <h1>Ask a question</h1>
          <p className="auth-lead">
            Log in or create a free account to post. You can still post without
            your name.
          </p>
          <div className="form" style={{ marginTop: 24 }}>
            <ButtonLink href="/login?next=/ask">Log in</ButtonLink>
            <ButtonLink href="/register?next=/ask" variant="secondary">
              Create an account
            </ButtonLink>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>Ask a legal question</h1>
        <p>
          Describe your situation clearly. The more relevant facts you share,
          the better the answers.
        </p>
      </div>

      <div className="ask-grid">
        <form className="form-panel form" onSubmit={submit}>
          <Field
            label="Your question"
            htmlFor="title"
            count={`${form.title.length} / 150`}
            hint="One sentence, like you'd ask a friend who's a lawyer."
          >
            <Input
              id="title"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Can my employer cancel my visa while I'm on sick leave?"
              required
              minLength={10}
              maxLength={150}
            />
          </Field>

          <Field label="Category" htmlFor="category-search" count={`${selectedCategory ? 1 : 0} / 1`}
            hint="Choose one category or create your own. New categories are saved when you post.">
            <div className="tag-picker" onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setCategoryOpen(false);
            }}>
              <div className="tag-selection">
                {selectedCategory && (
                  <Button type="button" variant="secondary" size="sm" disabled={busy}
                    aria-label={`Remove category ${selectedCategory.name}`}
                    onClick={() => setSelectedCategory(null)}>
                    {selectedCategory.name} ×
                  </Button>
                )}
              </div>
              {!selectedCategory && <Input id="category-search" role="combobox" autoComplete="off"
                aria-expanded={categoryOpen && !!categoryTerm} aria-controls="category-suggestions"
                aria-autocomplete="list"
                aria-activedescendant={categoryOpen && activeCategory >= 0 ? `category-option-${activeCategory}` : undefined}
                value={categoryQuery} maxLength={50} disabled={busy}
                placeholder="Search categories, e.g. employment"
                onFocus={() => setCategoryOpen(true)}
                onChange={(e) => {
                  setCategoryQuery(e.target.value); setCategoryOpen(true); setCategoryLoading(true);
                  setCategories([]); setCategoryError(""); setActiveCategory(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { setCategoryOpen(false); setActiveCategory(-1); }
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault(); setCategoryOpen(true);
                    setActiveCategory((index) => categoryOptions.length
                      ? (index + (e.key === "ArrowDown" ? 1 : -1) + categoryOptions.length) % categoryOptions.length : -1);
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (categoryOpen && categoryOptions[activeCategory]) chooseCategory(categoryOptions[activeCategory]);
                  }
                }} />}
              {!selectedCategory && categoryOpen && categoryTerm && (
                <div className="tag-dropdown">
                  <div role="status" className="field-hint">
                    {categoryLoading ? "Searching categories…" : categoryError || (!categories.length ? "No matching categories." : "Choose a category")}
                  </div>
                  <div id="category-suggestions" role="listbox" aria-label="Category suggestions" aria-busy={categoryLoading}>
                    {categoryOptions.map((option, index) => (
                      <div key={option.slug ?? "new-category"} id={`category-option-${index}`} role="option"
                        aria-selected={activeCategory === index} className="tag-option"
                        onMouseDown={(e) => e.preventDefault()} onClick={() => chooseCategory(option)}>
                        {option.slug ? option.name : `“${option.name}”`}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Field>

          <Field label="Tags (optional)" htmlFor="tag-search" count={`${tags.length} / 20`}
            hint="Choose existing tags or create your own. New tags are saved when you post.">
            <div className="tag-picker" onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTagsOpen(false);
            }}>
              <div className="tag-selection">
                {tags.map((name) => (
                  <Button key={name} type="button" variant="secondary" size="sm"
                    disabled={busy} aria-label={`Remove tag ${name}`}
                    onClick={() => setTags((previous) => previous.filter((tag) => tag !== name))}>
                    {name} ×
                  </Button>
                ))}
              </div>
              <Input id="tag-search" role="combobox" autoComplete="off"
                aria-expanded={tagsOpen && !!normalizedTag} aria-controls="tag-suggestions"
                aria-autocomplete="list" aria-activedescendant={activeTag >= 0 ? `tag-option-${activeTag}` : undefined}
                value={tagQuery} maxLength={50} disabled={busy || tags.length >= 20}
                placeholder={tags.length >= 20 ? "Maximum 20 tags selected" : "Search tags, e.g. legal"}
                onFocus={() => setTagsOpen(true)}
                onChange={(e) => { setTagQuery(e.target.value); setTagsOpen(true); setTagLoading(true); setTagResults([]); setTagError(""); setActiveTag(-1); }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { setTagsOpen(false); setActiveTag(-1); }
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault(); setTagsOpen(true);
                    setActiveTag((index) => tagOptions.length ? (index + (e.key === "ArrowDown" ? 1 : -1) + tagOptions.length) % tagOptions.length : -1);
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (tagsOpen && tagOptions[activeTag]) addTag(tagOptions[activeTag].name);
                  }
                }} />
              {tagsOpen && normalizedTag && (
                <div className="tag-dropdown">
                  <div role="status" className="field-hint">
                    {tagLoading ? "Searching tags…" : tagError || (!suggestions.length ? "No matching tags." : "Choose a tag")}
                  </div>
                  <div id="tag-suggestions" role="listbox" aria-label="Tag suggestions" aria-busy={tagLoading}>
                    {tagOptions.map((option, index) => (
                      <div key={option.name} id={`tag-option-${index}`} role="option"
                        aria-selected={activeTag === index} className="tag-option"
                        onMouseDown={(e) => e.preventDefault()} onClick={() => addTag(option.name)}>
                        {option.create ? `“${option.name}”` : option.name}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Field>

          <Field
            label="Where is this happening?"
            htmlFor="jurisdiction"
            hint="Laws can differ between emirates and free zones."
          >
            <Input
              id="jurisdiction"
              list="locations"
              value={form.jurisdiction}
              onChange={(e) => set("jurisdiction", e.target.value)}
              placeholder="Dubai"
              required
              minLength={2}
              maxLength={80}
            />
            <datalist id="locations">
              {LOCATIONS.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </Field>

          <Field
            label="Details"
            htmlFor="body"
            count={`${form.body.length} / 5000`}
            hint="Include dates, amounts and what you've already tried."
          >
            <Textarea
              id="body"
              rows={9}
              value={form.body}
              onChange={(e) => set("body", e.target.value)}
              required
              minLength={20}
              maxLength={5000}
            />
          </Field>

          <div className="field">
            <span className="field-label">Photos or videos (optional)</span>
            <MediaUploader
              items={uploads}
              setItems={setUploads}
              token={token}
            />
            <span className="field-hint">
              For example a notice, a damaged flat or a screenshot. Cover or
              crop out names, ID numbers and other personal details first:
              attachments are public.
            </span>
          </div>

          <label className="switch">
            <input
              type="checkbox"
              checked={form.anonymous}
              onChange={(e) => set("anonymous", e.target.checked)}
            />
            <span className="switch-track" aria-hidden />
            <span className="switch-text">
              <strong>Post anonymously</strong>
              <span>Your name won&apos;t be shown on this question.</span>
            </span>
          </label>

          {error && <Alert>{error}</Alert>}

          <div className="form-actions">
            <Button type="submit" disabled={busy || uploading}>
              {busy
                ? "Posting…"
                : uploading
                  ? "Uploading files…"
                  : "Post question"}
            </Button>
            <Link href="/">Cancel</Link>
          </div>
        </form>

        <aside className="side">
          <div className="panel">
            <h3>Get better answers</h3>
            <ul className="tips">
              <li>Say what happened and when, in order.</li>
              <li>
                Mention your contract type, visa or tenancy details if they
                matter.
              </li>
              <li>Say what outcome you want.</li>
              <li className="dont">
                Don&apos;t share names, Emirates ID, passport or phone numbers.
              </li>
            </ul>
          </div>
          <div className="panel">
            <h3>Not legal advice</h3>
            <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
              Answers are general information. For urgent matters or court
              deadlines, contact a licensed lawyer directly.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
