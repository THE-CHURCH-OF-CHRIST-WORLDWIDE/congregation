<script setup lang="ts">
/**
 * Shared pager. Renders nothing when everything fits on one page, so callers
 * can drop it in unconditionally.
 *
 * Pass `perPageOptions` (with `v-model:per-page`) to show a rows-per-page
 * picker. The pager then stays visible whenever the list is larger than the
 * smallest option, so choosing "100" never hides the control needed to go back.
 */
interface Props {
  page: number
  totalPages: number
  total: number
  rangeStart: number
  rangeEnd: number
  /** What is being counted, for the summary line. */
  label?: string
  /** Current page size; required for the picker to show the selection. */
  perPage?: number
  /** Page sizes to offer. Omit to hide the picker. */
  perPageOptions?: number[]
}

const props = withDefaults(defineProps<Props>(), { label: 'items' })
const emit = defineEmits<{ 'update:page': [page: number]; 'update:perPage': [perPage: number] }>()

const showPerPage = computed(() => !!props.perPageOptions?.length && props.perPage != null)

const visible = computed(() => {
  if (props.totalPages > 1) return true
  if (!showPerPage.value) return false
  return props.total > Math.min(...props.perPageOptions!)
})

const perPageId = useId()

function onPerPageChange(e: Event) {
  const value = Number((e.target as HTMLSelectElement).value)
  if (value && value !== props.perPage) emit('update:perPage', value)
}

/**
 * Windowed page numbers with ellipses, so a hundred pages don't produce a
 * hundred buttons: 1 … 4 [5] 6 … 20
 */
const pages = computed<(number | '…')[]>(() => {
  const { page, totalPages } = props
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)

  const out: (number | '…')[] = [1]
  const from = Math.max(2, page - 1)
  const to = Math.min(totalPages - 1, page + 1)
  if (from > 2) out.push('…')
  for (let p = from; p <= to; p++) out.push(p)
  if (to < totalPages - 1) out.push('…')
  out.push(totalPages)
  return out
})

function go(p: number) {
  const next = Math.min(Math.max(1, p), props.totalPages)
  if (next !== props.page) emit('update:page', next)
}
</script>

<template>
  <div
    v-if="visible"
    class="flex flex-col items-center justify-between gap-3 border-t border-rule px-4 py-3 sm:flex-row"
  >
    <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
      <p class="num text-xs text-ink-muted">
        Showing {{ rangeStart }}–{{ rangeEnd }} of {{ total }} {{ label }}
      </p>

      <div v-if="showPerPage" class="flex items-center gap-2">
        <label :for="perPageId" class="text-xs text-ink-muted">Rows per page</label>
        <div class="relative">
          <select
            :id="perPageId"
            :value="perPage"
            class="num min-h-9 cursor-pointer appearance-none rounded-md border border-rule-strong bg-surface py-1.5 pl-3 pr-8 text-[13px] text-ink outline-none transition-[border-color,box-shadow] hover:border-ink-subtle focus:border-primary focus:ring-3 focus:ring-primary/15"
            @change="onPerPageChange"
          >
            <option v-for="n in perPageOptions" :key="n" :value="n">{{ n }}</option>
          </select>
          <Icon
            icon="mdi:chevron-down"
            class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-ink-subtle"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>

    <nav v-if="totalPages > 1" class="flex items-center gap-1" aria-label="Pagination">
      <button
        class="inline-flex size-9 items-center justify-center rounded-md border border-rule-strong bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        :disabled="page <= 1"
        aria-label="Previous page"
        @click="go(page - 1)"
      >
        <Icon icon="mdi:chevron-left" />
      </button>

      <template v-for="(p, i) in pages" :key="`${p}-${i}`">
        <span v-if="p === '…'" class="px-1 text-xs text-ink-subtle" aria-hidden="true">…</span>
        <button
          v-else
          :class="[
            'num inline-flex h-9 min-w-9 items-center justify-center rounded-md border px-2 text-[13px] font-medium transition-colors',
            p === page
              ? 'border-primary bg-primary text-on-primary'
              : 'border-rule-strong bg-surface text-ink hover:bg-surface-muted',
          ]"
          :aria-current="p === page ? 'page' : undefined"
          :aria-label="`Page ${p}`"
          @click="go(p as number)"
        >
          {{ p }}
        </button>
      </template>

      <button
        class="inline-flex size-9 items-center justify-center rounded-md border border-rule-strong bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        :disabled="page >= totalPages"
        aria-label="Next page"
        @click="go(page + 1)"
      >
        <Icon icon="mdi:chevron-right" />
      </button>
    </nav>
  </div>
</template>
