<script setup lang="ts">
import type { MinutesAttachment } from '~/types/businessMeetings'
import {
  MINUTES_FILE_ACCEPT,
  MINUTES_FILE_MAX_BYTES,
  attachmentIcon,
  formatFileSize,
  isAcceptedMinutesFile,
  rowId,
} from '~/utils/businessMeetings'
import { docxToMinutesHtml, isConvertibleDocx } from '~/utils/docxToMinutesHtml'
import { plainTextToMinutesHtml } from '~/utils/minutesHtml'

/**
 * The uploaded minutes: drop or browse for files, see what is filed, open or remove each one.
 *
 * A `.docx` or `.txt` is also read on the spot and its text handed up as `extracted`, so the
 * minutes can be read on the page with their formatting, not only downloaded.
 */
const props = defineProps<{ modelValue: MinutesAttachment[] }>()
const emit = defineEmits<{
  'update:modelValue': [files: MinutesAttachment[]]
  extracted: [payload: { html: string; fileName: string }]
}>()

const { uploadDocument, uploading, progress } = useCloudinaryUpload()
const toast = useToast()

const input = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
/** The file currently uploading, for the progress line. */
const current = ref('')
const errors = ref<string[]>([])
/** The attachment shown in an inline preview, one at a time while editing. */
const previewing = ref('')

const MAX_MB = MINUTES_FILE_MAX_BYTES / (1024 * 1024)

function browse() {
  input.value?.click()
}

function onPicked(e: Event) {
  const el = e.target as HTMLInputElement
  const files = [...(el.files ?? [])]
  el.value = '' // so choosing the same file again still fires `change`
  void handle(files)
}

function onDrop(e: DragEvent) {
  dragging.value = false
  void handle([...(e.dataTransfer?.files ?? [])])
}

/** Reads text out of a file that has some, before or alongside uploading it. */
async function extract(file: File) {
  try {
    if (isConvertibleDocx(file.name)) {
      const { html, warnings } = await docxToMinutesHtml(file)
      if (warnings.length) console.info(`Notes converting ${file.name}:`, warnings)
      if (html) emit('extracted', { html, fileName: file.name })
    } else if (/\.txt$/i.test(file.name)) {
      const html = plainTextToMinutesHtml(await file.text())
      if (html) emit('extracted', { html, fileName: file.name })
    }
  } catch (e) {
    console.warn(`Could not read text from ${file.name}`, e)
    toast.error(`${file.name} was attached, but its text could not be read onto the page.`)
  }
}

async function handle(files: File[]) {
  if (!files.length || uploading.value) return
  errors.value = []
  // The list as it stood when the batch started; `props.modelValue` lags a tick behind each emit,
  // so building on it would add earlier files of this batch twice.
  const base = [...props.modelValue]
  const added: MinutesAttachment[] = []

  for (const file of files) {
    if (!isAcceptedMinutesFile(file.name)) {
      errors.value.push(`${file.name}: not a supported file type.`)
      continue
    }
    if (file.size > MINUTES_FILE_MAX_BYTES) {
      errors.value.push(`${file.name}: larger than ${MAX_MB} MB.`)
      continue
    }
    current.value = file.name
    try {
      const { url, bytes } = await uploadDocument(file, {
        folder: 'congregation/minutes',
        maxBytes: MINUTES_FILE_MAX_BYTES,
      })
      added.push({
        id: rowId('f'),
        name: file.name,
        url,
        bytes: bytes || file.size,
        contentType: file.type,
        uploadedAt: new Date().toISOString(),
      })
      // Emit per file so a later failure does not lose the ones that already uploaded.
      emit('update:modelValue', [...base, ...added])
      await extract(file)
    } catch (e) {
      errors.value.push(`${file.name}: ${e instanceof Error ? e.message : 'upload failed.'}`)
    }
  }
  current.value = ''
  if (added.length) {
    toast.success(
      added.length === 1 ? `${added[0]!.name} uploaded` : `${added.length} files uploaded`
    )
  }
}

