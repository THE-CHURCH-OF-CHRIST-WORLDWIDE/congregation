import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import MinutesDocument from '~/components/business-meetings/MinutesDocument.vue'
import { emptyMeeting, newMinuteItem, normaliseMeeting } from '~/utils/businessMeetings'

const full = normaliseMeeting('m1', {
  ...emptyMeeting('2026-11-01'),
  title: 'Monthly Business Meeting',
  startTime: '14:00',
  chairperson: 'Bro. Akpan',
  secretary: 'Sis. Grace',
  present: ['Bro. Akpan', 'Sis. Grace', 'Bro. Okon'],
  apologies: ['Bro. Chris'],
  openingPrayerBy: 'Bro. Okon',
  previousMinutes: {
    readBy: 'Sis. Grace',
    corrections: '',
    adopted: true,
    movedBy: 'Bro. Okon',
    secondedBy: 'Bro. Akpan',
  },
  agendaItems: [
    {
      ...newMinuteItem('ag'),
      title: 'Roof repairs',
      discussion: 'The roof leaks over the pulpit.',
      resolution: 'Repair before December.',
      movedBy: 'Bro. Okon',
      secondedBy: 'Sis. Grace',
      outcome: 'carried',
    },
  ],
  actionPoints: [
    {
      id: 'a1',
      task: 'Get three quotes',
      assignedTo: 'Bro. Okon',
      dueDate: '2026-11-15',
      done: false,
    },
  ],
  adjournedAt: '15:30',
  closingPrayerBy: 'Bro. Akpan',
})

describe('MinutesDocument', () => {
  it('renders every recorded part, numbered in order', async () => {
    const w = await mountSuspended(MinutesDocument, {
      props: { meeting: full, churchName: 'Church of Christ' },
    })
    const headings = w.findAll('h2').map((h) => h.text())
    expect(headings).toEqual([
      '1. Attendance',
      '2. Opening',
      '3. Minutes of the previous meeting',
      '4. New business',
      '5. Action points',
      '6. Closing',
    ])
    const text = w.text()
    expect(text).toContain('Present (3): Bro. Akpan, Sis. Grace, Bro. Okon')
    expect(text).toContain('Apologies (1): Bro. Chris')
    expect(text).toContain('Resolved: Repair before December.')
    expect(text).toContain('Carried')
    expect(text).toContain('adopted as a true record')
    expect(text).toContain('Draft — not yet approved')
  })

  it('leaves out sections with nothing in them', async () => {
    const bare = normaliseMeeting('m2', { ...emptyMeeting('2026-11-01'), agendaItems: [] })
    const w = await mountSuspended(MinutesDocument, {
      props: { meeting: bare, churchName: 'Church of Christ' },
    })
    expect(w.findAll('h2')).toHaveLength(0)
    expect(w.text()).toContain('Chairperson')
  })

  it('shows uploaded minutes: the formatted text, the files, and no form sections', async () => {
    const doc = normaliseMeeting('m3', {
      ...emptyMeeting('2026-11-01', 'document'),
      // Form data kept from before a switch to document mode must not print.
      present: ['Bro. Akpan'],
      // Script stripping is covered in tests/utils/minutesHtml.test.ts, which runs under jsdom;
      // DOMPurify does not sanitise reliably under this file's happy-dom environment.
      minutesHtml: '<h2>Opening</h2><p><b>Prayer</b> by Bro. Okon</p>',
      attachments: [
        {
          id: 'f1',
          name: 'November minutes.docx',
          url: 'https://res.cloudinary.com/demo/raw/upload/minutes.docx',
          bytes: 20480,
          contentType: '',
          uploadedAt: '2026-11-02T10:00:00Z',
        },
      ],
    })
    const w = await mountSuspended(MinutesDocument, {
      props: { meeting: doc, churchName: 'Church of Christ' },
    })
    expect(w.html()).toContain('<b>Prayer</b> by Bro. Okon')
    expect(w.text()).not.toContain('Present (1)')
    expect(w.find('a[href$="minutes.docx"]').text()).toBe('November minutes.docx')
    const headings = w.findAll('h2').map((h) => h.text())
    expect(headings).toContain('Attached documents')
    // No numbered form sections: the pasted minutes carry their own numbering.
    expect(headings.some((h) => /^\d+\./.test(h))).toBe(false)
  })

  describe('previewing attachments', () => {
    afterEach(() => vi.unstubAllGlobals())

    const pdf = {
      id: 'p1',
      name: 'Signed minutes.pdf',
      url: 'https://res.cloudinary.com/demo/raw/upload/signed.pdf',
      bytes: 1000,
      contentType: 'application/pdf',
      uploadedAt: '',
    }

    const onlyThePdf = () =>
      normaliseMeeting('m4', { ...emptyMeeting('2026-11-01', 'document'), attachments: [pdf] })

    it('opens the file automatically when it is the only record of the minutes', async () => {
      // A string body: Node's Response cannot read a happy-dom Blob.
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('%PDF-1.7 minutes')))
      const w = await mountSuspended(MinutesDocument, {
        props: { meeting: onlyThePdf(), churchName: 'Church of Christ' },
      })
      await flushPromises()
      expect(w.find('iframe').attributes('src')).toMatch(/^blob:/)
      expect(w.text()).toContain('Hide preview')
    })

    it('explains a refused PDF instead of showing an empty frame', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            new Response('', { status: 401, headers: { 'x-cld-error': 'deny or ACL failure' } })
          )
      )
      const w = await mountSuspended(MinutesDocument, {
        props: { meeting: onlyThePdf(), churchName: 'Church of Christ' },
      })
      await flushPromises()
      expect(w.find('iframe').exists()).toBe(false)
      expect(w.text()).toContain('Allow delivery of PDF and ZIP files')
      expect(w.text()).toContain('Cloudinary: deny or ACL failure')
    })

    it('does not frame something that is not a PDF', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response('<html>error</html>', { status: 200 }))
      )
      const w = await mountSuspended(MinutesDocument, {
        props: { meeting: onlyThePdf(), churchName: 'Church of Christ' },
      })
      await flushPromises()
      expect(w.find('iframe').exists()).toBe(false)
      expect(w.text()).toContain('does not look like a valid PDF')
    })

    it('keeps files collapsed when the minutes text is on the page, until asked', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('%PDF-1.7')))
      const doc = normaliseMeeting('m5', {
        ...emptyMeeting('2026-11-01', 'document'),
        minutesHtml: '<p>Text</p>',
        attachments: [pdf],
      })
      const w = await mountSuspended(MinutesDocument, {
        props: { meeting: doc, churchName: 'Church of Christ' },
      })
      expect(w.find('iframe').exists()).toBe(false)
      await w.find('button[aria-expanded="false"]').trigger('click')
      await flushPromises()
      expect(w.find('iframe').exists()).toBe(true)
    })
  })
})
