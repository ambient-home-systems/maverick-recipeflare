import { type Cookbook, slugify } from "@recipeflare/schema";
import { Link } from "@tanstack/react-router";
import { BookOpen, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { Sheet } from "../../ui/Sheet";
import type { Outcome } from "../recipe/household";
import { EMPTY_LIST_STATE, type ListSearch, type ListState, toListSearch } from "./listState";

/** Where a cookbook leads: the list, at its search. The mock harness has its own copy of the list. */
export type CookbookLink = { to: "/" | "/mock/list"; search: ListSearch };

/**
 * What the list is handed for the collections (Phase 5). Without it the
 * list shows no cookbooks, no favourite on a row, and none of the filters
 * and sorts that rest on the household's marks.
 */
export type ListCollections = {
  /** The household's cookbooks, in order. Null while they load. */
  cookbooks: Cookbook[] | null;
  /** The list at a cookbook's search, and at none. */
  cookbookLink: (book: Cookbook | null) => CookbookLink;
  /** Saves what the list shows now as a cookbook. Without it the list offers no way to. */
  onSaveCookbook?: (name: string) => Promise<Outcome>;
};

/** The list's state at a cookbook: its search, every organizer by the slug the address takes. */
export function cookbookState(book: Cookbook): ListState {
  const { search } = book;
  return {
    ...EMPTY_LIST_STATE,
    q: search.q,
    category: search.category?.slug ?? null,
    tags: search.tags.map((tag) => tag.slug),
    tools: search.tools.map((tool) => tool.slug),
    foods: search.foods.map((food) => slugify(food.name)),
    favourites: search.favourites,
    minRating: search.minRating,
    book: book.slug,
    sort: search.sort,
  };
}

/** The address of the list at a cookbook. */
export function cookbookSearch(book: Cookbook): ListSearch {
  return toListSearch(cookbookState(book));
}

const CHIP =
  "transition-rf inline-flex min-h-touch flex-none items-center gap-1.5 rounded-pill border px-4 text-sm font-semibold no-underline";

/**
 * The household's cookbooks, in a line above the list that scrolls sideways.
 * Each opens the list at its search. The open one is filled, and pressing it
 * closes it, as a filter in use is taken off.
 */
export function CookbookStrip({
  cookbooks,
  open,
  link,
}: {
  cookbooks: Cookbook[];
  open: Cookbook | undefined;
  link: (book: Cookbook | null) => CookbookLink;
}) {
  const line = useRef<HTMLUListElement>(null);
  const openId = open?.id;
  // The open cookbook is brought into view along the line, which may be wider than the screen.
  useEffect(() => {
    const list = line.current;
    const chip = openId ? list?.querySelector<HTMLElement>(`[data-book="${openId}"]`) : null;
    if (list && chip && chip.offsetLeft + chip.offsetWidth > list.clientWidth) {
      list.scrollLeft = chip.offsetLeft + chip.offsetWidth + 16 - list.clientWidth;
    }
  }, [openId]);

  return (
    <nav aria-label="Cookbooks" className="border-b border-rule py-2.5">
      <ul
        ref={line}
        className="relative flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
      >
        <li
          className="flex flex-none items-center gap-1.5 pr-1 text-sm font-bold"
          aria-hidden="true"
        >
          <BookOpen aria-hidden="true" size="1.125rem" />
          Cookbooks
        </li>
        {cookbooks.map((book) => {
          const isOpen = book.id === open?.id;
          const to = link(isOpen ? null : book);
          return (
            <li key={book.id} className="flex-none" data-book={book.id}>
              <Link
                to={to.to}
                search={to.search}
                aria-current={isOpen ? "page" : undefined}
                aria-label={isOpen ? `Close cookbook: ${book.name}` : undefined}
                className={`${CHIP} ${
                  isOpen
                    ? "border-primary bg-primary pr-3 text-on-primary hover:bg-primary-press"
                    : "border-rule-strong bg-surface text-ink hover:bg-surface-sunk"
                }`}
              >
                {book.name}
                {isOpen ? <X aria-hidden="true" size="1.125rem" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** What a cookbook that lost part of its search says about it. */
export function lostWords(book: Cookbook): string {
  const names = book.lost.map((name) => `“${name}”`);
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${list} ${names.length === 1 ? "was" : "were"} deleted, so this cookbook no longer asks for ${
    names.length === 1 ? "it" : "them"
  }. It shows the rest of its search.`;
}

/**
 * Names what the list shows now and saves it as a cookbook. What it will show
 * is said in words, so that the cook knows what is being kept.
 */
export function SaveCookbookSheet({
  open,
  onClose,
  shows,
  suggestedName,
  favourites,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  /** What the list shows, part by part: the words searched, the category, each filter, the sort. */
  shows: string[];
  suggestedName: string;
  /** True when the list shows only favourites, which in a cookbook are whoever opens it's. */
  favourites: boolean;
  onSave: (name: string) => Promise<Outcome>;
}) {
  const [name, setName] = useState(suggestedName);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(suggestedName);
      setMissing(false);
      setProblem(null);
    }
  }, [open, suggestedName]);

  const save = async () => {
    if (!name.trim()) {
      setMissing(true);
      return;
    }
    setSaving(true);
    setProblem(null);
    const outcome = await onSave(name.trim());
    setSaving(false);
    if (outcome.ok) {
      onClose();
    } else {
      setProblem(outcome.message);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Save as a cookbook"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={saving} onClick={() => void save()}>
            Save cookbook
          </Button>
        </>
      }
    >
      {problem ? <Notice problem>{problem}</Notice> : null}
      <div className="grid gap-4 px-4 py-4">
        <TextField
          label="Name"
          value={name}
          onChange={(value) => {
            setName(value);
            setMissing(false);
          }}
          error={missing ? "Give the cookbook a name." : undefined}
          enterKeyHint="done"
          onEnter={() => void save()}
        />
        <div>
          <p className="text-sm font-semibold">It shows</p>
          <ul className="mt-1 flex flex-wrap gap-x-1.5 text-base">
            {shows.map((part, index) => (
              <li key={part} className="whitespace-nowrap">
                {part}
                {index < shows.length - 1 ? <span aria-hidden="true">,</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">
            It is kept for the whole household and stays up to date as recipes are added.
            {favourites ? " Each of you sees your own favourites in it." : ""}
          </p>
        </div>
      </div>
    </Sheet>
  );
}
