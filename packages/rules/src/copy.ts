export type CopyContext = 'ui' | 'error' | 'button' | 'message' | 'docs' | 'comment';

export type CopySeverity = 'error' | 'warning';

export interface CopyIssue {
  rule: string;
  severity: CopySeverity;
  path: string;
  message: string;
  fix?: string;
  excerpt?: string;
}

export interface LintCopyOptions {
  context: CopyContext;
  label?: string;
  people?: readonly string[];
  year?: number;
}

export interface LintCopyResult {
  ok: boolean;
  issues: CopyIssue[];
}

export const BANNED_PHRASES: readonly string[] = [
  'delve',
  'seamless',
  'seamlessly',
  'leverage',
  'robust',
  'elevate',
  'unlock',
  'empower',
  'cutting-edge',
  'game-changer',
  'revolutionize',
  'supercharge',
  'effortless',
  'effortlessly',
  "in today's fast-paced",
  'in the ever-evolving',
  "it's worth noting",
  'it is important to note',
  "let's dive in",
  'dive into',
  'great question',
  'i hope this helps',
  'feel free to',
  'rest assured',
  'at the end of the day',
  'a testament to',
  'navigate the complexities',
  'harness the power',
  'unleash',
  'embark',
  'journey',
  'tapestry',
  'realm',
  'digital landscape',
  'ever-changing landscape',
  'evolving landscape',
  'ever-evolving landscape',
  "whether you're",
  'look no further',
  'best-in-class',
  'world-class',
  'next-level',
  'magic',
  'simply',
  'just',
  'please note',
  'as an AI',
] as const;

export const VIRTUE_PHRASES: readonly string[] = [
  'passionate',
  'dedicated to',
  'committed to',
  'obsessed with',
  'we care',
  'we believe',
  'trusted by',
  'innovative',
  'state-of-the-art',
  'top-notch',
  'premium quality',
  'industry-leading',
  'unparalleled',
  'unmatched',
] as const;

export const PROCESS_PHRASES: readonly string[] = [
  'this section',
  "below you'll find",
  'below you will find',
  'scroll down',
  'as shown below',
  'see below',
  'the following section',
] as const;

export const STOCK_NAMES: readonly string[] = [
  'jane doe',
  'john doe',
  'john smith',
  'jane smith',
  'sarah chen',
  'sarah johnson',
  'alex johnson',
  'alex rivera',
  'emily chen',
  'michael chen',
  'acme',
  'acme corp',
  'acme inc',
  'globex',
  'initech',
  'contoso',
  'umbrella corp',
  'example inc',
  'lorem ipsum',
] as const;

export const STOPWORDS: ReadonlySet<string> = new Set([
  'about', 'above', 'after', 'again', 'against', 'all', 'also', 'and', 'any',
  'are', 'because', 'been', 'before', 'being', 'below', 'between', 'both',
  'but', 'can', 'cannot', 'could', 'did', 'does', 'doing', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having',
  'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'into',
  'its', 'itself', 'just', 'more', 'most', 'myself', 'nor', 'not', 'now',
  'off', 'once', 'only', 'other', 'our', 'ours', 'ourselves', 'out', 'over',
  'own', 'same', 'she', 'should', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'too', 'under', 'until', 'very', 'was', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will',
  'with', 'you', 'your', 'yours', 'yourself', 'yourselves',
]);

const VAGUE_BUTTON_LABELS: ReadonlySet<string> = new Set([
  'submit',
  'ok',
  'click here',
  'continue',
  'yes',
  'no',
  'go',
  'learn more',
  'next',
]);

const RECAP_PREFIX_REGEX = /^(?:in summary|to summarize|in conclusion|overall|to recap|as mentioned|as you can see)\b/i;

const BLAME_REGEX = /\b(?:you failed|you entered|invalid|illegal|oops|uh[- ]oh|something went wrong)\b/gi;

const HEDGING_REGEX = /\b(?:perhaps|might|maybe|possibly|arguably|somewhat|fairly|quite|really|very|basically|actually|literally)\b/gi;

