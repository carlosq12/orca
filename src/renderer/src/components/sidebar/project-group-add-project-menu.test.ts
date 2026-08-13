import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

function readProjectGroupMenuBlock(): string {
  const source = readFileSync(fileURLToPath(new URL('./WorktreeList.tsx', import.meta.url)), 'utf8')
  const start = source.indexOf("'Group actions for {{value0}}'")
  const end = source.indexOf('</DropdownMenu>', start)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

// Why: WorktreeList is too large to mount in a unit test, and the group menu only renders
// deep inside a virtualized list. This pins the menu's shape; the assignment behaviour it
// triggers is covered by repos-add-project-target-group.test.ts.
describe('Project Group menu Add project item', () => {
  it('offers Add project above the rename and delete actions', () => {
    const block = readProjectGroupMenuBlock()

    // Why: passes the row's own group, not an id — an id lookup can match another host's group.
    expect(block).toContain('handleAddProjectToGroup(group)')
    expect(block.indexOf('handleAddProjectToGroup')).toBeLessThan(
      block.indexOf('handleRenameProjectGroup')
    )
    expect(block.indexOf('handleRenameProjectGroup')).toBeLessThan(
      block.indexOf('handleDeleteProjectGroup')
    )
  })
})
