import { describe, expect, it } from "vitest";
import type { Comment } from "@design-agent/rules";
import { findUnansweredComments } from "./unanswered.js";

describe("findUnansweredComments", () => {
  it("no comments", () => {
    expect(findUnansweredComments([])).toEqual([]);
  });

  it("answered thread", () => {
    const comments: Comment[] = [
      {
        id: "c1",
        target: { kind: "token", id: "color.text" },
        author: "user",
        body: "Check contrast",
        createdAt: "2026-11-01T10:00:00.000Z",
        resolved: false,
      },
      {
        id: "c2",
        target: { kind: "token", id: "color.text" },
        author: "agent",
        body: "Contrast raised to 4.5:1",
        createdAt: "2026-11-01T10:05:00.000Z",
        resolved: false,
        parentId: "c1",
      },
    ];

    expect(findUnansweredComments(comments)).toEqual([]);
  });

  it("user reply after agent reply counts as unanswered", () => {
    const comments: Comment[] = [
      {
        id: "c1",
        target: { kind: "token", id: "color.text" },
        author: "user",
        body: "Check contrast",
        createdAt: "2026-11-01T10:00:00.000Z",
        resolved: false,
      },
      {
        id: "c2",
        target: { kind: "token", id: "color.text" },
        author: "agent",
        body: "Contrast raised to 4.5:1",
        createdAt: "2026-11-01T10:05:00.000Z",
        resolved: false,
        parentId: "c1",
      },
      {
        id: "c3",
        target: { kind: "token", id: "color.text" },
        author: "user",
        body: "Still too low on secondary surface",
        createdAt: "2026-11-01T10:10:00.000Z",
        resolved: false,
        parentId: "c1",
      },
    ];

    const unanswered = findUnansweredComments(comments);
    expect(unanswered).toHaveLength(1);
    expect(unanswered[0]?.id).toBe("c1");
  });

  it("resolved comment is ignored", () => {
    const comments: Comment[] = [
      {
        id: "c1",
        target: { kind: "token", id: "color.text" },
        author: "user",
        body: "Check contrast",
        createdAt: "2026-11-01T10:00:00.000Z",
        resolved: true,
      },
    ];

    expect(findUnansweredComments(comments)).toEqual([]);
  });

  it("agent-authored top-level comment is ignored", () => {
    const comments: Comment[] = [
      {
        id: "c1",
        target: { kind: "token", id: "color.text" },
        author: "agent",
        body: "Generated palette tokens",
        createdAt: "2026-11-01T10:00:00.000Z",
        resolved: false,
      },
    ];

    expect(findUnansweredComments(comments)).toEqual([]);
  });

  it("becomes answered when agent replies to later user reply", () => {
    const comments: Comment[] = [
      {
        id: "c1",
        target: { kind: "token", id: "color.text" },
        author: "user",
        body: "Check contrast",
        createdAt: "2026-11-01T10:00:00.000Z",
        resolved: false,
      },
      {
        id: "c2",
        target: { kind: "token", id: "color.text" },
        author: "agent",
        body: "Contrast raised",
        createdAt: "2026-11-01T10:05:00.000Z",
        resolved: false,
        parentId: "c1",
      },
      {
        id: "c3",
        target: { kind: "token", id: "color.text" },
        author: "user",
        body: "Still too low",
        createdAt: "2026-11-01T10:10:00.000Z",
        resolved: false,
        parentId: "c1",
      },
      {
        id: "c4",
        target: { kind: "token", id: "color.text" },
        author: "agent",
        body: "Fixed secondary surface contrast as well",
        createdAt: "2026-11-01T10:15:00.000Z",
        resolved: false,
        parentId: "c1",
      },
    ];

    expect(findUnansweredComments(comments)).toEqual([]);
  });
});
