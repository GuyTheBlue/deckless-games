<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import {
  apiAdminQuestions,
  apiCreateQuestion,
  apiUpdateQuestion,
  apiDeleteQuestion
} from '~/utils/admin-api'
import type { AdminQuestion, AdminQuestionInput, AdminQuestionPage } from '~/utils/admin-api'
import { BADGE_CUSTOM_UI, BADGE_DEFAULT_UI, BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, INPUT_UI } from '~/utils/nes-ui'

// Admin → QUESTIONS: browse the bank (search / filter by pack / page), add a
// question, edit one, remove one. Tags are picked from the real tags
// collection (multi-select) and sent as tag ids — the same relations the
// importer writes.
const MAX_PER_PAGE = 25

const data = ref<AdminQuestionPage | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')

const search = ref('')
const pack = ref('')
const page = ref(1)

const editorOpen = ref(false)
const editingId = ref('')

const form = reactive({
  externalId: '',
  question: '',
  answer: '',
  type: 'open' as 'open' | 'multiple-choice',
  optionsText: '',
  pack: '',
  tags: [] as string[]
})

const items = computed(() => data.value?.items ?? [])
const packs = computed(() => data.value?.packs ?? [])
const tags = computed(() => data.value?.tags ?? [])
const totalPages = computed(() => Math.max(1, data.value?.totalPages ?? 1))
const totalItems = computed(() => data.value?.totalItems ?? 0)

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await apiAdminQuestions({
      search: search.value.trim(),
      pack: pack.value,
      page: page.value,
      perPage: MAX_PER_PAGE
    })
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not load questions.')
  }
  finally {
    loading.value = false
  }
}

function applyFilters() {
  page.value = 1
  void load()
}

function goTo(next: number) {
  const target = Math.min(totalPages.value, Math.max(1, next))
  if (target === page.value) return
  page.value = target
  void load()
}

function openCreate() {
  editingId.value = ''
  editorOpen.value = true
  error.value = ''
  notice.value = ''
  form.externalId = ''
  form.question = ''
  form.answer = ''
  form.type = 'open'
  form.optionsText = ''
  form.pack = pack.value || packs.value[0]?.id || ''
  form.tags = []
}

function openEdit(question: AdminQuestion) {
  editingId.value = question.id
  editorOpen.value = true
  error.value = ''
  notice.value = ''
  form.externalId = question.externalId
  form.question = question.question
  form.answer = question.answer
  form.type = question.type
  form.optionsText = question.options.join('\n')
  form.pack = question.pack
  form.tags = [...question.tags]
}

function closeEditor() {
  editorOpen.value = false
  editingId.value = ''
}

function inputFromForm(): AdminQuestionInput {
  return {
    externalId: form.externalId.trim() || undefined,
    question: form.question.trim(),
    answer: form.answer.trim(),
    type: form.type,
    options: form.type === 'multiple-choice'
      ? form.optionsText.split('\n').map(line => line.trim()).filter(Boolean)
      : [],
    pack: form.pack,
    tags: [...form.tags]
  }
}

async function submitEditor() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const input = inputFromForm()
    const saved = editingId.value
      ? await apiUpdateQuestion(editingId.value, input)
      : await apiCreateQuestion(input)
    closeEditor()
    notice.value = `Question saved (${saved.question.slice(0, 48)}${saved.question.length > 48 ? '…' : ''}).`
    await load()
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not save the question.')
  }
  finally {
    saving.value = false
  }
}

async function removeQuestion(question: AdminQuestion) {
  const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
    ? window.confirm('Delete this question from the bank?')
    : true
  if (!ok) return
  error.value = ''
  notice.value = ''
  try {
    await apiDeleteQuestion(question.id)
    if (editingId.value === question.id) closeEditor()
    notice.value = 'Question deleted.'
    await load()
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not delete the question.')
  }
}

onMounted(load)
</script>

