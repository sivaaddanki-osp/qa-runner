import { writeFileSync } from 'fs';
import { chromium } from 'playwright-core';
import { callAi } from '../ai/provider.js';

function parseGeneratorResponse(raw: string): string {
  const mdMatch = raw.match(/```markdown\s*([\s\S]+?)\s*```/);
  if (mdMatch) return mdMatch[1];
  // If Claude returned raw markdown without fences, use as-is
  if (raw.includes('---') && raw.includes('## Test:')) return raw;
  return raw;
}

export async function generateTestsFromUrl(url: string, outputPath: string): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const screenshotBuffer = await page.screenshot({ fullPage: true });
  const screenshotBase64 = screenshotBuffer.toString('base64');
  const pageTitle = await page.title();

  await browser.close();

  const prompt = `You are a senior QA engineer. Based on the screenshot of "${pageTitle}" at ${url}, generate a comprehensive set of test cases in the qa-runner Markdown format.

Rules:
- Include smoke tests, functional tests, and visual assertions
- Use natural language steps: Navigate, Click, Fill, Assert, Screenshot
- Group related tests logically
- Include mobile-specific tests where relevant
- Assert page titles, visible elements, navigation, forms

Output the full .qa.md file in a markdown code block:
\`\`\`markdown
---
suite: ${pageTitle}
base_url: ${url}
tags: [smoke, generated]
---

## Test: <name>
priority: high
tags: [smoke]

- Navigate to /
- Assert: ...
- Screenshot: ...
\`\`\``;

  const text = await callAi({
    userPrompt: prompt,
    imageBase64: screenshotBase64,
    tier: 'sonnet',
    maxTokens: 4096,
  });
  const content = parseGeneratorResponse(text);

  writeFileSync(outputPath, content, 'utf-8');
}

/**
 * Generates a .qa.md test file from a free-form description (no live page /
 * screenshot). Backs the web "Generate" modal, which delegates here via the CLI
 * so it inherits the configured AI provider instead of hardcoding Claude.
 */
export async function generateTestsFromDescription(
  description: string,
  baseUrl: string,
  outputPath: string,
): Promise<void> {
  const prompt = `Generate a .qa.md test file for the following QA scenario.

Description: ${description}
App base URL: ${baseUrl}

Rules:
- Use ONLY these step types: Navigate to <path>, Click: <visible text or aria-label>, Fill <field label>: <value>, Assert: <what should be visible/true>, Screenshot: <name>
- Keep each assertion specific and observable (not vague)
- Navigate before clicking or asserting on a new page
- Use realistic user flows
- Include 2-4 tests covering the described scenario
- Do NOT wrap output in markdown code blocks

Output ONLY valid .qa.md content starting with the frontmatter block:

---
suite: Suite Name
base_url: ${baseUrl}
---

## Test: Test Name
priority: medium

- Navigate to /
`;

  const text = await callAi({ userPrompt: prompt, tier: 'sonnet', maxTokens: 4096 });
  const content = parseGeneratorResponse(text);
  writeFileSync(outputPath, content, 'utf-8');
}
