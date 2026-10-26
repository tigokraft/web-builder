///<reference types="svelte" />
;
import { store } from "../lib/canvas-state.svelte";
import {
    createComment,
    updateComment,
    deleteComment,
  } from "../lib/api";
import type { Comment, Issue } from "../lib/types";
import IssueList from "./IssueList.svelte";
;

  interface CommentPanelProps {
    issues?: Issue[];
    onClose?: () => void;
  };function $$render() {
 const threadCard/*Ωignore_positionΩ*/ = (thread: Comment)/*Ωignore_startΩ*/: ReturnType<import('svelte').Snippet>/*Ωignore_endΩ*/ => { async ()/*Ωignore_positionΩ*/ => {
  const replies = comments
    .filter((r) => r.parentId === thread.id)
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  const isActive = store.activeThreadId === thread.id;
  const isOwnUnsent = !thread.sentAt && thread.author === "user";

   { svelteHTML.createElement("div", {             "class":`thread-card`,"onclick":() => selectThread(thread),"role":`button`,"tabindex":0,"onkeydown":(e) => {
      if (e.key === "Enter" || e.key === " ") {
        selectThread(thread);
      }
    },});isActive;thread.resolved;
     { svelteHTML.createElement("div", { "class":`thread-header`,});
       { svelteHTML.createElement("div", { "class":`author-row`,});
         { svelteHTML.createElement("span", {  "class":`author-label`,});thread.author === "agent";
          thread.author === "user" ? "You" : "Agent";
         }
         { svelteHTML.createElement("span", { "class":`time-label`,});formatRelativeTime(thread.createdAt); }
       }
       { svelteHTML.createElement("span", { "class":`target-chip`,});thread.target.kind; }
     }

     { svelteHTML.createElement("div", { "class":`thread-body`,});
      thread.body;
     }

     { svelteHTML.createElement("div", { "class":`thread-actions`,});
       { svelteHTML.createElement("button", {     "class":`action-btn`,"onclick":(e) => handleToggleResolve(thread, e),});
        thread.resolved ? "Reopen" : "Resolve";
       }
      if(isOwnUnsent){
         { svelteHTML.createElement("button", {     "class":`action-btn delete-btn`,"onclick":(e) => handleDeleteComment(thread, e),});
          
         }
      }
     }

    if(replies.length > 0){
       { svelteHTML.createElement("div", { "class":`replies-list`,});
           for(let reply of __sveltets_2_ensureArray(replies)){reply.id;
           { svelteHTML.createElement("div", { "class":`reply-item`,});
             { svelteHTML.createElement("div", { "class":`reply-meta`,});
               { svelteHTML.createElement("span", {    "class":`author-label reply-author`,});reply.author === "agent";
                reply.author === "user" ? "You" : "Agent";
               }
               { svelteHTML.createElement("span", { "class":`time-label`,});formatRelativeTime(reply.createdAt); }
             }
             { svelteHTML.createElement("div", { "class":`reply-body`,});reply.body; }
           }
        }
       }
    }

     { svelteHTML.createElement("div", { "class":`reply-composer`,});
       { svelteHTML.createElement("input", {             "type":`text`,"placeholder":`Reply...`,"bind:value":replyDrafts[thread.id],"onclick":(e) => e.stopPropagation(),"onkeydown":(e) => {
          e.stopPropagation();
          handleReplyKeyDown(thread, e);
        },"class":`reply-input`,});/*Ωignore_startΩ*/() => replyDrafts[thread.id] = __sveltets_2_any(null);/*Ωignore_endΩ*/}
       { svelteHTML.createElement("button", {       "class":`reply-send-btn`,"onclick":(e) => {
          e.stopPropagation();
          void submitReply(thread);
        },"disabled":!(replyDrafts[thread.id] ?? "").trim() ||
          submittingReply[thread.id],});
        
       }
     }
   }
};return __sveltets_2_any(0)};
  
  
  
  


  let { issues = [], onClose }: CommentPanelProps = $props();

  let comments = $derived<Comment[]>(store.state?.comments?.comments ?? []);

  let topLevelComments = $derived<Comment[]>(
    comments.filter((c) => !c.parentId)
  );

  let filteredComments = $derived<Comment[]>(
    topLevelComments.filter((c) => store.showResolved || !c.resolved)
  );

  let sortedComments = $derived<Comment[]>(
    [...filteredComments].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
  );

  let unsentThreads = $derived<Comment[]>(
    sortedComments.filter((c) => !c.sentAt && c.author === "user")
  );

  let sentThreads = $derived<Comment[]>(
    sortedComments.filter((c) => !(!c.sentAt && c.author === "user"))
  );

  let replyDrafts = $state<Record<string, string>>({});
  let submittingReply = $state<Record<string, boolean>>({});

  function formatRelativeTime(isoString: string): string {
    try {
      const diffMs = Date.now() - new Date(isoString).getTime();
      const diffSec = Math.floor(diffMs / 1000);
      if (diffSec < 60) return "just now";
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHour = Math.floor(diffMin / 60);
      if (diffHour < 24) return `${diffHour}h ago`;
      const diffDay = Math.floor(diffHour / 24);
      if (diffDay < 7) return `${diffDay}d ago`;
      return new Date(isoString).toLocaleDateString();
    } catch {
      return isoString;
    }
  }

  function selectThread(thread: Comment): void {
    store.activeThreadId = thread.id;
    if (thread.target.kind === "component") {
      store.setView("kit");
      store.select({ kind: "component", id: thread.target.id });
    } else if (thread.target.kind === "screen") {
      store.setView("screens");
      store.select({ kind: "screen", id: thread.target.id });
    } else if (thread.target.kind === "inspiration") {
      store.setView("inspiration");
      store.select({ kind: "inspiration", id: thread.target.id });
    } else if (thread.target.kind === "token") {
      store.setView("tokens");
      store.select({ kind: "token", id: thread.target.id });
      if (typeof document !== "undefined") {
        setTimeout(() => {
          const el = document.querySelector(
            `[data-target-kind="token"][data-target-id="${thread.target.id}"]`
          );
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    }
  }

  async function handleToggleResolve(
    thread: Comment,
    e: MouseEvent
  ): Promise<void> {
    e.stopPropagation();
    try {
      await updateComment(thread.id, { resolved: !thread.resolved });
    } catch (err) {
      console.error("Failed to toggle resolved", err);
    }
  }

  async function handleDeleteComment(
    thread: Comment,
    e: MouseEvent
  ): Promise<void> {
    e.stopPropagation();
    try {
      await deleteComment(thread.id);
      if (store.activeThreadId === thread.id) {
        store.activeThreadId = null;
      }
    } catch (err) {
      console.error("Failed to delete comment", err);
    }
  }

  async function submitReply(thread: Comment): Promise<void> {
    const text = (replyDrafts[thread.id] ?? "").trim();
    if (!text || submittingReply[thread.id]) return;

    submittingReply[thread.id] = true;
    try {
      await createComment({
        target: thread.target,
        body: text,
        parentId: thread.id,
      });
      replyDrafts[thread.id] = "";
    } catch (err) {
      console.error("Failed to post reply", err);
    } finally {
      submittingReply[thread.id] = false;
    }
  }

  function handleReplyKeyDown(thread: Comment, e: KeyboardEvent): void {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitReply(thread);
    }
  }

  let errorCount = $derived(
    issues.filter((i) => i.severity === "error").length
  );
  let warningCount = $derived(
    issues.filter((i) => i.severity === "warning").length
  );
;
async () => {

 { svelteHTML.createElement("div", { "class":`panel-container`,});
   { svelteHTML.createElement("div", { "class":`panel-tabs`,});
     { svelteHTML.createElement("div", { "class":`tab-buttons`,});
       { svelteHTML.createElement("button", {      "class":`tab-btn`,"onclick":() => (store.rightPanelTab = "comments"),});store.rightPanelTab === "comments";
        
        if(topLevelComments.length > 0){
           { svelteHTML.createElement("span", { "class":`count-badge`,});topLevelComments.length; }
        }
       }
       { svelteHTML.createElement("button", {      "class":`tab-btn`,"onclick":() => (store.rightPanelTab = "issues"),});store.rightPanelTab === "issues";
        
        if(issues.length > 0){
           { svelteHTML.createElement("span", {     "class":`count-badge`,});errorCount > 0;warningCount > 0 && errorCount === 0;
            issues.length;
           }
        }
       }
     }
     { svelteHTML.createElement("button", {       "class":`panel-close-btn`,"onclick":() => (onClose ? onClose() : store.closePanel()),"aria-label":`Close panel`,});
      
     }
   }

   { svelteHTML.createElement("div", { "class":`panel-body`,});
    if(store.rightPanelTab === "issues"){
       { const $$_tsiLeussI2C = __sveltets_2_ensureComponent(IssueList); new $$_tsiLeussI2C({ target: __sveltets_2_any(), props: { issues,}});}
    }else{
       { svelteHTML.createElement("div", { "class":`comments-section`,});
         { svelteHTML.createElement("div", { "class":`comments-subbar`,});
           { svelteHTML.createElement("label", { "class":`resolved-toggle`,});
             { svelteHTML.createElement("input", {     "type":`checkbox`,"bind:checked":store.showResolved,});/*Ωignore_startΩ*/() => store.showResolved = __sveltets_2_any(null);/*Ωignore_endΩ*/}
             { svelteHTML.createElement("span", {});  }
           }
         }

        if(sortedComments.length === 0){
           { svelteHTML.createElement("div", { "class":`empty-comments`,});
             { svelteHTML.createElement("p", { "class":`empty-hint`,});   }
           }
        }else{
           { svelteHTML.createElement("div", { "class":`threads-list`,});
            if(unsentThreads.length > 0){
               { svelteHTML.createElement("div", { "class":`group-heading`,}); unsentThreads.length;  }
                 for(let thread of __sveltets_2_ensureArray(unsentThreads)){thread.id;
                ;__sveltets_2_ensureSnippet(threadCard(thread));
              }
            }

            if(sentThreads.length > 0){
               { svelteHTML.createElement("div", { "class":`group-heading`,}); sentThreads.length;  }
                 for(let thread of __sveltets_2_ensureArray(sentThreads)){thread.id;
                ;__sveltets_2_ensureSnippet(threadCard(thread));
              }
            }
           }
        }
       }
    }
   }
 }




};
return { props: {} as any as CommentPanelProps, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const CommentPanel__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type CommentPanel__SvelteComponent_ = ReturnType<typeof CommentPanel__SvelteComponent_>;
/*Ωignore_endΩ*/export default CommentPanel__SvelteComponent_;