import type { WaterZoneDraft } from '../../domain/waterMeterConfiguration'
import type { AccountLanguage } from '../../i18n/accountLanguage'

export type ResidentDraft = {
  mode: 'new' | 'existing'; personId: string; firstName: string; lastName: string; phone: string; email: string
  invitePerson: boolean; invitationLocale?: AccountLanguage
}
export type ApartmentDraft = { id: string; number: string; floor: string; usableSqm: string; hasBoiler: boolean; householdCount: string; addResident: boolean; resident: ResidentDraft; waterZones: WaterZoneDraft[]; expanded?: boolean }
export type GenerationSettings = { start: string; quantity: string; startingFloor: string; floorCount: string; usableSqm: string }
export const defaultGenerationSettings: GenerationSettings = { start: '1', quantity: '1', startingFloor: '0', floorCount: '1', usableSqm: '' }
export type FloorDraft = { id: string; level: number; expanded: boolean }
export type CounterZoneSelection = { id: string; locationType: string }
export const newCounterZoneSelection = (): CounterZoneSelection => ({ id: crypto.randomUUID(), locationType: '' })
export type Group = { id: string; name: string; floors: FloorDraft[]; apartments: ApartmentDraft[]; generation: GenerationSettings; counterGeneration: CounterZoneSelection[]; expanded?: boolean; unassignedExpanded?: boolean }
export const newApartment = (number = ''): ApartmentDraft => ({ id: crypto.randomUUID(), number, floor: '', usableSqm: '', hasBoiler: false,
  householdCount: '0', addResident: false, resident: { mode: 'new', personId: '', firstName: '', lastName: '', phone: '', email: '', invitePerson: false }, waterZones: [] })
export const newFloor = (level: number, expanded = true): FloorDraft => ({ id: crypto.randomUUID(), level, expanded })
export const newGroup = (name = ''): Group => ({ id: crypto.randomUUID(), name, floors: [], apartments: [], generation: { ...defaultGenerationSettings }, counterGeneration: [newCounterZoneSelection()] })
export const unique = (values: string[]) => new Set(values.map(v => v.trim().toLowerCase())).size === values.length
export type ApartmentValidationField = 'number' | 'floor' | 'usableSqm' | 'householdCount' | 'personId' | 'firstName' | 'lastName' | 'phone' | 'email'
export type ApartmentValidationErrors = Partial<Record<ApartmentValidationField, string>>

