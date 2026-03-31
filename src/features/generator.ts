import { writeFileSync } from 'fs';
import { chromium } from '@playwright/test';
import { callClaude } from '../claude-code-client.js';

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

  const text = await callClaude(prompt, screenshotBase64);
  const content = parseGeneratorResponse(text);

  writeFileSync(outputPath, content, 'utf-8');
}