function remove(id: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((f) => f.id !== id)
  )
}

function uploadedOn(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString()
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <input
      ref="input"
      type="file"
      class="sr-only"
      multiple
      :accept="MINUTES_FILE_ACCEPT"
      tabindex="-1"
      aria-hidden="true"
      @change="onPicked"
    />

    <!-- Drop zone -->
    <button
      type="button"
      :disabled="uploading"
      :class="[
        'flex w-full flex-col items-center justify-center gap-1.5 rounded-sm border border-dashed px-6 py-8 text-center transition-colors',
        dragging
          ? 'border-primary bg-primary/5'
          : 'border-rule-strong bg-surface-muted/50 hover:border-ink-subtle hover:bg-surface-muted',
        uploading && 'cursor-progress opacity-80',
      ]"
      @click="browse"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <template v-if="uploading">
        <Icon icon="mdi:cloud-upload-outline" class="text-3xl text-primary" />
        <span class="text-sm font-medium text-ink">Uploading {{ current }}…</span>
        <span class="mt-1 h-1.5 w-48 overflow-hidden rounded-full bg-rule">
          <span
            class="block h-full bg-primary transition-[width]"
            :style="{ width: `${progress}%` }"
          ></span>
        </span>
      </template>
      <template v-else>
        <Icon icon="mdi:file-upload-outline" class="text-3xl text-ink-subtle" />
        <span class="text-sm font-medium text-ink">
          Drop the minutes here, or <span class="text-primary underline">browse</span>
        </span>
        <span class="text-xs text-ink-muted">
          PDF, Word, or a photo/scan of signed minutes · up to {{ MAX_MB }} MB each
        </span>
      </template>
    </button>

    <ul
      v-if="errors.length"
      class="flex flex-col gap-1 text-xs font-medium text-error"
      role="alert"
    >
      <li v-for="err in errors" :key="err" class="flex items-start gap-1">
        <Icon icon="mdi:alert-circle-outline" class="mt-px shrink-0 text-sm" />
        {{ err }}
      </li>
    </ul>

    <!-- Filed documents -->
    <ul v-if="modelValue.length" class="divide-y divide-rule rounded-sm border border-rule">
      <li v-for="f in modelValue" :key="f.id" class="flex flex-col gap-2 px-3 py-2.5">
        <div class="flex items-center gap-3">
          <Icon :icon="attachmentIcon(f.name)" class="shrink-0 text-2xl text-ink-muted" />
          <div class="min-w-0 flex-1">
            <a
              :href="f.url"
              target="_blank"
              rel="noopener noreferrer"
              class="block truncate text-sm font-medium text-ink hover:text-primary hover:underline"
            >
              {{ f.name }}
            </a>
            <p class="num text-xs text-ink-muted">
              {{ formatFileSize(f.bytes) }}
              <template v-if="uploadedOn(f.uploadedAt)"> · {{ uploadedOn(f.uploadedAt) }}</template>
            </p>
          </div>
          <a
            :href="f.url"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex size-9 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-sunken hover:text-ink"
            :aria-label="`Open ${f.name}`"
            title="Open"
          >
            <Icon icon="mdi:open-in-new" />
          </a>
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-sunken hover:text-ink"
            :aria-label="`${previewing === f.id ? 'Hide preview of' : 'Preview'} ${f.name}`"
            :aria-expanded="previewing === f.id"
            :title="previewing === f.id ? 'Hide preview' : 'Preview'"
            @click="previewing = previewing === f.id ? '' : f.id"
          >
            <Icon :icon="previewing === f.id ? 'mdi:eye-off-outline' : 'mdi:eye-outline'" />
          </button>
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center rounded-md text-ink-subtle hover:bg-error-soft hover:text-error"
            :aria-label="`Remove ${f.name}`"
            title="Remove"
            @click="remove(f.id)"
          >
            <Icon icon="mdi:trash-can-outline" />
          </button>
        </div>
        <AttachmentPreview v-if="previewing === f.id" :file="f" />
      </li>
    </ul>
  </div>
</template>
