<script setup lang="ts">
import {
  isMinutesHtmlEmpty,
  plainTextToMinutesHtml,
  sanitizeMinutesHtml,
} from '~/utils/minutesHtml'

/**
 * A rich-text box for minutes written elsewhere. Pasting from Word or Google Docs keeps the
 * headings, emphasis, lists, tables and alignment; everything is cleaned on the way in.
 *
 * Built on `contenteditable` + `execCommand`. `execCommand` is deprecated but still implemented
 * in every browser, and it is what keeps undo working after a paste — a hand-rolled insertion
 * would wipe the undo stack on every paste.
 */
interface Props {
  modelValue: string
  label?: string
  placeholder?: string
}
const props = withDefaults(defineProps<Props>(), {
  label: 'Minutes',
  placeholder: 'Paste the minutes here — formatting from Word or Google Docs is kept.',
})
const emit = defineEmits<{ 'update:modelValue': [html: string] }>()

const editor = ref<HTMLDivElement | null>(null)
/** The last HTML this component emitted, so its own updates are not written back into the DOM. */
let lastEmitted = ''

function render(html: string) {
  if (!editor.value) return
  const clean = sanitizeMinutesHtml(html)
  editor.value.innerHTML = clean
  lastEmitted = html
}

onMounted(() => {
  // Bold/italic as <b>/<i> tags rather than inline styles — cleaner HTML, and it survives the
  // sanitiser either way.
  document.execCommand('styleWithCSS', false, 'false')
  render(props.modelValue)
})

// Outside changes — a .docx imported, the draft discarded — replace the content.
watch(
  () => props.modelValue,
  (html) => {
    if (html !== lastEmitted) render(html)
  }
)

function sync() {
  if (!editor.value) return
  lastEmitted = editor.value.innerHTML
  emit('update:modelValue', lastEmitted)
  refreshActive()
}

const isEmpty = computed(() => isMinutesHtmlEmpty(props.modelValue))

// ── Paste ──────────────────────────────────────────────────────────────────
function insertHtml(html: string) {
  if (!html) return
  if (!document.execCommand('insertHTML', false, html)) {
    // Fallback for a browser that refuses insertHTML: insert at the caret by hand.
    const sel = window.getSelection()
    if (!sel?.rangeCount) return
    const range = sel.getRangeAt(0)
    range.deleteContents()
    const frag = range.createContextualFragment(html)
    const last = frag.lastChild
    range.insertNode(frag)
    if (last) {
      range.setStartAfter(last)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    }
  }
}

function onPaste(e: ClipboardEvent) {
  const data = e.clipboardData
  if (!data) return
  e.preventDefault()
  const html = data.getData('text/html')
  const text = data.getData('text/plain')
  insertHtml(html ? sanitizeMinutesHtml(html) : plainTextToMinutesHtml(text))
  sync()
}

/** Dropped files would be embedded as huge data URLs; files belong in the upload box instead. */
function onDrop(e: DragEvent) {
  if (e.dataTransfer?.files.length) e.preventDefault()
}

// ── Toolbar ────────────────────────────────────────────────────────────────
interface Tool {
  key: string
  icon: string
  label: string
  run: () => void
  /** `queryCommandState` name, for tools that show as pressed. */
  state?: string
}

function exec(command: string, value?: string) {
  editor.value?.focus()
  document.execCommand(command, false, value)
  sync()
}

