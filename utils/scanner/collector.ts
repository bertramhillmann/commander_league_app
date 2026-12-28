// The collector lines at the bottom left of cards printed since 2014:
//   0472/0361 R        (collector number, rarity)
//   CMR • EN  JOHN AVON (set code, language, artist)
// The text is tiny and often misread, so this only guesses; the server uses a set
// or number only when the recognised card really has such a printing.

export interface CollectorInfo {
  set?: string
  collectorNumber?: string
}

export function parseCollectorLines(text: string): CollectorInfo {
  const upper = text.toUpperCase().replace(/[|]/g, 'I')
  const result: CollectorInfo = {}

  // A 1 to 4 digit number, maybe with a letter (123A) or a total after it (123/274).
  const number = upper.match(/(?:^|[^0-9])(\d{1,4}[A-Z]?)(?=\s*\/|\s|$)/m)
  if (number) result.collectorNumber = number[1]!.replace(/^0+(?=\d)/, '').toLowerCase()

  // The set code stands before the language, "CMR • EN"; the dot is often read as anything.
  const beforeLanguage = upper.match(/\b([A-Z0-9]{3,5})\s*\W{0,3}\s*E[NM]\b/)
  if (beforeLanguage && /[A-Z]/.test(beforeLanguage[1]!)) {
    result.set = beforeLanguage[1]!.toLowerCase()
  } else {
    // Otherwise the first code-like word on the second line.
    const second = upper.split('\n').map((line) => line.trim()).filter(Boolean)[1]
    const code = second?.match(/^([A-Z0-9]{3,5})\b/)?.[1]
    if (code && /[A-Z]/.test(code)) result.set = code.toLowerCase()
  }
  return result
}
