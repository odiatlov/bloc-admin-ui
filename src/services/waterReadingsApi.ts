import type {
  ApartmentWaterMeterResponse,
  ApartmentWaterConfigurationResponse,
  CreateApartmentWaterMeterRequest,
  CreateWaterMeterReadingRequest,
  BlockWaterReadingSettingsResponse,
  UpdateApartmentWaterConfigurationRequest,
  UpdateApartmentWaterMeterRequest,
  UpdateBlockWaterReadingSettingsRequest,
  WaterMeterReadingResponse,
  WaterConsumptionReportResponse,
} from '../types/waterReadings'
import { apiDelete, apiGet, apiPost, apiPut } from './apiClient'

export const waterReadingsApi = {
  updateOccupants: (apartmentId: string, year: number, month: number, householdCount: number) =>
    apiPut<{ apartmentId: string; year: number; month: number; householdCount: number }, boolean>('/water-readings/occupants', { apartmentId, year, month, householdCount }),
  sendReminder: (apartmentId: string, year: number, month: number) =>
    apiPost<Record<string, never>, boolean>(`/water-consumptions/${apartmentId}/reminder?year=${year}&month=${month}`, {}),
  getConsumptions: (year: number | null, month: number | null, role: 'Admin' | 'Censor', signal?: AbortSignal) =>
    apiGet<WaterConsumptionReportResponse>(`/water-consumptions?role=${role}${year !== null && month !== null ? `&year=${year}&month=${month}` : ''}`, signal),
  getMetersByApartment: (apartmentId: string) =>
    apiGet<ApartmentWaterMeterResponse[]>(`/apartments/${apartmentId}/water-meters`),
  getApartmentConfiguration: (apartmentId: string, signal?: AbortSignal) =>
    apiGet<ApartmentWaterConfigurationResponse>(`/apartments/${apartmentId}/water-meters/configuration`, signal),
  updateApartmentConfiguration: (apartmentId: string, request: UpdateApartmentWaterConfigurationRequest) =>
    apiPut<UpdateApartmentWaterConfigurationRequest, ApartmentWaterConfigurationResponse>(`/apartments/${apartmentId}/water-meters/configuration`, request),
  createMeter: (apartmentId: string, request: CreateApartmentWaterMeterRequest) =>
    apiPost<CreateApartmentWaterMeterRequest, ApartmentWaterMeterResponse>(`/apartments/${apartmentId}/water-meters`, request),
  updateMeter: (meterId: string, request: UpdateApartmentWaterMeterRequest) =>
    apiPut<UpdateApartmentWaterMeterRequest, ApartmentWaterMeterResponse>(`/water-meters/${meterId}`, request),
  deactivateMeter: (meterId: string) => apiDelete<string>(`/water-meters/${meterId}`),
  getBlockSettings: (blockId: string, signal?: AbortSignal) =>
    apiGet<BlockWaterReadingSettingsResponse>(`/blocks/${blockId}/water-reading-settings`, signal),
  updateBlockSettings: (blockId: string, request: UpdateBlockWaterReadingSettingsRequest) =>
    apiPut<UpdateBlockWaterReadingSettingsRequest, BlockWaterReadingSettingsResponse>(`/blocks/${blockId}/water-reading-settings`, request),
  getReadingsByBlock: (blockId: string, year: number, month: number, signal?: AbortSignal) =>
    apiGet<WaterMeterReadingResponse[]>(`/blocks/${blockId}/water-readings?year=${year}&month=${month}`, signal),
  createReading: (request: CreateWaterMeterReadingRequest) =>
    apiPost<CreateWaterMeterReadingRequest, WaterMeterReadingResponse>('/water-readings', request),
}
