import type {
  MarkdownBlockNode,
  MarkdownFormatAction,
  MarkdownGuideItem,
  MarkdownInlineNode
} from '@/types/cardDetail'

const safeUrlPattern = /^https?:\/\/[^\s<>"]+$/i

export const markdownGuideItems: MarkdownGuideItem[] = [
  { syntax: '**texto**', labelKey: 'card.markdown.guideBold' },
  { syntax: '*texto*', labelKey: 'card.markdown.guideItalic' },
  { syntax: '`código`', labelKey: 'card.markdown.guideCode' },
  { syntax: '## Título', labelKey: 'card.markdown.guideHeading' },
  { syntax: '- Elemento', labelKey: 'card.markdown.guideList' },
  { syntax: '[Texto](https://ejemplo.com)', labelKey: 'card.markdown.guideLink' }
]

export const sanitizeSafeHref = (rawUrl: string): string | null => {
  const trimmed = rawUrl.trim()
  if (!safeUrlPattern.test(trimmed)) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

export const parseMarkdownInline = (line: string): MarkdownInlineNode[] => {
  const nodes: MarkdownInlineNode[] = []
  const tokenRegex = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\(([^)\s]+)\))/g

  let lastIndex = 0
  let match: RegExpExecArray | null = tokenRegex.exec(line)

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', value: line.slice(lastIndex, match.index) })
    }

    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({ type: 'bold', value: token.slice(2, -2) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'italic', value: token.slice(1, -1) })
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) })
    } else if (token.startsWith('[')) {
      const closeBracket = token.indexOf('](')
      const label = token.slice(1, closeBracket)
      const rawHref = token.slice(closeBracket + 2, -1)
      const safeHref = sanitizeSafeHref(rawHref)
      if (safeHref) {
        nodes.push({ type: 'link', label, href: safeHref })
      } else {
        nodes.push({ type: 'text', value: token })
      }
    } else {
      nodes.push({ type: 'text', value: token })
    }

    lastIndex = match.index + token.length
    match = tokenRegex.exec(line)
  }

  if (lastIndex < line.length) {
    nodes.push({ type: 'text', value: line.slice(lastIndex) })
  }

  return nodes.length > 0 ? nodes : [{ type: 'text', value: '' }]
}

export const parseMarkdownBlocks = (rawMarkdown: string): MarkdownBlockNode[] => {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const blocks: MarkdownBlockNode[] = []

  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    const trimmed = line.trim()

    if (!trimmed) {
      index += 1
      continue
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        codeLines.push(lines[index])
        index += 1
      }
      if (index < lines.length) {
        index += 1
      }
      blocks.push({ type: 'codeBlock', content: codeLines.join('\n') })
      continue
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3
      blocks.push({ type: 'heading', level, children: parseMarkdownInline(headingMatch[2]) })
      index += 1
      continue
    }

    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = []
      while (index < lines.length && lines[index].trim().startsWith('> ')) {
        quoteLines.push(lines[index].trim().slice(2))
        index += 1
      }
      blocks.push({ type: 'quote', children: parseMarkdownInline(quoteLines.join(' ')) })
      continue
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const listItems: MarkdownInlineNode[][] = []
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        const itemText = lines[index].trim().replace(/^[-*]\s+/, '')
        listItems.push(parseMarkdownInline(itemText))
        index += 1
      }
      blocks.push({ type: 'list', items: listItems })
      continue
    }

    const paragraphLines: string[] = []
    while (
      index < lines.length &&
      lines[index].trim() !== '' &&
      !lines[index].trim().startsWith('```') &&
      !/^#{1,3}\s+/.test(lines[index].trim()) &&
      !lines[index].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[index].trim())
    ) {
      paragraphLines.push(lines[index])
      index += 1
    }
    blocks.push({ type: 'paragraph', children: parseMarkdownInline(paragraphLines.join(' ')) })
  }

  return blocks
}

export const applyMarkdownFormat = (
  value: string,
  action: MarkdownFormatAction,
  selectionStart: number,
  selectionEnd: number
): string => {
  const safeStart = Math.max(0, Math.min(selectionStart, value.length))
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, value.length))
  const selected = value.slice(safeStart, safeEnd)
  const before = value.slice(0, safeStart)
  const after = value.slice(safeEnd)

  if (action === 'bold') {
    return `${before}**${selected || 'texto'}**${after}`
  }
  if (action === 'italic') {
    return `${before}*${selected || 'texto'}*${after}`
  }
  if (action === 'code') {
    return `${before}\`${selected || 'código'}\`${after}`
  }
  if (action === 'heading') {
    const prefix = before && !before.endsWith('\n') ? '\n## ' : '## '
    return `${before}${prefix}${selected || 'Subtítulo'}${after}`
  }
  if (action === 'list') {
    const prefix = before && !before.endsWith('\n') ? '\n- ' : '- '
    return `${before}${prefix}${selected || 'Elemento'}${after}`
  }
  return `${before}[${selected || 'Enlace'}](https://ejemplo.com)${after}`
}
