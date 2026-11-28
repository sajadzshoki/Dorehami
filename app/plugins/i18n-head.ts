// Server-rendered `lang`/`dir` plus hreflang alternates.
//
// The attributes must be correct in the first byte of HTML: a client-side flip is
// a visible flash of the wrong direction and breaks the layout for a moment on
// every navigation (I18N-AND-DATE §1).
export default defineNuxtPlugin(() => {
  const head = useLocaleHead({ lang: true, dir: true, seo: true })

  useHead({
    htmlAttrs: {
      lang: head.value.htmlAttrs?.lang,
      dir: head.value.htmlAttrs?.dir,
    },
    link: head.value.link,
    meta: head.value.meta,
  })
})
