export async function shareText(title: string, text: string, hash: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = `${window.location.origin}${window.location.pathname}#${hash}`
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url })
      return 'shared'
    }
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return 'failed'
  }
  try {
    await navigator.clipboard.writeText(`${title}\n${text}\n${url}`)
    return 'copied'
  } catch {
    return 'failed'
  }
}
