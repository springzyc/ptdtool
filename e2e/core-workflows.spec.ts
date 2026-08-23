import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.clear())
  await page.goto('/')
})

test('新建、打开和删除项目，并保持弹窗键盘焦点', async ({ page }) => {
  await page.getByRole('button', { name: /新建投标项目/ }).click()
  await page.getByRole('menuitem', { name: /新建项目/ }).click()
  const dialog = page.getByRole('dialog', { name: '新建项目' })
  await expect(dialog).toBeVisible()
  const nameInput = dialog.getByPlaceholder('例如：城市数据中台运维服务项目')
  await expect(nameInput).toBeFocused()
  await nameInput.fill('E2E 自动化项目')
  await dialog.getByRole('button', { name: /创建并打开/ }).click()
  await expect(page.getByRole('button', { name: /E2E 自动化项目/ })).toBeVisible()

  await page.getByRole('button', { name: /E2E 自动化项目/ }).click()
  await page.getByRole('menuitem', { name: /打开项目/ }).click()
  const openDialog = page.getByRole('dialog', { name: '打开项目' })
  await expect(openDialog.getByText('E2E 自动化项目')).toBeVisible()
  page.once('dialog', (confirmation) => confirmation.accept())
  await openDialog.getByRole('button', { name: '删除项目 E2E 自动化项目' }).click()
  await expect(page.getByRole('button', { name: /新建投标项目/ })).toBeVisible()
})

test('严格交付门禁给出可执行的修复入口', async ({ page }) => {
  await page.getByRole('button', { name: /交付文件/ }).click()
  await page.getByRole('button', { name: /生成交付包/ }).click()
  await expect(page.getByText('正式交付已阻止')).toBeVisible()
  await expect(page.getByText('尚未导入招标文件原件')).toBeVisible()
  await expect(page.getByRole('button', { name: /去导入招标文件/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /去确认规则/ })).toBeVisible()
})

test('帮助弹窗关闭后焦点回到触发按钮', async ({ page }) => {
  const help = page.getByRole('button', { name: '打开使用帮助' })
  await help.click()
  const dialog = page.getByRole('dialog', { name: /怎么走完这五步/ })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '关闭帮助' }).click()
  await expect(help).toBeFocused()
})

test('检查页可在问题清单与响应矩阵之间直观切换', async ({ page }) => {
  await page.getByRole('button', { name: /检查问题/ }).click()
  const matrixTab = page.getByRole('tab', { name: /响应矩阵/ })
  await expect(matrixTab).toBeVisible()
  await matrixTab.click()
  await expect(matrixTab).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('招标要求', { exact: true })).toBeVisible()
  await expect(page.getByText('正文章节', { exact: true })).toBeVisible()
  await expect(page.getByText('资料证据', { exact: true })).toBeVisible()
  await expect(page.getByText('交付状态', { exact: true })).toBeVisible()
})

test('编辑器显示段落样式、字数进度并可撤销章节删除', async ({ page }) => {
  await page.getByRole('button', { name: /编写标书/ }).click()
  const editor = page.getByRole('textbox', { name: /正文/ })
  await expect(editor).toBeVisible()
  await expect(page.getByRole('combobox', { name: '段落样式' })).toBeVisible()
  await editor.fill('正在编写本章技术响应。')
  await expect(page.getByText(/\d+ 字 · 建议目标 1,200 字/)).toBeVisible()
  await expect(page.getByText('正在编写', { exact: true })).toBeVisible()
  await expect(editor).toHaveCSS('max-width', /px$/)
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.getByRole('combobox', { name: '段落样式' }).selectOption('h2')
  await expect(editor.locator('h2')).toContainText('正在编写本章技术响应')

  const chapters = page.getByRole('treeitem')
  const previousCount = await chapters.count()
  await page.getByRole('button', { name: '删除章节' }).click()
  await expect(chapters).toHaveCount(previousCount - 1)
  await page.getByRole('button', { name: '撤销删除' }).click()
  await expect(chapters).toHaveCount(previousCount)
})

test('项目设置直观提示外部备份状态', async ({ page }) => {
  await page.getByRole('button', { name: /新建投标项目/ }).click()
  await page.getByRole('menuitem', { name: /项目设置/ }).click()
  const dialog = page.getByRole('dialog', { name: '项目设置' })
  await expect(dialog.getByText('从未备份')).toBeVisible()
  await expect(dialog.getByRole('button', { name: /立即备份/ })).toBeVisible()
})

test('编辑器可插入表格和图片，并在本章查找替换', async ({ page }) => {
  await page.getByRole('button', { name: /编写标书/ }).click()
  const editor = page.getByRole('textbox', { name: /正文/ })
  await editor.fill('旧项目需要替换，旧项目再次出现。')

  await editor.click()
  await page.keyboard.press('ControlOrMeta+F')
  await page.getByPlaceholder('查找本章内容').fill('旧项目')
  await expect(page.getByText(/2 处|– \/ 2/)).toBeVisible()
  await page.getByPlaceholder('替换为').fill('新项目')
  await page.getByRole('button', { name: '全部替换', exact: true }).click()
  await expect(editor).toContainText('新项目需要替换，新项目再次出现。')

  await page.getByRole('button', { name: '插入表格' }).click()
  await page.getByRole('spinbutton', { name: '行数' }).fill('3')
  await page.getByRole('spinbutton', { name: '列数' }).fill('2')
  await page.getByRole('button', { name: '插入 3 × 2 表格' }).click()
  await expect(editor.locator('table')).toHaveCount(1)
  await expect(editor.locator('tr')).toHaveCount(3)
  await expect(editor.locator('th')).toHaveCount(2)

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nKsAAAAASUVORK5CYII=', 'base64')
  await page.locator('input[accept="image/png,image/jpeg,image/gif,image/webp"]').setInputFiles({ name: '示意图.png', mimeType: 'image/png', buffer: png })
  await expect(editor.locator('img[alt="示意图"]')).toBeVisible()
})
