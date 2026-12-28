import { jsPDF } from 'jspdf'
import { toPng } from 'html-to-image'
import { money, dateLabel } from '../../lib/format'
import {
  billMetadata,
  billTotals,
  lineNotes,
  quantity,
  settlement,
  type Sheet,
} from './BillingSheet'
import fontUrl from './fonts/NotoSans-Regular.ttf?url'

async function capturePng(node: HTMLElement) {
  // Capture a fixed-width invoice for messaging at every review viewport.
  const canvasNode = node.cloneNode(true) as HTMLElement
  canvasNode.style.cssText =
    'width:384px;max-width:none;margin:0;position:fixed;left:-10000px;top:0'
  document.body.appendChild(canvasNode)
  try {
    await document.fonts.ready
    return await toPng(canvasNode, {
      backgroundColor: '#ffffff',
      pixelRatio: 2,
      style: { position: 'static', left: 'auto' },
    })
  } finally {
    canvasNode.remove()
  }
}

async function fontFile() {
  const response = await fetch(fontUrl)
  if (!response.ok) throw Error('font')
  const font = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < font.length; offset += 8192) {
    binary += String.fromCharCode(...font.subarray(offset, offset + 8192))
  }
  return btoa(binary)
}

const newPdf = () => new jsPDF({
    unit: 'mm',
    orientation: 'portrait',
    format: [148, 210],
    compress: true,
    putOnlyUsedFonts: true,
  })

async function renderPdf(doc: jsPDF, sheet: Sheet, due: string | null, ownerCopy = false) {
  if (!doc.existsFileInVFS('NotoSans-Regular.ttf')) {
    doc.addFileToVFS('NotoSans-Regular.ttf', await fontFile())
    doc.addFont('NotoSans-Regular.ttf', 'NotoBilling', 'normal')
  }
  doc.setFont('NotoBilling')
  doc.setTextColor('#18382f')
  doc.setLineWidth(0.2)
  if (ownerCopy) {
    doc.setFontSize(8)
    doc.text('CHỈ DÀNH CHO CHỦ · KHÔNG GỬI PDF TỔNG CHO KHÁCH', 11, 9)
  }
  const left = 11
  const right = 137
  const width = right - left
  let y = 15
  function ensure(height: number) {
    if (y + height > 196) {
      doc.addPage([148, 210], 'portrait')
      y = 15
    }
  }
  function rule(accent = false) {
    doc.setDrawColor(accent ? '#124536' : '#d9e2dd')
    doc.line(left, y, right, y)
    y += 5
  }
  function paragraph(text: string, size = 9, x = left, maxWidth = width) {
    doc.setFontSize(size)
    const lines: string[] = doc.splitTextToSize(text, maxWidth)
    const step = size * 0.48
    for (const line of lines) {
      ensure(step)
      doc.text(line, x, y)
      y += step
    }
  }

  paragraph(sheet.property, 10)
  y += 3
  paragraph('PHIẾU THANH TOÁN', 19)
  if (sheet.revision) paragraph('Phiên bản ' + sheet.revision)
  y += 2
  rule(true)
  for (const [label, value] of billMetadata(sheet))
    paragraph(label + ': ' + value)
  if (sheet.rent_from && sheet.rent_to) {
    paragraph(
      'Khoảng thuê: ' +
        dateLabel(sheet.rent_from) +
        ' – ' +
        dateLabel(sheet.rent_to),
    )
  }
  y += 4
  function tableHeading() {
    doc.setFontSize(8)
    doc.text('Khoản mục', left, y)
    doc.text('ĐVT', 65, y)
    doc.text('SL', 90, y, { align: 'right' })
    doc.text('Đơn giá', 111, y, { align: 'right' })
    doc.text('Thành tiền', right, y, { align: 'right' })
    y += 2
    rule()
  }
  tableHeading()
  for (const line of sheet.lines) {
    doc.setFontSize(8)
    const titles: string[] = doc.splitTextToSize(line.label, 51)
    const notes = lineNotes(line).flatMap(
      (note) => doc.splitTextToSize(note, 51) as string[],
    )
    if (y + Math.max(1, titles.length + notes.length) * 4 + 5 > 196) {
      ensure(197 - y)
      tableHeading()
    }
    doc.text(titles[0], left, y)
    doc.text(line.unit ?? 'khoản', 65, y)
    doc.text(quantity(line.quantity), 90, y, { align: 'right' })
    doc.text(money(line.unit_price), 111, y, { align: 'right' })
    doc.text(money(line.amount), right, y, { align: 'right' })
    y += 4
    for (const title of titles.slice(1)) paragraph(title, 8, left, 51)
    for (const note of notes) paragraph(note, 7, left, 51)
    rule()
  }
  ensure(35)
  doc.setFontSize(9)
  for (const [label, value] of billTotals(sheet)) {
    doc.text(label, left, y)
    doc.text(money(value), right, y, { align: 'right' })
    y += 5
  }
  rule(true)
  doc.setFontSize(12)
  doc.text('Tổng cần trả', left, y)
  doc.text(money(sheet.payable), right, y, { align: 'right' })
  y += 7
  paragraph('Bằng chữ: ' + sheet.payable_words + '.')
  paragraph(settlement(due))
}

async function savePdf(sheet: Sheet, due: string | null, name: string) {
  const doc = newPdf()
  await renderPdf(doc, sheet, due)
  doc.save(name + '.pdf')
}

export async function exportGroupPdf(items: { sheet: Sheet; due: string | null }[]) {
  if (!items.length) throw Error('empty_group')
  const doc = newPdf()
  for (const [index, item] of items.entries()) {
    if (index) doc.addPage([148, 210], 'portrait')
    await renderPdf(doc, item.sheet, item.due, true)
  }
  doc.save('BILLING-tong-chi-danh-cho-chu.pdf')
}

export async function exportSheet(
  node: HTMLElement,
  sheet: Sheet,
  due: string | null,
  type: 'png' | 'pdf',
) {
  const name = sheet.number ?? 'BILLING'
  if (type === 'pdf') return savePdf(sheet, due, name)
  const link = document.createElement('a')
  link.href = await capturePng(node)
  link.download = name + '.png'
  link.click()
}
