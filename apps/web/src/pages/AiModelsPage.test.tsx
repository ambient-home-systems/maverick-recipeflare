import { AiModelsResponse } from "@recipeflare/schema";
import { fixtureAiModels } from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";
import { savedWords, setName, setSentence } from "./manage/aiModelsWords";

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
  it("say which model reads the cards and which writes recipes up", () => {
    const all = (model: string) => ({
      read: model,
      build: model,
      details: model,
      translate: model,
    });

    expect(setName("standard")).toBe("Standard");
    expect(setSentence({ name: "one", models: all("@cf/example/does-it-all") })).toBe(
      "does-it-all reads the cards and writes the recipes up.",
    );
    expect(
      setSentence({
        name: "two",
        models: { ...all("@cf/example/writer"), read: "@cf/example/reader" },
      }),
    ).toBe("reader reads the cards. writer writes the recipes up.");
    // A set that gives the jobs done on text to more than one model names each of them.
    expect(
      setSentence({
        name: "three",
        models: { ...all("@cf/example/writer"), read: "reader", translate: "translator" },
      }),
    ).toBe("reader reads the cards. writer and translator write the recipes up.");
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
      name: /^Standard · In use · The default/,
    })) as HTMLInputElement;

    expect(inUse.checked).toBe(true);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(
      screen.getByText("card-reader-1 reads the cards. recipe-writer-2 writes the recipes up."),
    ).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves the set the owner picks, and says it is in use from now on", async () => {
    const sent = fakeApi(fixtureAiModels);
    await renderAt("/manage/ai-models");

    fireEvent.click(await screen.findByRole("radio", { name: /^Reader/ }));
    // Nothing is sent by picking: only Save does.
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(savedWords("reader"))).toBeTruthy();
    expect(sent).toEqual([{ profile: "reader" }]);
    const now = screen.getByRole("radio", { name: /^Reader · In use/ }) as HTMLInputElement;
    expect(now.checked).toBe(true);
    // The default is still said to be the default, though it is no longer in use.
    expect(screen.getByRole("radio", { name: /^Standard · The default/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says when the choice could not be saved, and keeps what was picked", async () => {
    fakeApi(
      fixtureAiModels,
      Response.json({ error: { code: "server", message: "Broken" } }, { status: 500 }),
    );
    await renderAt("/manage/ai-models");

    fireEvent.click(await screen.findByRole("radio", { name: /^Writer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/^The choice could not be saved\./)).toBeTruthy();
    expect((screen.getByRole("radio", { name: /^Writer/ }) as HTMLInputElement).checked).toBe(true);
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });

  it("shows a member who is not the owner which is in use, with nothing to press", async () => {
    fakeApi({ ...fixtureAiModels, canChange: false });
    await renderAt("/manage/ai-models");

    const sets = within(await screen.findByRole("list", { name: "The sets of models" }));

    expect(sets.getAllByRole("listitem")).toHaveLength(3);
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