const EMPTY_HYPE_REGEX = /\b(?:amazing|awesome|incredible|stunning|powerful|beautiful|delightful)\b/gi;

export function crudeStem(word: string): string {
  if (word.endsWith('ing') && word.length > 4) {
    return word.slice(0, -3);
  }
  if (word.endsWith('ed') && word.length > 3) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 2) {
    return word.slice(0, -1);
  }
  return word;
}

function resolvePath(label?: string): string {
  if (!label) {
    return 'copy';
  }
  return label.startsWith('.') ? `copy${label}` : `copy.${label}`;
}

function splitSentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+|\n+/);
  return parts.map((s) => s.trim()).filter((s) => s.length > 0);
}

function extractContentWords(text: string): string[] {
  const tokens = text.toLowerCase().match(/[a-z]+/g) || [];
  const contentWords: string[] = [];
  for (const token of tokens) {
    if (token.length >= 3 && !STOPWORDS.has(token)) {
      contentWords.push(crudeStem(token));
    }
  }
  return contentWords;
}

function phraseToRegex(phrase: string): RegExp {
  const escaped = phrase
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/['’]/g, "['’]")
    .replace(/\s+/g, '\\s+');
  return new RegExp(`\\b${escaped}\\b`, 'gi');
}

function isPhraseApplicable(phrase: string, context: CopyContext): boolean {
  const lower = phrase.toLowerCase();
  if (lower === 'journey') {
    return context === 'ui';
  }
  if (lower === 'magic') {
    return context === 'ui';
  }
  if (lower === 'just') {
    return context === 'error' || context === 'button';
  }
  return true;
}

