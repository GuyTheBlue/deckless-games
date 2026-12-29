import { describe, expect, it } from 'vitest'
import {
  FILTER_TAG_CATEGORIES,
  HIDDEN_TAG_CATEGORIES,
  filterQuestionsByTags,
  filterTagGroups,
  normaliseTag,
  normaliseTags,
  packDisplayName,
  questionEpisodeLabel,
  questionMatchesTags,
  questionPackLabel,
  questionSeries,
  questionTags,
  questionsMatchingAnySlot,
  slotPool,
  tagCatalog,
  tagCategory,
  tagSlug
} from '../../layers/trivia/app/utils/question-tags'
import type { Question, QuestionDifficulty, QuestionType } from '../../app/types/game'

function q(
  id: string,
  tags: string[],
  difficulty: QuestionDifficulty = 'easy',
  type: QuestionType = 'open'
): Question {
  return {
    id,
    question: `Question ${id}?`,
    answer: `Answer ${id}`,
    difficulty,
    type,
    options: type === 'multiple-choice' ? ['A', 'B', 'C', `Answer ${id}`] : null,
    tags,
    color: '#4CAF50'
  }
}

const BANK: Question[] = [
  q('f1', ['friends', 'season 1'], 'easy', 'open'),
  q('f2', ['friends', 'season 1', 'episode 5'], 'hard', 'multiple-choice'),
  q('f3', ['friends', 'season 2'], 'medium', 'open'),
  q('b1', ['bbt', 'season 1'], 'easy', 'multiple-choice'),
  q('b2', ['bbt', 'season 1'], 'hard', 'open'),
  q('b3', ['bbt', 'season 2'], 'medium', 'multiple-choice')
]

describe('normaliseTag / normaliseTags', () => {
  it('lowercases, trims and collapses whitespace', () => {
    expect(normaliseTag('  Season   1 ')).toBe('season 1')
    expect(normaliseTag('FRIENDS')).toBe('friends')
    expect(normaliseTag(42)).toBe('')
    expect(normaliseTag(null)).toBe('')
  })

  it('drops blanks and duplicates, keeping first-seen order', () => {
    expect(normaliseTags(['Friends', ' friends ', '', 'hard', null, 'HARD'])).toEqual(['friends', 'hard'])
    expect(normaliseTags(undefined)).toEqual([])
  })
})

describe('tagCategory', () => {
  it('classifies every tag type the model names', () => {
    expect(tagCategory('friends')).toBe('pack')
    expect(tagCategory('bbt')).toBe('pack')
    expect(tagCategory('lotr')).toBe('pack')
    expect(tagCategory('season 1')).toBe('season')
    expect(tagCategory('Season 12')).toBe('season')
    expect(tagCategory('friends-s1')).toBe('season')
    expect(tagCategory('friends-s12')).toBe('season')
    expect(tagCategory('episode 5')).toBe('episode')
    expect(tagCategory('episode: the one with the ring')).toBe('episode')
    expect(tagCategory('friends-s1e1')).toBe('episode')
    expect(tagCategory('friends-s12e24')).toBe('episode')
    expect(tagCategory('easy')).toBe('difficulty')
    expect(tagCategory('hard')).toBe('difficulty')
    expect(tagCategory('open')).toBe('format')
    expect(tagCategory('multiple-choice')).toBe('format')
    expect(tagCategory('relationships')).toBe('topic')
    expect(tagCategory('apartments')).toBe('topic')
  })

  it('classifies episode-name slugs as name when the bank knows them', () => {
    const slugs = new Set(['the-pilot', 'the-one-with-the-thumb'])
    expect(tagCategory('the-pilot', slugs)).toBe('name')
    expect(tagCategory('The One with the Thumb', slugs)).toBe('name')
    // an unknown slug stays a topic
    expect(tagCategory('weddings', slugs)).toBe('topic')
    expect(tagCategory('the-pilot')).toBe('topic')
  })

  it('offers the 7 filter axes and hides episode + name from the filter UI', () => {
    expect(FILTER_TAG_CATEGORIES).toEqual(['pack', 'season', 'topic', 'genre', 'theme', 'difficulty', 'format'])
    expect(HIDDEN_TAG_CATEGORIES).toEqual(['episode', 'name'])
    for (const hidden of HIDDEN_TAG_CATEGORIES) expect(FILTER_TAG_CATEGORIES).not.toContain(hidden)
  })
})

describe('questionTags — multi-tag questions', () => {
  it('folds difficulty and format into the tag list alongside explicit tags', () => {
    expect(questionTags(q('x', ['friends', 'season 1', 'episode 5'], 'easy', 'open')))
      .toEqual(['friends', 'season 1', 'episode 5', 'easy', 'open'])
  })

  it('normalises a question whose tags are messy', () => {
    expect(questionTags(q('x', ['FRIENDS', ' Friends ', 'Hard']))).toEqual(['friends', 'hard', 'easy', 'open'])
  })

  it('reports which series a question belongs to', () => {
    expect(questionSeries(q('x', ['friends', 'season 1']))).toEqual(['friends'])
    expect(questionSeries(q('x', ['bbt']))).toEqual(['bbt'])
    expect(questionSeries(q('x', ['apartments']))).toEqual([])
  })
})

