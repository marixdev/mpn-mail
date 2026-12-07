import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const origin = process.env.BASE_URL || 'http://localhost:3099';
const engines = { chromium, webkit };
for (const name of (process.env.BROWSERS || 'chromium,webkit').split(',')) {
    const browser = await engines[name].launch(name === 'chromium' && process.env.CHROMIUM_PATH
        ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
        const locales = [
            [320, 568, 'vi'], [360, 640, 'en'], [390, 720, 'zh'],
            [360, 640, 'ja'], [390, 720, 'ko'], [320, 568, 'de'],
            [360, 640, 'fr'], [390, 720, 'es'], [320, 568, 'pt'],
            [360, 640, 'id'], [390, 720, 'ru'], [320, 568, 'tr'],
            [360, 640, 'th'], [390, 720, 'fil'],
        ];
        for (const [width, height, lang] of locales) {
            const page = await browser.newPage({ viewport: { width, height }, isMobile: true,
                hasTouch: true, reducedMotion: 'reduce' });
            try {
                await page.goto(origin + '/login');
                await page.locator('.login-main input[name=email]').waitFor();
                await page.locator('.login-main input[name=password]').waitFor();
                assert.equal(await page.locator('.login-card [data-mail-language]').count(), 1);
                assert.ok(await page.locator('link[href$="/assets/css/redesign.css"]').count());

                await page.goto(origin + '/demo-login');
                const picker = page.locator('[data-mail-language]');
                await picker.selectOption(lang);
                await page.waitForFunction(expected => document.documentElement.lang === expected, lang);
                const compose = page.locator('.compose-wrap');
                await page.locator('.topbar__hamburger').tap();
                await page.locator('.btn-compose').first().tap();
                await compose.locator('#compose-to').tap();
                await compose.locator('#compose-to').fill('recipient@example.com');
                await compose.locator('.compose-cc-toggle').tap();
                await compose.locator('#compose-cc').fill('cc@example.com');
                await compose.locator('#compose-subject').fill('Mobile compose check');
                await compose.locator('#compose-body').fill('Sample message');
                await page.setViewportSize({ width, height: 340 });
                const buttons = await compose.locator('.compose-toolbar > button').evaluateAll(elements =>
                    elements.map(element => element.getBoundingClientRect().toJSON()));
                assert.equal(buttons.length, 5);
                for (const button of buttons) {
                    assert.ok(button.width >= 44 && button.height >= 44, JSON.stringify(button));
                    assert.ok(button.left >= 0 && button.right <= width, JSON.stringify(button));
                    assert.equal(button.height, buttons[0].height);
                }
                const chooser = page.waitForEvent('filechooser');
                await compose.locator('.compose-toolbar button').nth(3).tap();
                await (await chooser).setFiles({ name: 'mobile-check.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
                await compose.getByText('mobile-check.txt').waitFor();
                const draft = page.waitForResponse(response => response.url().endsWith('/api/draft'));
                await compose.locator('.btn-draft').tap();
                assert.equal((await draft).status(), 200);
                await page.route('**/api/compose', route => route.fulfill({ status: 500, json: { error: 'Simulated send failure' } }), { times: 1 });
                await compose.locator('.btn-send').tap();
                await page.getByText('Simulated send failure').waitFor();
                assert.equal(await compose.locator('#compose-body').inputValue(), 'Sample message');
                await page.route('**/api/compose', async route => {
                    assert.match(route.request().postData(), /Sample message/);
                    assert.match(route.request().postData(), /mobile-check[.]txt/);
                    await route.fulfill({ json: { success: true } });
                }, { times: 1 });
                const sent = page.waitForResponse(response => response.url().endsWith('/api/compose'));
                await compose.locator('.btn-send').tap();
                assert.equal((await sent).status(), 200);
                await compose.waitFor({ state: 'hidden' });
                console.log(`${name} ${width}px ${lang}: compose, attach, save, retry, send passed`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
}
