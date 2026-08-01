import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

function readSource(file: string): string {
  return readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
}

function readProjectGroupMenuBlock(): string {
  const source = readSource('./WorktreeList.tsx')
  const start = source.indexOf("'Group actions for {{value0}}'")
  const end = source.indexOf('</DropdownMenu>', start)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

describe('Project Group menu Add project item', () => {
  it('offers Add project above the rename and delete actions', () => {
    const block = readProjectGroupMenuBlock()

    expect(block).toContain('handleAddProjectToGroup(row.projectGroup.id)')
    expect(block.indexOf('handleAddProjectToGroup')).toBeLessThan(
      block.indexOf('handleRenameProjectGroup')
    )
    expect(block.indexOf('handleRenameProjectGroup')).toBeLessThan(
      block.indexOf('handleDeleteProjectGroup')
    )
  })

  it('opens the Add Project dialog carrying the group as the target', () => {
    const source = readSource('./WorktreeList.tsx')

    expect(source).toContain("openModal('add-repo', { targetProjectGroupId: groupId })")
  })

  // Why: all five add-project paths funnel through the upsert, so the assignment
  // must hang off it rather than off any single dialog step.
  it('assigns every added project from the shared upsert', () => {
    const source = readSource('./add-repo-store-upsert.ts')

    expect(source).toContain('assignAddedProjectToTargetGroup(useAppStore.getState(), ownedRepo)')
  })
})