describe('pack badge — packDisplayName / questionPackLabel', () => {
  it('maps the series tag to the badge label the table sees', () => {
    expect(packDisplayName('friends')).toBe('FRIENDS')
    expect(packDisplayName('bbt')).toBe('THE BIG BANG THEORY')
  })

  it('normalises messy tags and never renders blank for an unknown series', () => {
    expect(packDisplayName(' FRIENDS ')).toBe('FRIENDS')
    expect(packDisplayName('LOTR')).toBe('LOTR')
    expect(packDisplayName('')).toBe('')
    expect(packDisplayName(null)).toBe('')
  })

  it('reads the pack badge off the question tags, empty when it has no series', () => {
    expect(questionPackLabel(q('x', ['friends', 'season 1']))).toBe('FRIENDS')
    expect(questionPackLabel(q('x', ['bbt', 'season 3', 'hard']))).toBe('THE BIG BANG THEORY')
    expect(questionPackLabel(q('x', ['apartments']))).toBe('')
  })
})

describe('questionMatchesTags — AND logic', () => {
  it('matches only when the question carries EVERY assigned tag', () => {
    expect(questionMatchesTags(BANK[0] as Question, ['friends'])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, ['friends', 'season 1'])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, ['friends', 'season 2'])).toBe(false)
    expect(questionMatchesTags(BANK[0] as Question, ['bbt'])).toBe(false)
  })

  it('matches difficulty and format tags as if they were written on the question', () => {
    expect(questionMatchesTags(BANK[1] as Question, ['hard', 'multiple-choice'])).toBe(true)
    // AND across categories, OR within one: friends OR bbt, AND hard, AND multiple-choice.
    expect(questionMatchesTags(BANK[1] as Question, ['friends', 'bbt', 'hard', 'multiple-choice'])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, ['hard'])).toBe(false)
    // b2 is bbt + hard + open → the multiple-choice tag rules it out.
    expect(questionMatchesTags(BANK[4] as Question, ['friends', 'bbt', 'hard', 'multiple-choice'])).toBe(false)
  })

  it('treats an empty tag list as no filter', () => {
    expect(questionMatchesTags(BANK[0] as Question, [])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, undefined)).toBe(true)
  })

  it('is case and whitespace tolerant', () => {
    expect(questionMatchesTags(BANK[0] as Question, [' FRIENDS ', 'Season   1'])).toBe(true)
  })
})

describe('slotPool / filterQuestionsByTags', () => {
  it('narrows the bank by slot tags and difficulty', () => {
    expect(slotPool(BANK, ['friends', 'season 1']).map(question => question.id)).toEqual(['f1', 'f2'])
    expect(slotPool(BANK, ['friends', 'hard']).map(question => question.id)).toEqual(['f2'])
    expect(slotPool(BANK, ['friends', 'season 1'], 'hard').map(question => question.id)).toEqual(['f2'])
    expect(filterQuestionsByTags(BANK, [], 'easy').map(question => question.id)).toEqual(['f1', 'b1'])
  })

  it('mixes series: a hard multiple-choice filter spans Friends and BBT', () => {
    const hardMc = slotPool(BANK, ['friends', 'bbt', 'hard', 'multiple-choice'])
    // b2 is hard + open → excluded by the format tag; f2 is friends hard MC.
    expect(hardMc.map(question => question.id)).toEqual(['f2'])
    const hardAnyFormat = slotPool(BANK, ['friends', 'bbt', 'hard'])
    expect(hardAnyFormat.map(question => question.id).sort()).toEqual(['b2', 'f2'])
  })
})

describe('questionsMatchingAnySlot — combined filters', () => {
  it('is the union of every slot filter', () => {
    const union = questionsMatchingAnySlot(BANK, [['friends', 'season 1'], ['bbt', 'season 2']])
    expect(union.map(question => question.id).sort()).toEqual(['b3', 'f1', 'f2'])
  })

  it('falls back to the whole bank when no slot filters anything', () => {
    expect(questionsMatchingAnySlot(BANK, [[], []])).toHaveLength(BANK.length)
    expect(questionsMatchingAnySlot(BANK, undefined)).toHaveLength(BANK.length)
  })

  it('applies the deck difficulty to the union', () => {
    const union = questionsMatchingAnySlot(BANK, [['friends'], ['bbt']], 'hard')
    expect(union.map(question => question.id).sort()).toEqual(['b2', 'f2'])
  })
})

