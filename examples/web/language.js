// Shared by the site and the standalone HTML builds. Never translate model
// names, user files or generated code by searching the live page for text.
function supported(value) {
  if (/^zh(?:-|$)/i.test(value)) return 'zh-CN'
  if (/^en(?:-|$)/i.test(value)) return 'en'
}

export function preferredLanguage(query, stored, browser) {
  return supported(query) || supported(stored) || supported(browser) || 'en'
}

const key = 'chuzhao3d.language'
let language = 'en'
export const t = (zh, en) => language === 'zh-CN' ? zh : en

export function initLanguage(onChange) {
  const url = new URL(location.href)
  let stored
  try { stored = localStorage.getItem(key) } catch { /* Storage can be disabled. */ }
  language = preferredLanguage(url.searchParams.get('lang'), stored, navigator.language)
  const toggle = document.getElementById('language')
  const bindings = []
  for (const node of document.querySelectorAll('[data-en]')) {
    // A label can also contain a control or an icon. Keep its children intact.
    const text = Array.from(node.childNodes).find(n => n.nodeType === 3 && n.data.trim())
    const original = text.data
    bindings.push(() => { text.data = t(original, node.dataset.en) })
  }
  for (const attr of ['aria-label', 'title', 'alt', 'content', 'href']) {
    const marker = 'data-en-' + attr
    for (const node of document.querySelectorAll('[' + marker + ']')) {
      const original = node.getAttribute(attr)
      bindings.push(() => node.setAttribute(attr, t(original, node.getAttribute(marker))))
    }
  }
  for (const link of document.querySelectorAll('a[data-site]')) {
    const href = link.getAttribute('href')
    // The downloadable comparison and converter can sit side by side.
    const standalone = location.protocol === 'file:' && href.startsWith('./') && link.dataset.site !== 'local'
    const target = new URL(href, standalone ? 'https://1977744311.github.io/aiui-chuzhao3d/' : location.href)
    bindings.push(() => {
      target.searchParams.set('lang', language)
      link.href = target.href
    })
  }
  function apply() {
    document.documentElement.lang = language
    toggle.textContent = t('English', '中文')
    toggle.lang = t('en', 'zh-CN')
    toggle.title = t('Switch to English', '切换到简体中文')
    for (const binding of bindings) binding()
  }
  toggle.addEventListener('click', () => {
    language = t('en', 'zh-CN')
    try { localStorage.setItem(key, language) } catch { /* Query links also carry the choice. */ }
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      const current = new URL(location.href)
      current.searchParams.set('lang', language)
      history.replaceState(history.state, '', current)
    }
    apply()
    onChange()
  })
  apply()
}
