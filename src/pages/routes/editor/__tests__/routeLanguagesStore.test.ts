import { describe, it, expect, beforeEach } from "vitest";
import {
  useRouteLanguagesStore,
  DEFAULT_ROUTE_LANGUAGES,
} from "@/features/stores/useRouteLanguagesStore";

describe("useRouteLanguagesStore", () => {
  beforeEach(() => {
    useRouteLanguagesStore.getState().initDefault();
  });

  it("preselects English by default when initialized", () => {
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual([
      ...DEFAULT_ROUTE_LANGUAGES,
    ]);
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual(["en"]);
  });

  it("adds unique languages without case-insensitive duplicates", () => {
    const { addLanguage } = useRouteLanguagesStore.getState();
    addLanguage("kn");
    addLanguage("hi");
    addLanguage("EN");
    addLanguage("  kn ");
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual(["en", "kn", "hi"]);
  });

  it("removes languages case-insensitively", () => {
    const { addLanguage, removeLanguage } = useRouteLanguagesStore.getState();
    addLanguage("kn");
    addLanguage("ta");
    removeLanguage("EN");
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual(["kn", "ta"]);
  });

  it("normalizes and deduplicates when setting languages from a loaded route", () => {
    useRouteLanguagesStore.getState().setLanguages(["kn", "en", "KN", " ", "hi"]);
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual(["kn", "en", "hi"]);
  });

  it("clears all selections when exiting route editor (discard or save)", () => {
    const { addLanguage, clear, initDefault } = useRouteLanguagesStore.getState();
    addLanguage("kn");
    addLanguage("hi");
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual(["en", "kn", "hi"]);

    clear();
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual([]);

    initDefault();
    expect(useRouteLanguagesStore.getState().selectedLanguages).toEqual(["en"]);
  });
});
