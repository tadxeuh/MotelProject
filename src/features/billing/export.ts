export async function exportSheet(
  node: HTMLElement,
  name: string,
  type: 'png' | 'pdf',
) {
  const { toPng } = await import('html-to-image')
  const png = await toPng(node, { backgroundColor: '#ffffff', pixelRatio: 2 })
  if (type === 'pdf') {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'px',
      compress: true,
      format: [node.offsetWidth + 32, node.offsetHeight + 32],
    })
    doc.addImage(png, 'PNG', 16, 16, node.offsetWidth, node.offsetHeight)
    doc.save(name + '.pdf')
  } else {
    const link = document.createElement('a')
    link.href = png
    link.download = name + '.png'
    link.click()
  }
}
