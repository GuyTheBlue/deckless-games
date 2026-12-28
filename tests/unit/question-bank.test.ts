import { describe, expect, it } from 'vitest'
import bank from '../../data/friends-questions.json'
import type { Question } from '../../app/types/game'

const questions = bank as unknown as Question[]

const SEASON_TAG = /^friends-s(\d+)$/
const EPISODE_TAG = /^friends-s(\d+)e(\d+)$/

describe('Friends question bank', () => {
  it('holds the parsed XLSX dataset', () => {
    // 1,180 questions parsed from Friends-TV-Show—Trivia Suite-Mania.xlsx
    // (sheet "Questions", 10 seasons, 236 episodes).
    expect(questions.length).toBe(1180)
  })

  it('numbers every question sequentially with a unique id', () => {
    expect(questions.map(q => q.id)).toEqual(
      questions.map((_, i) => `friends-${String(i + 1).padStart(3, '0')}`)
    )
    expect(new Set(questions.map(q => q.id)).size).toBe(questions.length)
  })

  it('only uses known difficulties and types', () => {
    const difficulties = new Set(['easy', 'medium', 'hard'])
    const types = new Set(['open', 'multiple-choice'])

    for (const q of questions) {
      expect(difficulties.has(q.difficulty), `${q.id} difficulty=${q.difficulty}`).toBe(true)
      expect(types.has(q.type), `${q.id} type=${q.type}`).toBe(true)
    }
  })

  it('splits into 944 short-answer and 236 multiple-choice questions', () => {
    const byType = questions.reduce<Record<string, number>>((acc, q) => {
      acc[q.type] = (acc[q.type] ?? 0) + 1
      return acc
    }, {})
    expect(byType).toEqual({ open: 944, 'multiple-choice': 236 })
  })

  it('gives every question a prompt, an answer and at least one tag', () => {
    for (const q of questions) {
      expect(q.question.trim().length, `${q.id} prompt`).toBeGreaterThan(0)
      expect(q.answer.trim().length, `${q.id} answer`).toBeGreaterThan(0)
      expect(q.tags.length, `${q.id} tags`).toBeGreaterThan(0)
    }
  })

  it('multiple-choice questions carry 4 distinct options including the answer', () => {
    const multipleChoice = questions.filter(q => q.type === 'multiple-choice')
    expect(multipleChoice.length).toBe(236)

    for (const q of multipleChoice) {
      expect(q.options, `${q.id} options`).not.toBeNull()
      expect(q.options?.length, `${q.id} option count`).toBe(4)
      expect(new Set(q.options).size, `${q.id} distinct options`).toBe(4)
      expect(q.options, `${q.id} answer present`).toContain(q.answer)
    }
  })

  it('formats fractional percentage answers as percentages (friends-862)', () => {
    // Excel stored 0.97 in a General-format cell on a "what percentage…"
    // question; the parser now reads it back as 97%.
    const q862 = questions.find(q => q.id === 'friends-862')
    expect(q862?.answer).toBe('97%')

    for (const q of questions) {
      if (/percentage|%/i.test(q.question)) {
        expect(q.answer, `${q.id} raw decimal answer`).not.toMatch(/^0?\.\d+$/)
      }
    }
  })

  it('open questions carry no options', () => {
    for (const q of questions.filter(q => q.type === 'open')) {
      expect(q.options, `${q.id} options`).toBeNull()
    }
  })

  it('tags every question with pack, season, episode, episode-name slug and format', () => {
    const slugify = (value: string) => value.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

    for (const q of questions) {
      const [pack, season, episode, nameSlug, format] = q.tags
      expect(q.tags.length, `${q.id} tag count`).toBe(5)
      expect(pack, `${q.id} pack tag`).toBe('friends')
      expect(format, `${q.id} format tag`).toBe(q.type)

      const seasonMatch = SEASON_TAG.exec(season ?? '')
      const episodeMatch = EPISODE_TAG.exec(episode ?? '')
      expect(seasonMatch, `${q.id} season tag ${season}`).not.toBeNull()
      expect(episodeMatch, `${q.id} episode tag ${episode}`).not.toBeNull()
      expect(Number(seasonMatch?.[1]), `${q.id} season tag matches season_number`).toBe(q.season_number)
      expect(episodeMatch?.[1], `${q.id} episode tag season matches season tag`).toBe(seasonMatch?.[1])
      expect(Number(episodeMatch?.[2]), `${q.id} episode tag matches episode_number`).toBe(q.episode_number)
      expect(nameSlug, `${q.id} episode-name tag`).toBe(slugify(q.episode_name ?? ''))
    }
  })

  it('keeps the episode + name tags pack-scoped and one-per-episode', () => {
    const episodeTags = new Set(questions.map(q => q.tags[2]))
    const nameTags = new Set(questions.map(q => q.tags[3]))
    expect(episodeTags.size).toBe(236)
    expect(nameTags.size).toBe(236)
    for (const tag of episodeTags) expect(EPISODE_TAG.test(tag ?? ''), tag).toBe(true)
  })

  it('carries display-only season_number, episode_number and episode_name', () => {
    for (const q of questions) {
      expect(Number.isInteger(q.season_number), `${q.id} season_number`).toBe(true)
      expect(q.season_number, `${q.id} season_number`).toBeGreaterThanOrEqual(1)
      expect(q.season_number, `${q.id} season_number`).toBeLessThanOrEqual(10)
      expect(Number.isInteger(q.episode_number), `${q.id} episode_number`).toBe(true)
      expect(q.episode_number, `${q.id} episode_number`).toBeGreaterThanOrEqual(1)
      expect(typeof q.episode_name, `${q.id} episode_name`).toBe('string')
      expect(q.episode_name?.trim().length, `${q.id} episode_name`).toBeGreaterThan(0)
    }
  })

  it('covers seasons 1-10 and 236 distinct episodes', () => {
    const seasons = new Set(questions.map(q => q.season_number))
    const episodes = new Set(questions.map(q => `${q.season_number}e${q.episode_number}`))
    expect(seasons.size).toBe(10)
    expect(episodes.size).toBe(236)
  })
})
