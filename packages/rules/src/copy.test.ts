import { describe, it, expect } from 'vitest';
import {
  lintCopy,
  BANNED_PHRASES,
  crudeStem,
  type CopyContext,
} from './copy.js';

describe('anti-slop copy linter', () => {
  describe('rule: banned-phrase', () => {
    it('flags banned phrases as errors in ui, button, error, and comment contexts', () => {
      const result = lintCopy('We provide seamless data sync.', { context: 'ui' });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'banned-phrase',
          severity: 'error',
          path: 'copy',
          excerpt: 'seamless',
        }),
      ]);
    });

    it('passes when no banned phrases are present', () => {
      const result = lintCopy('We provide direct data sync.', { context: 'ui' });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('flags banned phrases as warnings in docs and message contexts', () => {
      const result = lintCopy('Delve into the configuration options below.', { context: 'docs' });
      expect(result.ok).toBe(true);
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'banned-phrase',
          severity: 'warning',
          path: 'copy',
          excerpt: 'Delve',
        }),
      ]);
    });

    it('flags "journey" only in ui context', () => {
      const uiResult = lintCopy('Start your journey today.', { context: 'ui' });
      expect(uiResult.ok).toBe(false);
      expect(uiResult.issues).toEqual([
        expect.objectContaining({
          rule: 'banned-phrase',
          severity: 'error',
          excerpt: 'journey',
        }),
      ]);

      const docsResult = lintCopy('The user journey is documented here.', { context: 'docs' });
      expect(docsResult.ok).toBe(true);
      expect(docsResult.issues).toHaveLength(0);
    });

    it('flags "magic" only in ui context', () => {
      const uiResult = lintCopy('Experience the magic of auto-layout.', { context: 'ui' });
      expect(uiResult.ok).toBe(false);
      expect(uiResult.issues).toEqual([
        expect.objectContaining({
          rule: 'banned-phrase',
          severity: 'error',
          excerpt: 'magic',
        }),
      ]);

      const messageResult = lintCopy('Magic numbers should be extracted to constants.', { context: 'message' });
      expect(messageResult.ok).toBe(true);
      expect(messageResult.issues).toHaveLength(0);
    });

    it('flags "just" only in error and button contexts', () => {
      const errorResult = lintCopy('Just try refreshing the page.', { context: 'error' });
      expect(errorResult.ok).toBe(false);
      expect(errorResult.issues).toEqual([
        expect.objectContaining({
          rule: 'banned-phrase',
          severity: 'error',
          excerpt: 'Just',
        }),
      ]);

      const buttonResult = lintCopy('Just proceed', { context: 'button' });
      expect(buttonResult.ok).toBe(false);
      expect(buttonResult.issues).toEqual([
        expect.objectContaining({
          rule: 'banned-phrase',
          severity: 'error',
          excerpt: 'Just',
        }),
      ]);

      const messageResult = lintCopy('I just updated the test runner.', { context: 'message' });
      expect(messageResult.ok).toBe(true);
      expect(messageResult.issues).toHaveLength(0);
    });

    it('handles case-insensitivity, apostrophes, and hyphens in banned phrases', () => {
      const r1 = lintCopy("In today's fast-paced world, speed matters.", { context: 'comment' });
      expect(r1.ok).toBe(false);
      expect(r1.issues[0]?.rule).toBe('banned-phrase');

      const r2 = lintCopy('We built a cutting-edge compiler.', { context: 'comment' });
      expect(r2.ok).toBe(false);
      expect(r2.issues[0]?.rule).toBe('banned-phrase');

      const r3 = lintCopy('As an AI assistant, I can help.', { context: 'comment' });
      expect(r3.ok).toBe(false);
      expect(r3.issues[0]?.rule).toBe('banned-phrase');
    });

    it('permits standalone landscape in button and ui copy', () => {
      const btnResult = lintCopy('Switch to landscape', { context: 'button' });
      expect(btnResult.issues.find((i) => i.rule === 'banned-phrase')).toBeUndefined();

      const uiResult = lintCopy('Rotate to landscape mode', { context: 'ui' });
      expect(uiResult.issues.find((i) => i.rule === 'banned-phrase')).toBeUndefined();
    });

    it('flags specific banned landscape phrases', () => {
      const r1 = lintCopy('Navigating the digital landscape.', { context: 'ui' });
      expect(r1.issues.find((i) => i.rule === 'banned-phrase')?.excerpt).toBe('digital landscape');

      const r2 = lintCopy('In an ever-changing landscape of tools.', { context: 'ui' });
      expect(r2.issues.find((i) => i.rule === 'banned-phrase')?.excerpt).toBe('ever-changing landscape');

      const r3 = lintCopy('Adapting to the evolving landscape.', { context: 'ui' });
      expect(r3.issues.find((i) => i.rule === 'banned-phrase')?.excerpt).toBe('evolving landscape');

      const r4 = lintCopy('Thriving in the ever-evolving landscape.', { context: 'ui' });
      expect(r4.issues.find((i) => i.rule === 'banned-phrase')?.excerpt).toBe('ever-evolving landscape');
    });

    it('exports all expected BANNED_PHRASES', () => {
      expect(BANNED_PHRASES).toContain('delve');
      expect(BANNED_PHRASES).toContain('seamless');
      expect(BANNED_PHRASES).toContain('leverage');
      expect(BANNED_PHRASES).toContain('journey');
      expect(BANNED_PHRASES).toContain('magic');
      expect(BANNED_PHRASES).toContain('just');
      expect(BANNED_PHRASES).not.toContain('landscape');
      expect(BANNED_PHRASES).toContain('digital landscape');
      expect(BANNED_PHRASES).toContain('ever-changing landscape');
      expect(BANNED_PHRASES).toContain('evolving landscape');
      expect(BANNED_PHRASES).toContain('ever-evolving landscape');
      expect(BANNED_PHRASES).toContain('as an AI');
    });
  });

  describe('rule: repetition', () => {
    it('flags sentence pairs with Jaccard similarity >= 0.5 as errors with both excerpts', () => {
      const text = 'The platform securely saves your project files. The system securely saves your project files.';
      const result = lintCopy(text, { context: 'ui' });
      expect(result.ok).toBe(false);
      const repIssue = result.issues.find((i) => i.rule === 'repetition' && i.severity === 'error');
      expect(repIssue).toBeDefined();
      expect(repIssue?.severity).toBe('error');
      expect(repIssue?.excerpt).toContain('The platform securely saves your project files.');
      expect(repIssue?.excerpt).toContain('The system securely saves your project files.');
    });

    it('passes sentence pairs with Jaccard similarity < 0.5', () => {
      const text = 'The platform securely saves your project files. You can invite teammates from settings.';
      const result = lintCopy(text, { context: 'ui' });
      const repIssue = result.issues.find((i) => i.rule === 'repetition' && i.severity === 'error');
      expect(repIssue).toBeUndefined();
    });

    it('flags content word bigrams appearing 3 or more times as warnings', () => {
      const text = 'Review audit logs daily. Inspect audit logs for errors. Export audit logs before month end.';
      const result = lintCopy(text, { context: 'docs' });
      const warningIssue = result.issues.find((i) => i.rule === 'repetition' && i.severity === 'warning');
      expect(warningIssue).toBeDefined();
      expect(warningIssue?.severity).toBe('warning');
      expect(warningIssue?.excerpt).toBe('audit log');
    });

    it('passes content word bigrams appearing fewer than 3 times', () => {
      const text = 'Review audit logs daily. Inspect audit logs for errors.';
      const result = lintCopy(text, { context: 'docs' });
      const warningIssue = result.issues.find((i) => i.rule === 'repetition' && i.severity === 'warning');
      expect(warningIssue).toBeUndefined();
    });

    it('stems trailing s, ed, and ing', () => {
      expect(crudeStem('files')).toBe('file');
      expect(crudeStem('tested')).toBe('test');
      expect(crudeStem('loading')).toBe('load');
      expect(crudeStem('process')).toBe('process');
    });
  });

  describe('rule: recap', () => {
    it('flags sentences starting with recap phrases in message or docs context', () => {
      const result = lintCopy('In summary, the migration completed without errors.', { context: 'message' });
      expect(result.ok).toBe(true);
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'recap',
          severity: 'warning',
          excerpt: 'In summary, the migration completed without errors.',
        }),
      ]);
    });

    it('passes sentences without recap prefixes in message or docs context', () => {
      const result = lintCopy('The migration completed without errors.', { context: 'message' });
      expect(result.issues.find((i) => i.rule === 'recap')).toBeUndefined();
    });

    it('does not flag recap phrases in non-message/non-docs contexts', () => {
      const result = lintCopy('Overall, the status is healthy.', { context: 'comment' });
      expect(result.issues.find((i) => i.rule === 'recap')).toBeUndefined();
    });
  });

  describe('rule: vague-button', () => {
    it('flags vague button text with a verb+object fix suggestion', () => {
      const result = lintCopy('Submit', { context: 'button' });
      expect(result.ok).toBe(true);
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'vague-button',
          severity: 'warning',
          excerpt: 'Submit',
          fix: 'Use a verb plus object, e.g. Save changes.',
        }),
      ]);
    });

    it('passes descriptive button text', () => {
      const result = lintCopy('Save changes', { context: 'button' });
      expect(result.issues.find((i) => i.rule === 'vague-button')).toBeUndefined();
    });
  });

  describe('rule: button-length', () => {
    it('flags button labels with more than 4 words', () => {
      const result = lintCopy('Click here to proceed forward now', { context: 'button' });
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            rule: 'button-length',
            severity: 'warning',
          }),
        ]),
      );
    });

    it('passes button labels with 4 words or fewer', () => {
      const result = lintCopy('Deploy to staging environment', { context: 'button' });
      expect(result.issues.find((i) => i.rule === 'button-length')).toBeUndefined();
    });
  });

  describe('rule: exclamation', () => {
    it('flags exclamation marks as errors in error context', () => {
      const result = lintCopy('Connection failed!', { context: 'error' });
      expect(result.ok).toBe(false);
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            rule: 'exclamation',
            severity: 'error',
          }),
        ]),
      );
    });

    it('flags exclamation marks as warnings in ui and button contexts', () => {
      const uiResult = lintCopy('Account created!', { context: 'ui' });
      expect(uiResult.ok).toBe(true);
      expect(uiResult.issues).toEqual([
        expect.objectContaining({
          rule: 'exclamation',
          severity: 'warning',
        }),
      ]);

      const btnResult = lintCopy('Get started now!', { context: 'button' });
      expect(btnResult.ok).toBe(true);
      expect(btnResult.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            rule: 'exclamation',
            severity: 'warning',
          }),
        ]),
      );
    });

    it('passes copy without exclamation marks', () => {
      const result = lintCopy('Account created.', { context: 'ui' });
      expect(result.issues.find((i) => i.rule === 'exclamation')).toBeUndefined();
    });

    it('does not flag exclamation marks in message, docs, or comment contexts', () => {
      const result = lintCopy('Run the generator next!', { context: 'docs' });
      expect(result.issues.find((i) => i.rule === 'exclamation')).toBeUndefined();
    });
  });

  describe('rule: blame', () => {
    it('flags blaming or unhelpful language in error context with required fix', () => {
      const result = lintCopy('You entered an invalid token.', { context: 'error' });
      expect(result.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            rule: 'blame',
            severity: 'warning',
            fix: 'say what happened and what to do next.',
          }),
        ]),
      );
    });

    it('passes helpful error copy without blaming phrases', () => {
      const result = lintCopy('Token expired. Sign in again to refresh your session.', { context: 'error' });
      expect(result.issues.find((i) => i.rule === 'blame')).toBeUndefined();
    });
  });

  describe('rule: sentence-length', () => {
    it('flags sentences over 25 words in ui, error, or comment context', () => {
      const longSentence = 'This is an excessively long and unnecessarily verbose sentence designed specifically to test the copy linter rule that checks whether user interface sentences exceed twenty five total words.';
      const result = lintCopy(longSentence, { context: 'ui' });
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'sentence-length',
          severity: 'warning',
        }),
      ]);
    });

    it('passes sentences with 25 words or fewer in ui, error, or comment context', () => {
      const shortSentence = 'Your export completed. Check your downloads directory for the zip file.';
      const result = lintCopy(shortSentence, { context: 'ui' });
      expect(result.issues.find((i) => i.rule === 'sentence-length')).toBeUndefined();
    });

    it('does not flag long sentences in docs context', () => {
      const longSentence = 'This is an excessively long and unnecessarily verbose sentence designed specifically to test that documentation copy can exceed twenty five total words without triggering any linter issues.';
      const result = lintCopy(longSentence, { context: 'docs' });
      expect(result.issues.find((i) => i.rule === 'sentence-length')).toBeUndefined();
    });
  });

  describe('rule: em-dash', () => {
    it('flags more than one em dash per 60 words', () => {
      const text = 'The tool—fast and reliable—runs anywhere.';
      const result = lintCopy(text, { context: 'ui' });
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'em-dash',
          severity: 'warning',
        }),
      ]);
    });

    it('passes one em dash in short text or acceptable em dash ratios', () => {
      const text = 'The tool runs anywhere—including in offline environments.';
      const result = lintCopy(text, { context: 'ui' });
      expect(result.issues.find((i) => i.rule === 'em-dash')).toBeUndefined();
    });
  });

  describe('rule: hedging', () => {
    it('flags more than two hedging words across the text', () => {
      const text = 'It is perhaps really quite slow under heavy load.';
      const result = lintCopy(text, { context: 'comment' });
      expect(result.issues).toEqual([
        expect.objectContaining({
          rule: 'hedging',
          severity: 'warning',
        }),
      ]);
    });

    it('passes text with two or fewer hedging words', () => {
      const text = 'The query is quite fast.';
      const result = lintCopy(text, { context: 'comment' });
      expect(result.issues.find((i) => i.rule === 'hedging')).toBeUndefined();
    });
  });

  describe('rule: empty-hype', () => {
    it('flags empty hype words in ui and docs contexts', () => {
      const uiResult = lintCopy('Try our amazing new workflow.', { context: 'ui' });
      expect(uiResult.issues).toEqual([
        expect.objectContaining({
          rule: 'empty-hype',
          severity: 'warning',
          excerpt: 'amazing',
        }),
      ]);

      const docsResult = lintCopy('Build delightful interfaces.', { context: 'docs' });
      expect(docsResult.issues).toEqual([
        expect.objectContaining({
          rule: 'empty-hype',
          severity: 'warning',
          excerpt: 'delightful',
        }),
      ]);
    });

    it('passes text without empty hype words', () => {
      const result = lintCopy('Build responsive interfaces.', { context: 'ui' });
      expect(result.issues.find((i) => i.rule === 'empty-hype')).toBeUndefined();
    });

    it('does not flag hype words in comments or messages', () => {
      const result = lintCopy('The benchmark results were amazing today.', { context: 'comment' });
      expect(result.issues.find((i) => i.rule === 'empty-hype')).toBeUndefined();
    });
  });

  describe('realistic clean examples per context (zero issues, ok: true)', () => {
    it('ui context: Your export is ready. It includes 3 files.', () => {
      const result = lintCopy('Your export is ready. It includes 3 files.', { context: 'ui' });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('error context: We couldn\'t reach the server. Check your connection and try again.', () => {
      const result = lintCopy("We couldn't reach the server. Check your connection and try again.", {
        context: 'error',
      });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('button context: Save changes', () => {
      const result = lintCopy('Save changes', { context: 'button' });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('message context: The build succeeded in 42 seconds.', () => {
      const result = lintCopy('The build succeeded in 42 seconds.', { context: 'message' });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('docs context: Install the package with pnpm add design-agent.', () => {
      const result = lintCopy('Install the package with pnpm add design-agent.', { context: 'docs' });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('comment context: Cache the response to avoid repeated database queries.', () => {
      const result = lintCopy('Cache the response to avoid repeated database queries.', {
        context: 'comment',
      });
      expect(result.ok).toBe(true);
      expect(result.issues).toHaveLength(0);
    });
  });

  describe('path and label formatting', () => {
    it('uses "copy" when label is omitted', () => {
      const result = lintCopy('Submit', { context: 'button' });
      expect(result.issues[0]?.path).toBe('copy');
    });

    it('appends label to "copy." when label is provided', () => {
      const result = lintCopy('Submit', { context: 'button', label: 'saveButton' });
      expect(result.issues[0]?.path).toBe('copy.saveButton');
    });
  });
});