export function lintCopy(text: string, options: LintCopyOptions): LintCopyResult {
  const { context, label } = options;
  const path = resolvePath(label);
  const issues: CopyIssue[] = [];

  // 1. (banned-phrase)
  const sortedPhrases = [...BANNED_PHRASES].sort((a, b) => b.length - a.length);
  const matchedRanges: Array<{ start: number; end: number }> = [];

  for (const phrase of sortedPhrases) {
    if (!isPhraseApplicable(phrase, context)) {
      continue;
    }
    const regex = phraseToRegex(phrase);
    for (const match of text.matchAll(regex)) {
      const matchIndex = match.index ?? 0;
      const matchText = match[0];
      const matchEnd = matchIndex + matchText.length;

      const overlaps = matchedRanges.some(
        (range) => matchIndex < range.end && matchEnd > range.start,
      );
      if (overlaps) {
        continue;
      }

      matchedRanges.push({ start: matchIndex, end: matchEnd });
      const isErrorContext = context === 'ui' || context === 'button' || context === 'error' || context === 'comment';
      issues.push({
        rule: 'banned-phrase',
        severity: isErrorContext ? 'error' : 'warning',
        path,
        message: `Avoid banned phrase "${matchText}".`,
        excerpt: matchText,
        fix: `Remove "${matchText}" or replace with plain language.`,
      });
    }
  }

  // 2. (repetition)
  const sentences = splitSentences(text);

  // 2a. Sentence pairs Jaccard similarity
  for (let i = 0; i < sentences.length; i++) {
    for (let j = i + 1; j < sentences.length; j++) {
      const s1 = sentences[i];
      const s2 = sentences[j];
      if (s1 === undefined || s2 === undefined) continue;
      const words1 = new Set(extractContentWords(s1));
      const words2 = new Set(extractContentWords(s2));

      if (words1.size > 0 && words2.size > 0) {
        let intersectionSize = 0;
        for (const w of words1) {
          if (words2.has(w)) {
            intersectionSize++;
          }
        }
        const unionSize = words1.size + words2.size - intersectionSize;
        const similarity = unionSize > 0 ? intersectionSize / unionSize : 0;

        if (similarity >= 0.5) {
          issues.push({
            rule: 'repetition',
            severity: 'error',
            path,
            message: `Sentences repeat similar content (Jaccard similarity ${(similarity * 100).toFixed(0)}%).`,
            excerpt: `"${s1}" / "${s2}"`,
            fix: 'Combine or rewrite the sentences so each says something distinct.',
          });
        }
      }
    }
  }

  // 2b. Content word bigrams appearing 3 or more times
  const bigramCounts = new Map<string, number>();
  for (const sentence of sentences) {
    const cWords = extractContentWords(sentence);
    for (let k = 0; k < cWords.length - 1; k++) {
      const bigram = `${cWords[k]} ${cWords[k + 1]}`;
      bigramCounts.set(bigram, (bigramCounts.get(bigram) || 0) + 1);
    }
  }

  for (const [bigram, count] of bigramCounts.entries()) {
    if (count >= 3) {
      issues.push({
        rule: 'repetition',
        severity: 'warning',
        path,
        message: `Content word bigram "${bigram}" appears ${count} times in the text.`,
        excerpt: bigram,
        fix: `Reduce repetition of "${bigram}".`,
      });
    }
  }

  // 3. (recap) message or docs context
  if (context === 'message' || context === 'docs') {
    for (const sentence of sentences) {
      const match = sentence.match(RECAP_PREFIX_REGEX);
      if (match) {
        issues.push({
          rule: 'recap',
          severity: 'warning',
          path,
          message: `Avoid recap phrase "${match[0]}". State the information directly.`,
          excerpt: sentence,
          fix: 'Remove the recap prefix and state the main point directly.',
        });
      }
    }
  }

  // 4. (vague-button) button context
  if (context === 'button') {
    const trimmed = text.trim();
    if (VAGUE_BUTTON_LABELS.has(trimmed.toLowerCase())) {
      issues.push({
        rule: 'vague-button',
        severity: 'warning',
        path,
        message: `Button label "${trimmed}" is too vague.`,
        excerpt: trimmed,
        fix: 'Use a verb plus object, e.g. Save changes.',
      });
    }
  }

  // 5. (button-length) button longer than 4 words
  if (context === 'button') {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length > 4) {
      issues.push({
        rule: 'button-length',
        severity: 'warning',
        path,
        message: `Button label has ${words.length} words; buttons should be 4 words or fewer.`,
        excerpt: text.trim(),
        fix: 'Shorten button label to 4 words or fewer.',
      });
    }
  }

  // 6. (exclamation) in error, button, or ui context
  if (context === 'error' || context === 'button' || context === 'ui') {
    if (text.includes('!')) {
      issues.push({
        rule: 'exclamation',
        severity: context === 'error' ? 'error' : 'warning',
        path,
        message: `Avoid exclamation marks in ${context} copy.`,
        excerpt: text.match(/[^.!?\n]*![^.!?\n]*/)?.[0]?.trim() || '!',
        fix: 'Remove the exclamation mark.',
      });
    }
  }

  // 7. (blame) error context
  if (context === 'error') {
    const blameMatches = Array.from(text.matchAll(BLAME_REGEX));
    for (const match of blameMatches) {
      issues.push({
        rule: 'blame',
        severity: 'warning',
        path,
        message: `Avoid unhelpful or blaming phrase "${match[0]}".`,
        excerpt: match[0],
        fix: 'say what happened and what to do next.',
      });
    }
  }

  // 8. (sentence-length) ui, error, or comment sentence over 25 words
  if (context === 'ui' || context === 'error' || context === 'comment') {
    for (const sentence of sentences) {
      const words = sentence.trim().split(/\s+/).filter(Boolean);
      if (words.length > 25) {
        issues.push({
          rule: 'sentence-length',
          severity: 'warning',
          path,
          message: `Sentence is ${words.length} words; sentences in ${context} should be 25 words or fewer.`,
          excerpt: sentence,
          fix: 'Split the sentence into shorter, direct statements.',
        });
      }
    }
  }

  // 9. (em-dash) more than one em dash per 60 words
  const emDashes = (text.match(/—/g) || []).length;
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  if (emDashes > 1 && (wordCount === 0 || emDashes > wordCount / 60)) {
    issues.push({
      rule: 'em-dash',
      severity: 'warning',
      path,
      message: `Found ${emDashes} em dashes in ${wordCount} words; limit to at most one em dash per 60 words.`,
      excerpt: '—',
      fix: 'Use parentheses, colons, or separate sentences instead of multiple em dashes.',
    });
  }

  // 10. (hedging) more than two hedging words
  const hedgeMatches = Array.from(text.matchAll(HEDGING_REGEX));
  if (hedgeMatches.length > 2) {
    const list = hedgeMatches.map((m) => m[0]).join(', ');
    issues.push({
      rule: 'hedging',
      severity: 'warning',
      path,
      message: `Found ${hedgeMatches.length} hedging words (${list}); state points directly.`,
      excerpt: list,
      fix: 'Remove hedging words to state points directly.',
    });
  }

  // 11. (triplet) skipped as instructed

  // 12. (empty-hype) ui or docs
  if (context === 'ui' || context === 'docs') {
    const hypeMatches = Array.from(text.matchAll(EMPTY_HYPE_REGEX));
    for (const match of hypeMatches) {
      issues.push({
        rule: 'empty-hype',
        severity: 'warning',
        path,
        message: `Avoid empty hype word "${match[0]}".`,
        excerpt: match[0],
        fix: 'Replace empty hype with concrete, verifiable details.',
      });
    }
  }

  // 13. UI-only rules (context === 'ui')
  if (context === 'ui') {
    // 13a. (contrast-frame)
    const CONTRAST_FRAME_REGEX =
      /(?:\bnot\b.{1,60}?\bbut\b|\brather\s+than\b|\binstead\s+of\b|\bwithout\s+the\b)/gi;
    const contrastMatches: string[] = [];
    for (const sentence of sentences) {
      const matches = Array.from(sentence.matchAll(CONTRAST_FRAME_REGEX));
      for (const m of matches) {
        const matchStr = m[0];
        if (matchStr) {
          contrastMatches.push(matchStr);
        }
      }
    }
    if (contrastMatches.length > 1) {
      const firstMatch = contrastMatches[0] ?? '';
      issues.push({
        rule: 'contrast-frame',
        severity: 'warning',
        path,
        message: `Found ${contrastMatches.length} contrast frames; limit to at most 1.`,
        excerpt: firstMatch,
        fix: 'State what the thing is, once, without setting it against something else.',
      });
    }

    // 13b. (negation-run)
    const NEGATION_REGEX = /\b(?:not|no|never|none|nothing|without|[a-z]+n['’]t)\b/i;
    let runStart = -1;
    let runLength = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      if (sentence !== undefined && NEGATION_REGEX.test(sentence)) {
        if (runStart === -1) {
          runStart = i;
        }
        runLength++;
      } else {
        if (runLength >= 3 && runStart !== -1) {
          const firstSentence = sentences[runStart] ?? '';
          issues.push({
            rule: 'negation-run',
            severity: 'warning',
            path,
            message: `Found a run of ${runLength} consecutive negative sentences; say what it does instead of listing what it does not.`,
            excerpt: firstSentence,
            fix: 'Say what it does instead of listing what it does not.',
          });
        }
        runStart = -1;
        runLength = 0;
      }
    }
    if (runLength >= 3 && runStart !== -1) {
      const firstSentence = sentences[runStart] ?? '';
      issues.push({
        rule: 'negation-run',
        severity: 'warning',
        path,
        message: `Found a run of ${runLength} consecutive negative sentences; say what it does instead of listing what it does not.`,
        excerpt: firstSentence,
        fix: 'Say what it does instead of listing what it does not.',
      });
    }

    // 13c. (virtue-phrase)
    const sortedVirtue = [...VIRTUE_PHRASES].sort((a, b) => b.length - a.length);
    const virtueMatchedRanges: Array<{ start: number; end: number }> = [];

    for (const phrase of sortedVirtue) {
      const regex = phraseToRegex(phrase);
      for (const match of text.matchAll(regex)) {
        const matchIndex = match.index ?? 0;
        const matchText = match[0] ?? '';
        const matchEnd = matchIndex + matchText.length;

        const overlaps = virtueMatchedRanges.some(
          (range) => matchIndex < range.end && matchEnd > range.start,
        );
        if (overlaps) {
          continue;
        }

        virtueMatchedRanges.push({ start: matchIndex, end: matchEnd });
        issues.push({
          rule: 'virtue-phrase',
          severity: 'warning',
          path,
          message: `Avoid virtue phrase "${matchText}".`,
          excerpt: matchText,
          fix: 'Show the evidence (a fact, a name, a figure from the brief) instead of praising ourselves.',
        });
      }
    }

    // 13d. (process-talk)
    const sortedProcess = [...PROCESS_PHRASES].sort((a, b) => b.length - a.length);
    const processMatchedRanges: Array<{ start: number; end: number }> = [];

    for (const phrase of sortedProcess) {
      const regex = phraseToRegex(phrase);
      for (const match of text.matchAll(regex)) {
        const matchIndex = match.index ?? 0;
        const matchText = match[0] ?? '';
        const matchEnd = matchIndex + matchText.length;

        const overlaps = processMatchedRanges.some(
          (range) => matchIndex < range.end && matchEnd > range.start,
        );
        if (overlaps) {
          continue;
        }

        processMatchedRanges.push({ start: matchIndex, end: matchEnd });
        issues.push({
          rule: 'process-talk',
          severity: 'warning',
          path,
          message: `Avoid process narration "${matchText}".`,
          excerpt: matchText,
          fix: 'Remove the narration and state the content.',
        });
      }
    }

    // 13e. (stock-name)
    const allowedPeople = new Set(
      (options.people ?? []).map((p) => p.trim().toLowerCase()),
    );
    const sortedStock = [...STOCK_NAMES].sort((a, b) => b.length - a.length);
    const stockMatchedRanges: Array<{ start: number; end: number }> = [];

    for (const phrase of sortedStock) {
      const regex = phraseToRegex(phrase);
      for (const match of text.matchAll(regex)) {
        const matchIndex = match.index ?? 0;
        const matchText = match[0] ?? '';
        const matchEnd = matchIndex + matchText.length;

        const overlaps = stockMatchedRanges.some(
          (range) => matchIndex < range.end && matchEnd > range.start,
        );
        if (overlaps) {
          continue;
        }

        stockMatchedRanges.push({ start: matchIndex, end: matchEnd });

        if (!allowedPeople.has(phrase) && !allowedPeople.has(matchText.trim().toLowerCase())) {
          issues.push({
            rule: 'stock-name',
            severity: 'error',
            path,
            message: `Avoid placeholder or stock name "${matchText}".`,
            excerpt: matchText,
            fix: 'Use a real name from the brief or remove the attribution.',
          });
        }
      }
    }

    // 13f. (stale-copyright)
    if (options.year !== undefined) {
      const COPYRIGHT_REGEX =
        /(?:©|\(c\)|\bcopyright\b)(?:\s*[:])?(?:\s*(?:©|\(c\)))?\s*(\d{4})(?:\s*(?:[-–—/]|to)\s*(\d{4}))?\b/gi;
      for (const match of text.matchAll(COPYRIGHT_REGEX)) {
        const matchText = match[0] ?? '';
        const lastYearStr = match[2] ?? match[1];
        if (lastYearStr !== undefined) {
          const lastYear = parseInt(lastYearStr, 10);
          if (lastYear < options.year) {
            issues.push({
              rule: 'stale-copyright',
              severity: 'warning',
              path,
              message: `Copyright year ${lastYear} is earlier than current year ${options.year}.`,
              excerpt: matchText,
              fix: 'Use the current year.',
            });
          }
        }
      }
    }
  }

  const ok = !issues.some((issue) => issue.severity === 'error');
  return { ok, issues };
}
