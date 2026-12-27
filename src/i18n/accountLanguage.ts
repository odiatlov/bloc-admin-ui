export type AccountLanguage = 'en' | 'ro'

export const accountLanguage = (language: string): AccountLanguage => language.startsWith('ro') ? 'ro' : 'en'
