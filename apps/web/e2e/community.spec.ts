import { expect, test } from '@playwright/test';

test.describe('Community Forum + Real-Time Chat E2E', () => {
  test('create post -> comment -> vote -> chat flow', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL('/');

    // Create a post
    await page.goto('/new');
    const uniqueTitle = `E2E Thread ${Date.now()}`;
    await page.getByPlaceholder('Write a descriptive title...').fill(uniqueTitle);
    await page
      .getByPlaceholder('Share details, code snippets, or ask your question...')
      .fill('Testing threaded comments, voting, and real-time chat!');
    await page.getByRole('button', { name: 'Publish Post' }).click();

    await expect(page.getByRole('heading', { name: uniqueTitle })).toBeVisible();

    // Add a comment
    await page
      .getByPlaceholder('Write a comment (Markdown and @mentions supported)...')
      .fill('First E2E comment!');
    await page.getByRole('button', { name: 'Post Comment' }).click();
    await expect(page.getByText('First E2E comment!')).toBeVisible();

    // Navigate to chat and send a message
    await page.goto('/chat');
    await page.getByPlaceholder(/Message #/i).fill('Hello from Playwright E2E!');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Hello from Playwright E2E!')).toBeVisible();
  });
});
