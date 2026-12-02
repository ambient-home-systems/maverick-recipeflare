import { AiModelsResponse } from "@recipeflare/schema";
import { fixtureAiModels } from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";
import {
  modelNameFor,
  savedWords,
  setCautions,
  setSentence,
  setTitle,
  titleFor,
} from "./manage/aiModelsWords";

afterEach(() => {
  cleanup();
});

/**
 * The API as the page sees it. A choice sent is kept and answered with, as
 * the server does; `refuse` answers a choice with an error instead.
 */
function fakeApi(models: AiModelsResponse | Response, refuse?: Response) {
  const sent: unknown[] = [];
  let now = models;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), "http://localhost").pathname.replace("/api/v1", "");
      if (path === "/ai/models" && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as { profile: string };
        sent.push(body);
        if (refuse) {
          return refuse.clone();
        }
        now = { ...fixtureAiModels, profile: body.profile, chosen: body.profile };
        return Response.json(now);
      }
      if (path === "/ai/models") {
        return now instanceof Response ? now.clone() : Response.json(now);
      }
      return Response.json({ items: [] });
    }),
  );
  return sent;
}

describe("the words of the choice of models", () => {
  const model = (name: string) => ({ id: `@cf/example/${name.toLowerCase()}`, name });
  const all = (name: string) => ({
    read: model(name),
    build: model(name),
    details: model(name),
    translate: model(name),
    // Every set has the same speech model; it is not what a set is called by.
    listen: model("Listener"),
  });
  const set = (models: ReturnType<typeof all>) => ({
    name: "kept-by-this",
    models,
    paid: false,
    untried: false,
  });

  it("call a set by its models' own names, the one that reads cards first", () => {
    expect(setTitle(set(all("Solo")))).toBe("Solo");
    expect(setTitle(set({ ...all("Writer"), read: model("Reader") }))).toBe("Reader + Writer");
  });

  it("say which model reads the cards and which writes recipes up", () => {
    expect(setSentence(set(all("Solo")))).toBe(
      "One model reads the cards and writes the recipes up.",
    );
    expect(setSentence(set({ ...all("Writer"), read: model("Reader") }))).toBe(
      "Reader reads the cards. Writer writes the recipes up.",
    );
    // A set that gives the jobs done on text to more than one model names each of them.
    expect(
      setSentence(set({ ...all("Writer"), read: model("Reader"), translate: model("Translator") })),
    ).toBe("Reader reads the cards. Writer and Translator write the recipes up.");
  });

  it("say what to know before choosing: a paid plan, and that nobody has tried it", () => {
    expect(setCautions({ paid: false, untried: false })).toBe("");
    expect(setCautions({ paid: true, untried: true })).toBe(
      "Needs a paid Workers plan on the Cloudflare account. Not tried on recipe cards yet.",
    );
  });

  it("give a set's title and a model's name to a page that holds only what they are kept by", () => {
    expect(titleFor(fixtureAiModels)("standard")).toBe("Card Reader 1 + Recipe Writer 2");
    expect(modelNameFor(fixtureAiModels)("@cf/example/card-reader-1")).toBe("Card Reader 1");
    // What is not known is shown as it is kept, not left blank.
    expect(titleFor(fixtureAiModels)("retired")).toBe("retired");
    expect(titleFor(undefined)("standard")).toBe("standard");
    expect(modelNameFor(null)("@cf/example/some-model")).toBe("some-model");
  });
});

describe("the choice of AI models", () => {
  it("holds sample data the schema accepts", () => {
    expect(AiModelsResponse.safeParse(fixtureAiModels).success).toBe(true);
  });

  it("is reached from Manage", async () => {
    fakeApi(fixtureAiModels);
    await renderAt("/manage");

    const link = await screen.findByRole("link", { name: /AI models/ });

    expect(link.getAttribute("href")).toBe("/manage/ai-models");
  });

  it("shows the owner every set, with the one in use marked and nothing to save yet", async () => {
    fakeApi(fixtureAiModels);
    await renderAt("/manage/ai-models");

    const inUse = (await screen.findByRole("radio", {
      name: /^Card Reader 1 \+ Recipe Writer 2 In use · The default/,
    })) as HTMLInputElement;

    expect(inUse.checked).toBe(true);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(
      screen.getByText("Card Reader 1 reads the cards. Recipe Writer 2 writes the recipes up."),
    ).toBeTruthy();
    // The new one says what to know before choosing it.
    expect(
      screen.getByRole("radio", {
        name: /^Newcomer 3.*Needs a paid Workers plan.*Not tried on recipe cards yet\./,
      }),
    ).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves the set the owner picks, and says it is in use from now on", async () => {
    const sent = fakeApi(fixtureAiModels);
    await renderAt("/manage/ai-models");

    fireEvent.click(await screen.findByRole("radio", { name: /^Card Reader 1 One model/ }));
    // Nothing is sent by picking: only Save does.
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(savedWords("Card Reader 1"))).toBeTruthy();
    expect(sent).toEqual([{ profile: "gemma" }]);
    const now = screen.getByRole("radio", { name: /^Card Reader 1 In use/ }) as HTMLInputElement;
    expect(now.checked).toBe(true);
    // The default is still said to be the default, though it is no longer in use.
    expect(
      screen.getByRole("radio", { name: /^Card Reader 1 \+ Recipe Writer 2 The default/ }),
    ).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says when the choice could not be saved, and keeps what was picked", async () => {
    fakeApi(
      fixtureAiModels,
      Response.json({ error: { code: "server", message: "Broken" } }, { status: 500 }),
    );
    await renderAt("/manage/ai-models");

    fireEvent.click(await screen.findByRole("radio", { name: /^Recipe Writer 2 One model/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/^The choice could not be saved\./)).toBeTruthy();
    expect(
      (screen.getByRole("radio", { name: /^Recipe Writer 2 One model/ }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });

  it("shows a member who is not the owner which is in use, with nothing to press", async () => {
    fakeApi({ ...fixtureAiModels, canChange: false });
    await renderAt("/manage/ai-models");

    const sets = within(await screen.findByRole("list", { name: "The models" }));

    expect(sets.getAllByRole("listitem")).toHaveLength(4);
    expect(sets.getByText(/In use/)).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByText(/Only the owner of this household can change/)).toBeTruthy();
  });

  it("says so when the install is set to a set of models that does not exist", async () => {
    fakeApi({ ...fixtureAiModels, profile: "retired", fallback: "retired" });
    await renderAt("/manage/ai-models");

    expect(await screen.findByText(/set to use “retired”, which is not one of these/)).toBeTruthy();
    expect(
      screen.getAllByRole("radio").every((radio) => !(radio as HTMLInputElement).checked),
    ).toBe(true);
  });

  it("says when the models could not be loaded, and offers to try again", async () => {
    fakeApi(Response.json({ error: { code: "server", message: "Broken" } }, { status: 500 }));
    await renderAt("/manage/ai-models");

    expect(await screen.findByRole("heading", { name: "Could not load the models" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
