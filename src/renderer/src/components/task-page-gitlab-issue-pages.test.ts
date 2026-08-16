import { describe, expect, it } from 'vitest'

import {
  getGitLabIssueTotalPages,
  shouldRetreatFromEmptyGitLabIssuePage
} from './task-page-gitlab-issue-pages'

describe('getGitLabIssueTotalPages', () => {
  it('uses the largest server page count across selected repositories', () => {
    expect(
      getGitLabIssueTotalPages([
        { items: [{ id: 'a' }], totalPages: 2 },
        { items: [{ id: 'b' }], totalPages: 7 }
      ])
    ).toBe(7)
  })

  it('does not advertise a broken pager when an older remote host omits metadata', () => {
    expect(getGitLabIssueTotalPages([{ items: Array.from({ length: 50 }, () => ({})) }])).toBe(1)
  })

  it('ignores invalid pagination metadata', () => {
    expect(
      getGitLabIssueTotalPages([
        { items: [], totalPages: Number.NaN },
        { items: [], totalPages: -3 },
        { items: [], totalPages: 2.9 }
      ])
    ).toBe(2)
  })
})

describe('shouldRetreatFromEmptyGitLabIssuePage', () => {
  it('retreats from a clean empty probe beyond the first page', () => {
    expect(
      shouldRetreatFromEmptyGitLabIssuePage({ currentPage: 2, itemCount: 0, errorCount: 0 })
    ).toBe(true)
  })

  it('keeps the requested page when loading it failed', () => {
    expect(
      shouldRetreatFromEmptyGitLabIssuePage({ currentPage: 2, itemCount: 0, errorCount: 1 })
    ).toBe(false)
  })
})
