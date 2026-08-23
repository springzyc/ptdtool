import { _electron as electron, expect, test } from '@playwright/test'

test('macOS 客户端从本地资源启动并保持安全隔离', async () => {
  const executablePath = process.env.BIDGEN_PACKAGED_APP
  const application = await electron.launch(executablePath ? { executablePath } : { args: ['.'] })
  try {
    const window = await application.firstWindow()
    await expect(window).toHaveTitle(/BidGen/)
    await expect(window.getByText('智能标书工作台', { exact: true })).toBeVisible()
    const desktop = await window.evaluate(() => window.bidgenDesktop)
    expect(desktop?.isDesktop).toBe(true)
    expect(desktop?.platform).toBe('darwin')
    expect(desktop?.versions.electron).toBeTruthy()
    expect(await window.evaluate(() => typeof process)).toBe('undefined')
  } finally {
    await application.close()
  }
})