<template>
  <div class="gg-admin-q">
    <form class="gg-admin-q__filters" @submit.prevent="applyFilters">
      <UInput
        v-model="search"
        placeholder="SEARCH QUESTIONS / ANSWERS / ID"
        :ui="INPUT_UI"
        data-admin-q-search
      />
      <select v-model="pack" class="gg-admin-select font-pixel" data-admin-q-pack @change="applyFilters">
        <option value="">
          ALL PACKS
        </option>
        <option v-for="entry in packs" :key="entry.id" :value="entry.id">
          {{ entry.name.toUpperCase() }}
        </option>
      </select>
      <UButton
        class="font-pixel"
        type="submit"
        :ui="{ base: BTN_OUTLINE }"
        :label="loading ? 'LOADING…' : 'SEARCH'"
        :loading="loading"
        data-admin-q-search-submit
      />
      <UButton
        class="font-pixel"
        :ui="{ base: BTN_PRIMARY }"
        label="NEW QUESTION"
        data-admin-q-new
        @click="openCreate"
      />
    </form>

    <p v-if="error" class="gg-admin-q__error font-pixel" role="alert" data-admin-q-error>
      {{ error }}
    </p>
    <p v-if="notice" class="gg-admin-q__notice font-pixel" role="status" data-admin-q-notice>
      {{ notice }}
    </p>

    <form v-if="editorOpen" class="gg-admin-q__editor" data-admin-q-editor @submit.prevent="submitEditor">
      <p class="gg-admin-q__editor-title font-pixel">
        {{ editingId ? 'EDIT QUESTION' : 'NEW QUESTION' }}
      </p>
      <label class="gg-admin-q__label font-pixel">
        QUESTION
        <textarea v-model="form.question" rows="2" class="gg-admin-textarea font-pixel" data-admin-q-question />
      </label>
      <label class="gg-admin-q__label font-pixel">
        ANSWER
        <textarea v-model="form.answer" rows="2" class="gg-admin-textarea font-pixel" data-admin-q-answer />
      </label>
      <div class="gg-admin-q__row">
        <label class="gg-admin-q__label font-pixel">
          TYPE
          <select v-model="form.type" class="gg-admin-select font-pixel" data-admin-q-type>
            <option value="open">
              OPEN
            </option>
            <option value="multiple-choice">
              MULTIPLE CHOICE
            </option>
          </select>
        </label>
        <label class="gg-admin-q__label font-pixel">
          PACK
          <select v-model="form.pack" class="gg-admin-select font-pixel" data-admin-q-form-pack>
            <option v-for="entry in packs" :key="entry.id" :value="entry.id">
              {{ entry.name.toUpperCase() }}
            </option>
          </select>
        </label>
        <label class="gg-admin-q__label font-pixel">
          EXTERNAL ID (OPTIONAL)
          <UInput v-model="form.externalId" :ui="INPUT_UI" data-admin-q-external-id />
        </label>
      </div>
      <label v-if="form.type === 'multiple-choice'" class="gg-admin-q__label font-pixel">
        OPTIONS (ONE PER LINE — AT LEAST 4)
        <textarea v-model="form.optionsText" rows="5" class="gg-admin-textarea font-pixel" data-admin-q-options />
      </label>
      <label class="gg-admin-q__label font-pixel">
        TAGS (CTRL/CMD-CLICK FOR MULTIPLE)
        <select v-model="form.tags" multiple size="6" class="gg-admin-select font-pixel" data-admin-q-tags>
          <option v-for="tag in tags" :key="tag.id" :value="tag.id">
            {{ (tag.label || tag.name).toUpperCase() }} — {{ tag.category }}
          </option>
        </select>
      </label>
      <div class="gg-admin-q__editor-actions">
        <UButton
          class="font-pixel"
          type="submit"
          :ui="{ base: BTN_PRIMARY }"
          :label="saving ? 'SAVING…' : 'SAVE QUESTION'"
          :loading="saving"
          :disabled="saving"
          data-admin-q-save
        />
        <UButton
          class="font-pixel"
          :ui="{ base: BTN_OUTLINE }"
          label="CANCEL"
          data-admin-q-cancel
          @click="closeEditor"
        />
      </div>
    </form>

    <div class="gg-admin-q__pager font-pixel">
      <span data-admin-q-total>{{ totalItems }} QUESTION{{ totalItems === 1 ? '' : 'S' }} · PAGE {{ page }} / {{ totalPages }}</span>
      <div class="gg-admin-q__pager-buttons">
        <UButton
          class="font-pixel"
          :ui="{ base: BTN_OUTLINE }"
          label="PREV"
          :disabled="loading || page <= 1"
          data-admin-q-prev
          @click="goTo(page - 1)"
        />
        <UButton
          class="font-pixel"
          :ui="{ base: BTN_OUTLINE }"
          label="NEXT"
          :disabled="loading || page >= totalPages"
          data-admin-q-next
          @click="goTo(page + 1)"
        />
      </div>
    </div>

    <ul class="gg-admin-q__list">
      <li v-for="question in items" :key="question.id" class="gg-admin-q__row" :data-admin-question="question.id">
        <div class="gg-admin-q__head">
          <div class="gg-admin-q__badges">
            <UBadge :ui="question.type === 'multiple-choice' ? BADGE_DEFAULT_UI : BADGE_CUSTOM_UI" :label="question.type === 'multiple-choice' ? 'MC' : 'OPEN'" />
            <span class="gg-admin-q__meta font-pixel">
              {{ question.packName || question.pack }}
              <template v-if="question.externalId">
                · {{ question.externalId }}
              </template>
            </span>
          </div>
          <div class="gg-admin-q__actions">
            <UButton
              class="font-pixel"
              :ui="{ base: BTN_PRIMARY }"
              label="EDIT"
              :data-admin-q-edit="question.id"
              @click="openEdit(question)"
            />
            <UButton
              class="font-pixel"
              :ui="{ base: BTN_GHOST }"
              label="DELETE"
              :data-admin-q-delete="question.id"
              @click="removeQuestion(question)"
            />
          </div>
        </div>
        <p class="gg-admin-q__text font-pixel">
          {{ question.question }}
        </p>
        <p class="gg-admin-q__answer font-pixel">
          ANSWER: {{ question.answer }}
        </p>
        <ol v-if="question.options.length" class="gg-admin-q__options font-pixel">
          <li v-for="(option, index) in question.options" :key="index">
            {{ option }}
          </li>
        </ol>
        <p v-if="question.tagNames.length" class="gg-admin-q__tags font-pixel">
          <UBadge v-for="name in question.tagNames" :key="name" :ui="BADGE_DEFAULT_UI" :label="name" class="gg-admin-q__tag" />
        </p>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gg-admin-q {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-admin-q__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.gg-admin-q__filters > :first-child {
  flex: 1 1 14rem;
}

.gg-admin-q__error {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-yellow);
}

