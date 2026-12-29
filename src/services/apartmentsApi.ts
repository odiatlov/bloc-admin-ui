import type { ApartmentResponse, CreateApartmentRequest, UpdateApartmentRequest } from '../types/management'
import { apiDelete, apiGet, apiPatch, apiPost } from './apiClient'

export const apartmentsApi = {
  getAll: (signal?: AbortSignal) => apiGet<ApartmentResponse[]>('/apartments', signal),
  getByBlock: (blockId: string) => apiGet<ApartmentResponse[]>(`/blocks/${blockId}/apartments`),
  getByStaircase: (staircaseId: string) => apiGet<ApartmentResponse[]>(`/staircases/${staircaseId}/apartments`),
  create: (request: CreateApartmentRequest) =>
    apiPost<CreateApartmentRequest, ApartmentResponse>('/apartments', request),
  update: (id: string, request: UpdateApartmentRequest) =>
    apiPatch<UpdateApartmentRequest, ApartmentResponse>(`/apartments/${id}`, request),
  delete: (id: string) => apiDelete<string>(`/apartments/${id}`),
}