const groups: Tool[][] = [
  [
    { key: 'undo', icon: 'mdi:undo', label: 'Undo', run: () => exec('undo') },
    { key: 'redo', icon: 'mdi:redo', label: 'Redo', run: () => exec('redo') },
  ],
  [
    {
      key: 'h2',
      icon: 'mdi:format-header-2',
      label: 'Heading',
      run: () => exec('formatBlock', '<h2>'),
    },
    {
      key: 'h3',
      icon: 'mdi:format-header-3',
      label: 'Subheading',
      run: () => exec('formatBlock', '<h3>'),
    },
    {
      key: 'p',
      icon: 'mdi:format-paragraph',
      label: 'Normal text',
      run: () => exec('formatBlock', '<p>'),
    },
  ],
  [
    {
      key: 'bold',
      icon: 'mdi:format-bold',
      label: 'Bold',
      run: () => exec('bold'),
      state: 'bold',
    },
    {
      key: 'italic',
      icon: 'mdi:format-italic',
      label: 'Italic',
      run: () => exec('italic'),
      state: 'italic',
    },
    {
      key: 'underline',
      icon: 'mdi:format-underline',
      label: 'Underline',
      run: () => exec('underline'),
      state: 'underline',
    },
    {
      key: 'strike',
      icon: 'mdi:format-strikethrough',
      label: 'Strikethrough',
      run: () => exec('strikeThrough'),
      state: 'strikeThrough',
    },
  ],
  [
    {
      key: 'ul',
      icon: 'mdi:format-list-bulleted',
      label: 'Bulleted list',
      run: () => exec('insertUnorderedList'),
      state: 'insertUnorderedList',
    },
    {
      key: 'ol',
      icon: 'mdi:format-list-numbered',
      label: 'Numbered list',
      run: () => exec('insertOrderedList'),
      state: 'insertOrderedList',
    },
    {
      key: 'outdent',
      icon: 'mdi:format-indent-decrease',
      label: 'Decrease indent',
      run: () => exec('outdent'),
    },
    {
      key: 'indent',
      icon: 'mdi:format-indent-increase',
      label: 'Increase indent',
      run: () => exec('indent'),
    },
  ],
  [
    {
      key: 'left',
      icon: 'mdi:format-align-left',
      label: 'Align left',
      run: () => exec('justifyLeft'),
      state: 'justifyLeft',
    },
    {
      key: 'center',
      icon: 'mdi:format-align-center',
      label: 'Centre',
      run: () => exec('justifyCenter'),
      state: 'justifyCenter',
    },
    {
      key: 'right',
      icon: 'mdi:format-align-right',
      label: 'Align right',
      run: () => exec('justifyRight'),
      state: 'justifyRight',
    },
  ],
  [
    {
      key: 'clear',
      icon: 'mdi:format-clear',
      label: 'Clear formatting',
      run: () => exec('removeFormat'),
    },
  ],
]

/** Which stateful tools apply at the caret, so the toolbar shows bold as pressed inside bold. */
const active = ref<Record<string, boolean>>({})

function refreshActive() {
  const sel = window.getSelection()
  if (!editor.value || !sel?.rangeCount || !editor.value.contains(sel.anchorNode)) return
  const next: Record<string, boolean> = {}
  for (const tool of groups.flat()) {
    if (!tool.state) continue
    try {
      next[tool.key] = document.queryCommandState(tool.state)
    } catch {
      next[tool.key] = false
    }
  }
  active.value = next
}

onMounted(() => document.addEventListener('selectionchange', refreshActive))
onUnmounted(() => document.removeEventListener('selectionchange', refreshActive))

const labelId = useId()
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <span :id="labelId" class="sr-only">{{ label }}</span>
    <div
      class="overflow-hidden rounded-sm border border-rule-strong bg-surface transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15"
    >
      <!-- mousedown.prevent keeps the selection in the editor while a button is pressed. -->
      <div
        role="toolbar"
        :aria-label="`${label} formatting`"
        class="flex flex-wrap items-center gap-0.5 border-b border-rule bg-surface-muted px-1.5 py-1"
      >
        <template v-for="(group, gi) in groups" :key="gi">
          <span v-if="gi" class="mx-1 h-5 w-px bg-rule-strong" aria-hidden="true"></span>
          <button
            v-for="tool in group"
            :key="tool.key"
            type="button"
            :title="tool.label"
            :aria-label="tool.label"
            :aria-pressed="tool.state ? !!active[tool.key] : undefined"
            :class="[
              'inline-flex size-8 items-center justify-center rounded-md text-lg transition-colors',
              active[tool.key]
                ? 'bg-primary/10 text-primary'
                : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
            ]"
            @mousedown.prevent
            @click="tool.run"
          >
            <Icon :icon="tool.icon" />
          </button>
        </template>
      </div>

      <div class="relative">
        <p
          v-if="isEmpty"
          class="pointer-events-none absolute inset-x-5 top-4 text-sm text-ink-subtle"
          aria-hidden="true"
        >
          {{ placeholder }}
        </p>
        <div
          ref="editor"
          contenteditable="true"
          role="textbox"
          aria-multiline="true"
          :aria-labelledby="labelId"
          class="minutes-prose max-h-[70vh] min-h-72 overflow-y-auto px-5 py-4 outline-none"
          @input="sync"
          @paste="onPaste"
          @drop="onDrop"
          @keyup="refreshActive"
          @mouseup="refreshActive"
        ></div>
      </div>
    </div>
  </div>
</template>
