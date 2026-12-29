/**
 * Integration — maintenance_notices contract (kanban:t_367087d0@deckless-games).
 *
 * box-deploy's `notice` step authenticates as the PocketBase superuser and
 * creates ONE record in `maintenance_notices`:
 *
 *   { message, graceSeconds, release }   // release optional
 *
 * The app polls that collection anonymously (public listRule), so the
 * contract is: superuser create → 200, anonymous list sees it, anonymous
 * write refused. Runs against the REAL PocketBase (same as every integration
 * suite).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import { ensurePocketBase, newPocketBaseClient } from './helpers'

const createdIds: string[] = []
let admin: PocketBase
let anon: PocketBase

beforeAll(async () => {
  admin = await ensurePocketBase()
  anon = await newPocketBaseClient()
})

afterAll(async () => {
  for (const id of createdIds) {
    await admin.collection('maintenance_notices').delete(id).catch(() => {})
  }
})

describe('maintenance_notices — box-deploy notice contract', () => {
  it('accepts the box-deploy record shape from a superuser and is publicly readable', async () => {
    const created = await admin.collection('maintenance_notices').create({
      message: `TEST-MAINT-${Date.now().toString(36)} deploy notice`,
      graceSeconds: 60,
      release: 'abc1234'
    })
    createdIds.push(created.id)

    expect(String(created.message)).toContain('TEST-MAINT-')
    expect(created.graceSeconds).toBe(60)
    expect(created.release).toBe('abc1234')
    expect(typeof created.created).toBe('string')

    // The anonymous list call the app's poll makes returns the newest record.
    const list = await anon.collection('maintenance_notices').getList(1, 1, { sort: '-created' })
    expect(list.items[0]?.id).toBe(created.id)
  })

  it('refuses an anonymous create (superuser-only write)', async () => {
    await expect(
      anon.collection('maintenance_notices').create({ message: 'anon write', graceSeconds: 1 })
    ).rejects.toMatchObject({ status: 403 })
  })
})
