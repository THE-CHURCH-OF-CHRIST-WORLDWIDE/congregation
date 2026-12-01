<script setup lang="ts">
import type { MinutesAttachment } from '~/types/businessMeetings'
import { attachmentPreviewKind, fileExtension } from '~/utils/businessMeetings'
import { docxToMinutesHtml } from '~/utils/docxToMinutesHtml'
import { plainTextToMinutesHtml } from '~/utils/minutesHtml'

/**
 * Shows an uploaded minutes file inline, so it can be read without downloading it.
 *
 * PDFs are fetched and shown from a local blob URL rather than the Cloudinary URL directly: raw
 * uploads can be served as a download, which an iframe would turn into a file prompt instead of a
 * page. Word and text files are converted in the browser; nothing is sent to an outside viewer.
 */
const props = defineProps<{ file: MinutesAttachment }>()

const kind = computed(() => attachmentPreviewKind(props.file.name))
const loading = ref(false)
/** Why the preview could not be shown, in words a Secretary can act on; '' when it worked. */
const problem = ref('')
/** Extra detail for an admin: Cloudinary's own error text. */
const detail = ref('')
const pdfSrc = ref('')
const html = ref('')
let objectUrl = ''

class PreviewError extends Error {
  constructor(
    message: string,
    readonly detail = ''
  ) {
    super(message)
  }
}

async function fetchBlob(): Promise<Blob> {
  let res: Response
  try {
    res = await fetch(props.file.url)
  } catch {
    throw new PreviewError('The file could not be reached. Check your connection and try again.')
  }
  if (!res.ok) {
    // Cloudinary explains refusals in this header (exposed to the page via CORS).
    const cld = res.headers.get('x-cld-error') ?? ''
    if (res.status === 401 || res.status === 403) {
      throw new PreviewError(
        kind.value === 'pdf'
          ? 'Cloudinary refused to deliver this PDF. Free Cloudinary accounts block PDF delivery until it is switched on: in the Cloudinary console open Settings → Security and enable “Allow delivery of PDF and ZIP files”.'
          : 'Cloudinary refused to deliver this file.',
        cld || `HTTP ${res.status}`
      )
    }
    if (res.status === 404) {
      throw new PreviewError('This file is no longer on Cloudinary.', cld || 'HTTP 404')
    }
    throw new PreviewError('The file could not be loaded.', cld || `HTTP ${res.status}`)
  }
  return res.blob()
}

/** Every PDF begins with the bytes `%PDF-`. */
async function startsWithPdfMagic(blob: Blob): Promise<boolean> {
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer())
  return String.fromCharCode(...head) === '%PDF-'
}

async function load() {
  problem.value = ''
  detail.value = ''
  html.value = ''
  if (kind.value === 'image' || kind.value === 'none') return
  loading.value = true
  try {
    const blob = await fetchBlob()
    if (kind.value === 'pdf') {
      // An error page served with a 200 would otherwise show as a blank frame.
      if (!(await startsWithPdfMagic(blob))) {
        throw new PreviewError('This file does not look like a valid PDF.')
      }
      objectUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      pdfSrc.value = objectUrl
    } else if (kind.value === 'docx') {
      html.value = (await docxToMinutesHtml(blob)).html
      if (!html.value) problem.value = 'This document has no text to show.'
    } else if (kind.value === 'text') {
      html.value = plainTextToMinutesHtml(await blob.text())
      if (!html.value) problem.value = 'This file is empty.'
    }
  } catch (e) {
    console.warn(`Could not preview ${props.file.name}`, e)
    if (e instanceof PreviewError) {
      problem.value = e.message
      detail.value = e.detail
    } else {
      problem.value = 'This file could not be read for preview.'
    }
  } finally {
    loading.value = false
  }
}

onMounted(load)
onUnmounted(() => {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
})
</script>

<template>
  <div class="overflow-hidden rounded-sm border border-rule bg-surface">
    <LoadingState v-if="loading" :rows="4" :title="`Opening ${file.name}…`" />

    <iframe
      v-else-if="kind === 'pdf' && pdfSrc"
      :src="pdfSrc"
      :title="`Preview of ${file.name}`"
      class="block h-[80vh] w-full border-0 bg-surface-muted"
    ></iframe>

    <img
      v-else-if="kind === 'image' && !problem"
      :src="file.url"
      :alt="`Scan of ${file.name}`"
      class="mx-auto block h-auto max-w-full"
      @error="problem = 'This image could not be loaded.'"
    />

    <!-- sanitised by docxToMinutesHtml / escaped by plainTextToMinutesHtml -->
    <!-- eslint-disable vue/no-v-html -->
    <div
      v-else-if="html"
      class="minutes-prose max-h-[80vh] overflow-y-auto px-6 py-5"
      v-html="html"
    ></div>
    <!-- eslint-enable vue/no-v-html -->

    <div
      v-if="!loading && (kind === 'none' || problem)"
      class="flex flex-col items-center gap-2 px-6 py-8 text-center text-sm text-ink-muted"
      :role="problem ? 'alert' : undefined"
    >
      <Icon
        :icon="problem ? 'mdi:file-alert-outline' : 'mdi:file-eye-outline'"
        class="text-3xl text-ink-subtle"
      />
      <p v-if="kind === 'none'">
        .{{ fileExtension(file.name) }} files can't be previewed in the browser.
      </p>
      <p v-else class="max-w-prose">{{ problem }}</p>
      <p v-if="detail" class="num text-xs text-ink-subtle">Cloudinary: {{ detail }}</p>
      <a
        :href="file.url"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-rule-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-muted"
      >
        <Icon icon="mdi:open-in-new" />
        Open {{ file.name }}
      </a>
    </div>
  </div>
</template>
