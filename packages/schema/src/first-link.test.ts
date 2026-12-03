import { describe, expect, it } from "vitest";
import { firstLink } from "./import-job";

describe("firstLink()", () => {
  it("takes the first link the app can import, without the punctuation after it", () => {
    expect(firstLink("Try this (https://kitchen.example.com/soup).")).toBe(
      "https://kitchen.example.com/soup",
    );
    expect(firstLink("Look! https://vm.tiktok.com/ZMabc123/ #noodles")).toBe(
      "https://vm.tiktok.com/ZMabc123/",
    );
  });

  it("passes over what is not a web address it can import", () => {
    expect(firstLink("ftp://files.example.com/a then https://kitchen.example.com/b")).toBe(
      "https://kitchen.example.com/b",
    );
    expect(firstLink("http:// and nothing else")).toBeNull();
    expect(firstLink("")).toBeNull();
  });

  it("leaves a link's own query and fragment alone", () => {
    expect(firstLink("https://kitchen.example.com/soup?serves=4#method, done")).toBe(
      "https://kitchen.example.com/soup?serves=4#method",
    );
  });
});
