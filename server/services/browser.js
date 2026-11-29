import { chromium } from 'playwright';

export async function auditLiveSite(url) {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return null;
  }

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    await page.goto(url.trim(), {
      waitUntil: 'domcontentloaded',
      timeout: 12000,
    });
    await page.waitForTimeout(800);

    const desktopBuffer = await page.screenshot({
      type: 'jpeg',
      quality: 60,
      fullPage: false,
    });

    const dom = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button')).map((btn) => {
        const hasOnclickAttr = btn.hasAttribute('onclick');
        const insideForm = Boolean(btn.closest('form'));
        const isSubmit = btn.getAttribute('type') === 'submit';
        return {
          text: (btn.innerText || btn.getAttribute('aria-label') || '').trim().slice(0, 60),
          hasOnclickAttr,
          insideForm,
          isSubmit,
        };
      });

      const emptyLinks = Array.from(document.querySelectorAll('a'))
        .filter((a) => {
          const href = (a.getAttribute('href') || '').trim();
          return href === '' || href === '#';
        })
        .map((a) => (a.innerText || a.getAttribute('aria-label') || 'link').trim().slice(0, 60));

      const imagesWithoutAlt = Array.from(document.querySelectorAll('img'))
        .filter((img) => !img.hasAttribute('alt') || img.getAttribute('alt').trim() === '')
        .map((img) => img.getAttribute('src') || 'img');

      const inputsWithoutLabel = Array.from(document.querySelectorAll('input, textarea, select'))
        .filter((el) => {
          const type = (el.getAttribute('type') || '').toLowerCase();
          if (['hidden', 'submit', 'button'].includes(type)) return false;
          const id = el.getAttribute('id');
          const hasForLabel = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
          const wrappedInLabel = Boolean(el.closest('label'));
          const hasAria = Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'));
          return !hasForLabel && !wrappedInLabel && !hasAria;
        })
        .map((el) => el.getAttribute('placeholder') || el.getAttribute('name') || el.tagName.toLowerCase());

      return {
        title: document.title,
        buttonsWithoutInlineHandler: buttons.filter((b) => !b.hasOnclickAttr && !b.insideForm && !b.isSubmit),
        emptyLinks,
        imagesWithoutAlt,
        inputsWithoutLabel,
      };
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);

    const mobileOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });

    const mobileBuffer = await page.screenshot({
      type: 'jpeg',
      quality: 60,
      fullPage: false,
    });

    return {
      url: url.trim(),
      screenshots: {
        desktop: desktopBuffer.toString('base64'),
        mobile: mobileBuffer.toString('base64'),
      },
      dom: {
        ...dom,
        mobileHorizontalOverflow: mobileOverflow,
        consoleErrors: consoleErrors.slice(0, 10),
      },
    };
  } catch (err) {
    return {
      url: url.trim(),
      error: err.message || 'Could not open live site',
    };
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}
