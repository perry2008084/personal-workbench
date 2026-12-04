import { chromium } from 'playwright'

const base = process.env.BASE_URL || 'http://localhost:5199'
const browser = await chromium.launch({ channel: 'chrome' })

const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const dp = await desktop.newPage()
await dp.goto(base, { waitUntil: 'networkidle' })
await dp.screenshot({ path: 'shots/01-desktop-top.png' })
await dp.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2))
await dp.waitForTimeout(300)
await dp.screenshot({ path: 'shots/02-desktop-mid.png' })
await dp.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await dp.waitForTimeout(300)
await dp.screenshot({ path: 'shots/03-desktop-bottom.png' })

// Interact: check a habit, then capture the habits card state
await dp.evaluate(() => window.scrollTo(0, 0))
await dp.waitForTimeout(200)
await dp.getByRole('button', { name: /^打卡$/ }).first().click()
await dp.waitForTimeout(200)
const habitCard = dp.locator('.wb-card', { hasText: '今日习惯' })
await habitCard.screenshot({ path: 'shots/04-habit-checked.png' })

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
const mp = await mobile.newPage()
await mp.goto(base, { waitUntil: 'networkidle' })
await mp.screenshot({ path: 'shots/05-mobile-top.png' })
await mp.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.6))
await mp.waitForTimeout(300)
await mp.screenshot({ path: 'shots/06-mobile-mid.png' })

await browser.close()
console.log('done')