describe('tagCatalog', () => {
  it('lists every tag in play grouped by category', () => {
    const catalog = tagCatalog(BANK)

    expect(catalog.all).toContain('friends')
    expect(catalog.all).toContain('bbt')
    expect(catalog.all).toContain('season 1')
    expect(catalog.all).toContain('episode 5')
    expect(catalog.all).toContain('hard')
    expect(catalog.all).toContain('multiple-choice')

    expect(catalog.byCategory.pack).toEqual(['bbt', 'friends'])
    expect(catalog.byCategory.season).toEqual(['season 1', 'season 2'])
    expect(catalog.byCategory.episode).toEqual(['episode 5'])
    expect(catalog.byCategory.difficulty).toEqual(['easy', 'hard', 'medium'])
    expect(catalog.byCategory.format).toEqual(['multiple-choice', 'open'])
    expect(catalog.byCategory.topic).toEqual([])
  })

  it('groups pack-scoped episode + episode-name tags as identification, not filters', () => {
    const bank: Question[] = [
      {
        ...q('f1', ['friends', 'friends-s1', 'friends-s1e1', 'the-pilot', 'weddings'], 'easy', 'open'),
        season_number: 1,
        episode_number: 1,
        episode_name: 'The Pilot'
      },
      {
        ...q('f2', ['friends', 'friends-s1', 'friends-s1e2', 'the-one-with-the-thumb', 'food'], 'easy', 'open'),
        season_number: 1,
        episode_number: 2,
        episode_name: 'The One with the Thumb'
      }
    ]
    const catalog = tagCatalog(bank)

    expect(catalog.byCategory.season).toEqual(['friends-s1'])
    expect(catalog.byCategory.episode).toEqual(['friends-s1e1', 'friends-s1e2'])
    expect(catalog.byCategory.name).toEqual(['the-one-with-the-thumb', 'the-pilot'])
    expect(catalog.byCategory.pack).toEqual(['friends'])
    expect(catalog.byCategory.topic).toEqual(['food', 'weddings'])

    // The identification tags stay in `all` but never reach the filter UI.
    expect(catalog.all).toContain('friends-s1e1')
    expect(catalog.all).toContain('the-pilot')
    expect(catalog.filterable).toEqual([
      'easy',
      'food',
      'friends',
      'friends-s1',
      'open',
      'weddings'
    ])
    expect(catalog.filterable).not.toContain('friends-s1e1')
    expect(catalog.filterable).not.toContain('the-pilot')
  })

  it('leaves genre and theme buckets empty (metadata not carried on the bank yet)', () => {
    const catalog = tagCatalog(BANK)
    expect(catalog.byCategory.genre).toEqual([])
    expect(catalog.byCategory.theme).toEqual([])
  })
})

describe('filterTagGroups', () => {
  it('returns the 7 filter axes in order and drops the empty ones', () => {
    const catalog = tagCatalog(BANK)

    // BANK carries pack, season, episode, difficulty and format tags only —
    // episode is identification-only, and topic/genre/theme are empty.
    expect(filterTagGroups(catalog.byCategory)).toEqual([
      { category: 'pack', label: 'PACK', tags: ['bbt', 'friends'] },
      { category: 'season', label: 'SEASON', tags: ['season 1', 'season 2'] },
      { category: 'difficulty', label: 'DIFFICULTY', tags: ['easy', 'hard', 'medium'] },
      { category: 'format', label: 'FORMAT', tags: ['multiple-choice', 'open'] }
    ])
  })

  it('never offers episode or name tags, and omits axes with no tags at all', () => {
    const bank: Question[] = [{
      ...q('f1', ['friends', 'friends-s1', 'friends-s1e1', 'the-pilot', 'weddings'], 'easy', 'open'),
      season_number: 1,
      episode_number: 1,
      episode_name: 'The Pilot'
    }]
    const groups = filterTagGroups(tagCatalog(bank).byCategory)

    expect(groups.map(group => group.category)).toEqual(['pack', 'season', 'topic', 'difficulty', 'format'])
    expect(groups.find(group => group.category === 'topic')?.tags).toEqual(['weddings'])
    const flat = groups.flatMap(group => group.tags)
    expect(flat).not.toContain('friends-s1e1')
    expect(flat).not.toContain('the-pilot')
    expect(groups.some(group => group.category === 'episode')).toBe(false)
    expect(groups.some(group => group.category === 'name')).toBe(false)
  })

  it('leaves out every section when there are no tags', () => {
    expect(filterTagGroups({})).toEqual([])
  })
})

describe('questionEpisodeLabel / tagSlug', () => {
  it('builds the display line from the display fields', () => {
    expect(questionEpisodeLabel({ season_number: 1, episode_number: 5, episode_name: 'The One with the Thumb' }))
      .toBe('S1 E5 · The One with the Thumb')
    expect(questionEpisodeLabel({ season_number: 3, episode_number: null, episode_name: null })).toBe('S3')
    expect(questionEpisodeLabel({ season_number: null, episode_number: 7, episode_name: '  ' })).toBe('E7')
    expect(questionEpisodeLabel({})).toBe('')
  })

  it('slugifies episode titles the same way the parser does', () => {
    expect(tagSlug('The One with the Thumb')).toBe('the-one-with-the-thumb')
    expect(tagSlug("Ross's New Girlfriend")).toBe('rosss-new-girlfriend')
    expect(tagSlug('  ')).toBe('')
  })
})
