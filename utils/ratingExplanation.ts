// What a rating explainer panel (components/games/RatingExplainer.vue) shows: how one
// value of the game rating analysis comes about, as a heading and sections of rows.

export type ExplanationTone = 'positive' | 'negative' | 'muted'

export type ExplanationRow = {
  label: string
  /** Smaller text under the label, such as the arithmetic behind the value. */
  detail?: string
  value: string
  tone?: ExplanationTone
  /** A result line, set off from the rows above it. */
  total?: boolean
}

export type ExplanationSection = {
  title: string
  /** A formula, shown as one line before the rows. */
  formula?: string
  rows?: ExplanationRow[]
  notes?: string[]
}

export type RatingExplanation = {
  /** Small line above the title, such as "Rating change · Birt". */
  eyebrow: string
  title: string
  /** The value itself, large beside the title. */
  headline: string
  headlineTone?: ExplanationTone
  summary?: string
  sections: ExplanationSection[]
}

/** A sign for changes: "+2.04", "−3.86", "0". */
export function signedNumber(value: number, digits = 2) {
  const rounded = Number(value.toFixed(digits))
  const text = Math.abs(rounded).toLocaleString('en-US', { maximumFractionDigits: digits })
  return rounded > 0 ? `+${text}` : rounded < 0 ? `−${text}` : '0'
}

export function toneOf(value: number, digits = 2): ExplanationTone | undefined {
  const rounded = Number(value.toFixed(digits))
  return rounded > 0 ? 'positive' : rounded < 0 ? 'negative' : undefined
}