export const isValidResidentEmail = (value: string) => {
  const email = value.trim()
  return email.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function conflictingInvitationLanguages(groups: Group[], language: AccountLanguage) {
  const languages = new Map<string, AccountLanguage>()
  const conflicts = new Set<string>()
  for (const group of groups) for (const { addResident, resident } of group.apartments) {
    if (!addResident || !resident.invitePerson) continue
    const email = resident.email.trim().toLowerCase()
    const locale = resident.invitationLocale ?? language
    if (languages.has(email) && languages.get(email) !== locale) conflicts.add(email)
    languages.set(email, locale)
  }
  return conflicts
}

export function apartmentValidationErrors(a: ApartmentDraft): ApartmentValidationErrors {
  const errors: ApartmentValidationErrors = {}
  if (!a.number.trim()) errors.number = 'required'
  else if (a.number.trim().length > 50) errors.number = 'numberLength'
  if (a.floor.trim() && (!Number.isInteger(Number(a.floor)) || Number(a.floor) < -2147483648 || Number(a.floor) > 2147483647)) errors.floor = 'floor'
  if (a.usableSqm.trim() && (!/^\d+(\.\d{1,2})?$/.test(a.usableSqm.trim()) || Number(a.usableSqm) >= 1e16)) errors.usableSqm = 'surface'
  if (!a.householdCount.trim()) errors.householdCount = 'required'
  else if (!Number.isInteger(Number(a.householdCount)) || Number(a.householdCount) < 0 || Number(a.householdCount) > 2147483647) errors.householdCount = 'occupants'
  if (!a.addResident) return errors
  if (a.resident.mode === 'existing') {
    if (!a.resident.personId) errors.personId = 'selection'
  } else {
    if (!a.resident.firstName.trim()) errors.firstName = 'required'
    else if (a.resident.firstName.trim().length > 100) errors.firstName = 'nameLength'
    if (!a.resident.lastName.trim()) errors.lastName = 'required'
    else if (a.resident.lastName.trim().length > 100) errors.lastName = 'nameLength'
    if (a.resident.phone.trim().length > 50) errors.phone = 'phoneLength'
  }
  if (a.resident.invitePerson && !isValidResidentEmail(a.resident.email)) errors.email = 'email'
  return errors
}

export const declaredOccupantCount = (apartments: ApartmentDraft[]) => apartments.reduce((sum, apartment) => {
  const count = Number(apartment.householdCount)
  return apartment.addResident && Number.isInteger(count) && count >= 0 && count <= 2147483647 ? sum + count : sum
}, 0)

export const assignedOwnerCount = (apartments: ApartmentDraft[]) => new Set(apartments.flatMap(apartment => {
  if (!apartment.addResident) return []
  const resident = apartment.resident
  if (resident.mode === 'existing') return resident.personId.trim() ? ['existing:' + resident.personId] : []
  if (!resident.firstName.trim() || !resident.lastName.trim()) return []
  return [resident.invitePerson && resident.email.trim() ? 'email:' + resident.email.trim().toLowerCase() : 'draft:' + apartment.id]
})).size

export const validApartment = (a: ApartmentDraft) => Object.keys(apartmentValidationErrors(a)).length === 0

export function generateBatch(start: number, quantity: number, prefix: string, existing: string[], maxLength: number) {
  if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000 || !Number.isSafeInteger(start + quantity)) return { error: 'batchError' } as const
  const values = Array.from({ length: quantity }, (_, i) => `${prefix}${start + i}`)
  if (!unique([...existing, ...values]) || values.some(v => v.length > maxLength)) return { error: 'duplicates' } as const
  return { values } as const
}

export function generateStaircases(naming: 'alphabetical' | 'numeric', quantity: number, existing: string[]) {
  if (naming === 'numeric') return generateBatch(1, quantity, '', existing, 100)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 26) return { error: 'alphabeticalQuantityError' } as const
  const values = Array.from({ length: quantity }, (_, index) => String.fromCharCode(65 + index))
  if (!unique([...existing, ...values])) return { error: 'duplicates' } as const
  return { values } as const
}

export function planApartmentBatch(group: Group) {
  const settings = group.generation
  if (![settings.start, settings.quantity, settings.startingFloor, settings.floorCount].every(value => value.trim())) return { error: 'completeGenerationSettings' } as const
  const usableSqm = settings.usableSqm.trim()
  if (usableSqm && (!/^\d+(\.\d{1,2})?$/.test(usableSqm) || Number(usableSqm) >= 1e16)) return { error: 'usableSqmError' } as const
  const floor = Number(settings.startingFloor), floorCount = Number(settings.floorCount)
  if (!Number.isInteger(floor) || floor < -2147483648 || floor > 2147483647
    || !Number.isInteger(floorCount) || floorCount < 1 || floorCount > 1000
    || floor + floorCount - 1 > 2147483647) return { error: 'floorDistributionError' } as const
  const result = generateBatch(Number(settings.start), Number(settings.quantity), '', group.apartments.map(apartment => apartment.number), 50)
  if (result.error) return result
  const floors = Array.from({ length: floorCount }, (_, index) => floor + index)
  const base = Math.floor(result.values.length / floorCount), remainder = result.values.length % floorCount
  let index = 0
  return { floors, values: floors.flatMap((level, floorIndex) => Array.from({ length: base + (floorIndex < remainder ? 1 : 0) }, () => ({
    number: result.values[index++], floor: String(level), usableSqm,
  }))) } as const
}
