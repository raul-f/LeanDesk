import { z } from 'zod'

export const schemes = ['Jade', 'Azure', 'Sienna', 'Iris'] as const
export const modes = ['Light', 'Dark', 'System'] as const
export const books = ['Lora', 'Georgia', 'Inter'] as const
export const monos = ['DM Mono', 'Consolas', 'System mono'] as const
export const spacing = ['Compact', 'Regular', 'Relaxed'] as const
export const starters = ['Empty', 'Mathlib', 'Custom'] as const
export const retentionDays = [1, 3, 7, 14, 30, 60, 90] as const
export const dailyChoices = [1, 3, 7, 14, 30] as const
export const weeklyChoices = [0, 2, 4, 8, 12] as const
export const maxPreamble = 16384

const size = z.int().min(12).max(28)
export const appearanceSchema = z.strictObject({
  palette: z.enum(schemes),
  mode: z.enum(modes),
  proofFont: z.enum(books),
  proofSize: size,
  codeFont: z.enum(monos),
  codeSize: size,
  ornament: z.boolean(),
  infoview: z.enum(['Goal', 'Trace']),
  format: z.enum(['Formatted', 'Plain']),
})
export const settingsSchema = z.strictObject({
  appearance: appearanceSchema,
  editor: z.strictObject({
    starter: z.enum(starters),
    custom: z
      .string()
      .max(maxPreamble)
      .refine((s) => s.isWellFormed() && !/[\r\0]/.test(s)),
    indent: z.literal([2, 4]),
    spacing: z.enum(spacing),
    numbers: z.boolean(),
    wrap: z.boolean(),
    highlight: z.boolean(),
    guides: z.boolean(),
    whitespace: z.boolean(),
    minimap: z.boolean(),
    pair: z.boolean(),
    match: z.boolean(),
    unicode: z.boolean(),
    hover: z.boolean(),
    ligatures: z.boolean(),
  }),
  storage: z.strictObject({
    days: z.literal(retentionDays),
    daily: z.literal(dailyChoices).default(7),
    weekly: z.literal(weeklyChoices).default(4),
  }),
})
export type SettingsData = z.infer<typeof settingsSchema>
export const savedSettings = z.strictObject({
  version: z.int().nonnegative(),
  value: settingsSchema,
})
export type SavedSettings = z.infer<typeof savedSettings>
export const defaults: SettingsData = {
  appearance: {
    palette: 'Jade',
    mode: 'Light',
    proofFont: 'Lora',
    proofSize: 19,
    codeFont: 'DM Mono',
    codeSize: 16,
    ornament: true,
    infoview: 'Goal',
    format: 'Formatted',
  },
  editor: {
    starter: 'Empty',
    custom: '',
    indent: 2,
    spacing: 'Regular',
    numbers: true,
    wrap: true,
    highlight: true,
    guides: true,
    whitespace: false,
    minimap: false,
    pair: true,
    match: true,
    unicode: true,
    hover: true,
    ligatures: false,
  },
  storage: { days: 7, daily: 7, weekly: 4 },
}
export function startingText({ starter, custom }: SettingsData['editor']) {
  return starter === 'Mathlib'
    ? 'import Mathlib\n\n'
    : starter === 'Custom'
      ? custom
      : ''
}
