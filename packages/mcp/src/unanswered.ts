import type { Comment } from "@design-agent/rules";

export function findUnansweredComments(
  comments: readonly Comment[]
): Comment[] {
  const topLevelUserComments = comments.filter(
    (c) => !c.parentId && c.author === "user" && !c.resolved
  );

  return topLevelUserComments.filter((topLevel) => {
    const threadCommentIds = new Set<string>([topLevel.id]);
    let added = true;
    while (added) {
      added = false;
      for (const c of comments) {
        if (
          c.parentId &&
          threadCommentIds.has(c.parentId) &&
          !threadCommentIds.has(c.id)
        ) {
          threadCommentIds.add(c.id);
          added = true;
        }
      }
    }

    const threadComments = comments.filter((c) => threadCommentIds.has(c.id));
    const userMessages = threadComments.filter((c) => c.author === "user");
    const agentMessages = threadComments.filter((c) => c.author === "agent");

    const latestUserTime = Math.max(
      ...userMessages.map((m) => new Date(m.createdAt).getTime())
    );

    const hasAgentReplyAfter = agentMessages.some(
      (m) => new Date(m.createdAt).getTime() > latestUserTime
    );

    return !hasAgentReplyAfter;
  });
}
