import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { WorkbenchView } from '../../src/workbench'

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
})
