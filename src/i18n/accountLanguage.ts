export const accountLanguages = ['en', 'ro'] as const
export type AccountLanguage = typeof accountLanguages[number]

export const accountLanguage = (language: string): AccountLanguage => language.startsWith('ro') ? 'ro' : 'en'