.gg-admin-q__notice {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-cyan);
}

.gg-admin-q__editor {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.65rem;
  border: 2px solid var(--color-nes-yellow);
}

.gg-admin-q__editor-title {
  margin: 0;
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-admin-q__label {
  display: flex;
  flex: 1 1 8rem;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-admin-q__row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-admin-q__editor-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gg-admin-q__pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
}

.gg-admin-q__pager-buttons {
  display: flex;
  gap: 0.4rem;
}

.gg-admin-q__list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-admin-q__row {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.65rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-admin-q__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-admin-q__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.gg-admin-q__meta {
  font-size: 8px;
  letter-spacing: 0.05em;
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
}

.gg-admin-q__actions {
  display: flex;
  gap: 0.4rem;
}

.gg-admin-q__text {
  margin: 0;
  font-size: 9px;
  line-height: 1.8;
  color: var(--color-nes-white);
  overflow-wrap: anywhere;
}

.gg-admin-q__answer {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  color: var(--color-nes-cyan);
  overflow-wrap: anywhere;
}

.gg-admin-q__options {
  margin: 0;
  padding-left: 1.1rem;
  font-size: 8px;
  line-height: 1.8;
  color: color-mix(in srgb, var(--color-nes-white) 75%, transparent);
}

.gg-admin-q__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0;
}

.gg-admin-q__tag {
  margin-right: 0.25rem;
}

.gg-admin-select {
  font-family: inherit;
  font-size: 9px;
  padding: 0.5rem;
  min-height: 2.75rem;
  border-radius: 0;
  border: 2px solid var(--color-nes-cyan);
  background: var(--color-nes-black);
  color: var(--color-nes-yellow);
}

.gg-admin-textarea {
  width: 100%;
  padding: 0.5rem;
  border-radius: 0;
  border: 2px solid var(--color-nes-cyan);
  background: var(--color-nes-black);
  color: var(--color-nes-yellow);
  font-size: 9px;
  line-height: 1.7;
}
</style>
