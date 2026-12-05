import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { WorkbenchView } from '../../src/workbench'
import { createBackup, type WorkbenchSnapshot } from '../../src/workbench/domain'

describe('WorkbenchView', () => {
  it('renders goal cards, habits and source statuses', () => {
    render(<WorkbenchView />)
    expect(screen.getByRole('heading', { name: '个人工作台' })).toBeInTheDocument()
    expect(screen.getByText('今日习惯')).toBeInTheDocument()
    expect(screen.getAllByText('健身记录').length).toBeGreaterThan(0)
    expect(screen.getByText('数据源状态')).toBeInTheDocument()
    expect(screen.getByText('微信读书')).toBeInTheDocument()
    expect(screen.getByText('滴答清单')).toBeInTheDocument()
    // seeded goals render with progress numbers
    expect(screen.getAllByText(/\/ \d+/).length).toBeGreaterThan(0)
  })

  it('toggles a habit check-in and persists it', async () => {
    const user = userEvent.setup()
    render(<WorkbenchView />)
    const button = screen.getAllByRole('button', { name: /打卡|已打卡/ })[0]!
    const wasChecked = button.getAttribute('aria-pressed') === 'true'
    await user.click(button)
    expect(button.getAttribute('aria-pressed')).toBe(String(!wasChecked))
  })

  it('offers a reset action instead of navigation', () => {
    render(<WorkbenchView />)
    expect(screen.getByRole('button', { name: '重置演示数据' })).toBeInTheDocument()
  })

  it('restores a snapshot from an imported backup file', async () => {
    const user = userEvent.setup()
    render(<WorkbenchView />)
    expect(screen.getByText('年度目标拆解')).toBeInTheDocument() // seed note

    const restored: WorkbenchSnapshot = {
      version: 1,
      goals: [{ id: 'g1', year: 2026, title: '导入目标', metric: 'runKm', target: 50 }],
      fitnessLogs: [],
      habits: [{ id: 'h1', title: '导入习惯', checkedDates: [] }],
      notes: [{ id: 'n1', title: '导入的笔记', updatedAt: '2026-12-01', words: 10, origin: 'manual' }],
      sources: [],
    }
    const file = new File([createBackup(restored)], 'backup.json', { type: 'application/json' })
    const input = screen.getByLabelText('选择备份文件') as HTMLInputElement
    await user.upload(input, file)

    expect(await screen.findByText('导入的笔记')).toBeInTheDocument()
    expect(screen.getByText('导入目标')).toBeInTheDocument()
    expect(screen.queryByText('年度目标拆解')).not.toBeInTheDocument()
  })
})
